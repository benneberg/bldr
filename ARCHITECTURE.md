# bldr Architecture & System Design

This document is the authoritative architectural specification for **bldr**. It describes the system components, data flow, authentication & approval layer, persistence schema, mutation authority, and operational invariants of the current implementation.

---

## 1. Architectural Philosophy

bldr is a **local-first, filesystem-authoritative AI development environment and runtime** with enforced access control and explicit server-side change governance.

> **The filesystem is the single source of truth (SSOT).**
> Databases, caches, watchers, and memory representations are derivative, observational, or transport layers.

---

## 2. System Topology

```
+-----------------------------------------------------------------------+
|                         Client Layer (Browser)                        |
|  React 19 + TypeScript + Vite 6 + Tailwind CSS + Motion               |
|  [AuthGate] [ChatPanel + ApprovalCard] [FilesPanel / CodeMirror]      |
|  [ToolInspector] [ArchitecturePanel] [DebuggerPanel] [Preview Iframe] |
+-----------------------------------+-----------------------------------+
                                    | Bearer Auth REST / Authenticated Socket.io
                                    v
+-----------------------------------------------------------------------+
|                         Server Runtime Layer                          |
|  Node.js >= 22.12 (ESM) + Express 4.22.1 (:3000)                      |
|                                                                       |
|  +-----------------------------+   +-------------------------------+  |
|  |   Security & Auth Module    |   |   WorkspaceMutationService    |  |
|  |  (src/server/security.ts)   |   |  (Exclusive Disk Mutator +    |  |
|  |  Sessions, Approvals, Diffs |   |   Unified Diff Preview Queue) |  |
|  +-----------------------------+   +-------------------------------+  |
|                                                                       |
|  +-----------------------------+   +-------------------------------+  |
|  |   AI Model Proxies          |   |   PluginRuntime & Adapters    |  |
|  |  (/api/ai, /api/ai/gemini)  |   |  (GitHub, Firebase, Scraper,  |  |
|  |  MiMo, OpenAI, Gemini       |   |   MiMoAdapter w/ Fallback)    |  |
|  +-----------------------------+   +-------------------------------+  |
|                                                                       |
|  +-----------------------------+   +-------------------------------+  |
|  |   Telemetry & Replay Engine |   |   Chokidar Watcher            |  |
|  |  (Causal Event Tracking)    |   |  (Passive FS Observer)        |  |
|  +-----------------------------+   +-------------------------------+  |
+--------------------+---------------------------------+----------------+
                     |                                 |
                     v                                 v
+------------------------------------+   +------------------------------+
|         Filesystem (SSOT)          |   |     SQLite Database (WAL)    |
|  - workspace/ (User Projects)      |   |  - mimo.db                   |
|  - uploads/   (Temporary Staging)  |   |  - auth_config, sessions     |
|  - artifacts/ (Auth-gated Assets)  |   |  - preview_tickets           |
|  - .llm-context/ (CCC Artifacts)   |   |  - pending_approvals         |
+------------------------------------+   |  - projects, files, events   |
                                         |  - fs_mutations, tool_traces |
                                         +------------------------------+
```

---

## 3. Core Subsystems & Responsibilities

### 3.1 Frontend Client (`/src`)
- **API Client (`src/lib/api.ts`)**: Manages the Bearer session token strictly in JS memory (never `localStorage` or `sessionStorage`), injects `Authorization` headers, and notifies `App` on `401` responses.
- **Auth Gate (`src/components/AuthGate.tsx`)**: Handles first-run admin password claim (`POST /api/auth/setup`) and standard sign-in (`POST /api/auth/login`).
- **Diff & Approval UI (`src/components/DiffViewer.tsx`)**: Renders standard unified diffs (`@@` hunks, `+`/`-` highlights, line counts) and `ApprovalCard` previews including file hash locks and exact parsed `run_shell` executable + argument arrays.
- **App Shell (`src/App.tsx`)**: 7-tab interface (`chat`, `files`, `preview`, `arch`, `debug`, `inspector`, `artifacts`), authenticated Socket.io connection, short-lived preview ticket fetching, safe health check, and terminal command approval flow.
- **Chat Panel (`src/components/chat/ChatPanel.tsx`)**: Routes Gemini calls through `/api/ai/gemini` (zero browser-side keys). Always routes mutating tools (`write_file`, `replace_in_file`, `delete_file`, `rename_file`, `generate_pkml`, `run_shell`) through server-side approval requests before execution.
- **Files Panel (`src/components/panels/FilesPanel.tsx`)**: CodeMirror 6 editor saving direct edits via `PUT /api/files/:projectId/content`, plus inline status banners, reset-sync confirmation, Commit modal, and Git Push modal.
- **Tool Inspector (`src/components/ToolInspector.tsx`)**: Displays chronological tool traces, causal chains, and hash-verified replay actions.
- **Plugin Output Panel (`src/components/PluginOutputPanel.tsx`)**: Displays generated artifacts with an explicit amber `Fallback` badge whenever `metadata.fallback` is true.

### 3.2 Security & Validation Module (`src/server/security.ts`)
Pure, unit-tested helpers enforced by `server.ts`, `WorkspaceMutationService.ts`, and plugins:
- **Passwords & Tokens**: `scryptSync` password hashing with random salt + `timingSafeEqual` verification, timing-safe env override comparison, SHA-256 hashed session tokens.
- **Approval Fingerprinting**: Canonical SHA-256 fingerprints over project, tool, path, content, find/replace, and command fields.
- **Path & Symlink Confinement**: `validateProjectId`, `resolveProjectDir`, and `resolveSafePath` enforcing `path.sep` boundaries and `fs.realpathSync` symlink escape checks.
- **Unified Diff Engine**: LCS-based `createUnifiedDiff` with hunk headers, added/removed stats, and truncation guard (400 lines max).
- **External URL Validation**: `validateExternalUrl` rejecting non-HTTP(S) schemes, embedded credentials, localhost/local/internal/metadata hosts, private/loopback/link-local/CGNAT/NAT64 IPs (including hex-normalized IPv4-mapped IPv6), and enforcing optional host allowlists.
- **Git Argument Validation**: `validateGitArg` rejecting leading hyphens, traversal sequences, and disallowed characters.
- **No-Shell Command Parser**: `parseSafeShellCommand` tokenizing commands without spawning a shell, rejecting chaining/redirection/substitution operators (`[;&|\`$<>()\n\r\0]`), allowlisting safe binaries/subcommands, blocking eval/mutating flags, and blocking `..`/`~` arguments.
- **Output & Origin Safety**: `safeJsonForScript` for inline preview scripts, `isAllowedOrigin` for CORS/Socket.io (no wildcard `*`), and `createRateLimiter` sliding-window throttling.

### 3.3 Backend Server (`server.ts`)
- Binds to `0.0.0.0:3000`, mounts baseline headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`; no `X-Frame-Options` so embedded previews work).
- Enforces `requireAuth` across `/artifacts` and all `/api/*` endpoints except `/api/auth/*`, ticket-validated `/api/proxy/*`, and ticket-validated `/api/debug/report_error`.
- Authenticates Socket.io handshakes via Bearer token and validates request `Origin` via `isAllowedOrigin`.
- Runs `execFileAsync` with `shell: false` for all Git commands, health checks (`npm run lint`), and approved `run_shell` commands.
- Redacts query strings in request logs and enforces JSON (`5mb`) and multer (`25MB`, 50 files) payload caps.

### 3.4 Workspace Mutation Service (`src/services/WorkspaceMutationService.ts`)
The single write authority for workspace file mutations:
- **Serialized Queue**: Per-project promise chain (`mutationQueues`) that recovers cleanly from rejected tasks and removes settled entries.
- **Preview (`previewMutation`)**: Computes `hashBefore` and returns a unified diff without writing to disk.
- **Atomic Execution (`executeMutation`)**: Validates paths via `resolveSafePath`, writes/deletes/renames files, computes SHA-256 hashes, writes SQLite `fs_mutations` & `files` records, emits telemetry/Socket.io events, and stages via `git add .` only when `.git` exists.
- **Import Integration**: Both `/api/import/zip` and `/api/projects/:projectId/upload` route file writes through `WorkspaceMutationService`.

### 3.5 Telemetry, Replay & CCC
- **`TelemetryService`**: Assigns `causationId` and `correlationId` to events persisted in `debug_events`.
- **Replay Engine**: `/api/debug/replay` verifies disk hashes against SQLite `fs_mutations`, and `/api/debug/events/:projectId/causal/:causationId` walks causal chains.
- **`CCCService`**: Sequential context extraction to `.llm-context/` locally or via `CCC_RUNTIME_URL`.
- **Chokidar Watcher**: Strictly passive observer recording external changes without triggering writes.

### 3.6 Plugin Runtime & Multimodal Adapter
- **`PluginRuntime`**: Registers `GitHubPlugin`, `FirebasePlugin`, and `WebScraperPlugin`, persisting outputs as `artifacts`.
- **`MiMoAdapter`**: Calls Gemini via `@google/genai` when configured; otherwise returns clearly flagged fallback metadata (`providerMode: 'fallback'`, `fallback: true`, `fallbackReason`).

---

## 4. Approval & Mutation Lifecycle

```
[AI Tool Call or Terminal Input]
              │
              ▼
[POST /api/approvals/request]
  ├─ Validates project & safe path (or parseSafeShellCommand)
  ├─ Computes unified diff vs. disk & hash_before
  ├─ Computes canonical SHA-256 fingerprint
  └─ Persists pending row in SQLite pending_approvals
              │
              ▼
[ApprovalCard renders real unified diff / parsed command & hash lock]
              │
       User Decision?
       ├── REJECT ──► POST /api/approvals/:id/decide { decision: 'reject' }
       └── APPROVE ─► POST /api/approvals/:id/decide { decision: 'approve' }
              │
              ▼
[POST /api/tools/<mutating_tool> with { approvalId }]
  ├─ Atomic consumeApprovedAction():
  │    checks status, expiry, projectId, tool, fingerprint, and hash_before drift
  ├─ Marks approval row consumed (single-use)
  ├─ Runs WorkspaceMutationService.executeMutation() OR execFile(bin, args, { shell: false })
  └─ Logs TelemetryService event & broadcasts via Socket.io
```

---

## 5. Persistence Schema (`mimo.db`, WAL Mode)

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `auth_config` | One-time claimed admin password hash | `id`, `password_hash`, `created_at` |
| `sessions` | Hashed active Bearer session tokens | `token_hash`, `created_at`, `expires_at` |
| `preview_tickets` | Short-lived project-scoped preview tokens | `ticket_hash`, `project_id`, `expires_at` |
| `pending_approvals` | Single-use server-enforced approvals | `id`, `project_id`, `tool`, `fingerprint`, `hash_before`, `preview`, `status`, `expires_at` |
| `projects` | Workspace container registry | `id`, `name`, `created_at`, `settings` |
| `repositories` | Linked Git repositories | `id`, `project_id`, `url`, `branch`, `status` |
| `files` | File index and hash cache | `id`, `project_id`, `path`, `size`, `hash`, `modified_at` |
| `conversations` | Chat message history | `project_id`, `messages`, `updated_at` |
| `debug_events` | Causal event journal | `id`, `causation_id`, `correlation_id`, `project_id`, `type`, `payload`, `timestamp` |
| `artifacts` | Plugin & multimodal artifacts | `id`, `session_id`, `type`, `source`, `data`, `metadata`, `created_at` |
| `tool_traces` | Agent tool execution log | `id`, `session_id`, `type`, `input`, `output`, `timestamp` |
| `fs_mutations` | Filesystem mutation journal | `id`, `project_id`, `type`, `path`, `content_before`, `content_after`, `status`, `timestamp` |

---

## 6. Architectural Invariants

1. **Filesystem Primacy**: File content on disk is authoritative; database indexes are derivative.
2. **Centralized Mutation Authority**: Programmatic workspace mutations route through `WorkspaceMutationService` so SHA-256 hashes and `fs_mutations` entries remain complete.
3. **Authentication Everywhere**: Every workspace API, Git route, artifact download, preview route, and Socket.io connection requires a valid session token (or scoped preview ticket).
4. **Enforced Single-Use Approvals**: Mutating tool routes and `run_shell` refuse execution without a matching, unexpired, unconsumed approval record whose `hash_before` matches disk state.
5. **No Shell Interpolation**: Command execution uses parameterized `execFile` with `shell: false` and strict binary/argument validation.
6. **Path & Symlink Containment**: All workspace paths pass `resolveSafePath` (`path.sep` boundary + `realpathSync` checks).
7. **Passive Watcher Isolation**: `chokidar` never initiates disk writes.
8. **Server-Side AI Keys**: Model provider secrets (`GEMINI_API_KEY`, `MIMO_API_KEY`, `OPENAI_API_KEY`) never enter browser bundles.
9. **Fixed Ingress Port**: Express binds to `0.0.0.0:3000`.
