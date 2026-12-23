# DeepSeek 聊天页面 — 设计文档

日期：2026-12-23
状态：待批准
交付截止：2026-12-23 11:30

## 1. 意图与背景

做一套可演示、可评分的 DeepSeek 风格聊天页面，逐条覆盖技能试题的两部分评分项：

- 开发规范（50 分）：前后端分离初始化、规格与计划文档、gitflow（main/dev/feature）、dev 验收后 PR 合 main、main 分支保护、Docker 容器化与 compose 三容器编排。
- 开发任务（50 分）：登录注册、SSE 流式对话、Markdown 流式渲染、深度思考、联网搜索、会话管理、模型切换。

使用场景：在教室/评审现场启动，用真实交互演示上述功能，并可现场查看提交历史与 PR。

## 2. 目标

1. 一个 `docker compose up` 就能起前端、后端、MySQL 三个容器，浏览器直接可用。
2. 无 DeepSeek API Key 的情况下也能完整演示：Mock Provider 模拟真实的 SSE 事件序列；联网搜索走维基百科公开 API（免费、真实网络请求），失败降级 DuckDuckGo Instant Answer，再降级本地知识兜底。
3. 有真实 Key 时只改 `.env`（`PROVIDER_MODE=real`）即切换到官方 API，无需改代码。
4. 每条消息持久化：模型、是否思考、思考全文、是否联网、搜索来源、正文引用，刷新页面可完整还原历史。
5. 开发全程基于 dev 和 feature 分支；本机随时可启动测试（热更新模式与容器模式都提供）。

## 3. 非目标

- 不做多用户协作、分享链接、语音、图片上传。
- 不做管理后台、用量计费统计。
- 不做 DeepSeek 官方 `title` 自动命名（改为前端首条用户消息截断生成标题，降低对上游的依赖）——这是有意的取舍，见 §7。
- 不做移动端深度适配，只保证窄屏可用。

## 4. 反面目标（做了就算失败）

- 演示时出现 500 或白屏；任何一个评分项只能"看代码"不能"看效果"。
- main 分支上出现直接提交；feature 合并绕过 PR。
- 密钥出现在仓库历史或前端 bundle 中。
- 流式渲染时 Markdown 闪烁、代码块错位，或思考内容与正文混在一起。
- 删除会话后侧栏残留、重命名不生效等状态不一致。

## 5. 约束

- 技术栈固定：React（Vite + TS）、FastAPI、MySQL 8。
- Windows 11 本机；Node 24 / Python 3.13 / Docker 29 已装；本机无 MySQL 服务，开发期用 Docker `mysql:8` 容器。
- 无 API Key（用户明确要求不依赖）。真实 Provider 代码保留但默认不启用。
- 时间硬约束：11:30 前完成。因此测试以端到端冒烟为主（curl + 浏览器走查），不做大规模单元测试覆盖。

## 6. 方案选择

| 方案 | 说明 | 结论 |
|---|---|---|
| A. 单仓库 + 后端代理 SSE（选中） | 浏览器只访问本后端；后端调 Provider，把上游增量重新规范化为自有事件；密钥只在后端 | 保留 |
| B. 前端直连 DeepSeek | 密钥暴露在浏览器；CORS；思考内容难落库；无法在 Mock 模式下工作 | 淘汰 |
| C. Next.js 全栈一体 | 不满足"React + FastAPI"两条技术栈评分项 | 淘汰 |
| D. 前后端双仓库 | 分支保护、PR 流程要做两遍，演示与评分更乱 | 淘汰 |

**选中 A。** 理由：满足评分项、无 Key 可演示、流式与持久化最好控制、容器化只编排一个 compose。

## 7. 已定的实现决策

### 7.1 结构

```
deepseek-chat/
├─ backend/            FastAPI + SQLAlchemy 2 + PyMySQL + PyJWT + bcrypt
├─ frontend/           React 19 + TS + Vite + Streamdown（流式 Markdown）
├─ docs/               01 规格 / 02 架构 / 03 API / 04 计划 / 05 gitflow / 06 验收 / 07 无 Key 指南
├─ scripts/            dev-up / smoke 脚本
├─ docker-compose.yml  mysql8 + backend + frontend(nginx)
└─ README.md
```

### 7.2 后端

- 同步 SQLAlchemy + `mysql+pymysql`：比异步驱动少一层复杂度，压测不在本次范围。
- 认证：注册/登录返回 JWT，`Authorization: Bearer`；密码 bcrypt 哈希。token 存 localStorage（演示场景，接受 XSS 风险，README 中注明）。
- 表结构：
  - `users(id, username unique, password_hash, created_at)`
  - `conversations(id, user_id fk, title, created_at, updated_at)`
  - `messages(id, conversation_id fk, role, content, reasoning_content, model, thinking, web_search, sources JSON, annotations JSON, created_at)`
  - `sources` 存搜索来源数组（title/url/snippet），`annotations` 存正文引用位置（start/end/url）。
- 接口（详见 docs/03）：
  - `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me`
  - `GET/POST /api/conversations`、`PATCH/DELETE /api/conversations/{id}`
  - `GET /api/conversations/{id}/messages`
  - `POST /api/chat/stream`（SSE）：body = conversation_id, content, model, thinking, web_search
  - `GET /api/meta/models` 返回 flash / v4-pro 两档
- SSE 事件协议（自有）：
  - `meta`（message_id、模型、是否思考/联网）
  - `reasoning_delta`（思考增量）
  - `search_started` / `search_result`（查询词、来源列表）
  - `content_delta`（正文增量）
  - `annotations`（正文引用）
  - `done`（usage、耗时）
  - `error`
- 停止生成：前端 abort fetch，后端捕获 `CancelledError`/断连，把已生成部分落库并标记 interrupted。

### 7.3 Provider 抽象（可插拔，详见 docs/07）

- `PROVIDER_MODE=mock|real`，`SEARCH_PROVIDER=wikipedia|duckduckgo|local`。
- `MockProvider`：按用户问题生成确定性的思考文本、正文 Markdown（含标题、列表、表格、代码块、公式），按 token 节奏 yield 增量；若开启联网，先调搜索、再输出"基于来源的回答"并在最终事件带 sources/annotations。
- `DeepSeekProvider`：保留完整真实实现（openai SDK，`model=deepseek-flash|deepseek-v4-pro`，`thinking={"type":"enabled"}`，`reasoning_effort`，`tools=[{"type":"deepseek_web_search"}]`，处理 `delta.reasoning_content` 和末帧 `server_tool_calls`/`annotations`）。无 Key 时报清晰错误，不崩溃。
- 搜索：Wikipedia（`zh.wikipedia.org/w/api.php` search + REST summary）→ 失败降级 DuckDuckGo Instant Answer API → 再失败用本地预置条目并标记 `degraded`。

### 7.4 前端

- 布局：左侧会话栏（新建、列表、重命名、删除），右侧聊天区，顶部模型开关，输入区带"深度思考""联网搜索"两个开关。
- 流式：`fetch` + `ReadableStream` 手写 SSE 解析（不依赖 EventSource，因为要 POST + 自定义 header）。
- 渲染：Streamdown（`isAnimating` 流式、`parseIncompleteMarkdown`、代码高亮插件）；思考区独立折叠面板（默认展开、生成中实时增长，结束后可收起）；来源卡片可点击。
- 状态：React 内 useState/context，不引入重型状态库；会话列表 TanStack 风格手写 hooks 即可，不引入额外依赖。
- 样式：CSS 变量 + 手写样式表，深色侧栏/浅色主区，接近 DeepSeek 官网气质；不引入 UI 组件库（省时、可控）。

### 7.5 容器化

- `backend/Dockerfile`：python:3.12-slim，装依赖，`uvicorn` 启动。
- `frontend/Dockerfile`：node:20-alpine 构建产物 → nginx:alpine；`nginx.conf` 托管静态文件并反代 `/api` 与 SSE（`proxy_buffering off`）。
- `docker-compose.yml`：mysql（healthcheck + 持久化卷）+ backend（依赖 mysql 健康）+ frontend（80:80）；环境变量走 `.env`。

### 7.6 分支与交付

- gitflow：`main`（保护，禁止直推/删除、必须 PR）→ `dev` → `feature/*`。所有功能从 dev 拉 feature，完成后合回 dev；dev 验收后 PR 合 main。
- 本机 `gh` 登录完成后：建 public 仓库，设 main 保护规则（禁止 force push/删除、要求 PR），推送 dev，提 PR。

## 8. 交给实现者的空间

- Mock 文案的具体内容、组件文件拆分粒度、CSS 具体数值、错误提示文案。
- 若 Streamdown 在 Vite 下出现 CSS/SSR 兼容问题，允许退回 `react-markdown + remark-gfm` 并重写流式渲染层（保持"增量渲染"行为）。
- 若 Wikipedia 接口在校园网被限，允许直接以 DuckDuckGo + local 组合作为默认演示路径，并在验收文档写明。

## 9. 风险与应对

| 风险 | 应对 |
|---|---|
| 2 小时工期 | 先跑通核心交互再补 Docker 与文档细节；每个 feature 分支结束即留可启动状态 |
| Docker 引擎未就绪 | 引擎启动期间先本地跑 MySQL 容器 + uvicorn + vite；compose 最后验证 |
| `gh` 登录未完成 | 本地完成 gitflow，远程步骤一旦登录立即执行，PR 内容预先写好 |
| Streamdown 流式兼容 | 备用 react-markdown 方案，见 §8 |
