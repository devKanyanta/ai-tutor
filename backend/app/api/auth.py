"""Student accounts: signing up and in, forgotten passwords, and managing or deleting your own account.

Most handlers are plain functions on purpose: password hashing is slow by design, and FastAPI runs plain functions in
a thread, so one sign-in never holds up everyone else's lesson.
"""
import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from app.core import auth, mailer, ratelimit
from app.core.config import settings
from app.tutor import manage

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])
_bearer = HTTPBearer(auto_error=False)

MINUTE, HOUR = 60, 3600


class SignupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=200)


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class ForgotRequest(BaseModel):
    email: str = Field(min_length=3, max_length=200)


class ResetRequest(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=200)


class ProfileUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(min_length=3, max_length=200)
    current_password: str = Field(default="", max_length=200)  # only needed to change the email


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)


class DeleteAccount(BaseModel):
    password: str = Field(min_length=1, max_length=200)


def _session(user: Dict[str, Any]) -> Dict[str, Any]:
    return {"token": auth.issue_token(user["id"]), "user": user}


def _valid_name(name: str) -> str:
    if not name.strip():
        raise HTTPException(status_code=422, detail="Please enter your name.")
    return name


def _valid_email(email: str) -> str:
    if not auth.EMAIL_RE.match(email.strip()):
        raise HTTPException(status_code=422, detail="Please enter a valid email address.")
    return email


def _confirm_password(user: Dict[str, Any], password: str) -> None:
    """Someone holding an unlocked phone should not be able to take over or erase the account."""
    key = f"confirm:{user['id']}"
    ratelimit.check(key, 8, 15 * MINUTE)
    if not auth.check_password(user["id"], password):
        ratelimit.hit(key)
        # 403, not 401: the app signs people out on a 401.
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="That isn't your current password.")
    ratelimit.clear(key)


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, request: Request):
    _valid_name(payload.name)
    _valid_email(payload.email)
    # High enough for a class signing up together from one school network.
    ratelimit.limit(f"signup:{ratelimit.client_ip(request)}", 60, HOUR, "Too many new accounts from this network. Please try again in an hour.")
    try:
        user = auth.create_user(payload.email, payload.name, payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    return _session(user)


@router.post("/login")
def login(payload: LoginRequest, request: Request):
    email, ip = payload.email.strip().lower(), ratelimit.client_ip(request)
    # Per person and place first, so a stranger's guesses don't lock the owner out; then ceilings for spread-out guessing.
    limits = [(f"login:{email}:{ip}", 8), (f"login-ip:{ip}", 100), (f"login-email:{email}", 60)]
    for key, most in limits:
        ratelimit.check(key, most, 15 * MINUTE)
    user = auth.authenticate(email, payload.password)
    if not user:
        for key, _ in limits:
            ratelimit.hit(key)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password.")
    ratelimit.clear(limits[0][0])
    return _session(user)


@router.get("/me")
def me(user: Dict[str, Any] = Depends(auth.current_user)):
    return {"user": user}


@router.post("/logout")
def logout(credentials: Optional[HTTPAuthorizationCredentials] = Security(_bearer)):
    if credentials:
        auth.revoke_token(credentials.credentials)
    return {"status": "success"}


# --------------------------------------------------------------------------- forgotten password
def _email_reset_link(email: str) -> None:
    """Runs after the response is sent, so how long it takes says nothing about whether the account exists."""
    user = auth.user_by_email(email)
    if not user:
        return
    link = f"{settings.PUBLIC_URL.rstrip('/')}/reset?token={auth.create_reset_token(user['id'])}"
    mailer.send(user["email"], "Reset your Socratic password", (
        f"Hi {user['name']},\n\nUse this link to choose a new password. It works once and expires in {auth.RESET_MINUTES} minutes:\n\n"
        f"{link}\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same.\n\nSocratic\n"
    ))


@router.post("/forgot")
def forgot_password(payload: ForgotRequest, request: Request, tasks: BackgroundTasks):
    """Email a reset link. The answer is the same whether or not the account exists."""
    email = _valid_email(payload.email).strip().lower()
    ratelimit.limit(f"forgot-ip:{ratelimit.client_ip(request)}", 20, HOUR)
    if not mailer.enabled():
        return {"emailed": False}   # the app then tells the student how to ask for a link
    ratelimit.limit(f"forgot:{email}", 4, HOUR)
    tasks.add_task(_email_reset_link, email)
    return {"emailed": True}


@router.post("/reset")
def reset_password(payload: ResetRequest, request: Request):
    """Choose a new password with a reset link. Signs in here and out everywhere else."""
    ratelimit.limit(f"reset:{ratelimit.client_ip(request)}", 20, HOUR)
    user = auth.use_reset_token(payload.token)
    if not user:
        raise HTTPException(status_code=400, detail="This link has expired or was already used. Please ask for a new one.")
    auth.set_password(user["id"], payload.password)
    return _session(user)


# --------------------------------------------------------------------------- your account
@router.patch("/me")
def update_me(payload: ProfileUpdate, user: Dict[str, Any] = Depends(auth.current_user)):
    _valid_name(payload.name)
    if _valid_email(payload.email).strip().lower() != user["email"]:
        _confirm_password(user, payload.current_password)
    try:
        return {"user": auth.update_profile(user["id"], payload.name, payload.email)}
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))


@router.post("/password")
def change_password(
    payload: PasswordChange, user: Dict[str, Any] = Depends(auth.current_user),
    credentials: Optional[HTTPAuthorizationCredentials] = Security(_bearer),
):
    """Change the password and sign out every other device."""
    _confirm_password(user, payload.current_password)
    auth.set_password(user["id"], payload.new_password, keep_token=credentials.credentials if credentials else None)
    return {"status": "success"}


@router.post("/logout-others")
def logout_others(user: Dict[str, Any] = Depends(auth.current_user), credentials: Optional[HTTPAuthorizationCredentials] = Security(_bearer)):
    """Sign out everywhere except here."""
    return {"signed_out": auth.revoke_other_tokens(user["id"], credentials.credentials if credentials else None)}


@router.get("/export")
def export_my_data(user: Dict[str, Any] = Depends(auth.current_user)):
    """Everything stored about the signed-in student, in one file."""
    ratelimit.limit(f"export:{user['id']}", 10, HOUR)
    return {"exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), **manage.export_user_data(user["id"])}


@router.post("/delete")
def delete_my_account(payload: DeleteAccount, user: Dict[str, Any] = Depends(auth.current_user)):
    """Permanently delete the account with its tutors, files, lessons and progress."""
    _confirm_password(user, payload.password)
    manage.delete_user_data(user["id"])
    logger.info("A student deleted their account.")
    return {"status": "success"}
