from fastapi import APIRouter, Request, Response
from psycopg import Error

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/ready", responses={503: {"description": "Database unavailable"}})
def ready(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    try:
        with request.app.state.pool.connection() as conn:
            conn.execute("SELECT 1").fetchone()
    except Error:
        response.status_code = 503
        return {"status": "unavailable"}
    return {"status": "ready"}
