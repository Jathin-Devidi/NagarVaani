import hashlib
import hmac
import os
import random
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import Header, HTTPException, Depends, Request, Response
import db

COOKIE_NAME = "nv_session"
ALLOWED_ROLES = {"citizen", "officer", "admin"}


def _is_cross_site_https() -> bool:
    return bool(os.getenv("RENDER") or os.getenv("COOKIE_SECURE", "").lower() == "true")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, expected = stored.split("$", 1)
    except ValueError:
        return False
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return hmac.compare_digest(digest, expected)


def extract_token(request: Request | None = None, authorization: str | None = None) -> str | None:
    if authorization:
        parts = authorization.split(" ", 1)
        if len(parts) == 2 and parts[0].lower() == "bearer":
            tok = parts[1].strip()
            if tok:
                return tok
    if request is not None:
        cookie_tok = request.cookies.get(COOKIE_NAME)
        if cookie_tok:
            return cookie_tok.strip()
    return None


def get_current_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> dict | None:
    token = extract_token(request, authorization)
    if not token:
        return None
    return db.get_user_by_token(token)


def require_user(user: dict | None = Depends(get_current_user)) -> dict:
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required or session expired.")
    return user


def require_roles(*roles: str):
    allowed = set(roles)

    def _checker(user: dict = Depends(require_user)) -> dict:
        if user.get("role") not in allowed:
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this resource.",
            )
        return user

    return _checker


def issue_session(user_id: str, remember_me: bool = False) -> str:
    token = secrets.token_urlsafe(32)
    days = 30 if remember_me else 1
    expires_at = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat(timespec="seconds")
    return db.create_session(user_id, token, expires_at, remember_me=remember_me)


def set_session_cookie(response: Response, token: str, remember_me: bool = False):
    max_age = 30 * 86400 if remember_me else 86400
    cross_site = _is_cross_site_https()
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="none" if cross_site else "lax",
        secure=cross_site,
        max_age=max_age,
        path="/",
    )


def clear_session_cookie(response: Response):
    cross_site = _is_cross_site_https()
    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        samesite="none" if cross_site else "lax",
        secure=cross_site,
    )


def generate_otp(identifier: str, purpose: str) -> str:
    code = f"{random.randint(100000, 999999)}"
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat(timespec="seconds")
    db.save_otp(identifier, code, purpose, expires_at)
    return code


def check_otp(identifier: str, code: str, purpose: str) -> bool:
    row = db.get_otp(identifier)
    if not row or row["purpose"] != purpose:
        return False
    if datetime.fromisoformat(row["expires_at"]) < datetime.now(timezone.utc):
        db.delete_otp(identifier)
        return False
    if not hmac.compare_digest(row["code"], code.strip()):
        return False
    db.delete_otp(identifier)
    return True
