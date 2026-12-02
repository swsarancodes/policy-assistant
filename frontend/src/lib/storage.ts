import type { Citation } from './api'

export type Message = {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  /** Original question when this message is a "go deeper" variation of an earlier one. */
  base?: string
  /** File attached to a user question. Only the name and size are kept; the file itself is never stored. */
  attachment?: { name: string; size: number }
  citations?: Citation[]
  general?: boolean
  /** Round-trip time for the answer in milliseconds. */
  ms?: number
  error?: 'failed' | 'stopped'
}

export type Chat = { id: string; title: string; messages: Message[]; createdAt: number; updatedAt: number }

const CHATS_KEY = 'goml.chats.v1'
const MAX_CHATS = 50

export const newId = () => crypto.randomUUID()

export function titleFrom(question: string) {
  const clean = question.replace(/\s+/g, ' ').trim()
  return clean.length > 60 ? `${clean.slice(0, 57).trimEnd()}…` : clean
}

function isChat(value: unknown): value is Chat {
  if (typeof value !== 'object' || value === null) return false
  const chat = value as Partial<Chat>
  return typeof chat.id === 'string' && typeof chat.title === 'string' && Array.isArray(chat.messages) && typeof chat.updatedAt === 'number'
}

export function loadChats(): Chat[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CHATS_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isChat) : []
  } catch {
    return []
  }
}

export function saveChats(chats: Chat[]) {
  try {
    const recent = [...chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CHATS)
    localStorage.setItem(CHATS_KEY, JSON.stringify(recent))
  } catch {
    // Storage can be full or unavailable (private mode). History then lasts for this tab only.
  }
}

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Preferences are optional.
  }
}
