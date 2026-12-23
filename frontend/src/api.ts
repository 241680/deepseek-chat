const TOKEN_KEY = 'deepseek-chat-token'

export type User = { id: number; username: string }
export type Conversation = { id: number; title: string; created_at: string; updated_at: string }
export type Source = { title: string; url: string; snippet?: string }
export type Annotation = { start: number; end: number; url: string; title?: string }
export type Message = {
  id: number
  role: 'user' | 'assistant'
  content: string
  reasoning_content: string
  model: string
  thinking: boolean
  web_search: boolean
  sources: Source[] | null
  annotations: Annotation[] | null
  interrupted: boolean
  created_at: string
}
export type ModelInfo = { key: string; label: string; api_model: string }

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = tokenStore.get()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(path, { ...options, headers })
  if (res.status === 401) {
    tokenStore.clear()
    if (!path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/register')) {
      throw new ApiError(401, '登录已过期，请重新登录')
    }
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail ?? detail
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, String(detail))
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export const api = {
  register: (username: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<User>('/api/auth/me'),
  models: () => request<{ models: ModelInfo[]; provider_mode: string; search_provider: string }>('/api/meta/models'),

  listConversations: () => request<Conversation[]>('/api/conversations'),
  createConversation: (title?: string) =>
    request<Conversation>('/api/conversations', { method: 'POST', body: JSON.stringify({ title }) }),
  renameConversation: (id: number, title: string) =>
    request<Conversation>(`/api/conversations/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  deleteConversation: (id: number) => request<void>(`/api/conversations/${id}`, { method: 'DELETE' }),
  listMessages: (id: number) => request<Message[]>(`/api/conversations/${id}/messages`),
}

export type StreamEvent = { event: string; data: any }
export type ChatParams = {
  conversationId: number
  content: string
  model: string
  thinking: boolean
  webSearch: boolean
  signal: AbortSignal
  onEvent: (ev: StreamEvent) => void
}

/** 手写 SSE 解析：POST + Bearer，不能用 EventSource。 */
export async function streamChat(params: ChatParams): Promise<void> {
  const token = tokenStore.get()
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      conversation_id: params.conversationId,
      content: params.content,
      model: params.model,
      thinking: params.thinking,
      web_search: params.webSearch,
    }),
    signal: params.signal,
  })

  if (!res.ok) {
    let detail = res.statusText
    try {
      detail = (await res.json()).detail ?? detail
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, String(detail))
  }
  if (!res.body) throw new ApiError(500, '响应流不可用')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const flushBlock = (block: string) => {
    let event = 'message'
    const dataLines: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''))
    }
    if (!dataLines.length) return
    let data: any = {}
    try {
      data = JSON.parse(dataLines.join('\n'))
    } catch {
      data = { text: dataLines.join('\n') }
    }
    params.onEvent({ event, data })
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split(/\r?\n\r?\n/)
    buffer = parts.pop() ?? ''
    for (const block of parts) if (block.trim()) flushBlock(block)
  }
  if (buffer.trim()) flushBlock(buffer)
}
