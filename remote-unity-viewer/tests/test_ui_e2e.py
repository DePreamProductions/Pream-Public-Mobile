"""End-to-end check with a real browser: touch on the phone -> mouse on the PC.

Skipped unless Playwright and a Chromium build are available. Point
RUV_CHROMIUM at a chrome binary if Playwright cannot find its own.
"""

from __future__ import annotations

import os
import socket
import threading
import time

import pytest

from host.capture import SyntheticCapture
from host.config import Config
from host.inputs import NullInput
from host.server import create_app

sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright

TOKEN = "e2e-token"


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@pytest.fixture
def live_server(tmp_path):
    import uvicorn

    config = Config(token=TOKEN)
    config.path = tmp_path / "config.json"
    config.capture.fps = 30
    config.capture.max_width = 640
    config.capture.idle_skip = False
    controller = NullInput()
    controller.available = True

    port = free_port()
    app = create_app(config, backend=SyntheticCapture(1280, 720), controller=controller)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="error"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    deadline = time.monotonic() + 15
    while not server.started and time.monotonic() < deadline:
        time.sleep(0.05)
    if not server.started:
        pytest.skip("uvicorn kam nicht hoch")

    yield {"url": f"http://127.0.0.1:{port}", "controller": controller}

    server.should_exit = True
    thread.join(timeout=5)


@pytest.fixture
def page(live_server):
    with sync_playwright() as pw:
        launch: dict = {"args": ["--no-sandbox"]}
        override = os.environ.get("RUV_CHROMIUM")
        if override:
            launch["executable_path"] = override
        try:
            browser = pw.chromium.launch(**launch)
        except Exception as exc:                       # no browser binary here
            pytest.skip(f"Chromium nicht verfuegbar: {exc}")
        context = browser.new_context(
            viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True
        )
        page = context.new_page()
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.goto(f"{live_server['url']}/?t={TOKEN}", wait_until="networkidle")
        page.wait_for_function("() => document.getElementById('screen').width > 0", timeout=15000)
        yield page, live_server["controller"], errors
        browser.close()


def wait_for(predicate, timeout=5.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.05)
    return False


def test_client_connects_and_paints_frames(page):
    view, _, errors = page
    assert view.inner_text("#status-text") == "verbunden"
    painted = view.evaluate(
        "() => { const c = document.getElementById('screen');"
        " const d = c.getContext('2d').getImageData(c.width>>1, c.height>>1, 1, 1).data;"
        " return d[0] + d[1] + d[2]; }"
    )
    assert painted > 0, "Canvas ist leer geblieben"
    assert errors == []


def test_token_is_removed_from_the_address_bar(page):
    view, _, _ = page
    assert "t=" not in view.url


def test_tap_on_the_stream_becomes_a_click(page):
    view, controller, _ = page
    box = view.locator("#screen").bounding_box()
    view.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)

    assert wait_for(lambda: ("button", ("left", True)) in controller.events)
    assert wait_for(lambda: ("button", ("left", False)) in controller.events)
    moves = [event for event in controller.events if event[0] == "move"]
    assert moves, "Kein Mausbewegungs-Event angekommen"
    x, y = moves[-1][1]
    assert abs(x - 640) <= 12 and abs(y - 360) <= 12   # centre of the 1280x720 desktop


def test_gamepad_stick_sends_wasd(page):
    view, controller, _ = page
    view.click("#btn-pad")
    stick = view.locator(".stick-base").bounding_box()
    centre_x = stick["x"] + stick["width"] / 2
    centre_y = stick["y"] + stick["height"] / 2

    view.touchscreen.tap(centre_x, centre_y - stick["height"] / 2 + 6)   # push up = W
    assert wait_for(lambda: ("key", ("w", True)) in controller.events)
    assert wait_for(lambda: ("key", ("w", False)) in controller.events)


def test_unity_play_shortcut(page):
    view, controller, _ = page
    view.click("[data-shortcut=play]")
    assert wait_for(lambda: ("key", ("p", True)) in controller.events)
    assert ("key", ("ctrl", True)) in controller.events


def test_release_all_button(page):
    view, controller, _ = page
    view.click("#btn-pad")
    stick = view.locator(".stick-base").bounding_box()
    view.touchscreen.tap(stick["x"] + 6, stick["y"] + stick["height"] / 2)   # push left = A
    wait_for(lambda: ("key", ("a", True)) in controller.events)

    view.click("#btn-release")
    assert wait_for(lambda: ("key", ("a", False)) in controller.events)


def test_hidden_panels_do_not_swallow_touches(page):
    view, _, _ = page
    on_top = view.evaluate(
        "() => { const el = document.elementFromPoint(60, window.innerHeight/2);"
        " return el ? el.id || el.className : 'none'; }"
    )
    assert "panel" not in str(on_top), f"Panel liegt ueber der Buehne: {on_top}"
