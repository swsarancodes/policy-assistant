import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileText, MessageSquare, Moon, PanelLeft, PanelLeftOpen, PanelRight, Paperclip, SquarePen, Sun, Trash, WifiOff } from 'lucide-react'
import './App.css'
import { ACCEPTED_EXTENSIONS, api, errorMessage, isAbortError, validateFile, type Policy } from './lib/api'
import { documentTitle } from './lib/answer'
import { loadChats, newId, readPref, saveChats, titleFrom, writePref, type Chat, type Message } from './lib/storage'
import { CommandPalette, type Command } from './components/CommandPalette'
import { Composer } from './components/Composer'
import { Home } from './components/Home'
import { Sidebar, type Status } from './components/Sidebar'
import { SourcesPanel } from './components/SourcesPanel'
import { Thread } from './components/Thread'
import { Toasts, type Toast } from './components/Toasts'

type Theme = 'light' | 'dark'
type Pending = { chatId: string; startedAt: number; attachment: string | null }
type SourceView = { messageId: string; focus?: number }
type Streaming = { chatId: string; text: string; messageId: string | null }
/** `fromComposer` sends the composer's draft and attachment and clears them. Other callers pass `file` explicitly. */
type AskOptions = { base?: string; retryChatId?: string; removeId?: string; file?: File | null; fromComposer?: boolean }

const SUGGESTED = ['How does our leave policy work?', 'What are our travel guidelines?', 'Where can I find information about benefits?']
const isMobile = () => matchMedia('(max-width: 900px)').matches
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

function updateChat(chats: Chat[], id: string, update: (chat: Chat) => Chat) {
  return chats.map((chat) => (chat.id === id ? update(chat) : chat))
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'))
  const [sidebarOpen, setSidebarOpen] = useState(() => readPref('goml.sidebar') !== 'collapsed')
  const [mobileNav, setMobileNav] = useState(false)
  const [status, setStatus] = useState<Status>('checking')
  const [policies, setPolicies] = useState<Policy[]>([])
  const [chats, setChats] = useState<Chat[]>(loadChats)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [attachment, setAttachment] = useState<File | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [freshId, setFreshId] = useState<string | null>(null)
  const [partial, setPartial] = useState<Streaming | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [sourceView, setSourceView] = useState<SourceView | null>(null)
  const [palette, setPalette] = useState(false)
  const [dragging, setDragging] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  // Attached files stay in memory for this tab (for retries and "go deeper"). They are never persisted.
  const filesRef = useRef(new Map<string, File>())

  const activeChat = chats.find((chat) => chat.id === activeId) ?? null

  /* ---------- persistence & preferences ---------- */
  useEffect(() => saveChats(chats), [chats])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121213' : '#fafafa')
    writePref('goml.theme', theme)
  }, [theme])
  useEffect(() => writePref('goml.sidebar', sidebarOpen ? 'open' : 'collapsed'), [sidebarOpen])

  /* ---------- toasts ---------- */
  const dismiss = useCallback((id: string) => setToasts((current) => current.filter((t) => t.id !== id)), [])
  const toast = useCallback(
    (tone: Toast['tone'], text: string, action?: Toast['action']) => {
      const id = newId()
      setToasts((current) => [...current.slice(-3), { id, tone, text, action }])
      if (tone !== 'error') setTimeout(() => dismiss(id), action ? 6000 : 4200)
    },
    [dismiss],
  )

  /* ---------- backend connection ---------- */
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const [health, documents] = await Promise.all([api.health(signal), api.documents(signal)])
      if (health.status !== 'ok') throw new Error('Unexpected health response')
      setPolicies(documents)
      setStatus('connected')
    } catch {
      if (!signal?.aborted) setStatus('offline')
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void Promise.resolve().then(() => refresh(controller.signal))
    return () => controller.abort()
  }, [refresh])
  useEffect(() => {
    if (status !== 'offline') return
    const timer = setInterval(() => void refresh(), 10_000)
    return () => clearInterval(timer)
  }, [status, refresh])

  /* ---------- attachments (per question, never added to the knowledge base) ---------- */
  const focusComposer = useCallback(() => requestAnimationFrame(() => composerRef.current?.focus()), [])
  const attachFiles = useCallback(
    (files: File[]) => {
      const [file] = files
      if (!file) return
      const problem = validateFile(file)
      if (problem) {
        toast('error', problem)
        return
      }
      if (files.length > 1) toast('info', `Attached ${file.name}. You can attach one file per question.`)
      setAttachment(file)
      focusComposer()
    },
    [toast, focusComposer],
  )
  const openFilePicker = useCallback(() => fileInput.current?.click(), [])

  /* ---------- asking ---------- */
  const append = useCallback((chatId: string, message: Message) => {
    setChats((current) => updateChat(current, chatId, (chat) => ({ ...chat, messages: [...chat.messages, message], updatedAt: Date.now() })))
  }, [])

  const ask = useCallback(
    async (text: string, options: AskOptions = {}) => {
      const question = text.trim()
      if (!question || pending) return
      if (status !== 'connected') {
        toast('error', 'The assistant is offline. Try again once it reconnects.')
        return
      }
      const file = options.fromComposer ? attachment : (options.file ?? null)
      if (!policies.length && !file) {
        toast('info', 'Company policies are not available yet. Attach a document to ask about it.')
        return
      }
      let chatId: string
      if (options.retryChatId) {
        chatId = options.retryChatId
        setChats((current) => updateChat(current, chatId, (chat) => ({ ...chat, messages: chat.messages.filter((m) => m.id !== options.removeId) })))
      } else {
        const message: Message = {
          id: newId(),
          role: 'user',
          text: question,
          base: options.base,
          attachment: file ? { name: file.name, size: file.size } : undefined,
          at: Date.now(),
        }
        if (file) filesRef.current.set(message.id, file)
        if (activeId && chats.some((chat) => chat.id === activeId)) {
          chatId = activeId
          append(chatId, message)
        } else {
          const now = Date.now()
          chatId = newId()
          const chat: Chat = { id: chatId, title: titleFrom(options.base ?? question), messages: [message], createdAt: now, updatedAt: now }
          setChats((current) => [chat, ...current])
          setActiveId(chatId)
        }
        if (options.fromComposer) {
          setDraft('')
          setAttachment(null)
        }
      }
      const controller = new AbortController()
      abortRef.current = controller
      const startedAt = performance.now()
      setPending({ chatId, startedAt, attachment: file?.name ?? null })
      try {
        let streamed = false
        const result = await api.askStream(question, file, controller.signal, (text) => {
          streamed = true
          setPartial({ chatId, text, messageId: null })
        })
        const message: Message = {
          id: newId(),
          role: 'assistant',
          text: result.answer,
          citations: result.citations,
          general: result.general,
          ms: Math.round(performance.now() - startedAt),
          at: Date.now(),
        }
        append(chatId, message)
        if (streamed) {
          // Keep revealing the streamed text; the finished message replaces it once the reveal has caught up.
          setPartial({ chatId, text: result.answer, messageId: message.id })
          setTimeout(() => setPartial((current) => (current?.messageId === message.id ? null : current)), 8000)
        } else setFreshId(message.id)
      } catch (error) {
        setPartial(null)
        const stopped = isAbortError(error) || controller.signal.aborted
        append(chatId, {
          id: newId(),
          role: 'assistant',
          text: stopped ? 'You stopped this answer before it finished.' : errorMessage(error, 'Could not answer the question.'),
          error: stopped ? 'stopped' : 'failed',
          at: Date.now(),
        })
      } finally {
        abortRef.current = null
        setPending(null)
      }
    },
    [pending, status, attachment, policies.length, activeId, chats, append, toast],
  )

  const stop = useCallback(() => abortRef.current?.abort(), [])

  const retry = useCallback(
    (messageId: string) => {
      if (!activeChat) return
      const index = activeChat.messages.findIndex((m) => m.id === messageId)
      const previous = activeChat.messages.slice(0, index).findLast((m) => m.role === 'user')
      if (!previous) return
      const file = filesRef.current.get(previous.id) ?? null
      if (previous.attachment && !file) {
        // Files are not saved, so after a reload the user has to attach it again.
        setDraft(previous.text)
        focusComposer()
        toast('info', `Attach ${previous.attachment.name} again, then send to retry.`)
        return
      }
      void ask(previous.text, { retryChatId: activeChat.id, removeId: messageId, file })
    },
    [activeChat, ask, focusComposer, toast],
  )

  const askVariation = useCallback(
    (text: string, base: string, fromMessageId: string | null) => {
      const original = fromMessageId ? activeChat?.messages.find((m) => m.id === fromMessageId) : undefined
      const file = fromMessageId ? (filesRef.current.get(fromMessageId) ?? null) : null
      if (original?.attachment && !file) {
        toast('info', `Attach ${original.attachment.name} again to ask about it.`)
        setDraft(text)
        focusComposer()
        return
      }
      void ask(text, { base, file })
    },
    [activeChat, ask, toast, focusComposer],
  )

  /* ---------- navigation ---------- */
  const newChat = useCallback(() => {
    setActiveId(null)
    setDraft('')
    setSourceView(null)
    setMobileNav(false)
    focusComposer()
  }, [focusComposer])
  const selectChat = useCallback((id: string) => {
    setActiveId(id)
    setSourceView(null)
    setMobileNav(false)
  }, [])
  const deleteChat = useCallback(
    (id: string) => {
      const removed = chats.find((chat) => chat.id === id)
      if (!removed) return
      if (pending?.chatId === id) abortRef.current?.abort()
      setChats((current) => current.filter((chat) => chat.id !== id))
      if (activeId === id) {
        setActiveId(null)
        setSourceView(null)
      }
      toast('info', `Deleted “${removed.title}”`, { label: 'Undo', run: () => setChats((current) => [removed, ...current.filter((c) => c.id !== removed.id)]) })
    },
    [chats, pending, activeId, toast],
  )
  const clearChats = useCallback(() => {
    if (!chats.length || !window.confirm('Delete all conversations stored in this browser?')) return
    abortRef.current?.abort()
    filesRef.current.clear()
    setChats([])
    setActiveId(null)
    setSourceView(null)
  }, [chats.length])
  const openSidebar = useCallback(() => (isMobile() ? setMobileNav(true) : setSidebarOpen(true)), [])
  const collapseSidebar = useCallback(() => (isMobile() ? setMobileNav(false) : setSidebarOpen(false)), [])
  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), [])

  const lastAnswer = activeChat?.messages.findLast((m) => m.role === 'assistant' && !m.error && m.citations?.length) ?? null
  const toggleSources = useCallback(() => {
    setSourceView((current) => (current || !lastAnswer ? null : { messageId: lastAnswer.id }))
  }, [lastAnswer])

  /* ---------- global keyboard & drag-and-drop ---------- */
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()
      if (mod && key === 'k') {
        event.preventDefault()
        setPalette((open) => !open)
      } else if (mod && event.shiftKey && key === 'o') {
        event.preventDefault()
        newChat()
      } else if (event.key === '/' && !mod && !isTyping(event.target)) {
        event.preventDefault()
        composerRef.current?.focus()
      } else if (event.key === 'Escape') {
        setMobileNav(false)
        if (!isTyping(event.target)) setSourceView(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [newChat])

  const attachRef = useRef(attachFiles)
  useEffect(() => {
    attachRef.current = attachFiles
  }, [attachFiles])
  useEffect(() => {
    let depth = 0
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth++
      setDragging(true)
    }
    const over = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault()
    }
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      attachRef.current(Array.from(event.dataTransfer?.files ?? []))
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  /* ---------- command palette ---------- */
  const commands = useMemo<Command[]>(
    () => [
      { id: 'new', group: 'Actions', label: 'New chat', hint: '⇧⌘O', icon: SquarePen, run: newChat },
      { id: 'attach', group: 'Actions', label: 'Attach a document to your question', icon: Paperclip, run: openFilePicker },
      { id: 'theme', group: 'Actions', label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`, icon: theme === 'dark' ? Sun : Moon, run: toggleTheme },
      { id: 'sidebar', group: 'Actions', label: sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar', icon: PanelLeft, run: () => setSidebarOpen((open) => !open) },
      ...(lastAnswer
        ? [{ id: 'sources', group: 'Actions', label: 'Open sources for the latest answer', icon: PanelRight, run: () => setSourceView({ messageId: lastAnswer.id }) }]
        : []),
      ...(chats.length ? [{ id: 'clear', group: 'Actions', label: 'Delete all conversations', icon: Trash, run: clearChats }] : []),
      ...(policies.length
        ? SUGGESTED.map((prompt) => ({ id: `s-${prompt}`, group: 'Suggested', label: prompt, icon: MessageSquare, run: () => void ask(prompt) }))
        : []),
      ...[...chats]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 12)
        .map((chat) => ({ id: `c-${chat.id}`, group: 'Conversations', label: chat.title, icon: MessageSquare, run: () => selectChat(chat.id) })),
      ...policies.slice(0, 12).map((doc) => ({
        id: `d-${doc.id}`,
        group: 'Company policies',
        label: `Summarize ${documentTitle(doc.filename)}`,
        icon: FileText,
        run: () => void ask(`Summarize the key points of the ${documentTitle(doc.filename)} document.`),
      })),
    ],
    [newChat, openFilePicker, theme, toggleTheme, sidebarOpen, lastAnswer, chats, clearChats, ask, selectChat, policies],
  )

  /* ---------- derived view state ---------- */
  const blocked = status === 'checking' ? 'Connecting…' : status === 'offline' ? 'The assistant is offline. Reconnecting…' : null
  const busy = pending !== null

  const sourceMessage = sourceView && activeChat ? activeChat.messages.find((m) => m.id === sourceView.messageId) : undefined
  const sourceQuestion = useMemo(() => {
    if (!sourceMessage || !activeChat) return ''
    const index = activeChat.messages.indexOf(sourceMessage)
    return activeChat.messages.slice(0, index).findLast((m) => m.role === 'user')?.text ?? ''
  }, [sourceMessage, activeChat])
  const showSources = !!sourceMessage?.citations?.length

  const composer = (variant: 'hero' | 'dock') => (
    <Composer
      value={draft}
      onChange={setDraft}
      onSubmit={() => void ask(draft, { fromComposer: true })}
      onStop={stop}
      onAttach={openFilePicker}
      onRemoveAttachment={() => setAttachment(null)}
      attachment={attachment}
      busy={busy}
      blocked={blocked}
      hasKnowledge={policies.length > 0}
      inputRef={composerRef}
      variant={variant}
    />
  )

  return (
    <div className={`app ${sidebarOpen ? '' : 'sb-collapsed'} ${mobileNav ? 'nav-open' : ''} ${showSources ? 'with-sources' : ''}`}>
      <div className="backdrop-art" aria-hidden="true" />
      <Sidebar
        chats={chats}
        activeId={activeId}
        pendingChatId={pending?.chatId ?? null}
        theme={theme}
        onSelect={selectChat}
        onNew={newChat}
        onDelete={deleteChat}
        onSearch={() => setPalette(true)}
        onToggleTheme={toggleTheme}
        onCollapse={collapseSidebar}
      />
      <button type="button" className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} tabIndex={mobileNav ? 0 : -1} />

      <main className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={openSidebar} aria-label="Open sidebar" data-tip="Sidebar">
            <PanelLeftOpen size={16} />
          </button>
          <div className="top-title">
            <span className="top-crumb">Policy Assistant</span>
            <span className="top-sep">/</span>
            <span className="top-current">{activeChat ? activeChat.title : 'New chat'}</span>
          </div>
          <div className="top-right">
            {activeChat && (
              <button type="button" className="icon-btn" onClick={newChat} aria-label="New chat" data-tip="New chat">
                <SquarePen size={16} />
              </button>
            )}
            {lastAnswer && (
              <button type="button" className={`icon-btn ${showSources ? 'on' : ''}`} onClick={toggleSources} aria-label="Toggle sources panel" aria-pressed={showSources} data-tip="Sources">
                <PanelRight size={16} />
              </button>
            )}
          </div>
        </header>

        {activeChat ? (
          <Thread
            key={activeChat.id}
            chat={activeChat}
            pendingStartedAt={pending && pending.chatId === activeChat.id ? pending.startedAt : null}
            pendingAttachment={pending?.attachment ?? null}
            freshId={freshId}
            partial={partial && partial.chatId === activeChat.id ? partial : null}
            onStreamed={() => setPartial(null)}
            busy={busy}
            dock={composer('dock')}
            banner={
              status === 'offline' ? (
                <div className="banner">
                  <WifiOff size={14} /> The assistant is offline. Your history is safe and the app reconnects automatically.
                </div>
              ) : null
            }
            onRevealed={() => setFreshId(null)}
            onOpenSources={(messageId, focus) => setSourceView({ messageId, focus })}
            onAsk={askVariation}
            onRetry={retry}
            onAttach={openFilePicker}
            onRephrase={(text) => {
              setDraft(text)
              focusComposer()
            }}
            onStop={stop}
          />
        ) : (
          <div className="scroller home-scroller">
            <Home policies={policies} connected={status === 'connected'} composer={composer('hero')} onPick={(prompt) => void ask(prompt)} onAttach={openFilePicker} />
          </div>
        )}
      </main>

      {showSources && sourceMessage && (
        <SourcesPanel key={`${sourceMessage.id}-${sourceView?.focus ?? 0}`} message={sourceMessage} question={sourceQuestion} focus={sourceView?.focus} onClose={() => setSourceView(null)} />
      )}

      <input
        ref={fileInput}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(',')}
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          attachFiles(files)
        }}
      />

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">
            <span className="drop-icon">
              <Paperclip size={26} />
            </span>
            <strong>Drop to attach to your question</strong>
            <small>PDF, DOCX, TXT or Markdown · up to 10 MB · used for this question only, not saved</small>
          </div>
        </div>
      )}

      {palette && <CommandPalette commands={commands} onClose={() => setPalette(false)} onAsk={(question) => void ask(question)} />}

      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  )
}
