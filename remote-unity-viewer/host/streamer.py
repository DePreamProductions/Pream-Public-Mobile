"""Shared capture loop that feeds JPEG frames to all connected clients.

One background thread grabs the screen; every WebSocket client is a subscriber
with a credit-based window. A client only gets a new frame once it acknowledged
the previous one, so a slow mobile link falls behind in frame rate instead of
building an unbounded queue of stale frames.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from dataclasses import dataclass, replace
from typing import Any

from .capture import CaptureBackend, Region, encode_jpeg, frame_signature
from .config import (
    FPS_RANGE,
    QUALITY_RANGE,
    WIDTH_RANGE,
    CaptureConfig,
    clamp,
)

log = logging.getLogger(__name__)

DEFAULT_CREDITS = 2
IDLE_WAIT = 0.25
ERROR_BACKOFF = 0.5


@dataclass(frozen=True)
class StreamSettings:
    monitor: int = 1
    region: Region | None = None
    fps: int = 15
    quality: int = 65
    max_width: int = 1280
    idle_skip: bool = True
    keyframe_interval: float = 2.0

    @classmethod
    def from_config(cls, cfg: CaptureConfig) -> "StreamSettings":
        return cls(
            monitor=int(cfg.monitor),
            region=Region.from_list(cfg.region),
            fps=clamp(cfg.fps, *FPS_RANGE, 15),
            quality=clamp(cfg.quality, *QUALITY_RANGE, 65),
            max_width=clamp(cfg.max_width, *WIDTH_RANGE, 1280),
            idle_skip=bool(cfg.idle_skip),
            keyframe_interval=float(cfg.keyframe_interval),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "monitor": self.monitor,
            "region": self.region.as_dict() if self.region else None,
            "fps": self.fps,
            "quality": self.quality,
            "max_width": self.max_width,
            "idle_skip": self.idle_skip,
        }


class Subscriber:
    """One connected viewer."""

    def __init__(self, streamer: "Streamer", credits: int = DEFAULT_CREDITS) -> None:
        self._streamer = streamer
        self.queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=1)
        self._lock = threading.Lock()
        self._credits = credits
        self._max_credits = credits
        self.dropped = 0
        self.frames = 0

    def has_credit(self) -> bool:
        with self._lock:
            return self._credits > 0

    def take_credit(self) -> bool:
        with self._lock:
            if self._credits <= 0:
                return False
            self._credits -= 1
            return True

    def ack(self) -> None:
        with self._lock:
            self._credits = min(self._max_credits, self._credits + 1)
        self._streamer.wake()

    def reset_credits(self) -> None:
        with self._lock:
            self._credits = self._max_credits
        self._streamer.wake()

    def offer(self, data: bytes) -> None:
        """Runs on the event loop thread: newest frame wins."""
        if self.queue.full():
            try:
                self.queue.get_nowait()
                self.dropped += 1
            except asyncio.QueueEmpty:
                pass
        try:
            self.queue.put_nowait(data)
            self.frames += 1
        except asyncio.QueueFull:  # pragma: no cover - race with the consumer
            self.dropped += 1


class Streamer:
    def __init__(self, backend: CaptureBackend, settings: StreamSettings) -> None:
        self.backend = backend
        self._settings = settings
        self._subscribers: list[Subscriber] = []
        self._subs_lock = threading.Lock()
        self._thread: threading.Thread | None = None
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._last_signature: bytes | None = None
        self._last_sent = 0.0
        self.stats = {
            "frames": 0,
            "bytes": 0,
            "skipped": 0,
            "errors": 0,
            "encode_ms": 0.0,
            "capture_ms": 0.0,
            "fps": 0.0,
        }

    # -- lifecycle --------------------------------------------------------
    def start(self, loop: asyncio.AbstractEventLoop | None = None) -> None:
        if self._thread is not None:
            return
        self._loop = loop or asyncio.get_event_loop()
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="capture", daemon=True)
        self._thread.start()
        log.info("Capture-Thread gestartet (%s)", self.backend.name)

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        thread, self._thread = self._thread, None
        if thread is not None:
            thread.join(timeout=2.0)
        try:
            self.backend.close()
        except Exception:  # pragma: no cover - backend specific
            log.debug("Backend close failed", exc_info=True)

    def wake(self) -> None:
        self._wake.set()

    # -- subscribers ------------------------------------------------------
    def subscribe(self) -> Subscriber:
        sub = Subscriber(self)
        with self._subs_lock:
            self._subscribers.append(sub)
        self.wake()
        return sub

    def unsubscribe(self, sub: Subscriber) -> None:
        with self._subs_lock:
            if sub in self._subscribers:
                self._subscribers.remove(sub)

    @property
    def subscriber_count(self) -> int:
        with self._subs_lock:
            return len(self._subscribers)

    # -- settings ---------------------------------------------------------
    @property
    def settings(self) -> StreamSettings:
        return self._settings

    def update_settings(self, **kwargs: Any) -> StreamSettings:
        current = self._settings
        changes: dict[str, Any] = {}
        if "fps" in kwargs and kwargs["fps"] is not None:
            changes["fps"] = clamp(kwargs["fps"], *FPS_RANGE, current.fps)
        if "quality" in kwargs and kwargs["quality"] is not None:
            changes["quality"] = clamp(kwargs["quality"], *QUALITY_RANGE, current.quality)
        if "max_width" in kwargs and kwargs["max_width"] is not None:
            changes["max_width"] = clamp(kwargs["max_width"], *WIDTH_RANGE, current.max_width)
        if "monitor" in kwargs and kwargs["monitor"] is not None:
            changes["monitor"] = clamp(kwargs["monitor"], 0, 16, current.monitor)
            changes["region"] = None
        if "idle_skip" in kwargs and kwargs["idle_skip"] is not None:
            changes["idle_skip"] = bool(kwargs["idle_skip"])
        if "region" in kwargs:
            value = kwargs["region"]
            if value is None:
                changes["region"] = None
            else:
                region = value if isinstance(value, Region) else Region.from_list(value)
                if region is not None:
                    changes["region"] = region
        if changes:
            self._settings = replace(current, **changes)
            self._last_signature = None  # force a fresh frame
            for sub in self._snapshot_subscribers():
                sub.reset_credits()
            self.wake()
        return self._settings

    def current_region(self) -> Region:
        settings = self._settings
        resolve = getattr(self.backend, "resolve", None)
        if resolve is not None:
            return resolve(settings.monitor, settings.region)
        return settings.region or Region(0, 0, 1920, 1080)

    def monitors(self) -> list[dict[str, Any]]:
        result = []
        for index, region in enumerate(self.backend.monitors()):
            result.append({
                "index": index,
                "label": "Alle Monitore" if index == 0 else f"Monitor {index}",
                **region.as_dict(),
            })
        return result

    # -- capture loop -----------------------------------------------------
    def _snapshot_subscribers(self) -> list[Subscriber]:
        with self._subs_lock:
            return list(self._subscribers)

    def _run(self) -> None:
        while not self._stop.is_set():
            settings = self._settings
            budget = 1.0 / max(1, settings.fps)
            started = time.perf_counter()
            ready = [s for s in self._snapshot_subscribers() if s.has_credit()]
            if not ready:
                self._wake.wait(IDLE_WAIT)
                self._wake.clear()
                continue
            try:
                self._tick(settings, ready)
            except Exception:
                self.stats["errors"] += 1
                log.warning("Bildschirmaufnahme fehlgeschlagen", exc_info=True)
                self._stop.wait(ERROR_BACKOFF)
                continue
            elapsed = time.perf_counter() - started
            if elapsed < budget:
                self._stop.wait(budget - elapsed)

    def _tick(self, settings: StreamSettings, ready: list[Subscriber]) -> None:
        region = self.current_region()
        grab_start = time.perf_counter()
        frame = self.backend.grab(region)
        capture_ms = (time.perf_counter() - grab_start) * 1000.0

        now = time.monotonic()
        signature = frame_signature(frame)
        unchanged = signature == self._last_signature
        stale = now - self._last_sent >= settings.keyframe_interval
        if unchanged and settings.idle_skip and not stale:
            self.stats["skipped"] += 1
            return

        encode_start = time.perf_counter()
        jpeg, _, _ = encode_jpeg(frame, settings.max_width, settings.quality)
        encode_ms = (time.perf_counter() - encode_start) * 1000.0

        self._last_signature = signature
        interval = now - self._last_sent if self._last_sent else 0.0
        self._last_sent = now

        for sub in ready:
            if sub.take_credit():
                self._dispatch(sub, jpeg)

        self.stats["frames"] += 1
        self.stats["bytes"] += len(jpeg)
        self.stats["capture_ms"] = _ema(self.stats["capture_ms"], capture_ms)
        self.stats["encode_ms"] = _ema(self.stats["encode_ms"], encode_ms)
        if interval > 0:
            self.stats["fps"] = round(_ema(self.stats["fps"], 1.0 / interval), 2)

    def _dispatch(self, sub: Subscriber, jpeg: bytes) -> None:
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        try:
            loop.call_soon_threadsafe(sub.offer, jpeg)
        except RuntimeError:  # loop shutting down
            pass


def _ema(previous: float, value: float, weight: float = 0.2) -> float:
    if not previous:
        return value
    return previous * (1 - weight) + value * weight
