import json

from host.config import Config, clamp, generate_token


def test_roundtrip_keeps_values(tmp_path):
    cfg = Config(token="abc", port=9999)
    cfg.path = tmp_path / "config.json"
    cfg.capture.fps = 24
    cfg.projects.roots = ["/tmp/projects"]
    cfg.save()

    loaded = Config.load(cfg.path)
    assert loaded.token == "abc"
    assert loaded.port == 9999
    assert loaded.capture.fps == 24
    assert loaded.projects.roots == ["/tmp/projects"]


def test_load_creates_file_with_token(tmp_path):
    target = tmp_path / "nested" / "config.json"
    cfg = Config.load(target)
    assert target.is_file()
    assert len(cfg.token) >= 20
    assert json.loads(target.read_text())["token"] == cfg.token


def test_path_is_not_serialised(tmp_path):
    cfg = Config(token="t")
    cfg.path = tmp_path / "c.json"
    assert "path" not in cfg.to_dict()


def test_unknown_keys_are_ignored():
    cfg = Config.from_dict({"port": 1234, "nope": 1, "capture": {"fps": 5, "legacy": True}})
    assert cfg.port == 1234
    assert cfg.capture.fps == 5


def test_env_overrides():
    cfg = Config(token="t")
    cfg.apply_env_overrides({"RUV_PORT": "4242", "RUV_HOST": "127.0.0.1", "RUV_NO_INPUT": "1"})
    assert cfg.port == 4242
    assert cfg.host == "127.0.0.1"
    assert cfg.input.enabled is False


def test_env_override_ignores_garbage_port():
    cfg = Config(token="t", port=8765)
    cfg.apply_env_overrides({"RUV_PORT": "not-a-port"})
    assert cfg.port == 8765


def test_clamp():
    assert clamp(500, 1, 60, 15) == 60
    assert clamp(-3, 1, 60, 15) == 1
    assert clamp("abc", 1, 60, 15) == 15


def test_tokens_are_unique():
    assert generate_token() != generate_token()


def test_build_url_variants():
    from host.config import Config
    from host.main import build_url

    cfg = Config(token="TOK", port=8765)
    assert build_url("192.168.178.20", cfg) == "http://192.168.178.20:8765/?t=TOK"
    assert build_url("pc:9000", cfg) == "http://pc:9000/?t=TOK"
    assert build_url("http://fritz.box:8765", cfg) == "http://fritz.box:8765/?t=TOK"
    assert build_url("https://x.example/pfad", cfg) == "https://x.example/pfad?t=TOK"
    assert build_url("http://h/?a=1", cfg) == "http://h/?a=1&t=TOK"
