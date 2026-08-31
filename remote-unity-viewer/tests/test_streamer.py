import asyncio

import pytest

from host.capture import Region, SyntheticCapture
from host.config import CaptureConfig
from host.streamer import Streamer, StreamSettings, Subscriber


@pytest.fixture
def streamer():
    return Streamer(SyntheticCapture(640, 360), StreamSettings(fps=60, max_width=320))


def test_settings_from_config_clamps():
    settings = StreamSettings.from_config(CaptureConfig(fps=999, quality=1, max_width=99999))
    assert settings.fps == 60
    assert settings.quality == 10
    assert settings.max_width == 3840


def test_update_settings_clamps_and_keeps_others(streamer):
    updated = streamer.update_settings(fps=500, quality=None)
    assert updated.fps == 60
    assert updated.quality == streamer.settings.quality


def test_update_settings_ignores_garbage_region(streamer):
    streamer.update_settings(region=[1, 2, 3])
    assert streamer.settings.region is None


def test_update_settings_accepts_region(streamer):
    streamer.update_settings(region=[10, 20, 300, 200])
    assert streamer.settings.region == Region(10, 20, 300, 200)
    assert streamer.current_region() == Region(10, 20, 300, 200)


def test_switching_monitor_drops_the_region(streamer):
    streamer.update_settings(region=[10, 20, 300, 200])
    streamer.update_settings(monitor=1)
    assert streamer.settings.region is None


def test_monitors_are_labelled(streamer):
    monitors = streamer.monitors()
    assert monitors[0]["label"] == "Alle Monitore"
    assert monitors[0]["width"] == 640


def test_subscriber_credit_window(streamer):
    async def scenario():
        sub = Subscriber(streamer, credits=2)
        assert sub.take_credit() and sub.take_credit()
        assert sub.has_credit() is False          # window is full, capture pauses
        sub.ack()
        assert sub.has_credit() is True

        sub.offer(b"frame-1")
        sub.offer(b"frame-2")                     # newest frame wins
        assert sub.queue.qsize() == 1
        assert await sub.queue.get() == b"frame-2"
        assert sub.dropped == 1

    asyncio.run(scenario())


def test_subscribe_and_unsubscribe(streamer):
    async def scenario():
        sub = streamer.subscribe()
        assert streamer.subscriber_count == 1
        streamer.unsubscribe(sub)
        assert streamer.subscriber_count == 0
        streamer.unsubscribe(sub)                 # tolerated twice

    asyncio.run(scenario())


def test_capture_loop_emits_frames():
    async def scenario():
        streamer = Streamer(SyntheticCapture(320, 180), StreamSettings(fps=60, max_width=160))
        streamer.start(asyncio.get_running_loop())
        sub = streamer.subscribe()
        try:
            frame = await asyncio.wait_for(sub.queue.get(), timeout=5)
            assert frame.startswith(b"\xff\xd8")
            assert streamer.stats["frames"] >= 1
        finally:
            streamer.unsubscribe(sub)
            streamer.stop()

    asyncio.run(scenario())


def test_idle_skip_suppresses_identical_frames():
    class StillCapture(SyntheticCapture):
        def grab(self, region):
            frame = super().grab(region)
            frame.data = b"\x10" * (frame.width * frame.height * 4)
            return frame

    async def scenario():
        settings = StreamSettings(fps=60, max_width=160, idle_skip=True, keyframe_interval=30)
        streamer = Streamer(StillCapture(160, 90), settings)
        streamer.start(asyncio.get_running_loop())
        sub = streamer.subscribe()
        try:
            await asyncio.wait_for(sub.queue.get(), timeout=5)   # first frame always sent
            sub.ack()
            await asyncio.sleep(0.4)
            assert streamer.stats["skipped"] > 0
            assert streamer.stats["frames"] == 1
        finally:
            streamer.unsubscribe(sub)
            streamer.stop()

    asyncio.run(scenario())
