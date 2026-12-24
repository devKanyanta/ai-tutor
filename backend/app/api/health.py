import logging

from fastapi import APIRouter, Response
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.db.database import get_db
from app.rag.vector_store import vector_store

router = APIRouter(tags=["health"])
logger = logging.getLogger(__name__)

@router.get("/health")
def health_check(response: Response):
    """Whether the API can do its job: 503 when the database cannot be reached."""
    try:
        with get_db() as db:
            db.execute("SELECT 1")
    except SQLAlchemyError:
        logger.exception("Health check: the database cannot be reached")
        response.status_code = 503
        return {"status": "unhealthy", "project": settings.PROJECT_NAME, "version": settings.VERSION}
    return {
        "status": "healthy",
        "project": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "indexed_chunks": vector_store.count(),
        "gemini_configured": bool(settings.GEMINI_API_KEY)
    }
