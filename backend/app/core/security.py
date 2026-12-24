import re
import hmac
from fastapi import HTTPException, Request, Security, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from app.core.config import settings

security_scheme = HTTPBearer(auto_error=False)

DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_TOKEN = "admin123", "tutor-admin-secret-token"


def default_admin_credentials() -> bool:
    return settings.ADMIN_PASSWORD in ("", DEFAULT_ADMIN_PASSWORD) or settings.ADMIN_TOKEN in ("", DEFAULT_ADMIN_TOKEN)


def require_own_credentials(request: Request) -> None:
    """The example password is public, so it only opens the studio from the same machine, never through a proxy."""
    local = request.client is not None and request.client.host in ("127.0.0.1", "::1", "testclient")
    if default_admin_credentials() and not (local and "x-forwarded-for" not in request.headers):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The studio is locked until ADMIN_PASSWORD and ADMIN_TOKEN are set on the server.",
        )


def verify_admin_token(request: Request, credentials: HTTPAuthorizationCredentials = Security(security_scheme)) -> bool:
    """Validate Bearer token for protected Admin endpoints (SEC-02)."""
    require_own_credentials(request)
    if not credentials or not hmac.compare_digest(credentials.credentials.encode(), settings.ADMIN_TOKEN.encode()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing admin credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return True

# PII Scrubbing patterns (SEC-01)
EMAIL_PATTERN = re.compile(r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,7}\b')
PHONE_PATTERN = re.compile(r'(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b')
SSN_PATTERN = re.compile(r'\b\d{3}-\d{2}-\d{4}\b')

def anonymize_text(text: str) -> str:
    """Anonymize PII such as emails, phone numbers, and SSNs from logs and stored chats (SEC-01)."""
    if not text:
        return text
    text = EMAIL_PATTERN.sub('[EMAIL_REDACTED]', text)
    text = PHONE_PATTERN.sub('[PHONE_REDACTED]', text)
    text = SSN_PATTERN.sub('[SSN_REDACTED]', text)
    return text
