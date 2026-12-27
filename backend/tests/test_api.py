import os

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.migrate import migrate


def test_unavailable_database():
    config = Settings(database_url="postgresql://test:private@127.0.0.1:1/test")
    with TestClient(create_app(config)) as client:
        assert client.get("/api/health").json() == {"status": "ok"}
        response = client.get("/api/ready")
        assert response.status_code == 503
        assert response.json() == {"status": "unavailable"}
        assert client.get("/api/health").status_code == 200


def test_unexpected_error():
    app = create_app(Settings(database_url="postgresql://localhost/test"))

    @app.get("/failure")
    def fail():
        raise RuntimeError("private")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/failure")
        assert response.status_code == 500
        assert response.json() == {"error": "Internal server error"}


def test_postgres():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to an isolated PostgreSQL database")
    config = Settings(database_url=url)
    migrate(config)
    migrate(config)
    with psycopg.connect(url) as conn:
        assert conn.execute(
            "SELECT count(*) FROM schema_migrations WHERE filename = '0001_baseline.sql'"
        ).fetchone() == (1,)
    with TestClient(create_app(config)) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/ready").json() == {"status": "ready"}
