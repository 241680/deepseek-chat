"""联网搜索：真实网络请求，多源自动降级，全部无需 Key。

实测网络环境：Wikipedia / DuckDuckGo 不可达，Bing 可用，故默认链为
bing -> wikipedia -> duckduckgo -> local。可用 SEARCH_PROVIDER 覆盖起点。
"""
from __future__ import annotations

import html
import logging
import re

import httpx

logger = logging.getLogger(__name__)

UA = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
    )
}

LOCAL_FALLBACK: list[dict] = [
    {
        "title": "DeepSeek 官方文档",
        "url": "https://api-docs.deepseek.com/zh-cn/",
        "snippet": "DeepSeek 开放平台 API 文档，包含模型、思考模式、联网工具等说明。",
    },
    {
        "title": "DeepSeek（维基百科）",
        "url": "https://zh.wikipedia.org/wiki/DeepSeek",
        "snippet": "DeepSeek 是一家中国人工智能公司，以开源大语言模型闻名。",
    },
    {
        "title": "大型语言模型（维基百科）",
        "url": "https://zh.wikipedia.org/wiki/大型语言模型",
        "snippet": "大型语言模型是基于 Transformer 架构、在海量文本上预训练的神经网络模型。",
    },
]


def _strip_tags(text: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", text)).strip()


async def _bing(query: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=10.0, headers=UA, follow_redirects=True) as client:
        r = await client.get(
            "https://www.bing.com/search", params={"q": query, "setlang": "zh-CN", "count": 8}
        )
        r.raise_for_status()

    blocks = re.findall(r'<li class="b_algo".*?</li>', r.text, re.S)
    sources: list[dict] = []
    for block in blocks:
        m_link = re.search(r'<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', block, re.S)
        if not m_link:
            continue
        url = html.unescape(m_link.group(1))
        title = _strip_tags(m_link.group(2))
        m_snip = re.search(r'<p[^>]*>(.*?)</p>', block, re.S)
        snippet = _strip_tags(m_snip.group(1))[:220] if m_snip else ""
        if url.startswith("http") and title:
            sources.append({"title": title, "url": url, "snippet": snippet})
        if len(sources) >= 4:
            break
    if not sources:
        raise ValueError("bing: no parseable results")
    return sources


async def _wikipedia(query: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=8.0, headers=UA, follow_redirects=True) as client:
        r = await client.get(
            "https://zh.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "list": "search",
                "srsearch": query,
                "format": "json",
                "srlimit": 4,
                "utf8": 1,
            },
        )
        r.raise_for_status()
    hits = r.json().get("query", {}).get("search", [])
    if not hits:
        raise ValueError("wikipedia: no hits")
    return [
        {
            "title": h["title"],
            "url": "https://zh.wikipedia.org/wiki/" + h["title"].replace(" ", "_"),
            "snippet": _strip_tags(h.get("snippet", ""))[:200],
        }
        for h in hits[:4]
    ]


async def _duckduckgo(query: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=8.0, headers=UA, follow_redirects=True) as client:
        r = await client.get(
            "https://api.duckduckgo.com/",
            params={"q": query, "format": "json", "no_html": 1, "skip_disambig": 1},
        )
        r.raise_for_status()
    data = r.json()
    sources = []
    if data.get("AbstractText"):
        sources.append(
            {
                "title": data.get("Heading") or query,
                "url": data.get("AbstractURL") or "https://duckduckgo.com/",
                "snippet": data["AbstractText"][:200],
            }
        )
    for topic in data.get("RelatedTopics", [])[:3]:
        if isinstance(topic, dict) and topic.get("Text"):
            sources.append(
                {
                    "title": topic.get("Text", "")[:60],
                    "url": topic.get("FirstURL") or "https://duckduckgo.com/",
                    "snippet": topic.get("Text", "")[:200],
                }
            )
    if not sources:
        raise ValueError("duckduckgo: no results")
    return sources


PROVIDER_FNS: dict[str, str] = {
    "bing": "_bing",
    "wikipedia": "_wikipedia",
    "duckduckgo": "_duckduckgo",
}


async def search_web(query: str, preferred: str = "bing") -> dict:
    """按序尝试搜索源；失败记录到 errors 并降级到下一个，最终回落本地条目。"""
    if preferred == "local":
        return {
            "sources": LOCAL_FALLBACK,
            "provider": "local",
            "degraded": True,
            "errors": ["local: configured"],
        }

    chain = ["bing", "wikipedia", "duckduckgo"]
    if preferred in chain:
        chain.remove(preferred)
        chain.insert(0, preferred)

    errors: list[str] = []
    for name in chain:
        try:
            fn = globals()[PROVIDER_FNS[name]]
            sources = await fn(query)
            return {
                "sources": sources,
                "provider": name,
                "degraded": bool(errors),
                "errors": errors,
            }
        except Exception as exc:  # noqa: BLE001
            reason = f"{type(exc).__name__}: {exc}" if str(exc) else type(exc).__name__
            logger.warning("search provider %s failed: %s", name, reason)
            errors.append(f"{name}: {reason}")

    return {
        "sources": LOCAL_FALLBACK,
        "provider": "local",
        "degraded": True,
        "errors": errors,
    }
