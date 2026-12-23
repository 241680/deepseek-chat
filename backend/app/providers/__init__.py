from ..config import settings
from .base import MODEL_MAP, Provider, SSEEvent
from .deepseek import DeepSeekProvider
from .mock import MockProvider


def get_provider() -> Provider:
    if settings.provider_mode == "real":
        return DeepSeekProvider()
    return MockProvider(search_provider=settings.search_provider)


__all__ = [
    "MODEL_MAP",
    "Provider",
    "SSEEvent",
    "DeepSeekProvider",
    "MockProvider",
    "get_provider",
]
