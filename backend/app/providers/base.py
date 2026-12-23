"""Provider 抽象：把上游增量统一成自有事件。"""
from __future__ import annotations

from typing import AsyncIterator, Protocol, TypedDict


class SSEEvent(TypedDict):
    event: str
    data: dict


class Provider(Protocol):
    async def stream(
        self,
        messages: list[dict],
        model: str,
        thinking: bool,
        web_search: bool,
    ) -> AsyncIterator[SSEEvent]: ...


MODEL_MAP: dict[str, dict[str, str]] = {
    "flash": {"label": "DeepSeek-V4.1-Flash", "api_model": "deepseek-flash"},
    "v4-pro": {"label": "DeepSeek-V4-Pro", "api_model": "deepseek-v4-pro"},
}
