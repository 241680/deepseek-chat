import { useState } from 'react'
import type { Conversation, User } from '../api'

type Props = {
  user: User
  conversations: Conversation[]
  activeId: number | null
  onNew: () => void
  onSelect: (id: number) => void
  onRename: (id: number, title: string) => Promise<void>
  onDelete: (id: number) => Promise<void>
  onLogout: () => void
}

export default function Sidebar({
  user, conversations, activeId, onNew, onSelect, onRename, onDelete, onLogout,
}: Props) {
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState('')

  const startEdit = (c: Conversation) => {
    setEditingId(c.id)
    setDraft(c.title)
  }

  const commit = async () => {
    if (editingId === null) return
    const title = draft.trim()
    if (title) await onRename(editingId, title)
    setEditingId(null)
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <div className="brand small">
          <span className="brand-mark">◈</span>
          <span className="brand-name">DeepSeek</span>
        </div>
        <button className="new-chat" onClick={onNew} title="新建会话">
          <span>＋</span> 新建对话
        </button>
      </div>

      <nav className="conv-list" aria-label="会话列表">
        {conversations.length === 0 && (
          <p className="conv-empty">还没有会话，点「新建对话」开始</p>
        )}
        {conversations.map((c) => (
          <div
            key={c.id}
            className={`conv-item ${c.id === activeId ? 'active' : ''}`}
            onClick={() => editingId !== c.id && onSelect(c.id)}
          >
            {editingId === c.id ? (
              <input
                className="conv-rename"
                value={draft}
                autoFocus
                maxLength={120}
                onChange={(e) => setDraft(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commit()
                  if (e.key === 'Escape') setEditingId(null)
                }}
              />
            ) : (
              <span className="conv-title">{c.title}</span>
            )}
            {editingId !== c.id && (
              <span className="conv-actions" onClick={(e) => e.stopPropagation()}>
                <button title="重命名" onClick={() => startEdit(c)}>✎</button>
                <button
                  title="删除"
                  onClick={() => {
                    if (confirm(`删除会话「${c.title}」？此操作不可恢复。`)) onDelete(c.id)
                  }}
                >
                  🗑
                </button>
              </span>
            )}
          </div>
        ))}
      </nav>

      <div className="sidebar-foot">
        <span className="user-chip" title={user.username}>{user.username.slice(0, 1).toUpperCase()}</span>
        <span className="user-name">{user.username}</span>
        <button className="logout" onClick={onLogout} title="退出登录">退出</button>
      </div>
    </aside>
  )
}
