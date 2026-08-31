"""Screen capture and JPEG encoding.

Uses ``mss`` when a real display is available and falls back to a synthetic
test pattern so the server still runs (and stays testable) on a headless box.
"""

from __future__ import annotations

import hashlib
import io
import logging
import threading
import time
from dataclasses import dataclass
from typing import Protocol

from PIL import Image, ImageDraw

log = logging.getLogger(__name__)

# Every Nth byte of the raw grab is hashed to detect "nothing changed".
# A prime keeps the sampling from lining up with the 4-byte pixel stride.
SIGNATURE_STEP = 61


@dataclass(frozen=True)
class Region:
    left: int
    top: int
    width: int
    height: int

    def as_dict(self) -> dict[str, int]:
        return {
            "left": self.left,
            "top": self.top,
            "width": self.width,
            "height": self.height,
        }

    @classmethod
    def from_list(cls, values) -> "Region | None":
        if not values or len(values) != 4:
            return None
        try:
            left, top, width, height = (int(v) for v in values)
        except (TypeError, ValueError):
            return None
        if width <= 0 or height <= 0:
            return None
        return cls(left, top, width, height)


@dataclass
class RawFrame:
    data: bytes
    """BGRA pixel data, 4 bytes per pixel."""

    width: int
    height: int


class CaptureBackend(Protocol):
    name: str

    def monitors(self) -> list[Region]: ...

    def grab(self, region: Region | None) -> RawFrame: ...

    def close(self) -> None: ...


class MSSCapture:
    """mss-backed capture. One mss instance per thread -- mss is not thread safe."""

    name = "mss"

    def __init__(self) -> None:
        import mss  # noqa: F401  (import here so the fallback can catch it)

        self._mss = mss
        self._local = threading.local()
        self._monitors_cache: list[Region] | None = None
        # Probe once so a broken display fails at construction, not mid-stream.
        self.monitors()

    @property
    def _sct(self):
        sct = getattr(self._local, "sct", None)
        if sct is None:
            sct = self._mss.mss()
            self._local.sct = sct
        return sct

    def monitors(self) -> list[Region]:
        mons = self._sct.monitors
        result = [
            Region(m["left"], m["top"], m["width"], m["height"]) for m in mons
        ]
        self._monitors_cache = result
        return result

    def resolve(self, monitor_index: int, region: Region | None) -> Region:
        if region is not None:
            return region
        mons = self._monitors_cache or self.monitors()
        if not mons:
            return Region(0, 0, 1920, 1080)
        index = monitor_index if 0 <= monitor_index < len(mons) else (1 if len(mons) > 1 else 0)
        return mons[index]

    def grab(self, region: Region | None) -> RawFrame:
        target = region or self.resolve(1, None)
        shot = self._sct.grab(target.as_dict())
        return RawFrame(bytes(shot.bgra), shot.width, shot.height)

    def close(self) -> None:
        sct = getattr(self._local, "sct", None)
        if sct is not None:
            sct.close()
            self._local.sct = None


class SyntheticCapture:
    """Animated placeholder used when no display is reachable (CI, servers, SSH)."""

    name = "synthetic"

    def __init__(self, width: int = 1280, height: int = 720) -> None:
        self._size = (width, height)
        self._start = time.monotonic()

    def monitors(self) -> list[Region]:
        return [
            Region(0, 0, *self._size),
            Region(0, 0, *self._size),
        ]

    def resolve(self, monitor_index: int, region: Region | None) -> Region:
        return region or Region(0, 0, *self._size)

    def grab(self, region: Region | None) -> RawFrame:
        target = region or Region(0, 0, *self._size)
        w, h = max(1, target.width), max(1, target.height)
        elapsed = time.monotonic() - self._start
        shift = int(elapsed * 60) % 256
        img = Image.new("RGB", (w, h), (18, 20, 28))
        draw = ImageDraw.Draw(img)
        for i in range(0, w, 40):
            tone = (i + shift) % 256
            draw.rectangle([i, 0, i + 20, h], fill=(tone // 4, 40, 90))
        draw.rectangle([10, 10, w - 10, h - 10], outline=(90, 200, 255), width=3)
        draw.text((30, 30), "Remote Unity Viewer", fill=(230, 240, 255))
        draw.text((30, 50), "Kein Bildschirm gefunden - Testbild", fill=(150, 170, 200))
        draw.text((30, 70), f"t = {elapsed:6.1f}s", fill=(150, 170, 200))
        raw = img.convert("RGBA").tobytes("raw", "BGRA")
        return RawFrame(raw, w, h)

    def close(self) -> None:
        return None


def create_backend(prefer: str = "auto") -> CaptureBackend:
    """Return the best available capture backend."""
    if prefer != "synthetic":
        try:
            backend = MSSCapture()
            log.info("Bildschirmaufnahme: mss (%d Monitore)", len(backend.monitors()) - 1)
            return backend
        except Exception as exc:  # display missing, X11 error, mss not installed
            log.warning("mss nicht verfuegbar (%s) - nutze Testbild", exc)
    return SyntheticCapture()


def frame_signature(frame: RawFrame) -> bytes:
    """Cheap fingerprint used to skip encoding when the screen is unchanged."""
    return hashlib.blake2b(frame.data[::SIGNATURE_STEP], digest_size=8).digest()


def encode_jpeg(
    frame: RawFrame,
    max_width: int = 1280,
    quality: int = 65,
) -> tuple[bytes, int, int]:
    """Downscale to ``max_width`` and encode as JPEG. Returns (bytes, w, h)."""
    img = Image.frombytes("RGB", (frame.width, frame.height), frame.data, "raw", "BGRX")
    out_w, out_h = frame.width, frame.height
    if max_width and out_w > max_width:
        scale = max_width / out_w
        out_w = max_width
        out_h = max(1, int(round(frame.height * scale)))
        img = img.resize((out_w, out_h), Image.Resampling.BILINEAR)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=quality, subsampling="4:2:0", optimize=False)
    return buf.getvalue(), out_w, out_h
