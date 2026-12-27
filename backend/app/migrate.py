"""Apply numbered SQL files atomically in filename order."""
from pathlib import Path

import psycopg

from .config import Settings

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


def migrate(settings: Settings):
    with psycopg.connect(settings.database_url.get_secret_value(), connect_timeout=5) as conn:
        conn.execute("SELECT pg_advisory_xact_lock(721005)")
        for path in sorted(MIGRATIONS.glob("[0-9]*.sql")):
            if path.name == "0001_baseline.sql":
                conn.execute(path.read_text(encoding="utf-8"))
            elif not conn.execute(
                "SELECT 1 FROM schema_migrations WHERE filename = %s", (path.name,)
            ).fetchone():
                conn.execute(path.read_text(encoding="utf-8"))
            else:
                continue
            conn.execute(
                "INSERT INTO schema_migrations (filename) VALUES (%s) ON CONFLICT DO NOTHING",
                (path.name,),
            )


if __name__ == "__main__":
    migrate(Settings())
