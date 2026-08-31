import time

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from host.server import create_app

TOKEN = "test-token-123"


@pytest.fixture
def app(config, backend, controller):
    return create_app(config, backend=backend, controller=controller)


@pytest.fixture
def client(app):
    with TestClient(app) as test_client:
        yield test_client


def auth():
    return {"Authorization": f"Bearer {TOKEN}"}


def recv_frame(ws, attempts=40):
    """Skip control messages until a binary frame shows up."""
    for _ in range(attempts):
        message = ws.receive()
        if message.get("bytes"):
            return message["bytes"]
    raise AssertionError("Kein Frame empfangen")


def wait_for(predicate, timeout=3.0):
    """Server cleanup runs after the socket closes; give it a moment."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.02)
    return False


def roundtrip(ws):
    """Send a ping and drain until the pong: everything sent before it is done."""
    ws.send_json({"t": "ping", "ts": 1})
    for _ in range(40):
        message = ws.receive()
        if message.get("text") and '"pong"' in message["text"]:
            return
    raise AssertionError("Kein Pong empfangen")


# ------------------------------------------------------------------ static
def test_index_is_served_without_a_token(client):
    response = client.get("/")
    assert response.status_code == 200
    assert "Remote Unity Viewer" in response.text


def test_client_assets_are_served(client):
    assert client.get("/app.js").status_code == 200
    assert client.get("/style.css").status_code == 200
    assert client.get("/manifest.webmanifest").status_code == 200


# -------------------------------------------------------------------- auth
def test_api_requires_a_token(client):
    assert client.get("/api/status").status_code == 401
    assert client.get("/api/projects").status_code == 401


def test_api_rejects_a_wrong_token(client):
    assert client.get("/api/status", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_api_accepts_query_token(client):
    assert client.get(f"/api/status?t={TOKEN}").status_code == 200


def test_brute_force_lockout(client):
    for _ in range(12):
        client.get("/api/status", headers={"Authorization": "Bearer nope"})
    assert client.get("/api/status", headers=auth()).status_code == 429


# ------------------------------------------------------------------ status
def test_status_reports_the_pipeline(client):
    body = client.get("/api/status", headers=auth()).json()
    assert body["capture"]["backend"] == "synthetic"
    assert body["input"]["enabled"] is True
    assert "play" in body["input"]["shortcuts"]
    assert body["capture"]["settings"]["max_width"] == 320


def test_monitors_endpoint(client):
    body = client.get("/api/monitors", headers=auth()).json()
    assert body["monitors"][0]["label"] == "Alle Monitore"
    assert body["active"]["width"] == 640


def test_projects_endpoint(client):
    body = client.get("/api/projects", headers=auth()).json()
    assert isinstance(body["projects"], list)
    assert body["launch_enabled"] is True


def test_launch_unknown_project_is_refused(client):
    response = client.post("/api/projects/launch", headers=auth(), json={"path": "/etc"})
    assert response.status_code == 400
    assert "Unbekanntes Projekt" in response.json()["detail"]


# ---------------------------------------------------------------- settings
def test_settings_are_clamped_and_persisted(client, config):
    body = client.post("/api/capture/settings", headers=auth(),
                       json={"fps": 999, "quality": 40}).json()
    assert body["settings"]["fps"] == 60
    assert body["settings"]["quality"] == 40
    assert config.capture.quality == 40
    assert config.path.is_file()          # written back to disk


def test_region_can_be_set_and_cleared(client):
    body = client.post("/api/capture/settings", headers=auth(),
                       json={"region": [10, 10, 200, 100]}).json()
    assert body["region"] == {"left": 10, "top": 10, "width": 200, "height": 100}

    body = client.post("/api/capture/settings", headers=auth(), json={"region": None}).json()
    assert body["region"]["width"] == 640


def test_release_all_endpoint(client, controller):
    assert client.post("/api/input/release_all", headers=auth()).json() == {"released": True}
    assert any(event[0] == "key" for event in controller.events)


# --------------------------------------------------------------- websocket
def test_websocket_rejects_a_bad_token(client):
    with pytest.raises(WebSocketDisconnect) as exc:
        with client.websocket_connect("/ws?t=wrong") as ws:
            ws.receive()
    assert exc.value.code == 4401


def test_websocket_streams_frames(client):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        hello = ws.receive_json()
        assert hello["t"] == "hello"
        assert hello["input_enabled"] is True
        assert hello["region"]["width"] == 640

        frame = recv_frame(ws)
        assert frame.startswith(b"\xff\xd8")     # JPEG
        ws.send_json({"t": "ack"})
        assert recv_frame(ws).startswith(b"\xff\xd8")


def test_websocket_pointer_input_reaches_the_desktop(client, controller):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        ws.receive_json()
        ws.send_json({"t": "pointer", "a": "down", "x": 0.5, "y": 0.5, "btn": "left"})
        ws.send_json({"t": "pointer", "a": "up", "x": 0.5, "y": 0.5, "btn": "left"})
        roundtrip(ws)

    assert ("move", (320, 180)) in controller.events   # centre of the 640x360 frame
    assert ("button", ("left", True)) in controller.events
    assert ("button", ("left", False)) in controller.events


def test_websocket_keys_and_shortcuts(client, controller):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        ws.receive_json()
        ws.send_json({"t": "key", "a": "down", "k": "w"})
        ws.send_json({"t": "shortcut", "name": "play"})
        roundtrip(ws)

    assert ("key", ("w", True)) in controller.events
    assert ("key", ("p", True)) in controller.events


def test_disconnect_releases_held_keys(client, controller):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        ws.receive_json()
        ws.send_json({"t": "key", "a": "down", "k": "w"})
        roundtrip(ws)
    # Leaving the context closes the socket; the session must lift the key.
    assert wait_for(lambda: ("key", ("w", False)) in controller.events)


def test_websocket_rejects_unknown_keys(client):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        ws.receive_json()
        ws.send_json({"t": "key", "a": "down", "k": "launch_missiles"})
        for _ in range(40):
            message = ws.receive()
            if message.get("text") and "nicht erlaubt" in message["text"]:
                return
        raise AssertionError("Keine Fehlermeldung erhalten")


def test_websocket_settings_change(client):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        ws.receive_json()
        ws.send_json({"t": "settings", "quality": 30})
        for _ in range(40):
            message = ws.receive()
            if message.get("text") and '"settings"' in message["text"]:
                import json
                assert json.loads(message["text"])["settings"]["quality"] == 30
                return
        raise AssertionError("Keine Settings-Antwort")


def test_websocket_reports_invalid_json(client):
    with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
        ws.receive_json()
        ws.send_text("<nope>")
        for _ in range(40):
            message = ws.receive()
            if message.get("text") and "Ungueltiges JSON" in message["text"]:
                return
        raise AssertionError("Kein Fehler gemeldet")


def test_disabled_input_reports_once(config, backend, controller):
    config.input.enabled = False
    with TestClient(create_app(config, backend=backend, controller=controller)) as client:
        with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
            assert ws.receive_json()["input_enabled"] is False
            ws.send_json({"t": "key", "a": "down", "k": "w"})
            ws.send_json({"t": "key", "a": "down", "k": "a"})
            roundtrip(ws)
    assert controller.events == []


def test_disabled_input_message_is_accurate(config, backend, controller):
    config.input.enabled = False
    with TestClient(create_app(config, backend=backend, controller=controller)) as client:
        with client.websocket_connect(f"/ws?t={TOKEN}") as ws:
            ws.receive_json()
            ws.send_json({"t": "shortcut", "name": "play"})
            for _ in range(40):
                message = ws.receive()
                if message.get("text") and '"error"' in message["text"]:
                    assert "deaktiviert" in message["text"]
                    return
            raise AssertionError("Keine Fehlermeldung erhalten")
