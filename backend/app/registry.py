from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from psycopg.types.json import Jsonb

from .auth.routes import current_user, protect, require_role

router = APIRouter(prefix="/api", dependencies=[Depends(protect)])
registrar = require_role("REGISTRAR")
public_fields = {
    "ulpin", "survey_number", "title_number", "locality", "district", "state",
    "registration_office", "area_sqm", "land_use", "title_status", "ownership_type",
    "boundary", "centroid",
}


def connection(request: Request):
    with request.app.state.pool.connection() as conn:
        yield conn


def public_record(parcel):
    return {key: value for key, value in parcel.items() if key in public_fields}


def linked(parcel, user):
    return user["role"] == "REGISTRAR" or any(
        member["user_id"] == str(user["id"])
        for member in parcel["owners"] + parcel.get("nominees", [])
    )


def property_record(conn, ulpin, lock=False):
    sql = "SELECT record FROM registry_parcels WHERE ulpin=%s"
    row = conn.execute(sql + (" FOR UPDATE" if lock else ""), (ulpin,)).fetchone()
    if not row:
        raise HTTPException(404, "Parcel not found")
    return row[0]


@router.get("/properties")
def properties(request: Request, conn=Depends(connection)):
    user = getattr(request.state, "user", None)
    records = conn.execute("SELECT record FROM registry_parcels ORDER BY ulpin")
    return [parcel if user and linked(parcel, user) else public_record(parcel)
            for parcel, in records]


@router.get("/properties/{ulpin}")
def property_detail(ulpin: str, user=Depends(current_user), conn=Depends(connection)):
    parcel = property_record(conn, ulpin)
    if not linked(parcel, user):
        raise HTTPException(403, "This record is restricted to associated citizens and registrars")
    return parcel


@router.get("/verification/{ulpin}")
def verification(ulpin: str, conn=Depends(connection)):
    parcel = property_record(conn, ulpin)
    return {"verification_id": parcel["title_number"], "title_status": parcel["title_status"]}


def audit(conn, user, action, ulpin, reference, detail=None):
    event = {
        "event_id": str(uuid4()), "actor": user["username"], "role": user["role"],
        "action": action, "ulpin": ulpin, "timestamp": datetime.now(timezone.utc).isoformat(),
        "detail": {"reference": reference, **(detail or {})},
    }
    conn.execute("INSERT INTO registry_audit (id, record) VALUES (%s,%s)",
                 (event["event_id"], Jsonb(event)))
    return event


def notify(conn, recipient, action, transfer):
    notice = {
        "notification_id": str(uuid4()), "event_type": action.replace("_", " ").title(),
        "message": f"{transfer['request_id']} · {transfer['status'].replace('_', ' ')}",
        "ulpin": transfer["ulpin"], "transfer_id": transfer["request_id"],
        "created_at": datetime.now(timezone.utc).isoformat(), "read": False,
    }
    conn.execute("INSERT INTO registry_notifications VALUES (%s,%s,%s)",
                 (notice["notification_id"], recipient, Jsonb(notice)))


@router.get("/notifications")
def notifications(user=Depends(current_user), conn=Depends(connection)):
    rows = conn.execute("""
        SELECT record FROM registry_notifications WHERE recipient=%s
        ORDER BY record->>'created_at' DESC
    """, (str(user["id"]),))
    return [row[0] for row in rows]


@router.get("/audit")
def audit_log(user=Depends(registrar), conn=Depends(connection)):
    return [row[0] for row in conn.execute("SELECT record FROM registry_audit ORDER BY occurred_at DESC")]


@router.get("/succession")
def successions(user=Depends(current_user), conn=Depends(connection)):
    rows = conn.execute("SELECT record FROM registry_successions ORDER BY id")
    return [case for case, in rows if user["role"] == "REGISTRAR" or
            str(user["id"]) in (case["successor"]["user_id"], case["deceased_owner"]["user_id"])]


@router.get("/workspaces/registrar")
def workspace(user=Depends(registrar), conn=Depends(connection)):
    parcels = [row[0] for row in conn.execute("SELECT record FROM registry_parcels")]
    transfers = [row[0] for row in conn.execute("SELECT record FROM registry_transfers ORDER BY id")]
    pending = [t for t in transfers if t["status"] not in {
        "COMMITTED", "COMPLETED", "REJECTED", "EXPIRED", "SETTLED"
    }]
    return {
        "parcel_count": len(parcels),
        "pending_transfers": pending,
        "high_risk": sum(t["risk_score"] >= 50 for t in pending),
        "pending_successions": [case for case in successions(user, conn)
                                if case["status"] not in ("COMPLETED", "SUCCESSOR_ACTIVATED")],
        "frozen_parcels": [p for p in parcels if p["title_status"] == "FROZEN"],
    }


def replace_ownership(conn, parcel, new_owner, reference, action):
    parcel["history"].append({
        "event_id": str(uuid4()), "date": datetime.now(timezone.utc).date().isoformat(),
        "type": action, "from_owner": ", ".join(o["name"] for o in parcel["owners"]),
        "to_owner": new_owner["name"], "area_sqm": parcel["area_sqm"],
        "document_ref": reference, "verification": "REGISTERED",
    })
    parcel["owners"] = [{**new_owner, "share_percent": 100, "status": "ACTIVE",
                         "credential_status": "ACTIVE"}]
    parcel["nominees"] = []
    parcel["ownership_type"] = "SINGLE"
    parcel["ownership_policy"]["owner_approvals_required"] = 1
    conn.execute("UPDATE registry_parcels SET record=%s WHERE ulpin=%s",
                 (Jsonb(parcel), parcel["ulpin"]))


@router.post("/succession/{case_id}/{action}")
def update_succession(case_id: str, action: str, body: dict, user=Depends(registrar),
                      conn=Depends(connection)):
    row = conn.execute("SELECT record FROM registry_successions WHERE id=%s FOR UPDATE",
                       (case_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Succession case not found")
    case = row[0]
    parcel = property_record(conn, case["ulpin"], lock=True)
    if parcel["title_status"] != "SUCCESSION_PENDING" or case["status"] in (
        "COMPLETED", "SUCCESSOR_ACTIVATED"
    ):
        raise HTTPException(409, "This case is closed or the parcel is restricted")
    if action == "verify":
        reference = body.get("evidence_reference")
        if not isinstance(reference, str) or not reference.strip():
            raise HTTPException(422, "Evidence reference required")
        case["evidence_reference"] = reference.strip()
        case["status"] = "VERIFIED"
        case["steps"].update(legal_heir_verified=True, will_check=True, registrar_approved=True)
    elif action == "activate":
        if case["status"] != "VERIFIED" or not all(
            case["steps"][key] for key in ("death_verified", "old_key_revoked")
        ):
            raise HTTPException(409, "Complete evidence verification first")
        successor = case["successor"]
        successor["credential_status"] = "ACTIVE"
        case["steps"]["successor_activated"] = True
        case["status"] = "SUCCESSOR_ACTIVATED"
        parcel["title_status"] = "SUCCESSION_COMPLETED"
        replace_ownership(conn, parcel, {"user_id": successor["user_id"], "name": successor["name"]},
                          case_id, "SUCCESSION")
    else:
        raise HTTPException(404, "Unknown succession action")
    conn.execute("UPDATE registry_successions SET record=%s WHERE id=%s", (Jsonb(case), case_id))
    audit(conn, user, "SUCCESSION_" + action.upper(), case["ulpin"], case_id)
    return case
