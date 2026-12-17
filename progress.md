# Intelligent Coding Agent (ICA) — Progress Tracker

> Updated: 2026-12-17 (Branch `exp3` — Agent Harness Phases 1–7)

---

## Phased Delivery Plan — Status

| Phase | Name | Status | Details |
|-------|------|--------|---------|
| **Phase 1** | Foundation — Auth, User roles, Basic chat UI, Basic AI chat | ✅ Completed | JWT auth, login/register, role-based access, FastAPI + Next.js |
| **Phase 2** | Code Intelligence — Code generation, Explanation, Debugging, Markdown rendering | ✅ Completed | Gemini + Qwen AI, syntax-highlighted code blocks, multi-turn chat |
| **Phase 3** | File & RAG — File uploads, Repo indexing, Context-aware answers | ✅ Completed | GitHub import, Qdrant vector DB, RAG pipeline, file tree/code viewer |
| **Phase 4.0** | Snippet Runner (lightweight) | ✅ Completed | Quick code execution via Docker, `/execute` page, ▶ Run button in chat |
| **Phase 4A** | Sandbox Workspace — Container per project | ✅ Completed | Workspace model, WorkspaceService with Docker lifecycle + file API, 11 REST endpoints, Open Workspace button |
| **Phase 4B** | Web Code Editor — Monaco/VS Code in browser | ✅ Completed | Monaco editor, multi-tab editing, file tree, create/edit/save/delete |
| **Phase 4C** | Terminal & Commands — Shell inside sandbox | ✅ Completed | WebSocket terminal via Docker exec, xterm.js UI, toggle panel |
| **Phase 4D** | AI Agent in Sandbox — Unified Harness & Guardrails | ✅ Completed | 12 clean ACI tools (`apply_patch`, paginated `read_file`, log spooling, `semantic_search`), Pre/PostToolUse hooks, HITL approvals, Shadow Git `/undo`/`/redo` |
| **Phase 5** | Admin Panel & 2026 Hybrid AST RAG | ✅ Completed | User CRUD/logs + Tree-sitter AST chunks, MRL `gemini-embedding-2`/OpenRouter/Ollama, Qdrant Hybrid RRF (`ica_code_chunks_v2`), PageRank Repo Map |
| **Phase 6** | Agent Memory & Durable Event Runtime | ✅ Completed | Redis (`60` msgs / `4h` TTL) + Postgres incremental `AgentRun`/`AgentEvent` (`0003_agent_runs_events`), server Stop & SSE replay, `.ica/task_state.json` + Context Resets |

## Additional Features
| Phase | Name | Status | Details |
|-------|------|---------|---------|
| **Phase 7** | Harness² Automated Benchmark (Lightweight) | ✅ Completed | 10 seeded coding-harness tasks + trace scorer (`pass@1`, token ratios, unintended mutations); multi-agent sub-agents intentionally skipped |
| **Phase 4E** | Live Preview — See the app running | ✅ Completed | Port publishing, backend HTTP/WS reverse proxy, signed preview tokens, iframe preview |


---

## Current Position: 🎯 Agent Harness Phases 1–7 Complete (`exp3`)

---

## Phase 4 Sub-phases (Bolt/Lovable-style Workspace)

### Phase 4.0 — Snippet Runner ✅ (already built)
- Run isolated code snippets in Docker (Python, JS, C++, Java)
- `/execute` page with editor, output panels, history
- ▶ Run button on code blocks in chat
- AI error diagnostics

### Phase 4A — Sandbox Workspace Foundation ✅
- **Docker container per project** — persistent hardened workspace (`cap_drop=ALL`, `no-new-privileges`, `pids_limit=128`) from an imported repo
- **File system API** — list, read, write, create, delete files inside the container
- **Workspace lifecycle** — create, start, stop, destroy workspaces (`1` per user / `2` global quota)
- **Mount imported repo** into the container with read/write access

### Phase 4B — Web Code Editor ✅
- **Monaco Editor** integration (VS Code in browser)
- **File tree** connected to the sandbox filesystem
- **Multi-tab editing** with syntax highlighting
- **Save** changes back to the sandbox container
- **Create/rename/delete** files and folders

### Phase 4C — Terminal & Command Execution ✅
- **Ticketed WebSocket terminal** (`?ticket=` single-use 60s ticket) connected to the sandbox shell
- **Run commands** — `npm install`, `pip install`, `build`, `test`, etc.
- **Live streaming output** via WebSocket

### Phase 4D — AI Agent Harness in Sandbox ✅
- **12 clean ACI tools** — paginated `read_file`, multi-hunk `apply_patch`, `semantic_search` (Hybrid RRF RAG), `run_tests`, etc.
- **Live verified writes & Shadow Git rollback** — immediate container writes backed by `/workspace/.ica/shadow.git` `/undo` & `/redo`
- **Deterministic hooks** — `PreToolUse` policy gate & interactive HITL approvals (`allow`/`ask`/`deny`) + `PostToolUse` Tree-sitter/compiler diagnostics
- **Structured context** — PageRank Repo Map (`~1,100` tokens), `AGENTS.md`/`SKILL.md` discovery, and `.ica/artifacts/` log spooling

### Phase 4E — Live Preview ✅
- **Port publishing** for 3000, 5000, 5173, 8000, 8080 (loopback by default)
- **Backend HTTP reverse proxy** with short-lived, path-scoped preview tokens
- **WebSocket proxying** for dev-server HMR
- **iframe preview** of the running app in the Workspace UI
- **Manual refresh** and open-in-new-window actions

### Phase 5 — Admin Panel ✅
- **Admin bootstrap** — set `ADMIN_EMAIL` + `ALLOW_ADMIN_BOOTSTRAP=true`, then register/login; disable after bootstrap
- **Activity logging** — `ActivityLog` model, `LogService` for USER_LOGIN, REPO_CREATED, AGENT_RUN, WORKSPACE_CREATED events
- **Admin service** — User list, ban/unban, role change, cascade delete, system stats (Docker containers)
- **Admin API** — 6 protected routes under `/api/v1/admin/*` guarded by `CurrentAdminUser`
- **Admin UI** — `/admin/users`, `/admin/stats`, `/admin/logs` with sidebar layout + JWT role guard
- **Dashboard integration** — Admin Panel button visible only to admin users

---

## Phase 6 — Agent Memory (3-Tier Architecture)

> Using existing infrastructure: Redis + PostgreSQL + Qdrant. Zero new dependencies.

### Phase 6.1 — Multi-Modal Context Extraction ✅
- **Inline Text Extraction** — Extracted contents from text/code files directly without DB storage bloat.
- **Rich Document Support** — Integrated `pypdf` (PDFs) and `python-docx` (Word Docs) for rich extraction.
- **Multimodal Vision Integration** — Uses Gemini Vision first, falling back to local Ollama cleanly.
- **Frontend Context Injection** — Dynamically attaches extracted contents as a preamble into the active `ChatRequest` / `AgentRequest`.

### Tier 1 — Hot Memory (Redis Session & Run Buffer) ✅
- **Sliding window** of last `60` messages (`SESSION_TTL = 14400s` / 4 hours) + `run:{run_id}:events` replay cache & `run:{run_id}:cancel` flag.
- **Covers:** Both RAG chat (`/chat`) and durable Workspace agent runs (`/agent/stream`, `/agent/runs/*`).

### Tier 2 — Warm Memory (PostgreSQL Conversations & Durable Run Log) ✅
- **`conversations` & `chat_messages`** — Incremental per-step `user`, `tool_summary` (600-char + structured metadata), and `assistant` persistence.
- **`agent_runs` & `agent_events`** (`0003_agent_runs_events`) — Monotonic `seq_id` event stream powering server-side `/agent/stop`, detached runs, and browser reconnect replay.
- **Context Engineering** — Staged compaction + `.ica/task_state.json` controlled context resets across up to `60` iterations.

### Tier 3 — Episodic Cold Memory (Future Enhancement)
- Semantic recall across historical solved tasks (past non-reverted patches indexed in Qdrant) remains an optional next extension on top of `task_state.json` and `agent_events`.

### Advanced — Cross-Repo Preference Memory (Future Enhancement)
- **Optional extension on Tier 2/Qdrant** — extract cross-repo coding style, naming conventions, and historical patch outcomes when Tier 3 episodic search is added.

---

## Completed Work Summary

### Phase 1 — Foundation ✅
- User registration, login, logout
- JWT-based authentication with token expiration & refresh
- Role-based access control (USER / ADMIN)
- Basic chat UI with Next.js + TailwindCSS
- FastAPI backend with REST APIs

### Phase 2 — Code Intelligence ✅
- AI-powered code generation (Gemini + Qwen models)
- Code explanation & debugging
- Markdown rendering with syntax-highlighted code blocks
- Multi-turn conversational context

### Phase 3 — File & RAG ✅
- File upload support
- GitHub repository import with real-time progress bar
- RAG pipeline: chunking → Gemini embeddings → Qdrant vector DB → top-K retrieval
- Context-aware AI answers using retrieved code chunks
- File tree browsing, code viewer, and context panel components
- Re-indexing support

### Phase 4.0 — Snippet Runner ✅
- Docker sandbox execution (Python, JS, C++, Java)
- `/execute` page with code editor, output panels, history sidebar
- ▶ Run button on chat code blocks with inline results
- AI error diagnostics via Gemini
- Resource limits (10s timeout, 256MB memory, 50% CPU)
