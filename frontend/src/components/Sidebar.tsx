import { Lock, LoaderCircle, MessageSquare, Moon, PanelLeftClose, Search, SquarePen, Sun, X } from 'lucide-react'
import type { Policy } from '../lib/api'
import { documentTitle, fileKind } from '../lib/answer'
import type { Chat } from '../lib/storage'
import { GomlLogo, GomlMark } from './Logo'

export type Status = 'checking' | 'connected' | 'offline'

type Props = {
  chats: Chat[]
  activeId: string | null
  pendingChatId: string | null
  policies: Policy[]
  theme: 'light' | 'dark'
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onSearch: () => void
  onToggleTheme: () => void
  onCollapse: () => void
}

const DAY = 86_400_000

function groupChats(chats: Chat[]) {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const groups: { label: string; chats: Chat[] }[] = [
    { label: 'Today', chats: [] },
    { label: 'Yesterday', chats: [] },
    { label: 'Previous 7 days', chats: [] },
    { label: 'Older', chats: [] },
  ]
  for (const chat of [...chats].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const index = chat.updatedAt >= startOfToday ? 0 : chat.updatedAt >= startOfToday - DAY ? 1 : chat.updatedAt >= startOfToday - 7 * DAY ? 2 : 3
    groups[index].chats.push(chat)
  }
  return groups.filter((group) => group.chats.length)
}

export function Sidebar(props: Props) {
  const { chats, activeId, pendingChatId, policies } = props
  const groups = groupChats(chats)
  return (
    <aside className="sidebar" aria-label="Navigation">
      <div className="sb-top">
        <GomlLogo height={22} className="sb-logo" />
        <span className="sb-product">Policy</span>
        <button type="button" className="icon-btn sb-collapse" onClick={props.onCollapse} aria-label="Collapse sidebar" data-tip="Collapse">
          <PanelLeftClose size={16} />
        </button>
      </div>

      <div className="sb-actions">
        <button type="button" className="sb-new" onClick={props.onNew}>
          <SquarePen size={15} />
          New chat
          <span className="kbd-group">
            <kbd>⇧</kbd>
            <kbd>⌘</kbd>
            <kbd>O</kbd>
          </span>
        </button>
        <button type="button" className="sb-search" onClick={props.onSearch}>
          <Search size={15} />
          Search & commands
          <span className="kbd-group">
            <kbd>⌘</kbd>
            <kbd>K</kbd>
          </span>
        </button>
      </div>

      <nav className="sb-scroll">
        {groups.length === 0 ? (
          <div className="sb-empty">
            <MessageSquare size={16} />
            <span>Your conversations will appear here.</span>
          </div>
        ) : (
          groups.map((group) => (
            <div className="sb-group" key={group.label}>
              <div className="sb-heading">{group.label}</div>
              {group.chats.map((chat) => (
                <div className={`sb-chat ${chat.id === activeId ? 'active' : ''}`} key={chat.id}>
                  <button type="button" className="sb-chat-main" onClick={() => props.onSelect(chat.id)} title={chat.title} aria-current={chat.id === activeId ? 'page' : undefined}>
                    {chat.id === pendingChatId ? <LoaderCircle size={13} className="spin brand-ink" /> : null}
                    <span>{chat.title}</span>
                  </button>
                  <button type="button" className="sb-chat-del" onClick={() => props.onDelete(chat.id)} aria-label={`Delete chat: ${chat.title}`}>
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          ))
        )}

        {policies.length > 0 && (
          <div className="sb-group kb">
            <div className="sb-heading" title="Documents are managed by your administrator">
              <span>Company policies</span>
              <Lock size={11} className="sb-lock" />
            </div>
            {policies.map((policy) => (
              <div className="sb-doc" key={policy.id} title={policy.filename}>
                <span className="doc-kind">{fileKind(policy.filename)}</span>
                <span className="sb-doc-name">{documentTitle(policy.filename)}</span>
              </div>
            ))}
          </div>
        )}
      </nav>

      <div className="sb-foot">
        <div className="sb-brand">
          <GomlMark size={14} />
          <span>Built by goML</span>
          <button type="button" className="icon-btn tiny" onClick={props.onToggleTheme} aria-label={`Switch to ${props.theme === 'dark' ? 'light' : 'dark'} theme`} data-tip="Theme">
            {props.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </div>
    </aside>
  )
}
