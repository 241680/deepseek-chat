# DeepSeek 聊天页面 实施计划

> **给执行者：** 逐任务执行，勾选复选框。每完成一个 feature 分支即合并回 dev，保持可启动状态。

**目标：** 交付一个可直接演示的 DeepSeek 风格聊天应用，逐条覆盖评分表，11:30 前完成。

**架构：** 单仓库；FastAPI 后端代理 Provider 并将上游增量规范化为自有 SSE 事件，落库思考/正文/来源/引用；React 前端手写 SSE 解析 + Streamdown 流式 Markdown；MySQL 8；nginx 托管前端并反代 SSE。

**技术栈：** React 19 + Vite + TS、FastAPI + SQLAlchemy 2 + PyMySQL + PyJWT + bcrypt、MySQL 8、Docker Compose。

**Spec：** `docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`

## 全局约束

- 模型档位：`flash → deepseek-flash`，`v4-pro → deepseek-v4-pro`；前端展示名 `DeepSeek-V4.1-Flash` / `DeepSeek-V4-Pro`。
- `PROVIDER_MODE=mock` 为默认，`real` 才调官方 API；任何代码路径不得要求 Key。
- `SEARCH_PROVIDER=wikipedia|duckduckgo|local`，按序降级。
- 表结构用 `Base.metadata.create_all` 于启动时建表（演示范围，不做 Alembic 迁移）。
- 所有功能分支从 `dev` 拉出，完成后 `git merge --no-ff` 回 `dev`；`main` 只接受 PR 合并。
- 密钥、`.env` 不入库；`backend/.env.example` 入库。
- SSE 事件名固定：`meta / reasoning_delta / search_started / search_result / content_delta / annotations / done / error`。

## Review Focus

1. 客户端中途断开：后端必须捕获 `CancelledError` 并把已生成内容落库，不能留下空消息。
2. 未登录或 token 过期访问 `/api/*`：返回 401 JSON 而非 500，前端跳登录页。
3. 删除当前打开的会话：前端必须清空右侧视图并选中相邻会话，不能 404 报错。
4. 连续快速发送两条消息：第二条必须排队或被禁用按钮拒绝，不能并发写乱同一会话。
5. 流式中的不完整 Markdown（未闭合代码块/表格）：渲染不得报错或白屏。
6. 搜索服务不可达：必须降级到下一 provider 并在 `search_result` 标注 `degraded`，对话继续。

---

### Task 1: 仓库骨架与文档（feature/repo-scaffold）

**文件：** 创建 `.gitignore`、`README.md`、`docs/01-需求规格.md` ~ `docs/07-无Key指南.md`、`docs/evidence/README.md`

- [ ] `git init`，`main` 初始提交仅含 README/.gitignore/docs 占位
- [ ] 从 main 建 `dev`；从 dev 建 `feature/repo-scaffold`
- [ ] 写七份文档初稿并提交
- [ ] `git checkout dev && git merge --no-ff feature/repo-scaffold`

### Task 2: 后端初始化与认证（feature/auth）

**文件：** `backend/requirements.txt`、`backend/app/{config,db,models,schemas,security,deps,main}.py`、`backend/app/routers/auth.py`、`backend/.env.example`、`backend/tests/test_auth.py`

**接口：**
- `POST /api/auth/register {username,password} -> {token,user}`；`POST /api/auth/login -> {token,user}`；`GET /api/auth/me`
- `security.hash_password(str)->str`、`verify_password(str,str)->bool`、`create_token(user_id:int)->str`

- [ ] 写认证测试：注册成功、重复用户名 400、错误密码 401、无 token 访问 me 401
- [ ] 实现 model `User(id,username unique,password_hash,created_at)` + JWT HS256 7天
- [ ] `pytest -q` 通过；`uvicorn` 启动后 curl 冒烟
- [ ] 合并回 dev

### Task 3: 会话管理（feature/conversations）

**文件：** `backend/app/models.py`(改)、`routers/conversations.py`、`tests/test_conversations.py`

**接口：**
- `GET /api/conversations -> [{id,title,updated_at}]`（仅本人）
- `POST /api/conversations {title?} -> conversation`；`PATCH {id} {title}`；`DELETE {id} -> 204`
- `GET /api/conversations/{id}/messages -> [message]`
- 模型 `Conversation(id,user_id,title,created_at,updated_at)`、`Message(id,conversation_id,role,content,reasoning_content,model,thinking,web_search,sources JSON,annotations JSON,created_at)`

- [ ] 测试：非本人会话 403/404；重命名生效；删除级联消息
- [ ] 实现 CRUD，标题缺省时首条用户消息截 20 字
- [ ] 合并回 dev

### Task 4: Provider 与检索（feature/provider）

**文件：** `backend/app/providers/{base,mock,deepseek}.py`、`backend/app/search.py`、`tests/test_provider.py`

**接口：**
- `Provider.stream(messages, model, thinking, web_search) -> AsyncIterator[Event]`
- `Event = {"event": str, "data": dict}`
- `search_web(query, provider) -> {"sources":[{title,url,snippet}], "provider":str, "degraded":bool}`

- [ ] 测试 Mock：thinking=True 时先 reasoning_delta 再 content_delta；含表格/代码块；web_search=True 时 search_result 先于 content_delta
- [ ] 测试搜索降级：wikipedia 抛错 → duckduckgo → local，`degraded=True`
- [ ] 实现 MockProvider（节奏 ~40ms/块）与 DeepSeekProvider（openai SDK，`thinking`/`reasoning_effort`/`tools=[{"type":"deepseek_web_search"}]`，末帧 `server_tool_calls`/`annotations`）
- [ ] 合并回 dev

### Task 5: SSE 对话接口（feature/chat-sse）

**文件：** `backend/app/routers/chat.py`、`backend/app/routers/meta.py`、`tests/test_chat_sse.py`

**接口：**
- `POST /api/chat/stream {conversation_id, content, model:"flash"|"v4-pro", thinking:bool, web_search:bool}` → `text/event-stream`
- `GET /api/meta/models -> {models:[{key,label,available}]}`
- 落库：先插 user 消息，结束后插 assistant 消息（含 reasoning/sources/annotations）；断连时落部分内容

- [ ] 测试：解析 SSE 事件序列顺序、`done` 最后出现、断连后仍落库
- [ ] 实现；`EventSourceResponse` + `client_disconnected` 时保存 partial
- [ ] curl 冒烟：`curl -N -X POST .../chat/stream`
- [ ] 合并回 dev

### Task 6: 前端初始化与登录（feature/frontend-auth）

**文件：** `frontend/{package.json,vite.config.ts,index.html,tsconfig.json}`、`src/{main.tsx,App.tsx,api.ts}`、`src/components/{AuthPage,Sidebar,ChatView,MessageItem,ReasoningPanel,SourceCards,Composer,ModelSwitch}.tsx`、`src/styles.css`

- [ ] `npm create vite` + 装 `streamdown @streamdown/code`，配置 `/api` 代理到 8000
- [ ] 登录/注册页，token 存 localStorage，401 自动跳登录
- [ ] 合并回 dev

### Task 7: 聊天界面与流式渲染（feature/frontend-chat）

- [ ] 手写 `fetch+ReadableStream` SSE 解析，按事件分发到思考/正文/来源
- [ ] Streamdown `isAnimating` 渲染正文；思考面板独立折叠；来源卡片可点；停止按钮 abort
- [ ] 会话栏：新建/重命名/删除/切换；模型切换与两个开关
- [ ] 浏览器走查四条 Review Focus 项
- [ ] 合并回 dev

### Task 8: Docker 容器化（feature/docker-deploy）

**文件：** `backend/Dockerfile`、`frontend/Dockerfile`、`frontend/nginx.conf`、`docker-compose.yml`、`.env.example`、`scripts/dev-up.sh`

- [ ] 三容器 compose：mysql(healthcheck) + backend(depends_on healthy) + frontend(nginx, proxy_buffering off)
- [ ] `docker compose up -d --build` 后浏览器可用、SSE 不缓冲
- [ ] `docker ps`/`docker images` 输出存 `docs/evidence/docker.txt`
- [ ] 合并回 dev

### Task 9: 验收与交付证据（feature/docs-evidence）

- [ ] 冒烟脚本 `scripts/smoke.sh`：注册→登录→建会话→SSE→重命名→删除
- [ ] `docs/06-验收清单.md` 逐条对应 50+50 分
- [ ] 证据：`git log --graph` → `docs/evidence/git-graph.txt`；gh 配置 JSON；PR 输出
- [ ] dev 推远程；PR 合 main；main 保护规则截图
- [ ] 合并回 dev 并完成 PR
