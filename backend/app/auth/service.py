import hashlib
import hmac
import secrets
from uuid import uuid4

from fastapi import HTTPException
from psycopg.rows import dict_row

from .delivery import local_delivery


def otp_digest(config, challenge, purpose, identifier, code):
    if not config.otp_secret or config.otp_provider != "mock":
        raise HTTPException(503, "OTP delivery is unavailable")
    message = f"{challenge}:{purpose}:{identifier}:{code}"
    return hmac.digest(config.otp_secret.get_secret_value().encode(), message.encode(), "sha256").hex()


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue(conn, config, purpose, identifier, source):
    challenge = uuid4()
    code = f"{secrets.randbelow(1000000):06d}"
    digest = otp_digest(config, challenge, purpose, identifier, code)
    with conn.cursor(row_factory=dict_row) as cur:
        # Serialize concurrent sends for the same source and identifier.
        for key in ("ip:" + source, "id:" + identifier):
            cur.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))
        cur.execute("DELETE FROM otp_challenges WHERE created_at < now() - interval '1 hour'")
        cur.execute("""
            SELECT count(*) FILTER (WHERE identifier = %s) AS sends,
                   count(*) FILTER (WHERE source = %s) AS requests,
                   bool_or(identifier = %s AND purpose = %s
                           AND created_at > now() - interval '60 seconds') AS recent
            FROM otp_challenges WHERE identifier = %s OR source = %s
        """, (identifier, source, identifier, purpose, identifier, source))
        limits = cur.fetchone()
        if limits["recent"] or limits["sends"] >= 8 or limits["requests"] >= 60:
            raise HTTPException(429, "Please wait before requesting another code")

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
        cur.execute("""
            INSERT INTO otp_challenges
                (id, purpose, identifier, source, account_id, destination, digest)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (challenge, purpose, identifier, source, account and account["id"], destination, digest))
        if destination:
            try:
                local_delivery(challenge, destination, code)
            except OSError:
                raise HTTPException(503, "OTP delivery is unavailable") from None
    return {"challenge_id": challenge}


def verify(conn, config, payload, purpose, identifier=None):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""
            SELECT * FROM otp_challenges
            WHERE id = %s AND purpose = %s AND NOT used AND attempts < 5
              AND created_at > now() - interval '5 minutes'
            FOR UPDATE
        """, (payload.challenge_id, purpose))
        row = cur.fetchone()
        if not row:
            return None
        digest = otp_digest(config, row["id"], purpose, row["identifier"], payload.code)
        if (not hmac.compare_digest(digest, row["digest"]) or not row["destination"]
                or (identifier is not None and identifier != row["identifier"])):
            cur.execute("UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = %s", (row["id"],))
            return None
        cur.execute("UPDATE otp_challenges SET used = true WHERE id = %s", (row["id"],))
        if purpose == "signup":
            cur.execute("""
                INSERT INTO accounts (phone, username, name, role)
                VALUES (%s, %s, 'Citizen', 'CITIZEN')
                ON CONFLICT DO NOTHING RETURNING id, username, name, role
            """, (row["destination"], "citizen-" + uuid4().hex))
            return cur.fetchone()

        cur.execute("""
            SELECT id, username, name, role FROM accounts
            WHERE id = %s AND active AND phone = %s AND
                ((%s = 'registrar' AND badge = %s) OR (%s = 'citizen' AND badge IS NULL))
            FOR UPDATE
        """, (row["account_id"], row["destination"], purpose, identifier, purpose))
        return cur.fetchone()


def new_session(conn, user, previous):
    revoke(conn, previous)
    conn.execute("DELETE FROM sessions WHERE created_at < now() - interval '8 hours'")
    token = secrets.token_urlsafe(32)
    conn.execute("INSERT INTO sessions (digest, account_id, role) VALUES (%s,%s,%s)",
                 (token_digest(token), user["id"], user["role"]))
    return token


def revoke(conn, token):
    if token:
        conn.execute("DELETE FROM sessions WHERE digest = %s", (token_digest(token),))


def session_user(conn, token):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""
            UPDATE sessions s SET last_seen = now() FROM accounts a
            WHERE s.digest = %s AND s.account_id = a.id AND a.active AND s.role = a.role
              AND s.created_at > now() - interval '8 hours'
              AND s.last_seen > now() - interval '30 minutes'
            RETURNING a.id, a.username, a.name, a.role
        """, (token_digest(token),))
        return cur.fetchone()
