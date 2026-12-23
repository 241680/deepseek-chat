import type { Source } from '../api'

type Props = { sources: Source[]; provider?: string; degraded?: boolean; query?: string }

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export default function SourceCards({ sources, provider, degraded, query }: Props) {
  if (!sources?.length) return null
  return (
    <div className="sources">
      <div className="sources-head">
        <span className="sources-icon">🌐</span>
        <span>
          {query ? <>搜索「{query}」，</> : null}找到 {sources.length} 个来源
        </span>
        {provider && <span className="badge">{provider}</span>}
        {degraded && <span className="badge warn">降级</span>}
      </div>
      <ul className="source-list">
        {sources.slice(0, 5).map((s, i) => (
          <li key={`${s.url}-${i}`}>
            <a href={s.url} target="_blank" rel="noreferrer noopener">
              <span className="source-index">{i + 1}</span>
              <span className="source-text">
                <span className="source-title">{s.title || host(s.url)}</span>
                <span className="source-host">{host(s.url)}</span>
                {s.snippet && <span className="source-snippet">{s.snippet}</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
