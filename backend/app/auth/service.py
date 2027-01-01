import math
from uuid import uuid4

from fastapi import HTTPException
from psycopg.rows import dict_row

from .providers import Delivery, otp_provider


def issue(conn, config, purpose, identifier, source):
    challenge = uuid4()
    provider = otp_provider(config, purpose)
    with conn.cursor(row_factory=dict_row) as cur:
        # Serialize concurrent sends for the same source and identifier.
        for key in ("ip:" + source, "id:" + identifier):
            cur.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))
        cur.execute("DELETE FROM otp_challenges WHERE created_at < now() - interval '1 hour'")
        cur.execute("""
            SELECT count(*) FILTER (WHERE identifier = %s) AS sends,
                   count(*) FILTER (WHERE source = %s) AS requests,
                   max(created_at) FILTER (WHERE identifier = %s AND purpose = %s) AS last_send,
                   min(created_at) FILTER (WHERE identifier = %s) AS first_send,
                   min(created_at) FILTER (WHERE source = %s) AS first_request,
                   now() AS checked_at
            FROM otp_challenges WHERE identifier = %s OR source = %s
        """, (identifier, source, identifier, purpose, identifier, source, identifier, source))
        limits = cur.fetchone()
        delays = [0]
        for key, seconds, applies in (
            ("last_send", 60, True),
            ("first_send", 3600, limits["sends"] >= 8),
            ("first_request", 3600, limits["requests"] >= 60),
        ):
            if applies and limits[key]:
                delays.append(seconds - (limits["checked_at"] - limits[key]).total_seconds())
        if max(delays) > 0:
            raise HTTPException(429, "Please wait before requesting another code",
                                headers={"Retry-After": str(math.ceil(max(delays)))})

        if purpose == "registrar":
            cur.execute("SELECT * FROM accounts WHERE badge = %s", (identifier,))
        else:
            cur.execute("SELECT * FROM accounts WHERE phone = %s", (identifier,))
        account = cur.fetchone()
        destination = None
        if purpose == "signup" and not account:
            destination = identifier
        elif purpose != "signup" and account and account["active"]:
            if (purpose == "registrar") == (account["role"] == "REGISTRAR"):
                destination = account["phone"]

        cur.execute("""
            UPDATE otp_challenges SET used = true
            WHERE identifier = %s AND purpose = %s AND NOT used
        """, (identifier, purpose))
        delivery = Delivery()
        failure = None
        if destination:
            try:
                delivery = provider.send(challenge, purpose, identifier, destination)
            except HTTPException as exc:
                # Record the send attempt even if delivery timed out after the carrier accepted it.
                destination = None
                failure = exc
        cur.execute("""
            INSERT INTO otp_challenges
                (id, purpose, identifier, source, account_id, destination, digest,
                 provider, provider_ref, expires_at)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,clock_timestamp() + %s * interval '1 second')
        """, (challenge, purpose, identifier, source, account and account["id"], destination,
              delivery.digest, config.otp_provider, delivery.reference, delivery.lifetime))
        if failure:
            conn.commit()
            raise failure
    return {"challenge_id": challenge}


def verify(conn, config, payload, purpose, identifier=None):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""
            SELECT * FROM otp_challenges
            WHERE id = %s AND purpose = %s AND NOT used AND attempts < 5
              AND created_at > now() - interval '5 minutes'
              AND coalesce(expires_at, created_at + interval '5 minutes') > clock_timestamp()
            FOR UPDATE
        """, (payload.challenge_id, purpose))
        row = cur.fetchone()
        if not row:
            return None
        if row["provider"] != config.otp_provider or not row["destination"]:
            return None
        if ((identifier is not None and identifier != row["identifier"])
                or not otp_provider(config, purpose).check(row, payload.code)):
            cur.execute("UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = %s", (row["id"],))
            return None
        cur.execute("UPDATE otp_challenges SET used = true WHERE id = %s", (row["id"],))
        if purpose == "signup":
            cur.execute("""
                INSERT INTO accounts (phone, username, name, role)
                VALUES (%s, %s, %s, 'CITIZEN')
                ON CONFLICT DO NOTHING RETURNING id, username, name, role, badge
            """, (row["destination"], "citizen-" + uuid4().hex, payload.full_name or "Citizen"))
            return cur.fetchone()

        cur.execute("""
            SELECT id, username, name, role, badge FROM accounts
            WHERE id = %s AND active AND phone = %s AND
                ((%s = 'registrar' AND badge = %s) OR (%s = 'citizen' AND badge IS NULL))
            FOR UPDATE
        """, (row["account_id"], row["destination"], purpose, identifier, purpose))
        return cur.fetchone()
