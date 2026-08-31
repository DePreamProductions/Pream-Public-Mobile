"""FastAPI application: REST control plane plus the streaming WebSocket."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import sys
import time
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__
from .capture import CaptureBackend, create_backend
from .config import Config
from .inputs import UNITY_SHORTCUTS, InputSession, create_controller
from .projects import ProjectRegistry
from .security import TokenAuth, client_key, extract_token, make_dependency
from .streamer import Streamer, StreamSettings

log = logging.getLogger(__name__)

WEB_DIR = Path(__file__).parent / "web"
STATS_INTERVAL = 2.0
INPUT_KINDS = frozenset({"pointer", "scroll", "key", "combo", "shortcut", "release_all"})
WATCHDOG_INTERVAL = 1.0
WS_UNAUTHORIZED = 4401


class SettingsBody(BaseModel):
    fps: int | None = Field(default=None)
    quality: int | None = None
    max_width: int | None = None
    monitor: int | None = None
    idle_skip: bool | None = None
    region: list[int] | None = None


class LaunchBody(BaseModel):
    path: str


def create_app(
    config: Config,
    backend: CaptureBackend | None = None,
    controller: Any | None = None,
) -> FastAPI:
    auth = TokenAuth(config.token)
    require_token = make_dependency(auth)

    capture_backend = backend or create_backend()
    streamer = Streamer(capture_backend, StreamSettings.from_config(config.capture))
    input_controller = controller if controller is not None else create_controller(config.input.enabled)
    registry = ProjectRegistry(
        roots=config.projects.roots,
        editor_paths=config.projects.editor_paths,
        scan_depth=config.projects.scan_depth,
        launch_enabled=config.projects.launch_enabled,
    )

    @contextlib.asynccontextmanager
    async def lifespan(_: FastAPI):
        streamer.start(asyncio.get_running_loop())
        try:
            yield
        finally:
            streamer.stop()

    app = FastAPI(title="Remote Unity Viewer", version=__version__, lifespan=lifespan)
    app.state.config = config
    app.state.streamer = streamer
    app.state.registry = registry
    app.state.auth = auth
    app.state.input_controller = input_controller

    # -- REST -------------------------------------------------------------
    @app.get("/api/status", dependencies=[Depends(require_token)])
    async def status() -> dict[str, Any]:
        return _status_payload(config, streamer, registry, input_controller)

    @app.get("/api/monitors", dependencies=[Depends(require_token)])
    async def monitors() -> dict[str, Any]:
        return {"monitors": streamer.monitors(), "active": streamer.current_region().as_dict()}

    @app.get("/api/projects", dependencies=[Depends(require_token)])
    async def projects(refresh: bool = False) -> dict[str, Any]:
        items = await asyncio.to_thread(registry.list_projects, refresh)
        editors = await asyncio.to_thread(registry.editors)
        return {
            "projects": [p.to_dict() for p in items],
            "editors": sorted(editors),
            "launch_enabled": registry.launch_enabled,
        }

    @app.post("/api/projects/launch", dependencies=[Depends(require_token)])
    async def launch(body: LaunchBody) -> dict[str, Any]:
        try:
            return await asyncio.to_thread(registry.launch, body.path)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except OSError as exc:
            raise HTTPException(status_code=500, detail=f"Start fehlgeschlagen: {exc}") from exc

    @app.post("/api/capture/settings", dependencies=[Depends(require_token)])
    async def capture_settings(body: SettingsBody) -> dict[str, Any]:
        settings = streamer.update_settings(**body.model_dump(exclude_unset=True))
        _persist_capture(config, settings)
        return {"settings": settings.to_dict(), "region": streamer.current_region().as_dict()}

    @app.post("/api/input/release_all", dependencies=[Depends(require_token)])
    async def release_all() -> dict[str, Any]:
        session = InputSession(input_controller, streamer.current_region, enabled=True)
        session.held_keys.update(_ALL_RELEASE_KEYS)
        session.release_all()
        return {"released": True}

    # -- WebSocket --------------------------------------------------------
    @app.websocket("/ws")
    async def stream_socket(websocket: WebSocket) -> None:
        client = client_key(websocket)
        if not auth.check(extract_token(websocket), client):
            await websocket.close(code=WS_UNAUTHORIZED, reason="Invalid token")
            return
        await websocket.accept()
        await _run_socket(websocket, config, streamer, registry, input_controller)

    # Static shell last so it does not shadow the API routes.
    if WEB_DIR.is_dir():
        app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")
    else:  # pragma: no cover - only when the package is incomplete
        @app.get("/")
        async def missing_ui() -> JSONResponse:
            return JSONResponse({"error": "web/ directory missing"}, status_code=500)

    return app


_ALL_RELEASE_KEYS = ("w", "a", "s", "d", "q", "e", "shift", "ctrl", "alt", "space", "up", "down", "left", "right")


def _status_payload(config: Config, streamer: Streamer, registry: ProjectRegistry,
                    controller: Any) -> dict[str, Any]:
    return {
        "version": __version__,
        "platform": sys.platform,
        "capture": {
            "backend": streamer.backend.name,
            "settings": streamer.settings.to_dict(),
            "region": streamer.current_region().as_dict(),
            "stats": dict(streamer.stats),
            "viewers": streamer.subscriber_count,
        },
        "input": {
            "enabled": config.input.enabled and getattr(controller, "available", False),
            "backend": getattr(controller, "name", "null"),
            "shortcuts": sorted(UNITY_SHORTCUTS),
        },
        "projects": {
            "launch_enabled": registry.launch_enabled,
            "running": registry.running(),
            "roots": registry.roots,
        },
    }


def _persist_capture(config: Config, settings: StreamSettings) -> None:
    config.capture.fps = settings.fps
    config.capture.quality = settings.quality
    config.capture.max_width = settings.max_width
    config.capture.monitor = settings.monitor
    config.capture.idle_skip = settings.idle_skip
    config.capture.region = (
        [settings.region.left, settings.region.top, settings.region.width, settings.region.height]
        if settings.region
        else None
    )
    try:
        config.save()
    except OSError:
        log.debug("Konnte Konfiguration nicht speichern", exc_info=True)


async def _run_socket(websocket: WebSocket, config: Config, streamer: Streamer,
                      registry: ProjectRegistry, controller: Any) -> None:
    sub = streamer.subscribe()
    session = InputSession(controller, streamer.current_region, enabled=config.input.enabled)
    send_lock = asyncio.Lock()

    async def send_json(payload: dict[str, Any]) -> None:
        async with send_lock:
            await websocket.send_json(payload)

    async def sender() -> None:
        while True:
            data = await sub.queue.get()
            async with send_lock:
                await websocket.send_bytes(data)

    async def housekeeping() -> None:
        last_stats = 0.0
        while True:
            await asyncio.sleep(WATCHDOG_INTERVAL)
            if session.release_if_idle(config.input.idle_release_seconds):
                await send_json({"t": "released", "reason": "idle"})
            now = time.monotonic()
            if now - last_stats >= STATS_INTERVAL:
                last_stats = now
                await send_json({
                    "t": "stats",
                    "fps": streamer.stats["fps"],
                    "encode_ms": round(streamer.stats["encode_ms"], 1),
                    "capture_ms": round(streamer.stats["capture_ms"], 1),
                    "bytes": streamer.stats["bytes"],
                    "frames": streamer.stats["frames"],
                    "skipped": streamer.stats["skipped"],
                    "dropped": sub.dropped,
                    "viewers": streamer.subscriber_count,
                })

    await send_json({
        "t": "hello",
        "version": __version__,
        "settings": streamer.settings.to_dict(),
        "region": streamer.current_region().as_dict(),
        "input_enabled": session.enabled,
        "shortcuts": sorted(UNITY_SHORTCUTS),
        "backend": streamer.backend.name,
    })

    tasks = [asyncio.create_task(sender()), asyncio.create_task(housekeeping())]
    try:
        while True:
            message = await websocket.receive()
            if message.get("type") == "websocket.disconnect":
                break
            text = message.get("text")
            if not text:
                continue
            reply = await _handle_message(text, sub, session, streamer, config)
            if reply is not None:
                await send_json(reply)
    except WebSocketDisconnect:
        pass
    except RuntimeError:  # socket closed underneath us
        pass
    finally:
        # Safety first: lift held keys before anything that could stall, so a
        # dropped connection can never leave the character running into a wall.
        session.release_all()
        streamer.unsubscribe(sub)
        for task in tasks:
            task.cancel()
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(
                asyncio.gather(*tasks, return_exceptions=True), timeout=2.0
            )


async def _handle_message(text: str, sub, session: InputSession, streamer: Streamer,
                          config: Config) -> dict[str, Any] | None:
    try:
        msg = json.loads(text)
    except (json.JSONDecodeError, TypeError):
        return {"t": "error", "msg": "Ungueltiges JSON"}
    if not isinstance(msg, dict):
        return {"t": "error", "msg": "Ungueltige Nachricht"}

    kind = msg.get("t")
    if kind in INPUT_KINDS and not session.enabled:
        if session.notified_disabled:
            return None                      # one warning per connection is enough
        session.notified_disabled = True
        return {"t": "error", "msg": "Steuerung ist am Rechner deaktiviert"}
    if kind == "ack":
        sub.ack()
        return None
    if kind == "ping":
        return {"t": "pong", "ts": msg.get("ts")}
    if kind == "pointer":
        session.pointer(
            str(msg.get("a", "move")),
            msg.get("x"),
            msg.get("y"),
            str(msg.get("btn", "left")),
            msg.get("dx", 0.0) or 0.0,
            msg.get("dy", 0.0) or 0.0,
        )
        return None
    if kind == "scroll":
        session.scroll(msg.get("dx", 0.0) or 0.0, msg.get("dy", 0.0) or 0.0)
        return None
    if kind == "key":
        ok = session.key(str(msg.get("k", "")), bool(msg.get("a", "down") == "down"))
        return None if ok else {"t": "error", "msg": f"Taste nicht erlaubt: {msg.get('k')}"}
    if kind == "combo":
        keys = msg.get("keys") or []
        return None if session.combo(list(keys)) else {"t": "error", "msg": "Kombination abgelehnt"}
    if kind == "shortcut":
        name = str(msg.get("name", ""))
        return None if session.shortcut(name) else {"t": "error", "msg": f"Unbekannt: {name}"}
    if kind == "release_all":
        session.release_all()
        return {"t": "released", "reason": "manual"}
    if kind == "settings":
        settings = streamer.update_settings(
            fps=msg.get("fps"),
            quality=msg.get("quality"),
            max_width=msg.get("max_width"),
            monitor=msg.get("monitor"),
            idle_skip=msg.get("idle_skip"),
            **({"region": msg["region"]} if "region" in msg else {}),
        )
        _persist_capture(config, settings)
        return {
            "t": "settings",
            "settings": settings.to_dict(),
            "region": streamer.current_region().as_dict(),
        }
    return {"t": "error", "msg": f"Unbekannter Typ: {kind}"}
