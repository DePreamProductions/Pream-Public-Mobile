import pytest

from host.capture import Region
from host.inputs import (
    UNITY_SHORTCUTS,
    InputSession,
    NullInput,
    create_controller,
    is_allowed_key,
)


@pytest.fixture
def session():
    controller = NullInput()
    controller.available = True
    return InputSession(controller, lambda: Region(100, 50, 1920, 1080))


def test_normalised_coordinates_map_onto_the_region(session):
    assert session.to_screen(0, 0) == (100, 50)
    assert session.to_screen(1, 1) == (100 + 1919, 50 + 1079)
    assert session.to_screen(0.5, 0.5) == (1060, 590)


def test_coordinates_outside_the_frame_are_clamped(session):
    assert session.to_screen(-5, 9) == (100, 50 + 1079)


def test_held_keys_are_tracked_and_released(session):
    session.key("w", True)
    session.key("shift", True)
    session.pointer("down", 0.5, 0.5, "left")
    assert session.held_keys == {"w", "shift"}
    assert session.held_buttons == {"left"}

    session.release_all()
    assert not session.held_keys and not session.held_buttons
    assert ("key", ("w", False)) in session._controller.events
    assert ("button", ("left", False)) in session._controller.events


def test_release_all_is_idempotent(session):
    session.key("w", True)
    session.release_all()
    before = len(session._controller.events)
    session.release_all()
    assert len(session._controller.events) == before


def test_idle_release_only_fires_after_the_timeout(session):
    session.key("w", True)
    assert session.release_if_idle(5.0) is False
    session.last_activity -= 10
    assert session.release_if_idle(5.0) is True
    assert not session.held_keys


def test_idle_release_does_nothing_without_held_keys(session):
    assert session.release_if_idle(1.0) is False


def test_key_whitelist():
    assert is_allowed_key("w") and is_allowed_key("f5") and is_allowed_key("space")
    assert not is_allowed_key("rm -rf")
    assert not is_allowed_key("")
    assert not is_allowed_key(None)


def test_disallowed_key_is_rejected(session):
    assert session.key("do_something_weird", True) is False
    assert not session.held_keys


def test_combo_presses_then_releases_in_reverse(session):
    assert session.combo(["ctrl", "p"]) is True
    assert session._controller.events == [
        ("key", ("ctrl", True)),
        ("key", ("p", True)),
        ("key", ("p", False)),
        ("key", ("ctrl", False)),
    ]
    assert not session.held_keys       # a combo leaves nothing held


def test_combo_rejects_empty_and_filters_bad_keys(session):
    assert session.combo([]) is False
    assert session.combo(["not-a-key"]) is False


def test_unity_shortcuts(session):
    assert session.shortcut("play") is True
    assert session.shortcut("nope") is False
    assert set(UNITY_SHORTCUTS) >= {"play", "pause", "step", "save"}


def test_relative_pointer_moves_by_region_fraction(session):
    session._controller.move_abs(500, 500)
    session.pointer("rel", None, None, dx=0.1, dy=-0.1)
    assert session._controller.position() == (500 + 192, 500 - 108)


def test_scroll_is_clamped(session):
    session.scroll(0, 9999)
    assert session._controller.events[-1] == ("scroll", (0.0, 10.0))


def test_disabled_session_does_nothing():
    controller = NullInput()
    controller.available = True
    session = InputSession(controller, lambda: Region(0, 0, 100, 100), enabled=False)
    session.key("w", True)
    session.pointer("down", 0.5, 0.5)
    assert controller.events == []


def test_create_controller_disabled_returns_null():
    controller = create_controller(enabled=False)
    assert controller.available is False
