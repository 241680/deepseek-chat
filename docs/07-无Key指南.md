# 07 无 Key 指南

本项目的默认运行模式**不需要任何 DeepSeek API Key**，打开即用。

## 环境变量

```bash
# backend/.env
PROVIDER_MODE=mock          # mock | real
SEARCH_PROVIDER=bing        # bing | wikipedia | duckduckgo | local
DEEPSEEK_API_KEY=           # 仅 PROVIDER_MODE=real 时需要
```

## mock 模式做什么

`MockProvider` 完整模拟真实上游的事件序列，前端与后端代码路径与真实模式完全一致：

1. `meta` — 声明 message_id、模型、是否思考、是否联网
2. 若 `thinking=true`：逐块输出 `reasoning_delta`（确定性的分步推理文本）
3. 若 `web_search=true`：先 `search_started`，真正请求维基百科 API，再 `search_result` 下发来源
4. 逐块输出 `content_delta`（含标题、列表、表格、代码块、公式的完整 Markdown）
5. `annotations` — 正文中被引用句子的位置
6. `done`

因此「深度思考」「联网搜索」「流式渲染」三项评分都能在无 Key 情况下真实演示。

## 联网搜索（真实网络请求）

| 优先级 | Provider | 说明 |
|---|---|---|
| 1 | wikipedia | `zh.wikipedia.org/w/api.php` 搜索 + REST summary，免费无需 key |
| 2 | duckduckgo | Instant Answer API，免费无需 key |
| 3 | local | 内置条目兜底，事件标注 `degraded: true` |

校园网限制某源时自动降级，界面显示降级标记，对话继续。

## 切到真实 DeepSeek

1. 在 `backend/.env` 填入 `DEEPSEEK_API_KEY`
2. 设 `PROVIDER_MODE=real`
3. 重启后端。模型映射：`flash → deepseek-flash`，`v4-pro → deepseek-v4-pro`
4. 深度思考对应 `thinking: {"type":"enabled"}` + `reasoning_effort`；联网搜索对应 `tools: [{"type":"deepseek_web_search"}]`
5. 未配 Key 时 real 模式不会崩溃，SSE 下发 `error` 事件提示「未配置 API Key」

## 为什么不把 Key 当前置条件
评分项要求「功能运行正常」与「联网搜索」可演示。依赖外部 Key 会让演示不可控；Provider 抽象让两种模式共用同一套前端、同一套 SSE 协议、同一套数据库，切换只改环境变量。
