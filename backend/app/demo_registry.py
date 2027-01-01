"""Import the synthetic UI fixtures into a dedicated mock-OTP database."""
import json
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

from .config import Settings

FIXTURES = Path(__file__).resolve().parents[2] / "frontend/src/data/land-registry-ui-mock-data.json"


def seed(config):
    if config.otp_provider != "mock":
        raise ValueError("Demo import requires OTP_PROVIDER=mock")
    data = json.loads(FIXTURES.read_text())
    names = {user["id"]: user["name"] for user in data["users"]}
    with psycopg.connect(config.database_url.get_secret_value()) as conn:
        conn.execute("SELECT pg_advisory_xact_lock(721006)")
        if conn.execute("SELECT EXISTS (SELECT 1 FROM registry_parcels)").fetchone()[0]:
            return
        identities = {}
        for ref, phone, username, role, badge in [
            ("USR-OWN-001", "9000000001", "demo-citizen", "CITIZEN", None),
            ("USR-BUY-001", "9000000002", "demo-buyer", "CITIZEN", None),
            ("USR-REG-001", "2025550198", "demo-registrar", "REGISTRAR", "GOV-REG-0182"),
        ]:
            row = conn.execute("""
                INSERT INTO accounts (phone, username, name, role, badge)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name
                WHERE accounts.phone = EXCLUDED.phone AND accounts.role = EXCLUDED.role
                    AND accounts.badge IS NOT DISTINCT FROM EXCLUDED.badge
                RETURNING id
            """, (phone, username, names[ref], role, badge)).fetchone()
            if not row:
                raise ValueError("Conflicting demo account")
            identities[ref] = str(row[0])

        def link(value):
            if isinstance(value, dict):
                return {key: link(item) for key, item in value.items()}
            if isinstance(value, list):
                return [link(item) for item in value]
            return identities.get(value, value) if isinstance(value, str) else value

        for parcel in data["parcels"]:
            conn.execute("INSERT INTO registry_parcels VALUES (%s,%s)",
                         (parcel["ulpin"], Jsonb(link(parcel))))
        for transfer in data["transfer_requests"]:
            transfer["transfer_id"] = transfer["request_id"]
            transfer["buyer"] = names.get(transfer["buyer_user_id"])
            transfer["sellers"] = [names[ref] for ref in transfer["seller_user_ids"]]
            transfer["risk_score"] = round((transfer["risk"]["score"] or 0) * 100)
            transfer["agreed_price_inr"] = transfer["transaction_value_inr"]
            conn.execute("INSERT INTO registry_transfers VALUES (%s,%s,%s)",
                         (transfer["request_id"], transfer["ulpin"], Jsonb(link(transfer))))
        for case in data["succession_cases"]:
            case["successor_name"] = case["successor"]["name"]
            conn.execute("INSERT INTO registry_successions VALUES (%s,%s,%s)",
                         (case["case_id"], case["ulpin"], Jsonb(link(case))))
        for event in data["audit_events"]:
            event["event_id"] = event["id"]
            conn.execute("INSERT INTO registry_audit VALUES (%s,%s,%s)",
                         (event["id"], event["timestamp"], Jsonb(link(event))))
        for notice in data["notifications"]:
            notice["notification_id"] = notice["id"]
            notice["event_type"] = notice["title"]
            conn.execute("INSERT INTO registry_notifications VALUES (%s,%s,%s)",
                         (notice["id"], link(notice["recipient_user_id"]), Jsonb(link(notice))))


if __name__ == "__main__":
    seed(Settings())
