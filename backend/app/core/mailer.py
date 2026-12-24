"""Outgoing email over SMTP. Optional: without SMTP settings the app works, and password resets go through the operator."""
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


def enabled() -> bool:
    return bool(settings.SMTP_HOST and settings.EMAIL_FROM and settings.PUBLIC_URL)


def send(to: str, subject: str, body: str) -> bool:
    """Send a plain-text email. Returns False (and logs why) instead of raising. Blocking: call it from a thread."""
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.EMAIL_FROM, to, subject
    message.set_content(body)
    try:
        context = ssl.create_default_context()
        if settings.SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20, context=context)
        else:
            server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20)
        with server:
            if settings.SMTP_PORT != 465:
                server.starttls(context=context)
            if settings.SMTP_USER:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(message)
        return True
    except (OSError, smtplib.SMTPException):
        logger.exception("Could not send an email (%s)", subject)
        return False
