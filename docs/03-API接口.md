# 03 API 接口

Base URL：本地开发 `http://localhost:8000`，容器环境经 nginx 反代 `/api`。

认证：除注册/登录外均需 `Authorization: Bearer <token>`。

## 认证

### POST /api/auth/register
```json
{ "username": "alice", "password": "secret123" }
```
→ 200 `{ "token": "...", "user": { "id": 1, "username": "alice" } }`
→ 400 用户名已存在 / 字段非法

### POST /api/auth/login
同上入参 → 200 同上；401 用户名或密码错误

### GET /api/auth/me
→ 200 `{ "id": 1, "username": "alice" }`；401 未登录

## 会话

### GET /api/conversations
→ 200 `[{ "id": 1, "title": "你好", "updated_at": "..." }]`（仅本人，按 updated_at 倒序）

### POST /api/conversations
```json
{ "title": "可选" }
```
→ 201 会话对象；title 缺省为「新对话」

### PATCH /api/conversations/{id}
```json
{ "title": "新名字" }
```
→ 200 会话对象；404 不存在或非本人

### DELETE /api/conversations/{id}
→ 204；404 不存在或非本人

### GET /api/conversations/{id}/messages
→ 200 `[{ "id", "role", "content", "reasoning_content", "model", "thinking", "web_search", "sources", "annotations", "created_at" }]`

## 对话（SSE）

### POST /api/chat/stream
```json
{ "conversation_id": 1, "content": "介绍一下 DeepSeek", "model": "flash", "thinking": true, "web_search": true }
```
→ 200 `text/event-stream`，事件见 `02-架构设计.md`。错误以 `event: error` 下发。

### 停止生成
前端 `AbortController` 断开连接；后端捕获断连，把已生成内容落库并发送 `done{interrupted:true}`（若连接仍在）。

## 元信息

### GET /api/meta/models
→ 200
```json
{ "models": [
  { "key": "flash", "label": "DeepSeek-V4.1-Flash", "api_model": "deepseek-flash" },
  { "key": "v4-pro", "label": "DeepSeek-V4-Pro", "api_model": "deepseek-v4-pro" }
] }
```

## 错误格式
```json
{ "detail": "用户名或密码错误" }
```
401 未认证、403 无权限、404 不存在、400 参数错误、500 服务端异常。
