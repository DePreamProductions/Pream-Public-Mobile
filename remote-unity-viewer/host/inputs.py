"""Mouse and keyboard injection.

``pynput`` drives the real desktop; a no-op controller keeps the server usable
(and testable) where no input backend exists. Held keys are tracked per client
session so a dropped connection can never leave "W" pressed forever.
"""

from __future__ import annotations

import logging
import sys
import time
from typing import Any, Callable, Protocol

from .capture import Region

log = logging.getLogger(__name__)

BUTTONS = ("left", "right", "middle")

# Named keys the client may send. Single printable characters are allowed
# separately; everything else is rejected so a client cannot, for example,
# drive an arbitrary system shortcut we never thought about.
NAMED_KEYS = (
    "space", "enter", "return", "tab", "esc", "escape", "backspace", "delete",
    "up", "down", "left", "right", "home", "end", "page_up", "page_down",
    "shift", "ctrl", "alt", "cmd", "insert", "caps_lock",
    *(f"f{i}" for i in range(1, 13)),
)

#: Platform modifier used for Unity editor shortcuts (Cmd on macOS, Ctrl else).
PRIMARY_MODIFIER = "cmd" if sys.platform == "darwin" else "ctrl"

#: Unity editor shortcuts exposed as one-tap actions.
UNITY_SHORTCUTS: dict[str, list[str]] = {
    "play": [PRIMARY_MODIFIER, "p"],
    "pause": [PRIMARY_MODIFIER, "shift", "p"],
    "step": [PRIMARY_MODIFIER, "alt", "p"],
    "save": [PRIMARY_MODIFIER, "s"],
    "undo": [PRIMARY_MODIFIER, "z"],
    "maximize_view": ["shift", "space"],
}

MAX_COMBO_KEYS = 4


class InputController(Protocol):
    name: str
    available: bool

    def position(self) -> tuple[int, int]: ...
    def move_abs(self, x: int, y: int) -> None: ...
    def button(self, name: str, down: bool) -> None: ...
    def scroll(self, dx: float, dy: float) -> None: ...
    def key(self, name: str, down: bool) -> None: ...


class NullInput:
    """Records calls instead of performing them."""

    name = "null"
    available = False

    def __init__(self) -> None:
        self.events: list[tuple[str, Any]] = []
        self._pos = (0, 0)

    def position(self) -> tuple[int, int]:
        return self._pos

    def move_abs(self, x: int, y: int) -> None:
        self._pos = (int(x), int(y))
        self.events.append(("move", self._pos))

    def button(self, name: str, down: bool) -> None:
        self.events.append(("button", (name, down)))

    def scroll(self, dx: float, dy: float) -> None:
        self.events.append(("scroll", (dx, dy)))

    def key(self, name: str, down: bool) -> None:
        self.events.append(("key", (name, down)))


class PynputInput:
    """Real desktop input via pynput."""

    name = "pynput"
    available = True

    def __init__(self) -> None:
        from pynput import keyboard, mouse

        self._keyboard_mod = keyboard
        self._mouse_mod = mouse
        self._mouse = mouse.Controller()
        self._kb = keyboard.Controller()
        self._buttons = {
            "left": mouse.Button.left,
            "right": mouse.Button.right,
            "middle": mouse.Button.middle,
        }

    def position(self) -> tuple[int, int]:
        x, y = self._mouse.position
        return int(x), int(y)

    def move_abs(self, x: int, y: int) -> None:
        self._mouse.position = (int(x), int(y))

    def button(self, name: str, down: bool) -> None:
        btn = self._buttons.get(name)
        if btn is None:
            return
        if down:
            self._mouse.press(btn)
        else:
            self._mouse.release(btn)

    def scroll(self, dx: float, dy: float) -> None:
        self._mouse.scroll(int(dx), int(dy))

    def key(self, name: str, down: bool) -> None:
        key = self._resolve(name)
        if key is None:
            return
        if down:
            self._kb.press(key)
        else:
            self._kb.release(key)

    def _resolve(self, name: str):
        keyboard = self._keyboard_mod
        aliases = {
            "esc": "esc",
            "escape": "esc",
            "return": "enter",
            "ctrl": "ctrl",
            "cmd": "cmd",
        }
        key_name = aliases.get(name, name)
        special = getattr(keyboard.Key, key_name, None)
        if special is not None:
            return special
        if len(name) == 1:
            return keyboard.KeyCode.from_char(name)
        return None


def create_controller(enabled: bool = True) -> InputController:
    if not enabled:
        log.info("Eingabe ist per Konfiguration deaktiviert")
        return NullInput()
    try:
        controller = PynputInput()
        log.info("Eingabe: pynput")
        return controller
    except Exception as exc:  # pynput missing or no accessible display
        log.warning("pynput nicht verfuegbar (%s) - Eingabe deaktiviert", exc)
        return NullInput()


def is_allowed_key(name: str) -> bool:
    if not isinstance(name, str) or not name:
        return False
    if name in NAMED_KEYS:
        return True
    return len(name) == 1 and name.isprintable()


class InputSession:
    """Per-connection input state: coordinate mapping plus held key bookkeeping."""

    def __init__(
        self,
        controller: InputController,
        region_provider: Callable[[], Region],
        enabled: bool = True,
    ) -> None:
        self._controller = controller
        self._region_provider = region_provider
        self.enabled = enabled and getattr(controller, "available", False)
        self.held_keys: set[str] = set()
        self.held_buttons: set[str] = set()
        self.last_activity = time.monotonic()
        self.notified_disabled = False
        """Set once the client has been told that input is switched off."""

    # -- coordinate mapping ----------------------------------------------
    def to_screen(self, nx: float, ny: float) -> tuple[int, int]:
        """Map normalised (0..1) stream coordinates to absolute desktop pixels."""
        region = self._region_provider()
        nx = min(1.0, max(0.0, float(nx)))
        ny = min(1.0, max(0.0, float(ny)))
        x = region.left + int(round(nx * max(0, region.width - 1)))
        y = region.top + int(round(ny * max(0, region.height - 1)))
        return x, y

    # -- actions ----------------------------------------------------------
    def pointer(self, action: str, nx: float | None, ny: float | None,
                button: str = "left", dx: float = 0.0, dy: float = 0.0) -> None:
        if not self.enabled:
            return
        self.last_activity = time.monotonic()
        if action == "rel":
            region = self._region_provider()
            cur_x, cur_y = self._controller.position()
            self._controller.move_abs(
                cur_x + int(round(float(dx) * region.width)),
                cur_y + int(round(float(dy) * region.height)),
            )
            return
        if nx is not None and ny is not None:
            self._controller.move_abs(*self.to_screen(nx, ny))
        if action == "down":
            if button not in BUTTONS:
                return
            self._controller.button(button, True)
            self.held_buttons.add(button)
        elif action == "up":
            if button not in BUTTONS:
                return
            self._controller.button(button, False)
            self.held_buttons.discard(button)

    def scroll(self, dx: float, dy: float) -> None:
        if not self.enabled:
            return
        self.last_activity = time.monotonic()
        self._controller.scroll(_clamp_scroll(dx), _clamp_scroll(dy))

    def key(self, name: str, down: bool) -> bool:
        if not self.enabled or not is_allowed_key(name):
            return False
        self.last_activity = time.monotonic()
        self._controller.key(name, down)
        if down:
            self.held_keys.add(name)
        else:
            self.held_keys.discard(name)
        return True

    def combo(self, keys: list[str]) -> bool:
        """Press keys in order, release in reverse (Ctrl+P style)."""
        if not self.enabled:
            return False
        keys = [k for k in keys or [] if is_allowed_key(k)][:MAX_COMBO_KEYS]
        if not keys:
            return False
        self.last_activity = time.monotonic()
        pressed: list[str] = []
        try:
            for k in keys:
                self._controller.key(k, True)
                pressed.append(k)
        finally:
            for k in reversed(pressed):
                self._controller.key(k, False)
        return True

    def shortcut(self, name: str) -> bool:
        keys = UNITY_SHORTCUTS.get(name)
        if not keys:
            return False
        return self.combo(list(keys))

    def release_all(self) -> None:
        """Lift every key/button this session is holding. Safe to call twice."""
        for name in list(self.held_keys):
            try:
                self._controller.key(name, False)
            except Exception:  # keep releasing the rest
                log.debug("Konnte Taste %s nicht loslassen", name, exc_info=True)
        self.held_keys.clear()
        for button in list(self.held_buttons):
            try:
                self._controller.button(button, False)
            except Exception:
                log.debug("Konnte Maustaste %s nicht loslassen", button, exc_info=True)
        self.held_buttons.clear()

    def release_if_idle(self, timeout: float, now: float | None = None) -> bool:
        """Drop stuck keys when the client went quiet. Returns True if released."""
        if timeout <= 0 or not (self.held_keys or self.held_buttons):
            return False
        now = time.monotonic() if now is None else now
        if now - self.last_activity < timeout:
            return False
        log.info("Eingabe-Timeout: loese %d gehaltene Tasten", len(self.held_keys))
        self.release_all()
        return True


def _clamp_scroll(value: float) -> float:
    try:
        return max(-10.0, min(10.0, float(value)))
    except (TypeError, ValueError):
        return 0.0
