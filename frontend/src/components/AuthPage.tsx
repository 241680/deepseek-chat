import { useEffect, useState } from 'react'
import { ApiError, api, tokenStore, type User } from '../api'

type Props = { onAuthed: (user: User) => void; notice?: string }

export default function AuthPage({ onAuthed, notice }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (notice) setError(notice)
  }, [notice])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const fn = mode === 'login' ? api.login : api.register
      const { token, user } = await fn(username.trim(), password)
      tokenStore.set(token)
      onAuthed(user)
    } catch (err) {
      if (err instanceof ApiError) setError(err.message)
      else setError('网络异常，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-mark">◈</span>
          <span className="brand-name">DeepSeek Chat</span>
        </div>
        <h1>{mode === 'login' ? '欢迎回来' : '创建账号'}</h1>
        <p className="muted">
          {mode === 'login' ? '登录后继续你的对话' : '注册即可开始，无需邮箱验证'}
        </p>

        <form onSubmit={submit} className="auth-form">
          <label>
            用户名
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="3-32 位，字母数字或下划线"
              autoComplete="username"
              autoFocus
              required
            />
          </label>
          <label>
            密码
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 6 位"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>

          {error && <div className="form-error" role="alert">{error}</div>}

          <button className="primary" type="submit" disabled={busy}>
            {busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
          </button>
        </form>

        <button className="switch-mode" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
          {mode === 'login' ? '还没有账号？去注册' : '已有账号？去登录'}
        </button>
      </div>
      <p className="auth-foot">无需 API Key · 演示模式可完整体验深度思考与联网搜索</p>
    </div>
  )
}
