import os
import secrets
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from app.auth import service
from app.auth.routes import require_role
from app.config import Settings
from app.main import create_app
from app.migrate import migrate

ROOT = "/api/auth"
REQUEST = ROOT + "/citizen/otp/request"
SIGNUP = ROOT + "/signup"
LOGIN = ROOT + "/citizen/otp/verify"


@pytest.fixture
def auth(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL")
    config = Settings(database_url=url, otp_provider="mock", otp_secret=secrets.token_hex(32),
                      auth_origin="https://testserver")
    migrate(config)
    app = create_app(config)
    inbox = {}
    monkeypatch.setattr(service, "local_delivery",
                        lambda key, phone, code: inbox.update({str(key): (phone, code)}))

    @app.get("/staff")
    def staff(user=Depends(require_role("REGISTRAR"))):
        return user

    with TestClient(app, base_url=config.auth_origin, headers={
        "Origin": config.auth_origin, "X-TitleLock-Request": "1"
    }) as client:
        client.inbox = inbox
        client.phone = f"{secrets.randbelow(10**10):010d}"
        yield client


def challenge(client, signup=True):
    data = {"phone": client.phone, "purpose": "signup" if signup else "login"}
    result = client.post(REQUEST, json=data)
    assert result.status_code == 202
    assert set(result.json()) == {"challenge_id"}
    key = result.json()["challenge_id"]
    return {"challenge_id": key, "code": client.inbox[key][1]}


def test_signup_login_logout(auth):
    payload = challenge(auth)
    assert auth.post(LOGIN, json=dict(payload, phone=auth.phone)).status_code == 401
    with ThreadPoolExecutor(2) as workers:
        results = workers.map(lambda _: auth.post(SIGNUP, json=payload).status_code, range(2))
        assert sorted(results) == [201, 401]
    assert auth.get(ROOT + "/me").status_code == 401
    data = challenge(auth, False)
    assert auth.post(SIGNUP, json=data).status_code == 401
    login = auth.post(LOGIN, json=dict(data, phone=auth.phone))
    assert login.json()["role"] == "CITIZEN"
    assert "HttpOnly" in login.headers["set-cookie"] and "Secure" in login.headers["set-cookie"]
    cookie = auth.cookies["tl_session"]
    assert auth.get(ROOT + "/me").json() == login.json()
    assert auth.get("/staff").status_code == 403
    assert auth.post(ROOT + "/logout").status_code == 204
    assert auth.get(ROOT + "/me", headers={"cookie": "tl_session=" + cookie}).status_code == 401


def test_limits_and_privacy(auth):
    body = {"phone": auth.phone, "purpose": "signup"}
    assert auth.post(REQUEST, json=body, headers={"origin": "https://other"}).status_code == 403
    result = auth.post(REQUEST, json=dict(body, aadhaar_number="private"))
    assert result.status_code == 422 and "private" not in result.text
    payload = challenge(auth)
    assert auth.post(REQUEST, json=body).status_code == 429
    wrong = dict(payload, code="123456" if payload["code"] != "123456" else "654321")
    for _ in range(5):
        assert auth.post(SIGNUP, json=wrong).status_code == 401
    assert auth.post(SIGNUP, json=payload).status_code == 401


def test_registrar(auth):
    badge = "REG-" + auth.phone
    with auth.app.state.pool.connection() as conn:
        conn.execute("""INSERT INTO accounts (phone, username, name, role, badge)
                        VALUES (%s,%s,'Staff','REGISTRAR',%s)""", (auth.phone, badge, badge))
    key = auth.post(REQUEST, json={"phone": auth.phone}).json()["challenge_id"]
    assert key not in auth.inbox
    path = ROOT + "/registrar/otp/"
    key = auth.post(path + "request", json={"badge": badge}).json()["challenge_id"]
    phone, code = auth.inbox[key]
    assert phone == auth.phone
    data = {"badge": badge, "challenge_id": key, "code": code}
    assert auth.post(path + "verify", json=data).status_code == 200
    assert auth.get("/staff").status_code == 200
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE accounts SET active = false WHERE badge = %s", (badge,))
    assert auth.get("/staff").status_code == 401


def test_expiry_and_resend(auth):
    first = challenge(auth)
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE otp_challenges SET created_at = now() - interval '61 seconds' WHERE id = %s",
                     (first["challenge_id"],))
    second = challenge(auth)
    assert auth.post(SIGNUP, json=first).status_code == 401
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE otp_challenges SET created_at = now() - interval '6 minutes' WHERE id = %s",
                     (second["challenge_id"],))
    assert auth.post(SIGNUP, json=second).status_code == 401


def test_delivery_error_and_session_timeout(auth, monkeypatch):
    def unavailable(*args):
        raise OSError("private")

    with monkeypatch.context() as patch:
        patch.setattr(service, "local_delivery", unavailable)
        failed = auth.post(REQUEST, json={"phone": auth.phone, "purpose": "signup"})
        assert failed.status_code == 503 and "private" not in failed.text
    assert auth.post(SIGNUP, json=challenge(auth)).status_code == 201
    data = challenge(auth, False)
    changed = ("1" if auth.phone[0] != "1" else "2") + auth.phone[1:]
    assert auth.post(LOGIN, json=dict(data, phone=changed)).status_code == 401
    assert auth.post(LOGIN, json=dict(data, phone=auth.phone)).status_code == 200
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE sessions SET last_seen = now() - interval '31 minutes' WHERE digest = %s",
                     (service.token_digest(auth.cookies["tl_session"]),))
    assert auth.get(ROOT + "/me").status_code == 401
