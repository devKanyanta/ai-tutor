"""One place for calls to Gemini that are worth repeating: it is often overloaded for a second or two."""
import logging
import time
from typing import Any

logger = logging.getLogger(__name__)

_TEMPORARY = {429, 500, 502, 503, 504}
WAITS = (1.5, 4.0)   # seconds before the second and third attempt


def is_temporary(exc: Exception) -> bool:
    code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if isinstance(code, int):
        return code in _TEMPORARY
    return isinstance(exc, (TimeoutError, ConnectionError)) or type(exc).__name__ in {"ReadTimeout", "ConnectTimeout", "ConnectError", "ReadError", "RemoteProtocolError"}


def generate(client: Any, **request: Any) -> Any:
    """client.models.generate_content, tried again when the failure looks temporary."""
    for wait in (*WAITS, None):
        try:
            return client.models.generate_content(**request)
        except Exception as exc:
            if wait is None or not is_temporary(exc):
                raise
            logger.warning("Gemini is busy, trying again in %ss: %s", wait, str(exc)[:200])
            time.sleep(wait)
