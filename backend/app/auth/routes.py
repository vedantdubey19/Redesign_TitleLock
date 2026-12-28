from fastapi import APIRouter, Depends, HTTPException, Request, Response

from . import service, sessions
from .models import CitizenLogin, CitizenRequest, RegistrarLogin, RegistrarRequest, Signup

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


def complete(request, body, purpose, identifier=None):
    config = request.app.state.config
    with request.app.state.pool.connection() as conn:
        user = service.verify(conn, config, body, purpose, identifier)
        if user:
            tokens = sessions.start(conn, user)
    # Exit the transaction before rejecting so failed attempts are committed.
    if not user:
        raise HTTPException(401, "Invalid or expired code")
    return {"user": user, **tokens}


@router.post("/signup", status_code=201)
def signup(body: Signup, request: Request):
    return complete(request, body, "signup")


@router.post("/citizen/otp/verify")
def citizen_login(body: CitizenLogin, request: Request):
    return complete(request, body, "citizen", body.phone)


@router.post("/registrar/otp/verify")
def registrar_login(body: RegistrarLogin, request: Request):
    return complete(request, body, "registrar", body.badge.upper())


def authenticate(request: Request):
    token = sessions.bearer_token(request)
    if token:
        with request.app.state.pool.connection() as conn:
            return sessions.user_for_token(conn, token)
    return None


def current_user(request: Request):
    user = getattr(request.state, "user", None) or authenticate(request)
    if user:
        return user
    raise HTTPException(401, "Sign in required")


@router.get("/me")
def me(user=Depends(current_user)):
    return user


@router.post("/refresh")
def refresh(request: Request):
    token = sessions.bearer_token(request)
    if token:
        with request.app.state.pool.connection() as conn:
            pair = sessions.rotate(conn, token)
        if pair:
            return pair
    raise HTTPException(401, "Session expired")


def require_role(*roles: str):
    def authorize(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Access denied")
        return user
    return authorize


@router.post("/logout", status_code=204)
def logout(request: Request, user=Depends(current_user)):
    with request.app.state.pool.connection() as conn:
        sessions.revoke(conn, sessions.bearer_token(request))
