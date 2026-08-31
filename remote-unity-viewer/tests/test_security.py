import pytest

from host.security import MAX_FAILURES, TokenAuth, extract_token


class FakeRequest:
    def __init__(self, headers=None, params=None, host="1.2.3.4"):
        self.headers = headers or {}
        self.query_params = params or {}
        self.client = type("C", (), {"host": host})()


def test_requires_a_token():
    with pytest.raises(ValueError):
        TokenAuth("")


def test_accepts_matching_token():
    auth = TokenAuth("secret")
    assert auth.check("secret", "a") is True
    assert auth.check("wrong", "a") is False
    assert auth.check(None, "a") is False


def test_lockout_after_repeated_failures():
    auth = TokenAuth("secret")
    for _ in range(MAX_FAILURES):
        auth.check("bad", "attacker")
    assert auth.is_locked("attacker") is True
    # Even the right token is refused while locked out.
    assert auth.check("secret", "attacker") is False
    # A different client is unaffected.
    assert auth.check("secret", "friend") is True


def test_success_resets_failure_counter():
    auth = TokenAuth("secret")
    for _ in range(MAX_FAILURES - 1):
        auth.check("bad", "me")
    assert auth.check("secret", "me") is True
    for _ in range(MAX_FAILURES - 1):
        auth.check("bad", "me")
    assert auth.is_locked("me") is False


def test_extract_token_from_header_and_query():
    assert extract_token(FakeRequest(headers={"authorization": "Bearer xyz"})) == "xyz"
    assert extract_token(FakeRequest(headers={"x-ruv-token": "abc"})) == "abc"
    assert extract_token(FakeRequest(params={"t": "qqq"})) == "qqq"
    assert extract_token(FakeRequest(params={"token": "www"})) == "www"
    assert extract_token(FakeRequest()) is None
