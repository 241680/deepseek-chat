import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ApiError,
  api,
  streamChat,
  tokenStore,
  type Conversation,
  type Message,
  type ModelInfo,
  type Source,
  type User,
} from './api'
import AuthPage from './components/AuthPage'
import Sidebar from './components/Sidebar'
import ChatView from './components/ChatView'

type SearchMeta = { query?: string; provider?: string; degraded?: boolean; sources?: Source[] }

let tempId = -1

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [bootError] = useState('')
  const [notice, setNotice] = useState('')
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [thinking, setThinking] = useState(false)
  const [webSearch, setWebSearch] = useState(false)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [model, setModel] = useState('flash')
  const [streaming, setStreaming] = useState(false)
  const [draft, setDraft] = useState<Message | null>(null)
  const [searchMeta, setSearchMeta] = useState<SearchMeta | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const activeIdRef = useRef<number | null>(null)

  useEffect(() => {
    activeIdRef.current = activeId
  }, [activeId])

  useEffect(() => {
    const token = tokenStore.get()
    if (!token) return
    api.me()
      .then(setUser)
      .catch(() => tokenStore.clear())
  }, [])

  useEffect(() => {
    if (!user) return
    api.models().then((r) => {
      setModels(r.models)
      if (r.models.length && !r.models.some((m) => m.key === model)) setModel(r.models[0].key)
    }).catch(() => {})
  }, [user])

  const loadConversations = useCallback(async () => {
    const list = await api.listConversations()
    setConversations(list)
    return list
  }, [])

  useEffect(() => {
    if (!user) return
    loadConversations()
      .then((list) => {
        if (list.length) selectConversation(list[0].id)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loadConversations])

  const selectConversation = useCallback(async (id: number) => {
    abortRef.current?.abort()
    setActiveId(id)
    setDraft(null)
    setSearchMeta(null)
    setInput('')
    try {
      setMessages(await api.listMessages(id))
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotice('该会话已被删除')
        setActiveId(null)
        setMessages([])
        loadConversations()
      }
    }
  }, [loadConversations])

  const handleAuthed = (u: User) => {
    setUser(u)
    setNotice('')
  }

  const handleLogout = () => {
    abortRef.current?.abort()
    tokenStore.clear()
    setUser(null)
    setConversations([])
    setMessages([])
    setActiveId(null)
    setDraft(null)
  }

  const newConversation = async () => {
    abortRef.current?.abort()
    const c = await api.createConversation()
    setConversations((prev) => [c, ...prev])
    setActiveId(c.id)
    setMessages([])
    setDraft(null)
    setInput('')
  }

  const rename = async (id: number, title: string) => {
    const c = await api.renameConversation(id, title)
    setConversations((prev) => prev.map((x) => (x.id === id ? c : x)))
  }

  const remove = async (id: number) => {
    await api.deleteConversation(id)
    const list = await loadConversations()
    if (id === activeIdRef.current) {
      const next = list.find((c) => c.id !== id)
      if (next) {
        await selectConversation(next.id)
      } else {
        setActiveId(null)
        setMessages([])
        setDraft(null)
      }
    }
  }

  const stop = () => abortRef.current?.abort()

  const send = async () => {
    const content = input.trim()
    if (!content || streaming) return
    if (!activeId) {
      await newConversation()
    }
    const target = activeIdRef.current
    if (!target) return

    setInput('')
    setStreaming(true)
    setSearchMeta(null)

    const optimistic: Message = {
      id: tempId--,
      role: 'user',
      content,
      reasoning_content: '',
      model,
      thinking,
      web_search: webSearch,
      sources: null,
      annotations: null,
      interrupted: false,
      created_at: new Date().toISOString(),
    }
    const blankAssistant: Message = {
      ...optimistic,
      id: tempId--,
      role: 'assistant',
      content: '',
    }
    setMessages((prev) => [...prev, optimistic])
    setDraft(blankAssistant)

    const controller = new AbortController()
    abortRef.current = controller
    let accumulated = { content: '', reasoning: '', sources: [] as Source[], annotations: [] as any[] }

    try {
      await streamChat({
        conversationId: target,
        content,
        model,
        thinking,
        webSearch,
        signal: controller.signal,
        onEvent: ({ event, data }) => {
          if (activeIdRef.current !== target) return
          switch (event) {
            case 'meta':
              break
            case 'reasoning_delta':
              accumulated.reasoning += data.text ?? ''
              setDraft((d) => (d ? { ...d, reasoning_content: accumulated.reasoning } : d))
              break
            case 'search_started':
              setSearchMeta({ query: data.query })
              break
            case 'search_result':
              accumulated.sources = data.sources ?? []
              setSearchMeta({
                query: data.query || searchMeta?.query,
                provider: data.provider,
                degraded: data.degraded,
                sources: data.sources,
              })
              setDraft((d) => (d ? { ...d, sources: data.sources } : d))
              break
            case 'content_delta':
              accumulated.content += data.text ?? ''
              setDraft((d) => (d ? { ...d, content: accumulated.content } : d))
              break
            case 'annotations':
              accumulated.annotations = data.annotations ?? []
              setDraft((d) => (d ? { ...d, annotations: accumulated.annotations } : d))
              break
            case 'error':
              setNotice(data.message ?? '生成失败')
              break
            case 'done':
              break
          }
        },
      })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        if (err instanceof ApiError && err.status === 401) {
          handleLogout()
          setNotice('登录已过期，请重新登录')
        } else {
          setNotice((err as Error).message || '网络异常')
        }
      }
    } finally {
      abortRef.current = null
      setStreaming(false)
      setDraft(null)
      // 以服务端落库结果为准，避免本地与库不一致
      try {
        if (activeIdRef.current === target) setMessages(await api.listMessages(target))
        const list = await loadConversations()
        setConversations(list)
      } catch {
        /* ignore */
      }
    }
  }

  const sidebarConversations = useMemo(() => conversations, [conversations])
  const activeConversation = conversations.find((c) => c.id === activeId) ?? null

  if (!user) {
    return <AuthPage onAuthed={handleAuthed} notice={bootError || notice} />
  }

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        conversations={sidebarConversations}
        activeId={activeId}
        onNew={newConversation}
        onSelect={selectConversation}
        onRename={rename}
        onDelete={remove}
        onLogout={handleLogout}
      />
      <ChatView
        conversation={activeConversation}
        messages={messages}
        streaming={streaming}
        draftMessage={draft}
        searchMeta={searchMeta}
        input={input}
        onInput={setInput}
        onSend={send}
        onStop={stop}
        thinking={thinking}
        webSearch={webSearch}
        onToggleThinking={() => setThinking((v) => !v)}
        onToggleWebSearch={() => setWebSearch((v) => !v)}
        models={models}
        model={model}
        onModelChange={setModel}
        userName={user.username}
      />
      {notice && (
        <div className="toast" role="status" onClick={() => setNotice('')}>
          {notice}
        </div>
      )}
    </div>
  )
}
