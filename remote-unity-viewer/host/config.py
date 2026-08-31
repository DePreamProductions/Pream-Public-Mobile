"""Configuration for the Remote Unity Viewer host agent.

The config lives in a JSON file (default ``~/.remote-unity-viewer/config.json``)
that is created on first start with a freshly generated access token.
"""

from __future__ import annotations

import dataclasses
import json
import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

CONFIG_ENV_VAR = "RUV_CONFIG"
DEFAULT_CONFIG_DIR = Path.home() / ".remote-unity-viewer"
DEFAULT_CONFIG_FILE = DEFAULT_CONFIG_DIR / "config.json"

# Clamps, also used by the live-settings endpoint so a client cannot ask for
# something that would melt the host CPU.
FPS_RANGE = (1, 60)
QUALITY_RANGE = (10, 95)
WIDTH_RANGE = (240, 3840)


@dataclass
class CaptureConfig:
    monitor: int = 1
    """mss monitor index. 0 = all monitors stitched together, 1 = primary."""

    region: list[int] | None = None
    """Optional [left, top, width, height] in absolute desktop pixels."""

    fps: int = 15
    quality: int = 65
    max_width: int = 1280
    idle_skip: bool = True
    """Skip encoding when the screen did not change (Unity is static a lot)."""

    keyframe_interval: float = 2.0
    """Send a frame at least this often even when nothing changed."""


@dataclass
class InputConfig:
    enabled: bool = True
    idle_release_seconds: float = 5.0
    """Release stuck keys when a client goes quiet while holding them."""


@dataclass
class ProjectsConfig:
    roots: list[str] = field(default_factory=list)
    """Folders scanned for Unity projects, in addition to the Unity Hub list."""

    editor_paths: list[str] = field(default_factory=list)
    """Extra folders that contain Unity editor installations."""

    launch_enabled: bool = True
    scan_depth: int = 3


@dataclass
class Config:
    host: str = "0.0.0.0"
    port: int = 8765
    token: str = ""
    capture: CaptureConfig = field(default_factory=CaptureConfig)
    input: InputConfig = field(default_factory=InputConfig)
    projects: ProjectsConfig = field(default_factory=ProjectsConfig)

    # Runtime only, never written back to disk.
    path: Path | None = field(default=None, compare=False, repr=False)

    # -- (de)serialisation ------------------------------------------------
    def to_dict(self) -> dict[str, Any]:
        data = dataclasses.asdict(self)
        data.pop("path", None)
        return data

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Config":
        data = dict(data or {})
        nested = {
            "capture": CaptureConfig,
            "input": InputConfig,
            "projects": ProjectsConfig,
        }
        kwargs: dict[str, Any] = {}
        for key, sub_cls in nested.items():
            kwargs[key] = _build(sub_cls, data.pop(key, None))
        for f in dataclasses.fields(cls):
            if f.name in nested or f.name == "path":
                continue
            if f.name in data:
                kwargs[f.name] = data[f.name]
        return cls(**kwargs)

    # -- persistence ------------------------------------------------------
    @classmethod
    def load(cls, path: str | os.PathLike[str] | None = None) -> "Config":
        cfg_path = Path(path or os.environ.get(CONFIG_ENV_VAR) or DEFAULT_CONFIG_FILE)
        if cfg_path.is_file():
            try:
                raw = json.loads(cfg_path.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError) as exc:
                raise ValueError(f"Config {cfg_path} is not readable: {exc}") from exc
            cfg = cls.from_dict(raw)
        else:
            cfg = cls()
        cfg.path = cfg_path
        if not cfg.token:
            cfg.token = generate_token()
            cfg.save()
        return cfg

    def save(self) -> Path:
        target = Path(self.path or DEFAULT_CONFIG_FILE)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(target.suffix + ".tmp")
        tmp.write_text(json.dumps(self.to_dict(), indent=2), encoding="utf-8")
        tmp.replace(target)
        try:  # best effort, Windows has no POSIX modes
            target.chmod(0o600)
        except OSError:
            pass
        self.path = target
        return target

    def apply_env_overrides(self, env: dict[str, str] | None = None) -> "Config":
        env = os.environ if env is None else env
        if env.get("RUV_HOST"):
            self.host = env["RUV_HOST"]
        if env.get("RUV_PORT"):
            try:
                self.port = int(env["RUV_PORT"])
            except ValueError:
                pass
        if env.get("RUV_TOKEN"):
            self.token = env["RUV_TOKEN"]
        if env.get("RUV_NO_INPUT"):
            self.input.enabled = False
        return self


def _build(cls: type, data: Any) -> Any:
    """Build a dataclass from a dict, ignoring unknown/legacy keys."""
    if not isinstance(data, dict):
        return cls()
    names = {f.name for f in dataclasses.fields(cls)}
    return cls(**{k: v for k, v in data.items() if k in names})


def generate_token() -> str:
    return secrets.token_urlsafe(24)


def clamp(value: Any, low: int, high: int, fallback: int) -> int:
    try:
        return max(low, min(high, int(value)))
    except (TypeError, ValueError):
        return fallback
