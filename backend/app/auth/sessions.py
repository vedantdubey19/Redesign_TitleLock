"""Opaque access and refresh tokens backed by a revocable database session."""
import hashlib
import re
import secrets

from psycopg.rows import dict_row

ACCESS_SECONDS = 600
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def bearer_token(request):
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    return token if scheme.lower() == "bearer" and TOKEN_PATTERN.fullmatch(token) else None


def token_pair():
    return {"access_token": secrets.token_urlsafe(32),
            "refresh_token": secrets.token_urlsafe(32), "expires_in": ACCESS_SECONDS}


def start(conn, user):
    conn.execute("DELETE FROM sessions WHERE created_at <= now() - interval '8 hours'")
    pair = token_pair()
    conn.execute("""
        INSERT INTO sessions (digest, refresh_digest, account_id, role, access_expires_at)
        VALUES (%s,%s,%s,%s,now() + %s * interval '1 second')
    """, (digest(pair["access_token"]), digest(pair["refresh_token"]),
          user["id"], user["role"], ACCESS_SECONDS))
    return pair


def rotate(conn, refresh_token):
    pair = token_pair()
    row = conn.execute("""
        UPDATE sessions s SET digest = %s, refresh_digest = %s, last_seen = now(),
                              access_expires_at = now() + %s * interval '1 second'
        FROM accounts a
        WHERE s.refresh_digest = %s AND s.account_id = a.id AND a.active AND s.role = a.role
          AND s.created_at > now() - interval '8 hours'
          AND s.last_seen > now() - interval '30 minutes'
        RETURNING s.account_id
    """, (digest(pair["access_token"]), digest(pair["refresh_token"]),
          ACCESS_SECONDS, digest(refresh_token))).fetchone()
    return pair if row else None


def user_for_token(conn, token):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("""
            SELECT a.id, a.username, a.name, a.role, a.badge
            FROM sessions s JOIN accounts a ON s.account_id = a.id
            WHERE s.digest = %s AND a.active AND s.role = a.role AND s.access_expires_at > now()
              AND s.created_at > now() - interval '8 hours'
              AND s.last_seen > now() - interval '30 minutes'
        """, (digest(token),))
        return cur.fetchone()


def revoke(conn, access_token):
    conn.execute("DELETE FROM sessions WHERE digest = %s", (digest(access_token),))
