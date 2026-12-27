from fastapi import APIRouter, Depends, HTTPException, Request, Response

from . import service
from .models import CitizenLogin, CitizenRequest, RegistrarLogin, RegistrarRequest, Verification

COOKIE = "tl_session"


def protect(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if request.method != "GET" and (
        request.headers.get("origin") != request.app.state.config.auth_origin
        or request.headers.get("x-titlelock-request") != "1"
    ):
        raise HTTPException(403, "Invalid request origin")


router = APIRouter(prefix="/api/auth", dependencies=[Depends(protect)], tags=["auth"])


def issue(request, purpose, identifier):
    with request.app.state.pool.connection() as conn:
        return service.issue(conn, request.app.state.config, purpose, identifier,
                             request.client.host if request.client else "unknown")


@router.post("/citizen/otp/request", status_code=202)
def citizen_otp(body: CitizenRequest, request: Request):
    return issue(request, "signup" if body.purpose == "signup" else "citizen", body.phone)


@router.post("/registrar/otp/request", status_code=202)
def registrar_otp(body: RegistrarRequest, request: Request):
    return issue(request, "registrar", body.badge.upper())


def complete(request, response, body, purpose, identifier=None):
    config = request.app.state.config
    with request.app.state.pool.connection() as conn:
        user = service.verify(conn, config, body, purpose, identifier)
        if user and purpose != "signup":
            token = service.new_session(conn, user, request.cookies.get(COOKIE))
    # Exit the transaction before rejecting so failed attempts are committed.
    if not user:
        raise HTTPException(401, "Invalid or expired code")
    if purpose != "signup":
        response.set_cookie(COOKIE, token, max_age=28800, httponly=True,
                            secure=config.auth_origin.startswith("https://"), samesite="lax")
    return user


@router.post("/signup", status_code=201)
def signup(body: Verification, request: Request, response: Response):
    return complete(request, response, body, "signup")


@router.post("/citizen/otp/verify")
def citizen_login(body: CitizenLogin, request: Request, response: Response):
    return complete(request, response, body, "citizen", body.phone)


@router.post("/registrar/otp/verify")
def registrar_login(body: RegistrarLogin, request: Request, response: Response):
    return complete(request, response, body, "registrar", body.badge.upper())


@router.get("/me")
def current_user(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with request.app.state.pool.connection() as conn:
            user = service.session_user(conn, token)
            if user:
                return user
    raise HTTPException(401, "Sign in required")


def require_role(*roles: str):
    def authorize(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Access denied")
        return user
    return authorize


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response):
    with request.app.state.pool.connection() as conn:
        service.revoke(conn, request.cookies.get(COOKIE))
    response.delete_cookie(COOKIE)
