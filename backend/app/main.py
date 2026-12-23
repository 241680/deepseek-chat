import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import Base, engine
from .routers import auth, chat, conversations, meta

logging.basicConfig(level=logging.INFO)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 演示范围：直接建表，生产应使用 Alembic 迁移；容器启动时等待 MySQL 就绪
    for attempt in range(15):
        try:
            Base.metadata.create_all(bind=engine)
            logging.info("database ready")
            break
        except Exception as exc:  # noqa: BLE001
            logging.warning("db not ready (%s): %s", attempt, exc)
            time.sleep(2)
    yield


app = FastAPI(title="DeepSeek Chat API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    logging.exception("unhandled error on %s", request.url.path)
    return JSONResponse(status_code=500, content={"detail": "服务端异常"})


@app.get("/api/health")
def health():
    return {"ok": True, "ts": int(time.time()), "mode": settings.provider_mode}


app.include_router(auth.router)
app.include_router(conversations.router)
app.include_router(chat.router)
app.include_router(meta.router)
