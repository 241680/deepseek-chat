import { useEffect, useRef } from 'react'
import ModelSwitch from './ModelSwitch'
import type { ModelInfo } from '../api'

type Props = {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  onStop: () => void
  streaming: boolean
  thinking: boolean
  webSearch: boolean
  onToggleThinking: () => void
  onToggleWebSearch: () => void
  models: ModelInfo[]
  model: string
  onModelChange: (k: string) => void
  disabled?: boolean
}

export default function Composer({
  value, onChange, onSend, onStop, streaming, thinking, webSearch,
  onToggleThinking, onToggleWebSearch, models, model, onModelChange, disabled,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [value])

  return (
    <div className="composer">
      <div className="composer-box">
        <textarea
          ref={ref}
          value={value}
          placeholder="有问题，尽管问…  Enter 发送，Shift+Enter 换行"
          onChange={(e) => onChange(e.target.value)}
          rows={1}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!streaming) onSend()
            }
          }}
        />
        <div className="composer-bar">
          <div className="toggles">
            <button
              type="button"
              className={`toggle ${thinking ? 'on' : ''}`}
              onClick={onToggleThinking}
              aria-pressed={thinking}
            >
              <span className="toggle-dot" />深度思考
            </button>
            <button
              type="button"
              className={`toggle ${webSearch ? 'on' : ''}`}
              onClick={onToggleWebSearch}
              aria-pressed={webSearch}
            >
              <span className="toggle-dot" />联网搜索
            </button>
            <ModelSwitch models={models} value={model} onChange={onModelChange} disabled={streaming} />
          </div>
          {streaming ? (
            <button className="send stop" onClick={onStop} title="停止生成">
              <span className="stop-square" />停止
            </button>
          ) : (
            <button
              className="send"
              onClick={onSend}
              disabled={disabled || !value.trim()}
              title="发送"
            >
              发送 <span aria-hidden>↑</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
