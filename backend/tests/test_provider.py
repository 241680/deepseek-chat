import asyncio

import pytest

from app.providers.mock import MockProvider
from app.search import LOCAL_FALLBACK, search_web


async def _collect(model="flash", thinking=False, web_search=False, q="什么是 SSE"):
    provider = MockProvider(search_provider="local", delay=0)
    events = []
    async for ev in provider.stream([{"role": "user", "content": q}], model, thinking, web_search):
        events.append(ev)
    return events


def test_mock_thinking_emits_reasoning_before_content():
    events = asyncio.run(_collect(thinking=True))
    names = [e["event"] for e in events]
    assert names[0] == "meta"
    assert "reasoning_delta" in names
    first_reasoning = names.index("reasoning_delta")
    first_content = names.index("content_delta")
    assert first_reasoning < first_content
    assert names[-1] == "done"


def test_mock_content_has_markdown_features():
    events = asyncio.run(_collect())
    text = "".join(e["data"]["text"] for e in events if e["event"] == "content_delta")
    assert "```python" in text
    assert "| --- |" in text
    assert "## " in text


def test_mock_web_search_events_ordered():
    events = asyncio.run(_collect(web_search=True))
    names = [e["event"] for e in events]
    assert "search_started" in names and "search_result" in names
    assert names.index("search_started") < names.index("search_result")
    assert names.index("search_result") < names.index("content_delta")
    sr = next(e for e in events if e["event"] == "search_result")
    assert sr["data"]["sources"]
    assert "provider" in sr["data"]
    assert "degraded" in sr["data"]


def test_mock_model_label_mapping():
    events = asyncio.run(_collect(model="v4-pro"))
    meta = events[0]["data"]
    assert meta["model_label"] == "DeepSeek-V4-Pro"


def test_annotations_only_when_web_search():
    events = asyncio.run(_collect(web_search=True))
    assert any(e["event"] == "annotations" for e in events)
    events = asyncio.run(_collect(web_search=False))
    assert not any(e["event"] == "annotations" for e in events)


def test_search_falls_back_to_local(monkeypatch):
    async def boom(*a, **k):
        raise RuntimeError("network down")

    monkeypatch.setattr("app.search._so360", boom)
    monkeypatch.setattr("app.search._bing", boom)
    monkeypatch.setattr("app.search._wikipedia", boom)
    monkeypatch.setattr("app.search._duckduckgo", boom)
    result = asyncio.run(search_web("deepseek", "so360"))
    assert result["provider"] == "local"
    assert result["degraded"] is True
    assert result["sources"] == LOCAL_FALLBACK
    assert len(result["errors"]) >= 3


@pytest.mark.asyncio
async def test_mock_is_async_iterable():
    provider = MockProvider(search_provider="local", delay=0)
    agen = provider.stream([{"role": "user", "content": "hi"}], "flash", False, False)
    first = await agen.__anext__()
    assert first["event"] == "meta"
