import { useState } from 'react'

type Props = { text: string; streaming: boolean }

export default function ReasoningPanel({ text, streaming }: Props) {
  const [open, setOpen] = useState(true)
  if (!text) return null

  return (
    <div className={`reasoning ${open ? 'open' : ''} ${streaming ? 'streaming' : ''}`}>
      <button className="reasoning-toggle" onClick={() => setOpen(!open)} type="button">
        <span className="reasoning-dot" />
        <span>{streaming ? '正在深度思考…' : '深度思考过程'}</span>
        <span className="reasoning-hint">{open ? '收起' : `展开 · ${text.length} 字`}</span>
        <span className="chev">{open ? '▾' : '▸'}</span>
      </button>
      {open && <pre className="reasoning-body">{text}</pre>}
    </div>
  )
}
