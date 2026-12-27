from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Request, HTTPException
from fastapi.exceptions import RequestValidationError
from psycopg import OperationalError
from .auth.routes import router as auth_router
from fastapi.responses import JSONResponse
from psycopg_pool import ConnectionPool

from .config import Settings
from .health import router


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        with ConnectionPool(
            config.database_url.get_secret_value(),
            min_size=0,
            max_size=config.db_pool_size,
            timeout=2,
            kwargs={"connect_timeout": 2, "options": "-c statement_timeout=2000"},
            open=False,
        ) as pool:
            app.state.pool = pool
            yield

    app = FastAPI(title="TitleLock", lifespan=lifespan)
    app.include_router(router, prefix="/api")
    app.state.config = config
    app.include_router(auth_router)

    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        return JSONResponse({"error": exc.detail}, status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, exc):
        return JSONResponse({"error": "Invalid request"}, status_code=422)

    @app.exception_handler(OperationalError)
    async def unavailable(request, exc):
        return JSONResponse({"error": "Service unavailable"}, status_code=503)

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception):
        logging.getLogger(__name__).error("Unhandled request error (%s)", type(exc).__name__)
        return JSONResponse({"error": "Internal server error"}, status_code=500)

    return app
