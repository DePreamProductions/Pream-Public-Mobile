import pytest

from host.capture import SyntheticCapture
from host.config import Config
from host.inputs import NullInput


@pytest.fixture
def config(tmp_path):
    cfg = Config(token="test-token-123", port=0)
    cfg.path = tmp_path / "config.json"
    cfg.capture.fps = 60
    cfg.capture.max_width = 320
    cfg.capture.idle_skip = False
    cfg.input.enabled = True
    return cfg


@pytest.fixture
def backend():
    return SyntheticCapture(640, 360)


@pytest.fixture
def controller():
    ctrl = NullInput()
    ctrl.available = True   # pretend a real backend is present
    return ctrl
