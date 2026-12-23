# DeepSeek Chat — 聊得清楚，想得明白

一个 DeepSeek 风格的聊天页面：React 前端 + FastAPI 后端 + MySQL，SSE 流式输出，支持深度思考、联网搜索、Markdown 流式渲染与模型切换。

## 一键启动（Docker）

```bash
cp .env.example .env      # 按需修改，默认 mock 模式无需任何 Key
docker compose up -d --build
# 浏览器打开 http://localhost:8080
```

## 本地开发（热更新）

```bash
bash scripts/dev-up.sh    # 起 MySQL 容器 + 后端 uvicorn + 前端 Vite
```

## 功能

| 功能 | 说明 |
|---|---|
| 登录 / 注册 | JWT + bcrypt |
| SSE 流式对话 | 自有事件协议，思考与正文分离 |
| 会话管理 | 列表 / 新建 / 重命名 / 删除 / 历史还原 |
| 深度思考 | 思考过程实时折叠面板 |
| 联网搜索 | Wikipedia → DuckDuckGo → 本地兜底，来源卡片 + 正文引用 |
| Markdown 流式渲染 | Streamdown，不完整语法安全渲染 |
| 模型切换 | DeepSeek-V4.1-Flash / DeepSeek-V4-Pro |

## 无 Key 也能演示

默认 `PROVIDER_MODE=mock`：Mock Provider 模拟真实的 SSE 事件序列，联网搜索走维基百科公开 API（真实网络请求）。配好真实 Key 后改 `PROVIDER_MODE=real` 即切到官方 API，代码无需改动。详见 `docs/07-无Key指南.md`。

## 文档

- `docs/01-需求规格.md` — 评分点与功能规格
- `docs/02-架构设计.md`
- `docs/03-API接口.md`
- `docs/04-开发计划.md`
- `docs/05-gitflow规范.md`
- `docs/06-验收清单.md` — 逐条对照评分表
- `docs/07-无Key指南.md`

## 分支模型

`main`（受保护，仅 PR 合入） ← `dev` ← `feature/*`。详见 `docs/05-gitflow规范.md`。
