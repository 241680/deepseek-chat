import asyncio
import logging
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from sse_starlette.sse import EventSourceResponse

from ..db import SessionLocal, get_db
from ..deps import get_current_user
from ..models import Conversation, Message, User
from ..providers import get_provider
from ..providers.base import MODEL_MAP
from ..schemas import ChatRequest

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["chat"])


def _history(db: Session, conversation_id: int) -> list[dict]:
    rows = db.scalars(
        select(Message).where(Message.conversation_id == conversation_id).order_by(Message.id)
    ).all()
    return [{"role": m.role, "content": m.content} for m in rows if m.content]


@router.post("/stream")
async def chat_stream(
    body: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = db.get(Conversation, body.conversation_id)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail="会话不存在")
    if body.model not in MODEL_MAP:
        raise HTTPException(status_code=400, detail="不支持的模型")

    # 落库用户消息；首条消息时把默认标题替换为首问截断
    user_msg = Message(
        conversation_id=conv.id,
        role="user",
        content=body.content,
        model=body.model,
        thinking=body.thinking,
        web_search=body.web_search,
    )
    db.add(user_msg)
    if conv.title == "新对话":
        title = body.content.strip().splitlines()[0][:24]
        conv.title = title or "新对话"
    db.commit()

    history = _history(db, conv.id)
    provider = get_provider()

    async def event_source() -> AsyncIterator[dict]:
        collected = {"content": "", "reasoning": "", "sources": None, "annotations": None}
        msg_id: int | None = None
        interrupted = False
        try:
            async for ev in provider.stream(
                messages=history,
                model=body.model,
                thinking=body.thinking,
                web_search=body.web_search,
            ):
                name, data = ev["event"], ev["data"]
                if name == "meta":
                    # 在此刻创建 assistant 占位行，便于中断时落库
                    with SessionLocal() as s:
                        assistant = Message(
                            conversation_id=conv.id,
                            role="assistant",
                            content="",
                            reasoning_content="",
                            model=body.model,
                            thinking=body.thinking,
                            web_search=body.web_search,
                        )
                        s.add(assistant)
                        s.commit()
                        msg_id = assistant.id
                    data = {**data, "message_id": msg_id, "conversation_id": conv.id}
                elif name == "reasoning_delta":
                    collected["reasoning"] += data.get("text", "")
                elif name == "content_delta":
                    collected["content"] += data.get("text", "")
                elif name == "search_result":
                    collected["sources"] = data.get("sources")
                elif name == "annotations":
                    collected["annotations"] = data.get("annotations")
                    collected["sources"] = collected["sources"] or data.get("sources")
                yield {"event": name, "data": _json(data)}
        except asyncio.CancelledError:
            interrupted = True
            logger.info("client disconnected, saving partial message")
            raise
        finally:
            if msg_id is not None:
                _persist(msg_id, collected, interrupted)

    return EventSourceResponse(event_source(), ping=15)


def _json(data) -> str:
    import json

    return json.dumps(data, ensure_ascii=False)


def _persist(message_id: int, collected: dict, interrupted: bool) -> None:
    try:
        with SessionLocal() as s:
            m = s.get(Message, message_id)
            if m is None:
                return
            m.content = collected["content"]
            m.reasoning_content = collected["reasoning"]
            m.sources = collected["sources"]
            m.annotations = collected["annotations"]
            m.interrupted = interrupted
            conv = s.get(Conversation, m.conversation_id)
            if conv is not None:
                from datetime import datetime, timezone

                conv.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)
            s.commit()
    except Exception:  # noqa: BLE001
        logger.exception("failed to persist assistant message %s", message_id)
