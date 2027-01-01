import os
import secrets
from concurrent.futures import ThreadPoolExecutor

import pytest
from pydantic import SecretStr
from fastapi import Depends
from fastapi.testclient import TestClient

from app.auth import providers, sessions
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
    monkeypatch.setattr(providers, "local_delivery",
                        lambda key, phone, code: inbox.update({str(key): (phone, code)}))

    @app.get("/api/staff")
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
    payload["full_name"] = "  Demo Citizen  "
    assert auth.post(SIGNUP, json=dict(payload, aadhaar_number="private")).status_code == 422
    with ThreadPoolExecutor(2) as workers:
        results = list(workers.map(lambda _: auth.post(SIGNUP, json=payload), range(2)))
    assert sorted(result.status_code for result in results) == [201, 401]
    signup = next(result for result in results if result.status_code == 201)
    assert "set-cookie" not in signup.headers
    assert signup.json()["user"]["name"] == "Demo Citizen"
    assert auth.get(ROOT + "/me", headers=bearer(signup.json()["access_token"])).status_code == 200
    assert auth.get(ROOT + "/me").status_code == 401
    data = challenge(auth, False)
    assert auth.post(SIGNUP, json=data).status_code == 401
    login = auth.post(LOGIN, json=dict(data, phone=auth.phone))
    tokens = login.json()
    assert tokens["user"]["role"] == "CITIZEN"
    access = bearer(tokens["access_token"])
    assert auth.get(ROOT + "/me", headers=access).json() == tokens["user"]
    assert auth.get("/api/staff", headers=access).status_code == 403
    assert auth.post(ROOT + "/logout", headers=access).status_code == 204
    assert auth.get(ROOT + "/me", headers=access).status_code == 401
    assert auth.post(ROOT + "/refresh", headers=bearer(tokens["refresh_token"])).status_code == 401


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_refresh_rotation_and_access_expiry(auth):
    initial = auth.post(SIGNUP, json=challenge(auth)).json()
    access = bearer(initial["access_token"])
    refresh = bearer(initial["refresh_token"])
    assert auth.get("/api/staff").status_code == 401
    assert auth.get(ROOT + "/me", headers=refresh).status_code == 401
    assert auth.post(ROOT + "/refresh", headers=access).status_code == 401
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE sessions SET access_expires_at = now() WHERE digest = %s",
                     (sessions.digest(initial["access_token"]),))
    assert auth.get(ROOT + "/me", headers=access).status_code == 401
    with ThreadPoolExecutor(2) as workers:
        results = list(workers.map(lambda _: auth.post(ROOT + "/refresh", headers=refresh), range(2)))
    assert sorted(result.status_code for result in results) == [200, 401]
    rotated = next(result.json() for result in results if result.status_code == 200)
    assert auth.get(ROOT + "/me", headers=bearer(rotated["access_token"])).status_code == 200
    assert auth.post(ROOT + "/refresh", headers=refresh).status_code == 401
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE sessions SET created_at = now() - interval '8 hours' WHERE digest = %s",
                     (sessions.digest(rotated["access_token"]),))
    assert auth.post(ROOT + "/refresh", headers=bearer(rotated["refresh_token"])).status_code == 401


def test_limits_and_privacy(auth):
    body = {"phone": auth.phone, "purpose": "signup"}
    assert auth.post(REQUEST, json=body, headers={"origin": "https://other"}).status_code == 403
    result = auth.post(REQUEST, json=dict(body, aadhaar_number="private"))
    assert result.status_code == 422 and "private" not in result.text
    payload = challenge(auth)
    limited = auth.post(REQUEST, json=body)
    assert limited.status_code == 429
    assert 1 <= int(limited.headers["Retry-After"]) <= 60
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
    login = auth.post(path + "verify", json=data)
    assert login.status_code == 200
    access = bearer(login.json()["access_token"])
    assert auth.get("/api/staff", headers=access).status_code == 200
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE accounts SET active = false WHERE badge = %s", (badge,))
    assert auth.get("/api/staff", headers=access).status_code == 401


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
        patch.setattr(providers, "local_delivery", unavailable)
        failed = auth.post(REQUEST, json={"phone": auth.phone, "purpose": "signup"})
        assert failed.status_code == 503 and "private" not in failed.text
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE otp_challenges SET created_at = now() - interval '61 seconds' WHERE identifier = %s",
                     (auth.phone,))
    assert auth.post(SIGNUP, json=challenge(auth)).status_code == 201
    data = challenge(auth, False)
    changed = ("1" if auth.phone[0] != "1" else "2") + auth.phone[1:]
    assert auth.post(LOGIN, json=dict(data, phone=changed)).status_code == 401
    login = auth.post(LOGIN, json=dict(data, phone=auth.phone))
    assert login.status_code == 200
    tokens = login.json()
    with auth.app.state.pool.connection() as conn:
        conn.execute("UPDATE sessions SET last_seen = now() - interval '31 minutes' WHERE digest = %s",
                     (sessions.digest(tokens["access_token"]),))
    assert auth.get(ROOT + "/me", headers=bearer(tokens["access_token"])).status_code == 401
    assert auth.post(ROOT + "/refresh", headers=bearer(tokens["refresh_token"])).status_code == 401

@pytest.mark.parametrize(("reference", "timeout"), [(812, "60"), ("verify-812", None)])
def test_verify_now_provider(auth, monkeypatch, reference, timeout):
    calls = []
    config = auth.app.state.config
    config.otp_provider = "verify_now"
    config.verify_now_auth_token = SecretStr("test-token")

    def request(self, method, endpoint, params):
        calls.append((method, endpoint, params))
        if method == "POST":
            return {"responseCode": 200, "data": {"verificationId": reference, "timeout": timeout}}
        if params["code"] != "012345":
            return {"responseCode": 702}
        return {"responseCode": 200, "data": {
            "verificationId": reference, "verificationStatus": "VERIFICATION_COMPLETED"
        }}

    monkeypatch.setattr(providers.VerifyNow, "request", request)
    sent = auth.post(REQUEST, json={"phone": auth.phone, "purpose": "signup"})
    data = {"challenge_id": sent.json()["challenge_id"], "code": "012345"}
    assert calls == [("POST", "/verification/v3/send", {
        "countryCode": "91", "flowType": "SMS", "mobileNumber": auth.phone, "otpLength": 6
    })]
    assert auth.post(LOGIN, json=dict(data, phone=auth.phone)).status_code == 401
    assert len(calls) == 1
    assert auth.post(SIGNUP, json=dict(data, code="654321")).status_code == 401
    assert auth.post(SIGNUP, json=data).status_code == 201
    assert calls[-1] == ("GET", "/verification/v3/validateOtp", {
        "verificationId": str(reference), "code": "012345"
    })
    assert auth.post(SIGNUP, json=data).status_code == 401
    assert len(calls) == 3
    assert not auth.inbox
