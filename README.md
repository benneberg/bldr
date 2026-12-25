# bldr — Execution Layer for Developer Intent

> A mobile-first, instruction-driven AI development environment and runtime featuring authenticated access control, server-enforced diff approvals, deterministic workspace mutations, and real-time tool observability.

[![CI Status](https://github.com/benneberg/bldr/actions/workflows/ci.yml/badge.svg)](https://github.com/benneberg/bldr/actions/workflows/ci.yml)
![Tests: 40 passing](https://img.shields.io/badge/tests-40%20passing-brightgreen.svg)
![Node.js: >=22.12](https://img.shields.io/badge/node-%3E%3D22.12.0-339933.svg)
![TypeScript: 5.8](https://img.shields.io/badge/TypeScript-5.8-3178C6.svg)
![React: 19](https://img.shields.io/badge/React-19-61DAFB.svg)
![Express: 4](https://img.shields.io/badge/Express-4-000000.svg)
![SQLite: WAL](https://img.shields.io/badge/SQLite-WAL-003B57.svg)

---

## What is bldr?

**bldr** is a local-first, full-stack developer environment that bridges developer intent and code execution. Developers direct AI models to inspect, search, create, modify, delete, and verify workspace files through a conversational interface.

Every workspace route, Git action, preview stream, and WebSocket connection is protected by session authentication. Every AI-driven file change and command execution requires explicit, single-use server-side approval backed by a real unified diff (or exact parsed command preview) and a file-hash lock to detect concurrent drift before committing through `WorkspaceMutationService`.

## Why bldr Exists

Traditional software development environments are built around manual typing and desktop-oriented window management, making them cumbersome on mobile or touch devices. Existing AI code assistants often apply untracked, unapproved edits directly to disk without an auditable causal trail.

bldr addresses these gaps with:
- **Authenticated Access Control**: First-run admin password claim (or `BLDR_ADMIN_PASSWORD` env override) guarding all `/api/*` endpoints (including Git push), `/artifacts`, `/preview/*`, and Socket.io sessions.
- **Server-Enforced Approvals & True Diffs**: No off-by-default browser toggle—mutating tools and the allowlisted command runner refuse to execute without a single-use, fingerprint-locked, hash-drift-checked server approval token.
- **Deterministic Mutation Governance**: Centralized filesystem mutations verified with SHA-256 hashes, recorded in SQLite (`fs_mutations`), and staged in Git when a repository is initialized.
- **Safe Command Runner**: `run_shell` parses commands without spawning a shell, blocks chaining/redirection/substitution operators, and allows only a strict list of read, build, test, and read-only Git commands via `execFile`.
- **Causal Telemetry & Observability**: Real-time streaming of AI reasoning, tool calls, replay verification, and filesystem diffs via the Tool Inspector.
- **Integrated Code Context**: Extraction of codebase symbols, routes, and dependencies via the Code Context Compiler (CCC).

---

## Current Capabilities

### 1. Authenticated Workspace & Session Management
- **First-run setup**: When `BLDR_ADMIN_PASSWORD` is unset and no admin password exists, the sign-in screen prompts you to claim the instance with an admin password (stored as a salted `scrypt` hash in SQLite `auth_config`).
- **Environment override**: Setting `BLDR_ADMIN_PASSWORD` always overrides any stored database hash and disables one-time setup.
- **In-memory session tokens**: Bearer tokens live strictly in React/JS memory (never written to `localStorage` or `sessionStorage`).
- **Scoped preview tickets**: Live iframe previews authenticate via short-lived (10-minute), project-scoped preview tickets instead of exposing session tokens in query strings.

### 2. Server-Enforced Diff Approvals
The backend enforces a two-step approval workflow for `write_file`, `replace_in_file`, `delete_file`, `rename_file`, `generate_pkml`, and `run_shell`:
1. `POST /api/approvals/request` generates a real unified diff against the current file on disk (or parsed executable + argument array for `run_shell`), computes an operation fingerprint and `hash_before`, and stores a pending record in SQLite.
2. `POST /api/approvals/:id/decide` records an explicit `approve` or `reject` decision from the authenticated user.
3. The tool endpoint atomically consumes the approved record once, verifying project scope, tool name, expiry, fingerprint, and unchanged disk hash before running.

### 3. Tool Execution & Plugin Runtime
- **Workspace tools**: `search_files`, `search_code`, `read_file`, `list_dir`, `write_file`, `replace_in_file`, `delete_file`, `rename_file`, `audit_files`, `analyze_dependencies`, `generate_pkml`, `run_shell`.
- **Built-in plugins**: `GitHubPlugin` (`tool.github`), `FirebasePlugin` (`tool.firebase`), and `WebScraperPlugin` (`tool.webscraper`) with URL/redirect and Git argument validation.
- **Multimodal adapter**: `MiMoAdapter` connects to Gemini via `@google/genai` when `GEMINI_API_KEY` is configured and explicitly tags responses with `providerMode: 'fallback'` and a `Fallback` UI badge whenever live generation is unavailable.

### 4. Tool Inspector, Replay Engine & Live Preview
- **Tool Inspector**: Chronological timeline of AI tool calls, inputs, outputs, latencies, causation/correlation links, and replay checks against journaled disk hashes.
- **Code Editor**: Embedded CodeMirror 6 editor saving authenticated user edits via `PUT /api/files/:projectId/content`.
- **Live Preview**: Sandboxed `/preview/:projectId/*` renderer with safe inline script serialization and origin-checked `postMessage`.

### 5. Git Integration & Imports
- Authenticated `GET /api/git/status`, `POST /api/git/commit`, and `POST /api/git/push` (with remote/branch validation and inline Commit & Push modals in the Files panel).
- GitHub ZIP import (`/api/import/github`) restricted to GitHub HTTPS hosts with redirect validation, size/time limits, and Zip Slip checks.
- Local ZIP import (`/api/import/zip`) validated for path safety and routed through `WorkspaceMutationService`.

---

## Quick Start

### Prerequisites
- **Node.js**: >= 22.12.0 (required by `vitest@5` and ESM TypeScript runtime)
- **Package Manager**: `npm` (v10+)
- **Operating System**: Linux, macOS, or Windows (via WSL2)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/benneberg/bldr.git
   cd bldr
   ```

2. **Install dependencies:**
   ```bash
   npm ci
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Set at least `BLDR_ADMIN_PASSWORD` (recommended before deploying or sharing) and your desired AI provider key (`GEMINI_API_KEY`, `MIMO_API_KEY`, or `OPENAI_API_KEY`).

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000). Sign in with `BLDR_ADMIN_PASSWORD` or complete the one-time admin password claim.

---

## Configuration

All configuration is managed through server-side environment variables:

| Variable | Description | Default | Required |
| :--- | :--- | :--- | :--- |
| `BLDR_ADMIN_PASSWORD` | Admin password overriding any stored DB hash | — (enables one-time claim) | Recommended |
| `BLDR_ALLOWED_ORIGINS` | Comma-separated allowed browser/Socket.io origins | Same-host only | Optional |
| `GEMINI_API_KEY` | Server-side key for `/api/ai/gemini` and `MiMoAdapter` | — | Optional |
| `MIMO_API_KEY` | API key for Xiaomi MiMo AI model provider | — | Optional |
| `OPENAI_API_KEY` | API key for OpenAI model provider | — | Optional |
| `PORT` | HTTP server port | `3000` | No |
| `WORKSPACE_ROOT` | Base directory for user workspace projects | `./workspace` | No |
| `DB_PATH` | Path to the SQLite database file | `./mimo.db` | No |
| `DATA_DIR` | Base directory for persistent volumes (Railway/Docker) | Project root | No |
| `CCC_RUNTIME_URL` | Optional HTTP URL for external CCC Python sidecar | — | No |
| `DEBUG_SQL` | Enable verbose SQLite query logging when `'true'` | `false` | No |

---

## Development & Verification

### Available Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts the Express server with Vite middleware in development mode (`tsx server.ts`) |
| `npm run build` | Compiles the React application into production static assets (`dist/`) |
| `npm run start` | Runs the production server (`node --import tsx server.ts`) serving `dist/` assets |
| `npm run lint` | Runs TypeScript static type checking (`tsc --noEmit`) |
| `npm test` | Runs the Vitest suite (`vitest run`) across 6 test files (40 tests) |
| `npm run clean` | Removes the compiled `dist/` directory |

### CI Pipeline
`.github/workflows/ci.yml` runs on Node.js `22.x` for `main`, `master`, and `develop`:
1. `npm ci` (clean install using synchronized `package-lock.json`)
2. `npm run lint`
3. `npm test`
4. `npm run build`

---

## Deployment

bldr binds to `0.0.0.0:3000` and serves both the API and compiled `dist/` assets:

```bash
npm ci
npm run build
npm run start
```

When deploying to Railway or Docker:
1. Mount a persistent volume at `/app/data` and set `DATA_DIR=/app/data`.
2. Set `BLDR_ADMIN_PASSWORD` in platform secrets before exposing the URL.
3. Configure `BLDR_ALLOWED_ORIGINS` only if the frontend is accessed from a distinct origin.
4. Terminate TLS at your reverse proxy or hosting platform.

---

## API Overview

All routes except `/api/auth/*`, ticket-validated `/api/proxy/*`, and ticket-validated `/api/debug/report_error` require `Authorization: Bearer <token>`.

- **Auth**: `GET /api/auth/status`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`
- **Approvals**: `GET /api/approvals`, `POST /api/approvals/request`, `POST /api/approvals/:id/decide`
- **Workspaces**: `GET /api/projects`, `POST /api/projects`, `DELETE /api/projects/:id`, `POST /api/projects/:projectId/preview-ticket`, `GET /api/projects/:projectId/health`
- **Files & Imports**: `GET /api/files/:projectId`, `PUT /api/files/:projectId/content`, `POST /api/projects/:projectId/upload`, `POST /api/import/zip`, `POST /api/import/github`, `GET /api/projects/:projectId/export`
- **AI Proxies**: `POST /api/ai`, `POST /api/ai/gemini`
- **Approval-Gated Tools**: `POST /api/tools/write_file`, `POST /api/tools/replace_in_file`, `POST /api/tools/delete_file`, `POST /api/tools/rename_file`, `POST /api/tools/generate_pkml`, `POST /api/tools/run_shell`
- **Read-Only Tools**: `POST /api/tools/search_files`, `POST /api/tools/search_code`, `POST /api/tools/audit_files`, `POST /api/tools/analyze_dependencies`, `POST /api/tools/align_check`
- **Git Operations**: `GET /api/git/status`, `POST /api/git/commit`, `POST /api/git/push`
- **Telemetry & Replay**: `GET /api/debug/events/:projectId`, `GET /api/debug/metrics`, `POST /api/debug/replay`, `GET /api/debug/events/:projectId/causal/:causationId`
- **Real-Time Transport**: Authenticated `Socket.io` (`/socket.io`) with origin validation

---

## Documentation

- **[ARCHITECTURE.md](./ARCHITECTURE.md)**: System topology, security/auth layer, approval lifecycle, persistence schema, and invariants.
- **[SECURITY.md](./SECURITY.md)**: Authentication model, server-enforced approvals, command runner boundaries, and vulnerability reporting.
- **[CONTRIBUTING.md](./CONTRIBUTING.md)**: Development workflow, testing expectations, and architectural conventions.
- **[.llm-context/context.md](./.llm-context/context.md)**: Specialized context and invariants for AI coding agents.
