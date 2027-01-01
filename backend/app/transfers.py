from datetime import datetime, timezone
from secrets import token_urlsafe
from uuid import UUID, uuid4

from fastapi import Depends, HTTPException, Request
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from .auth.routes import current_user
from .auth.sessions import digest
from .registry import audit, connection, notify, property_record, registrar, replace_ownership, router

CLOSED = {"COMPLETED", "COMMITTED", "EXPIRED", "REJECTED", "SETTLED"}
RESTRICTED = {"FROZEN", "DISPUTED", "SUCCESSION_PENDING", "CREDENTIAL_RECOVERY", "BOUNDARY_REVIEW"}


def participants(transfer):
    return [*transfer["seller_user_ids"], transfer["buyer_user_id"]]


def visible(transfer, user):
    return user["role"] == "REGISTRAR" or str(user["id"]) in participants(transfer)


def load_transfer(conn, transfer_id, user, lock=False):
    sql = "SELECT record FROM registry_transfers WHERE id=%s"
    row = conn.execute(sql + (" FOR UPDATE" if lock else ""), (transfer_id,)).fetchone()
    if not row or not visible(row[0], user):
        raise HTTPException(404, "Transfer not found")
    return row[0]


@router.get("/v2/transfers")
def transfers(statuses: str = "", user=Depends(current_user), conn=Depends(connection)):
    wanted = set(statuses.split(",")) if statuses else None
    rows = conn.execute("SELECT record FROM registry_transfers ORDER BY id")
    return [t for t, in rows if visible(t, user) and (not wanted or t["status"] in wanted)]


@router.get("/v2/transfers/{transfer_id}")
def transfer_detail(transfer_id: str, user=Depends(current_user), conn=Depends(connection)):
    return load_transfer(conn, transfer_id, user)


class Petition(BaseModel):
    parcel_id: str
    buyer: str | None = None
    buyer_aadhaar: str | None = Field(default=None, pattern=r"^[0-9]{12}$")
    agreed_price_inr: int = Field(default=0, ge=0, le=999_999_999_999)
    document_hash: str = ""
    assessment_hash: str = ""


def restricted(parcel):
    return parcel["title_status"] in RESTRICTED or any(
        owner["status"] != "ACTIVE" or owner.get("credential_status") != "ACTIVE"
        for owner in parcel["owners"]
    )


def check_parcel(parcel):
    if restricted(parcel):
        raise HTTPException(409, "The parcel is restricted")


@router.get("/workspaces/registrar/eligible-parcels")
def eligible_parcels(user=Depends(registrar), conn=Depends(connection)):
    rows = conn.execute("""
        SELECT p.record FROM registry_parcels p
        WHERE NOT EXISTS (
            SELECT 1 FROM registry_transfers t
            WHERE t.ulpin=p.ulpin AND NOT (t.record->>'status'=ANY(%s))
        )
        ORDER BY p.record->>'locality', p.ulpin
    """, (list(CLOSED),))
    return [parcel for parcel, in rows if not restricted(parcel)]


def new_transfer(conn, user, body):
    parcel = property_record(conn, body.parcel_id, lock=True)
    check_parcel(parcel)
    sellers = [owner["user_id"] for owner in parcel["owners"]]
    if user["role"] != "REGISTRAR" and str(user["id"]) not in sellers:
        raise HTTPException(403, "Only an owner or registrar can initiate a transfer")
    buyer = conn.execute("""
        SELECT id, name FROM accounts WHERE active AND role IN ('CITIZEN','BUYER','OWNER')
        AND (username=%s OR id::text=%s)
    """, (body.buyer, body.buyer)).fetchone()
    if not buyer or str(buyer[0]) in sellers:
        raise HTTPException(422, "Enter a registered buyer distinct from the owners")
    if conn.execute("""
        SELECT 1 FROM registry_transfers WHERE ulpin=%s AND NOT (record->>'status'=ANY(%s))
    """, (body.parcel_id, list(CLOSED))).fetchone():
        raise HTTPException(409, "An open petition already exists for this parcel")
    transfer_id = f"TR-{uuid4().hex[:12].upper()}"
    transfer = {
        "request_id": transfer_id, "transfer_id": transfer_id, "ulpin": body.parcel_id,
        "type": "NORMAL_SALE", "seller_user_ids": sellers,
        "sellers": [owner["name"] for owner in parcel["owners"]],
        "buyer_user_id": str(buyer[0]), "buyer": buyer[1], "status": "PENDING_OWNER_CONSENT",
        "claimed_area_sqm": parcel["area_sqm"], "agreed_price_inr": body.agreed_price_inr,
        "transaction_date": datetime.now(timezone.utc).date().isoformat(),
        "risk_score": 0, "risk": {"flags": []}, "document_hash": body.document_hash,
        "assessment_hash": body.assessment_hash,
        "authorization": {
            "required_owner_approvals": len(sellers),
            "owner_approvals": [{"user_id": seller, "status": "PENDING"} for seller in sellers],
            "registrar_status": "PENDING", "buyer_status": "PENDING",
        },
    }
    conn.execute("INSERT INTO registry_transfers VALUES (%s,%s,%s)",
                 (transfer_id, body.parcel_id, Jsonb(transfer)))
    audit(conn, user, "INITIATED_TRANSFER", body.parcel_id, transfer_id)
    for seller in sellers:
        notify(conn, seller, "OWNER_CONSENT_REQUIRED", transfer)
    return transfer


@router.post("/v2/transfers", status_code=201)
def create_transfer(body: Petition, request: Request, user=Depends(current_user), conn=Depends(connection)):
    if (body.buyer is None) == (body.buyer_aadhaar is None):
        raise HTTPException(422, "Provide one buyer identifier")
    if body.buyer_aadhaar is not None:
        if user["role"] != "REGISTRAR":
            raise HTTPException(403, "Registrar access required")
        if request.app.state.config.otp_provider != "mock":
            raise HTTPException(503, "Aadhaar lookup is unavailable")
        # Synthetic demo identifier only. Never persist a submitted Aadhaar number.
        if body.buyer_aadhaar != "000000000002":
            raise HTTPException(422, "No matching demo buyer")
        account = conn.execute("""
            SELECT id FROM accounts WHERE username='demo-buyer' AND phone='9000000002' AND active
        """).fetchone()
        if not account:
            raise HTTPException(422, "No matching demo buyer")
        body.buyer = str(account[0])
    return new_transfer(conn, user, body)


def open_transfer(conn, transfer_id, user):
    transfer = load_transfer(conn, transfer_id, user, lock=True)
    if transfer["status"] in CLOSED:
        raise HTTPException(409, "This petition is closed")
    parcel = property_record(conn, transfer["ulpin"], lock=True)
    check_parcel(parcel)
    if set(transfer["seller_user_ids"]) != {owner["user_id"] for owner in parcel["owners"]}:
        raise HTTPException(409, "The recorded owners have changed")
    return transfer, parcel


def save(conn, user, transfer, action, detail=None):
    conn.execute("UPDATE registry_transfers SET record=%s WHERE id=%s",
                 (Jsonb(transfer), transfer["request_id"]))
    for recipient in participants(transfer):
        if recipient:
            notify(conn, recipient, action, transfer)
    return audit(conn, user, action, transfer["ulpin"], transfer["request_id"], detail)


class Approval(BaseModel):
    override_reason: str | None = Field(default=None, max_length=2000)
    sell_token: str | None = Field(default=None, max_length=200)


def token_owner(conn, transfer_id, token, consume=False):
    sql = "UPDATE registry_sell_tokens SET consumed=true" if consume else "SELECT owner_id FROM registry_sell_tokens"
    row = conn.execute(sql + """
        WHERE digest=%s AND transfer_id=%s AND expires_at>now() AND NOT revoked AND NOT consumed
    """ + (" RETURNING owner_id" if consume else ""), (digest(token), transfer_id)).fetchone()
    if not row:
        raise HTTPException(409, "Invalid, expired or already used sell token")
    return str(row[0])


@router.post("/v2/transfers/{transfer_id}/approve")
def approve(transfer_id: str, body: Approval, user=Depends(current_user), conn=Depends(connection)):
    transfer, parcel = open_transfer(conn, transfer_id, user)
    auth = transfer["authorization"]
    approvals = auth["owner_approvals"]
    actor = str(user["id"])
    officer = user["role"] == "REGISTRAR"
    if officer and body.sell_token:
        actor = token_owner(conn, transfer_id, body.sell_token, consume=True)
    if actor in transfer["seller_user_ids"]:
        approval = next((item for item in approvals if item["user_id"] == actor), None)
        if not approval or approval["status"] != "PENDING":
            raise HTTPException(409, "No pending consent for this owner")
        approval.update(status="APPROVED", signed_at=datetime.now(timezone.utc).isoformat())
    quorum = sum(item["status"] == "APPROVED" for item in approvals) >= auth["required_owner_approvals"]
    if any(item["status"] == "REJECTED" for item in approvals):
        raise HTTPException(409, "An owner has withheld consent")
    if officer:
        if not quorum:
            raise HTTPException(409, "All required owners must consent first")
        reason = (body.override_reason or "").strip()
        if transfer["risk_score"] >= 50 or parcel["title_status"] == "REVIEW_REQUIRED":
            if not reason:
                raise HTTPException(409, "A written override is required")
            transfer["override"] = {"required": True, "status": "APPROVED", "reason": reason}
        auth["registrar_status"] = "APPROVED"
        transfer["registrar_approval"] = {"actor": user["username"]}
        transfer["status"] = "READY_TO_COMMIT" if auth["buyer_status"] == "ACCEPTED" else "BUYER_ACCEPTANCE"
        save(conn, user, transfer, "REGISTRAR_OVERRIDE" if reason else "REGISTRAR_APPROVAL",
             {"reason": reason} if reason else None)
    elif actor == transfer["buyer_user_id"]:
        if transfer["status"] != "BUYER_ACCEPTANCE":
            raise HTTPException(409, "Awaiting registrar approval")
        auth["buyer_status"] = "ACCEPTED"
        transfer["status"] = "READY_TO_COMMIT"
        save(conn, user, transfer, "BUYER_ACCEPTANCE")
    else:
        if quorum:
            transfer["status"] = "AWAITING_REGISTRAR"
        save(conn, user, transfer, "OWNER_APPROVAL")
    return transfer


@router.post("/v2/transfers/{transfer_id}/reject")
def reject(transfer_id: str, user=Depends(current_user), conn=Depends(connection)):
    transfer, _ = open_transfer(conn, transfer_id, user)
    auth = transfer["authorization"]
    if user["role"] == "REGISTRAR":
        auth["registrar_status"] = "REJECTED"
    else:
        pending = next((item for item in auth["owner_approvals"]
                        if item["user_id"] == str(user["id"]) and item["status"] == "PENDING"), None)
        if not pending:
            raise HTTPException(403, "No pending owner consent")
        pending["status"] = "REJECTED"
    transfer["status"] = "REJECTED"
    save(conn, user, transfer, "TRANSFER_REJECTED")
    return transfer


@router.post("/v2/transfers/{transfer_id}/submit")
def submit(transfer_id: str, user=Depends(registrar), conn=Depends(connection)):
    transfer, parcel = open_transfer(conn, transfer_id, user)
    auth = transfer["authorization"]
    if transfer["status"] != "READY_TO_COMMIT" or auth["registrar_status"] != "APPROVED" or auth["buyer_status"] != "ACCEPTED":
        raise HTTPException(409, "Complete all approvals before settling this transfer")
    replace_ownership(conn, parcel, {"user_id": transfer["buyer_user_id"], "name": transfer["buyer"]},
                      transfer_id, "SALE")
    transfer["status"] = "COMMITTED"
    event = save(conn, user, transfer, "TRANSFER_COMMITTED")
    return {"transfer": transfer, "audit_event": event}


class SellToken(BaseModel):
    ulpin: str
    buyer_user_id: str
    transfer_request_id: str | None = None
    scope: str = "FULL_CONVEYANCE"


@router.post("/v2/tokens/sell/generate")
def issue_token(body: SellToken, user=Depends(current_user), conn=Depends(connection)):
    if body.scope != "FULL_CONVEYANCE":
        raise HTTPException(422, "Unsupported token scope")
    if body.transfer_request_id:
        transfer, _ = open_transfer(conn, body.transfer_request_id, user)
    else:
        transfer = new_transfer(conn, user, Petition(parcel_id=body.ulpin, buyer=body.buyer_user_id))
    buyer = conn.execute("SELECT id FROM accounts WHERE active AND (id::text=%s OR username=%s)",
                         (body.buyer_user_id, body.buyer_user_id)).fetchone()
    if not buyer or transfer["ulpin"] != body.ulpin or transfer["buyer_user_id"] != str(buyer[0]):
        raise HTTPException(409, "Petition, parcel and buyer must match")
    if not any(item["user_id"] == str(user["id"]) and item["status"] == "PENDING"
               for item in transfer["authorization"]["owner_approvals"]):
        raise HTTPException(403, "Only a pending owner can issue a sell token")
    token = "SELL-TOKEN-" + token_urlsafe(32)
    key, expires = conn.execute("""
        INSERT INTO registry_sell_tokens (digest, owner_id, transfer_id)
        VALUES (%s,%s,%s) RETURNING id, expires_at
    """, (digest(token), user["id"], transfer["request_id"])).fetchone()
    return {"key_id": key, "token_string": token, "expires_at": expires,
            "ulpin": body.ulpin, "buyer_user_id": transfer["buyer_user_id"],
            "transfer_request_id": transfer["request_id"], "scope": body.scope}


@router.post("/v2/tokens/sell/{key_id}/revoke")
def revoke_token(key_id: UUID, user=Depends(current_user), conn=Depends(connection)):
    row = conn.execute("""
        UPDATE registry_sell_tokens SET revoked=true WHERE id=%s AND owner_id=%s AND NOT consumed
        RETURNING id
    """, (key_id, user["id"])).fetchone()
    if not row:
        raise HTTPException(404, "Active token not found")
    return {"revoked": True}


@router.post("/v2/transfers/{transfer_id}/verify-token")
def verify_token(transfer_id: str, body: Approval, user=Depends(registrar), conn=Depends(connection)):
    transfer, _ = open_transfer(conn, transfer_id, user)
    owner = token_owner(conn, transfer_id, body.sell_token or "")
    auth = transfer["authorization"]
    checks = [
        ("Token bound to petition", True),
        ("Pending owner consent", any(a["user_id"] == owner and a["status"] == "PENDING"
                                      for a in auth["owner_approvals"])),
        ("Other owners approved", all(a["user_id"] == owner or a["status"] == "APPROVED"
                                      for a in auth["owner_approvals"])),
        ("Risk cleared", transfer["risk_score"] < 50),
        ("Buyer accepted", auth["buyer_status"] == "ACCEPTED"),
    ]
    return {"valid": all(ok for _, ok in checks),
            "checklist": [{"label": label, "status": "PASS" if ok else "FAIL",
                           "code": "Registry", "details": transfer_id} for label, ok in checks]}
