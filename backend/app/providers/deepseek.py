"""DeepSeekProvider：真实官方 API（需 DEEPSEEK_API_KEY + PROVIDER_MODE=real）。"""
from __future__ import annotations

import logging
from typing import AsyncIterator

from openai import AsyncOpenAI
from openai import AuthenticationError, BadRequestError

from ..config import settings
from .base import MODEL_MAP, Provider, SSEEvent

logger = logging.getLogger(__name__)


class DeepSeekProvider(Provider):
    def __init__(self, api_key: str | None = None, base_url: str | None = None):
        self.api_key = api_key if api_key is not None else settings.deepseek_api_key
        self.base_url = base_url or settings.deepseek_base_url

    def _client(self) -> AsyncOpenAI:
        if not self.api_key:
            raise RuntimeError("未配置 DEEPSEEK_API_KEY（当前为 real 模式）")
        return AsyncOpenAI(api_key=self.api_key, base_url=self.base_url, timeout=120.0)

    async def stream(
        self,
        messages: list[dict],
        model: str,
        thinking: bool,
        web_search: bool,
    ) -> AsyncIterator[SSEEvent]:
        api_model = MODEL_MAP.get(model, MODEL_MAP["flash"])["api_model"]
        yield {
            "event": "meta",
            "data": {
                "model": model,
                "model_label": MODEL_MAP.get(model, MODEL_MAP["flash"])["label"],
                "thinking": thinking,
                "web_search": web_search,
            },
        }

        payload: dict = {
            "model": api_model,
            "messages": messages,
            "stream": True,
            "stream_options": {"include_usage": True},
            "thinking": {"type": "enabled" if thinking else "disabled"},
            "reasoning_effort": "high" if thinking else "none",
        }
        tools: list[dict] = []
        if web_search:
            tools.append({"type": "deepseek_web_search"})
        if tools:
            payload["tools"] = tools

        try:
            client = self._client()
            stream = await client.chat.completions.create(**payload)
        except RuntimeError as exc:
            yield {"event": "error", "data": {"code": "no_api_key", "message": str(exc)}}
            return
        except AuthenticationError as exc:
            yield {"event": "error", "data": {"code": "auth_error", "message": f"API Key 无效：{exc}"}}
            return
        except BadRequestError as exc:
            yield {
                "event": "error",
                "data": {"code": "bad_request", "message": f"请求被拒绝：{exc.message}"},
            }
            return
        except Exception as exc:  # noqa: BLE001
            yield {"event": "error", "data": {"code": "upstream_error", "message": str(exc)}}
            return

        search_meta_yielded = False
        usage: dict = {}
        final_annotations: list = []
        final_sources: list = []

        async for chunk in stream:
            if getattr(chunk, "usage", None):
                usage = {
                    "prompt_tokens": chunk.usage.prompt_tokens,
                    "completion_tokens": chunk.usage.completion_tokens,
                }
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            rc = getattr(delta, "reasoning_content", None)
            if rc:
                yield {"event": "reasoning_delta", "data": {"text": rc}}
            if delta.content:
                yield {"event": "content_delta", "data": {"text": delta.content}}

            event = getattr(chunk, "server_tool_event", None)
            if event:
                etype = event.get("type") if isinstance(event, dict) else getattr(event, "type", None)
                if etype == "call_started":
                    call = event.get("call", {}) if isinstance(event, dict) else {}
                    action = call.get("action", {}) if isinstance(call, dict) else {}
                    queries = action.get("queries") or ([action["query"]] if action.get("query") else [])
                    for q in queries:
                        yield {"event": "search_started", "data": {"query": q, "index": 0}}
                elif etype == "call_completed":
                    call = event.get("call", {}) if isinstance(event, dict) else {}
                    if call.get("sources"):
                        final_sources.extend(call["sources"])
                        yield {
                            "event": "search_result",
                            "data": {
                                "query": "",
                                "sources": call["sources"],
                                "provider": "deepseek",
                                "degraded": call.get("status") == "failed",
                            },
                        }
                        search_meta_yielded = True

            # 末帧带完整 annotations / server_tool_calls
            anns = getattr(delta, "annotations", None)
            if anns:
                final_annotations = [
                    a.get("url_citation") if isinstance(a, dict) else a for a in anns
                ]
            stc = getattr(delta, "server_tool_calls", None)
            if stc:
                for step in stc:
                    for call in step.get("calls", []):
                        if call.get("sources"):
                            final_sources.extend(call["sources"])

        if not search_meta_yielded and final_sources:
            yield {
                "event": "search_result",
                "data": {
                    "query": "",
                    "sources": final_sources,
                    "provider": "deepseek",
                    "degraded": False,
                },
            }
        if final_annotations:
            yield {
                "event": "annotations",
                "data": {"annotations": final_annotations, "sources": final_sources},
            }
        yield {"event": "done", "data": {"usage": usage, "interrupted": False}}
