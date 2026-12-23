from fastapi import APIRouter

from ..config import settings
from ..providers.base import MODEL_MAP

router = APIRouter(prefix="/api/meta", tags=["meta"])


@router.get("/models")
def models():
    return {
        "models": [
            {"key": key, "label": info["label"], "api_model": info["api_model"]}
            for key, info in MODEL_MAP.items()
        ],
        "provider_mode": settings.provider_mode,
        "search_provider": settings.search_provider,
    }
