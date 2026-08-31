from host.capture import (
    Region,
    SyntheticCapture,
    create_backend,
    encode_jpeg,
    frame_signature,
)


def test_region_from_list():
    assert Region.from_list([1, 2, 3, 4]) == Region(1, 2, 3, 4)
    assert Region.from_list([1, 2, 0, 4]) is None      # zero width
    assert Region.from_list([1, 2, 3]) is None
    assert Region.from_list(None) is None
    assert Region.from_list(["a", 2, 3, 4]) is None


def test_synthetic_backend_produces_bgra():
    backend = SyntheticCapture(320, 180)
    frame = backend.grab(Region(0, 0, 320, 180))
    assert frame.width == 320 and frame.height == 180
    assert len(frame.data) == 320 * 180 * 4


def test_encode_downscales_and_keeps_aspect():
    backend = SyntheticCapture(1920, 1080)
    frame = backend.grab(None)
    jpeg, width, height = encode_jpeg(frame, max_width=640, quality=60)
    assert (width, height) == (640, 360)
    assert jpeg.startswith(b"\xff\xd8")            # JPEG SOI marker


def test_encode_leaves_small_frames_alone():
    backend = SyntheticCapture(320, 180)
    jpeg, width, height = encode_jpeg(backend.grab(None), max_width=1280, quality=60)
    assert (width, height) == (320, 180)
    assert jpeg


def test_lower_quality_is_smaller():
    frame = SyntheticCapture(640, 360).grab(None)
    big, _, _ = encode_jpeg(frame, max_width=640, quality=90)
    small, _, _ = encode_jpeg(frame, max_width=640, quality=20)
    assert len(small) < len(big)


def test_signature_detects_change():
    backend = SyntheticCapture(200, 120)
    frame = backend.grab(None)
    assert frame_signature(frame) == frame_signature(frame)

    changed = backend.grab(None)
    changed.data = bytes(200 * 120 * 4)            # a very different picture
    assert frame_signature(frame) != frame_signature(changed)


def test_create_backend_falls_back_without_display():
    backend = create_backend()
    assert backend.name in {"mss", "synthetic"}
    assert backend.monitors()
