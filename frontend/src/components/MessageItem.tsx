import type { Annotation, Message, Source } from '../api'
import ReasoningPanel from './ReasoningPanel'
import SourceCards from './SourceCards'
import MarkdownBlocks from './MarkdownBlocks'

type Props = {
  message: Message
  streaming?: boolean
  searchMeta?: { query?: string; provider?: string; degraded?: boolean; sources?: Source[] }
}

/**
 * 把正文中的引用位置插入可点击角标 `<sup class="cite" data-url=...>`。
 * 插入点优先取最近的完整句子/段落边界，避免切断 Markdown 语法。
 */
function injectCitations(text: string, annotations: Annotation[] | null): string {
  if (!annotations?.length || !text) return text
  const marks = annotations
    .filter((a) => Number.isFinite(a.start))
    .map((a, i) => ({
      at: Math.max(0, Math.min(a.end, text.length)),
      url: a.url,
      title: a.title ?? a.url,
      n: i + 1,
    }))
    .sort((a, b) => b.at - a.at)

  let out = text
  for (const m of marks) {
    let at = m.at
    // 回退到标点或换行之后，确保角标落在词/句边界
    while (at > 0 && !/[\s，。；：、\n]/.test(out[at - 1])) at--
    if (at === 0) continue
    const tag = `<sup class="cite" data-url="${m.url.replace(/"/g, '&quot;')}">[${m.n}]</sup>`
    out = out.slice(0, at) + tag + out.slice(at)
  }
  return out
}

export default function MessageItem({ message, streaming, searchMeta }: Props) {
  const isUser = message.role === 'user'
  const activeSearch = searchMeta?.sources ?? message.sources ?? []

  if (isUser) {
    return (
      <div className="msg user">
        <div className="bubble">{message.content}</div>
      </div>
    )
  }

  const rendered = injectCitations(message.content, message.annotations ?? null)
  const showSources = activeSearch.length > 0
  const waitingForFirstToken = !!streaming && !message.content && !message.reasoning_content

  return (
    <div className="msg assistant">
      <div className="avatar" aria-hidden>◈</div>
      <div className="msg-body">
        {message.reasoning_content && (
          <ReasoningPanel
            text={message.reasoning_content}
            streaming={!!streaming && !message.content}
          />
        )}

        {showSources && (
          <SourceCards
            sources={activeSearch}
            provider={searchMeta?.provider ?? (message.web_search ? 'web' : undefined)}
            degraded={searchMeta?.degraded}
            query={searchMeta?.query}
          />
        )}

        {message.content ? (
          <div
            className="markdown"
            onClick={(e) => {
              const el = (e.target as HTMLElement).closest('.cite') as HTMLElement | null
              if (el?.dataset.url) window.open(el.dataset.url, '_blank', 'noopener,noreferrer')
            }}
          >
            <MarkdownBlocks content={rendered} streaming={!!streaming} />
            {streaming && <span className="caret">▍</span>}
          </div>
        ) : waitingForFirstToken ? (
          <div className="thinking-placeholder">
            <span className="dots" />
            <span>正在生成…</span>
          </div>
        ) : (
          <p className="muted">（无内容）</p>
        )}

        {message.interrupted && <p className="interrupted">· 生成已停止</p>}

        {!streaming && message.content && (
          <div className="msg-meta">
            <span>{message.model === 'v4-pro' ? 'DeepSeek-V4-Pro' : 'DeepSeek-V4.1-Flash'}</span>
            {message.thinking && <span>深度思考</span>}
            {message.web_search && <span>联网搜索</span>}
          </div>
        )}
      </div>
    </div>
  )
}
