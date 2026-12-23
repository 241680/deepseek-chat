import { useEffect, useRef } from 'react'
import type { Conversation, Message, ModelInfo, Source } from '../api'
import MessageItem from './MessageItem'
import Composer from './Composer'

type Props = {
  conversation: Conversation | null
  messages: Message[]
  streaming: boolean
  draftMessage: Message | null
  searchMeta: { query?: string; provider?: string; degraded?: boolean; sources?: Source[] } | null
  input: string
  onInput: (v: string) => void
  onSend: () => void
  onStop: () => void
  thinking: boolean
  webSearch: boolean
  onToggleThinking: () => void
  onToggleWebSearch: () => void
  models: ModelInfo[]
  model: string
  onModelChange: (k: string) => void
  userName: string
}

const SUGGESTIONS = [
  '用 Markdown 给我一份周报模板',
  '解释一下 SSE 和 WebSocket 的区别',
  '帮我规划一个 30 天的前端学习路径',
  'DeepSeek V4 有什么新特性？',
]

export default function ChatView(props: Props) {
  const { conversation, messages, streaming, draftMessage, searchMeta } = props
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, draftMessage?.content, draftMessage?.reasoning_content, streaming])

  if (!conversation) {
    return (
      <main className="chat empty">
        <div className="welcome">
          <span className="welcome-mark">◈</span>
          <h1>你好，{props.userName}</h1>
          <p className="muted">新建一个会话，或从左侧选择历史对话</p>
        </div>
      </main>
    )
  }

  const showWelcome = messages.length === 0 && !draftMessage

  return (
    <main className="chat">
      <header className="chat-head">
        <h2 title={conversation.title}>{conversation.title}</h2>
      </header>

      <div className="chat-scroll" ref={scrollRef}>
        {showWelcome && (
          <div className="welcome inline">
            <span className="welcome-mark small">◈</span>
            <h1>有什么可以帮你？</h1>
            <div className="suggestions">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => props.onInput(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <MessageItem key={m.id} message={m} />
        ))}
        {draftMessage && (
          <MessageItem message={draftMessage} streaming={streaming} searchMeta={searchMeta ?? undefined} />
        )}
      </div>

      <Composer
        value={props.input}
        onChange={props.onInput}
        onSend={props.onSend}
        onStop={props.onStop}
        streaming={streaming}
        thinking={props.thinking}
        webSearch={props.webSearch}
        onToggleThinking={props.onToggleThinking}
        onToggleWebSearch={props.onToggleWebSearch}
        models={props.models}
        model={props.model}
        onModelChange={props.onModelChange}
      />
    </main>
  )
}
