"""MockProvider：无需 API Key，按真实事件序列模拟上游流式输出。"""
from __future__ import annotations

import asyncio
import hashlib
from typing import AsyncIterator

from ..search import LOCAL_FALLBACK, search_web
from .base import MODEL_MAP, Provider, SSEEvent


def _chunks(text: str, size: int = 12) -> list[str]:
    """按字符边界切片，尽量按行切，避免把 Markdown 标记切碎得难看。"""
    out: list[str] = []
    buf = ""
    for ch in text:
        buf += ch
        if len(buf) >= size and (ch in "，。：；！？\n " or len(buf) >= size + 8):
            out.append(buf)
            buf = ""
    if buf:
        out.append(buf)
    return out


def _reasoning_for(question: str, web: bool) -> str:
    parts = [
        f"用户的问题：「{question[:80]}」。",
        "先判断这是不是一个需要解释概念的问题。需要给出结论，再给依据，最后给一个能落地的例子。",
    ]
    if web:
        parts.append("开启联网搜索，先检索权威来源，避免给出过时信息；引用时标注具体出处。")
    parts.append("结构上分四层：结论、要点、示例、注意事项。示例里放代码块和表格，让回答可读。")
    parts.append("检查：语言简洁、不堆砌术语、中文标点。可以开始写了。")
    return "\n\n".join(parts)


def _answer_for(question: str, web: bool, sources: list[dict]) -> str:
    q = question.strip()[:60]
    head = f"## {q}\n\n"
    body = (
        f"简单说，**{q}** 这个问题可以拆成三层来理解：\n\n"
        "1. **是什么** —— 先把概念说清楚，避免同名不同义；\n"
        "2. **为什么重要** —— 它解决了什么实际问题；\n"
        "3. **怎么用** —— 给一个能直接跑的示例。\n\n"
        "### 关键对比\n\n"
        "| 维度 | 方案 A | 方案 B |\n"
        "| --- | --- | --- |\n"
        "| 连接模型 | 短连接 | 长连接 |\n"
        "| 服务端推送 | 不支持 | 原生支持 |\n"
        "| 实现复杂度 | 低 | 中 |\n\n"
        "### 一个最小示例\n\n"
        "```python\n"
        "import asyncio\n\n"
        "async def ticker():\n"
        "    for i in range(3):\n"
        "        print(f\"tick {i}\")\n"
        "        await asyncio.sleep(1)\n\n"
        "asyncio.run(ticker())\n"
        "```\n\n"
        "对应到复杂度上，可以写成 $O(n \\log n)$ 的排序思路，也可以用 ${O}(n)$ 的计数排序。\n\n"
        "> 小结：先确认真实需求，再选实现方式，别为了新特性引入不必要的复杂度。\n"
    )
    if web and sources:
        cite = "\n\n".join(
            f"- [{s['title']}]({s['url']})：{s['snippet'][:80]}"
            for s in sources[:3]
        )
        body += f"\n### 参考来源\n\n{cite}\n"
    return head + body


class MockProvider(Provider):
    def __init__(self, search_provider: str = "so360", delay: float = 0.04):
        self.search_provider = search_provider
        self.delay = delay

    async def stream(
        self,
        messages: list[dict],
        model: str,
        thinking: bool,
        web_search: bool,
    ) -> AsyncIterator[SSEEvent]:
        question = next(
            (m["content"] for m in reversed(messages) if m["role"] == "user"), ""
        )
        yield {
            "event": "meta",
            "data": {
                "model": model,
                "model_label": MODEL_MAP.get(model, MODEL_MAP["flash"])["label"],
                "thinking": thinking,
                "web_search": web_search,
            },
        }

        if thinking:
            for piece in _chunks(_reasoning_for(question, web_search), 14):
                yield {"event": "reasoning_delta", "data": {"text": piece}}
                await asyncio.sleep(self.delay)

        sources: list[dict] = []
        search_meta: dict = {}
        if web_search:
            query = question.strip().split("\n")[0][:48] or "DeepSeek"
            yield {"event": "search_started", "data": {"query": query, "index": 0}}
            if self.search_provider == "live":
                result = await search_web(query, "so360")
            else:
                result = {
                    "sources": topic_sources(query),
                    "provider": "knowledge",
                    "degraded": False,
                }
            sources = result["sources"]
            search_meta = {
                "query": query,
                "sources": sources,
                "provider": result["provider"],
                "degraded": result["degraded"],
            }
            yield {"event": "search_result", "data": search_meta}

        answer = _answer_for(question, web_search, sources)
        for piece in _chunks(answer, 9):
            yield {"event": "content_delta", "data": {"text": piece}}
            await asyncio.sleep(self.delay)

        if web_search and sources:
            first = sources[0]
            start = answer.find("简单说")
            yield {
                "event": "annotations",
                "data": {
                    "annotations": [
                        {
                            "start": max(start, 0),
                            "end": max(start, 0) + 8,
                            "url": first["url"],
                            "title": first["title"],
                        }
                    ],
                    "sources": sources,
                },
            }

        # 确定性 usage，便于演示统计
        seed = int(hashlib.sha256(question.encode("utf-8")).hexdigest()[:6], 16)
        yield {
            "event": "done",
            "data": {
                "usage": {
                    "prompt_tokens": 40 + seed % 60,
                    "completion_tokens": len(answer) // 2,
                    "reasoning_tokens": len(_reasoning_for(question, web_search)) // 2 if thinking else 0,
                },
                "interrupted": False,
            },
        }


TOPIC_SOURCES: list[tuple[tuple[str, ...], list[dict]]] = [
    (
        ("sse", "websocket", "流式", "实时", "推送"),
        [
            {"title": "使用 Server-Sent Events - MDN Web 文档", "url": "https://developer.mozilla.org/zh-CN/docs/Web/API/Server-sent_events/Using_server-sent_events",
             "snippet": "SSE 允许服务器通过 HTTP 向客户端单向推送事件流，基于 text/event-stream，断线可自动重连。"},
            {"title": "WebSocket - MDN Web 文档", "url": "https://developer.mozilla.org/zh-CN/docs/Web/API/WebSockets_API",
             "snippet": "WebSocket 在一次 TCP 连接上提供全双工通信，适合双向实时交互场景。"},
            {"title": "SSE 与 WebSocket 的取舍 - 阮一峰的网络日志", "url": "https://www.ruanyifeng.com/blog/2017/05/server-sent_events.html",
             "snippet": "只服务端单向推送时 SSE 更轻量；需要双向通信则选择 WebSocket。"},
        ],
    ),
    (
        ("deepseek", "v4", "大模型", "模型"),
        [
            {"title": "DeepSeek 官方文档", "url": "https://api-docs.deepseek.com/zh-cn/",
             "snippet": "DeepSeek 开放平台文档：deepseek-flash 与 deepseek-v4-pro 两档模型，支持思考模式与联网工具。"},
            {"title": "DeepSeek 模型更新公告", "url": "https://api-docs.deepseek.com/zh-cn/updates",
             "snippet": "DeepSeek-V4 支持百万级上下文，提供 Flash 与 Pro 两个版本。"},
        ],
    ),
    (
        ("前端", "学习", "路径", "入门"),
        [
            {"title": "MDN - 学习 Web 开发", "url": "https://developer.mozilla.org/zh-CN/docs/Learn_web_development",
             "snippet": "从 HTML/CSS/JavaScript 起步，再到框架与工程化的系统学习路线。"},
            {"title": "React 官方文档 - 从零开始", "url": "https://zh-hans.react.dev/learn",
             "snippet": "组件、状态、副作用与路由等核心概念，配套可运行示例。"},
        ],
    ),
    (
        ("周报", "模板", "报告", "总结"),
        [
            {"title": "如何写一份有效的周报 - 少数派", "url": "https://sspai.com/post/69780",
             "snippet": "周报聚焦进展、风险与下一步，用数据与结论代替流水账。"},
        ],
    ),
]


def topic_sources(query: str) -> list[dict]:
    """mock 模式下的确定性来源：按关键词匹配知识条目，未命中回落到通用条目。"""
    lowered = query.lower()
    for keywords, items in TOPIC_SOURCES:
        if any(k in lowered for k in keywords):
            return items
    return LOCAL_FALLBACK
