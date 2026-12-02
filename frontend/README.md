# Policy Assistant — frontend

React 19 + TypeScript + Vite 8 single-page chat UI for the policy assistant API.
Styling is hand-written CSS (no UI framework); icons are `lucide-react`.

## Run

```bash
bun install
bun run dev
```

The dev server proxies `/api/*` to `http://127.0.0.1:8000` (prefix stripped). Point it
elsewhere with `API_PROXY_TARGET`:

```bash
API_PROXY_TARGET=http://127.0.0.1:18000 bun run dev
```

For a non-proxied deployment set `VITE_API_BASE_URL` at build time (see
`.env.example`). Cross-origin deployments need CORS on the API or a same-origin
reverse proxy.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite dev server with HMR. |
| `bun run build` | `tsc -b` type-check, then production build to `dist/`. |
| `bun run lint` | `oxlint` (config in `.oxlintrc.json`). |
| `bun run preview` | Serve the built `dist/`. |

## Structure

```
src/
  App.tsx                app shell: chat state, ask/retry/stop, shortcuts, drag-and-drop
  main.tsx               React root
  components/
    Home.tsx             landing view: greeting, orbit of indexed docs, suggestions
    Sidebar.tsx          conversation list, document list, theme toggle
    Composer.tsx         question input, attachment chip, stop/send
    Thread.tsx           message list, pending/thinking states, retry actions
    AnswerCanvas.tsx     answer rendering with inline citation markers
    Markdown.tsx         small Markdown renderer for model output
    SourcesPanel.tsx     cited excerpts, jump-to-source
    ThinkingTrace.tsx    progress trace while an answer is pending
    CommandPalette.tsx   ⌘K actions, conversations, documents, suggestions
    Toasts.tsx           transient notifications with optional undo
    Logo.tsx             brand mark
  lib/
    api.ts               typed API client, file validation, error messages
    storage.ts           localStorage chat history + preferences
    answer.ts            citation parsing/rendering helpers
    hooks.ts             small shared hooks (spotlight effect, etc.)
```

## Behaviour and constraints

- **History is browser-local.** Up to 50 chats in `localStorage` (`goml.chats.v1`);
  there are no server-side sessions and no accounts.
- **Attachments are per-question and never uploaded to the knowledge base.** The file
  stays in memory for the tab so retry/“go deeper” work; only name and size are saved
  in history, so after a reload the user must re-attach it.
- **Limits mirror the API:** PDF/DOCX/TXT/MD, 1 byte–10 MB, one file per question.
- **Offline handling:** `/health` is checked on load; while offline the UI shows a
  banner, retries every 10s, and blocks sending.
- **Keyboard:** ⌘/Ctrl+K command palette, ⌘/Ctrl+Shift+O new chat, `/` focus composer,
  `Esc` close panels.
- **No auth.** The UI assumes it can reach the API directly; do not deploy it publicly
  as-is.

See the [repository README](../README.md) for backend setup, configuration and known
limitations.
