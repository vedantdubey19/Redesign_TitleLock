import os
import secrets

import pytest
from fastapi.testclient import TestClient

from app.auth import sessions
from app.config import Settings
from app.demo_registry import seed
from app.main import create_app
from app.migrate import migrate


@pytest.fixture
def registry():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to an isolated PostgreSQL database")
    settings = Settings(database_url=url, otp_provider="mock", otp_secret=secrets.token_hex(32))
    migrate(settings)
    with TestClient(create_app(settings), headers={
        "Origin": settings.auth_origin, "X-TitleLock-Request": "1",
    }) as client:
        with client.app.state.pool.connection() as conn:
            if conn.execute("SELECT EXISTS (SELECT 1 FROM registry_parcels)").fetchone()[0]:
                pytest.fail("Use an empty test registry")
        seed(settings)
        try:
            headers = {}
            with client.app.state.pool.connection() as conn:
                for username in ("demo-citizen", "demo-registrar", "demo-buyer"):
                    account = conn.execute("SELECT id, role FROM accounts WHERE username=%s",
                                           (username,)).fetchone()
                    pair = sessions.start(conn, {"id": account[0], "role": account[1]})
                    headers[username] = {"Authorization": "Bearer " + pair["access_token"]}
            yield client, headers
        finally:
            with client.app.state.pool.connection() as conn:
                conn.execute("""TRUNCATE registry_sell_tokens, registry_transfers, registry_successions,
                             registry_parcels, registry_audit, registry_notifications""")
                conn.execute("DELETE FROM accounts WHERE username=ANY(%s)", (list(headers),))


def test_registry_visibility_and_settlement(registry):
    client, headers = registry
    owner = headers["demo-citizen"]
    staff = headers["demo-registrar"]
    buyer = headers["demo-buyer"]
    public = client.get("/api/properties").json()
    assert len(public) == 12
    assert all("owners" not in item and "history" not in item for item in public)
    assert client.get("/api/v2/transfers").status_code == 401
    assert client.get("/api/audit", headers=owner).status_code == 403
    assert client.get("/api/properties/UP-NOI-0007-HIGH-RISK", headers=owner).status_code == 403
    assert client.get("/api/v2/transfers/TR-2026-003", headers=owner).status_code == 404
    assert len(client.get("/api/v2/transfers", headers=staff).json()) == 9
    assert len(client.get("/api/v2/transfers", headers=owner).json()) == 5
    path = "/api/v2/transfers/TR-2026-001"
    assert client.post(path + "/submit", headers=staff, json={}).status_code == 409
    assert client.post(path + "/approve", headers=staff, json={}).json()["status"] == "READY_TO_COMMIT"
    assert client.post(path + "/submit", headers=owner, json={}).status_code == 403
    assert client.post(path + "/submit", headers=staff, json={}).json()["transfer"]["status"] == "COMMITTED"
    assert client.post(path + "/submit", headers=staff, json={}).status_code == 409
    parcel = "/api/properties/UP-NOI-0001-CLEAN"
    assert client.get(parcel, headers=owner).status_code == 403
    assert client.get(parcel, headers=buyer).json()["owners"][0]["name"] == "Amit Sharma"


def test_workflow_gates(registry):
    client, headers = registry
    staff = headers["demo-registrar"]
    buyer = headers["demo-buyer"]
    for number in ("002", "004", "005", "006", "008", "009"):
        response = client.post(f"/api/v2/transfers/TR-2026-{number}/approve",
                               headers=staff, json={"override_reason": "Review"})
        assert response.status_code == 409
    path = "/api/v2/transfers/TR-2026-003"
    assert client.post(path + "/approve", headers=staff, json={}).status_code == 409
    assert client.post(path + "/approve", headers=staff, json={"override_reason": "Reviewed"}).json()["status"] == "BUYER_ACCEPTANCE"
    assert client.post(path + "/submit", headers=staff, json={}).status_code == 409
    assert client.post(path + "/approve", headers=buyer, json={}).json()["status"] == "READY_TO_COMMIT"
    assert client.post(path + "/submit", headers=staff, json={}).status_code == 200
    case = "/api/succession/SUC-2026-001"
    assert client.post(case + "/activate", headers=staff, json={}).status_code == 409
    assert client.post(case + "/verify", headers=staff, json={"evidence_reference": "test"}).status_code == 200
    assert client.post(case + "/activate", headers=staff, json={}).status_code == 200
    assert client.get("/api/workspaces/registrar", headers=staff).json()["pending_successions"] == []


def test_registrar_creates_petition(registry):
    client, headers = registry
    staff = headers["demo-registrar"]
    route = "/api/workspaces/registrar/eligible-parcels"
    assert client.get(route, headers=headers["demo-citizen"]).status_code == 403
    available = {p["ulpin"] for p in client.get(route, headers=staff).json()}
    assert "UP-NOI-0001-CLEAN" not in available
    assert "UP-NOI-0009-DISPUTED" not in available
    parcel = "UP-NOI-0011-PARTITION"
    assert parcel in available
    payload = {"parcel_id": parcel, "buyer_aadhaar": "000000000002", "agreed_price_inr": 8500000}
    for invalid in ("123", "000000000003", "demo-buyer"):
        assert client.post("/api/v2/transfers", headers=staff,
                           json={**payload, "buyer_aadhaar": invalid}).status_code == 422
    assert client.post("/api/v2/transfers", headers=headers["demo-citizen"], json=payload).status_code == 403
    response = client.post("/api/v2/transfers", headers=staff, json=payload)
    assert response.status_code == 201
    created = response.json()
    assert created["buyer"] == "Amit Sharma"
    assert payload["buyer_aadhaar"] not in str(created)
    assert created["status"] == "PENDING_OWNER_CONSENT"
    assert created["agreed_price_inr"] == payload["agreed_price_inr"]
    assert created["authorization"]["required_owner_approvals"] == 2
    assert client.post("/api/v2/transfers", headers=staff, json=payload).status_code == 409
    assert parcel not in {p["ulpin"] for p in client.get(route, headers=staff).json()}
    assert client.get("/api/v2/transfers/" + created["transfer_id"], headers=staff).json() == created


def test_token_consent_and_replay(registry):
    client, headers = registry
    staff = headers["demo-registrar"]
    owner = headers["demo-citizen"]
    buyer = headers["demo-buyer"]
    assert client.post("/api/v2/transfers/TR-2026-001/reject", headers=staff, json={}).status_code == 200
    payload = {"ulpin": "UP-NOI-0001-CLEAN", "buyer_user_id": "demo-buyer"}
    first = client.post("/api/v2/tokens/sell/generate", headers=owner, json=payload).json()
    path = "/api/v2/transfers/" + first["transfer_request_id"]
    revoke = "/api/v2/tokens/sell/" + first["key_id"] + "/revoke"
    assert client.post(revoke, headers=buyer, json={}).status_code == 404
    assert client.post(revoke, headers=owner, json={}).status_code == 200
    assert client.post(path + "/approve", headers=staff, json={"sell_token": first["token_string"]}).status_code == 409
    payload["transfer_request_id"] = first["transfer_request_id"]
    second = client.post("/api/v2/tokens/sell/generate", headers=owner, json=payload).json()
    consent = {"sell_token": second["token_string"]}
    assert client.post(path + "/approve", headers=staff, json=consent).json()["status"] == "BUYER_ACCEPTANCE"
    assert client.post(path + "/approve", headers=staff, json=consent).status_code == 409
    assert client.post(path + "/approve", headers=buyer, json={}).json()["status"] == "READY_TO_COMMIT"
    assert client.post(path + "/submit", headers=staff, json={}).status_code == 200
    seed(client.app.state.config)
    assert client.get(path, headers=staff).json()["status"] == "COMMITTED"
