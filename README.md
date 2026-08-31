# bldr — Execution Layer for Developer Intent

> A mobile-first, instruction-driven AI development environment and runtime featuring deterministic workspace mutations, dry-run approval workflows, and real-time tool observability.

[![CI Status](https://github.com/benneberg/bldr/actions/workflows/ci.yml/badge.svg)](https://github.com/benneberg/bldr/actions)
![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)

---

## What is bldr?

**bldr** is a local-first, full-stack developer environment that bridges developer intent and code execution. Rather than relying on traditional keyboard-heavy desktop IDE workflows, bldr allows developers to direct AI models to inspect, search, create, modify, and delete workspace files through conversational instructions.

Every AI-driven change is governed by an authoritative mutation service that provides dry-run visual diffs, requires user approval, records an event-sourced audit journal in SQLite, and stages modifications in Git.

## Why bldr Exists

Traditional software development environments are built around manual typing and desktop-oriented window management, making them cumbersome on mobile or touch devices. Furthermore, existing AI code assistants often apply untracked, non-deterministic edits directly to files without an auditable causal trail.

bldr solves these challenges by providing:
- **Mobile-First UX**: A responsive, 7-panel interface designed for touch interactions, block-based change approvals, and real-time status pulses.
- **Deterministic Mutation Governance**: Centralized filesystem mutations where every modification is verified, hashed, recorded in a SQLite journal, and staged in Git.
- **Dry-Run Change Protection**: Visual unified diff previews for all file creations, replacements, and deletions before committing changes to disk.
- **Causal Telemetry & Observability**: Real-time streaming of AI reasoning, tool calls, and filesystem diffs via the interactive Tool Inspector.
- **Integrated Code Context**: Seamless extraction of codebase symbols, routes, and dependencies via the Code Context Compiler (CCC).

---

## Current Capabilities

### 1. AI Tool Execution
The backend exposes deterministic agent tools that interact with workspace repositories:
- `search_files`: Recursive pattern matching across workspace files with optional subpath filtering.
- `read_file` & `list_dir`: Safe directory traversal and file inspection.
- `write_file` & `replace_in_file`: Atomic file creation and targeted substring replacement with diff generation.
- `delete_file`: Explicit, user-gated file deletion with audit logging.
- `format_code`: Automated code formatting powered by Google Gemini.

### 2. Dry-Run Approval Workflow
Destructive or additive file operations propose changes via unified diffs. Users review and approve the exact changes in the chat interface before the `WorkspaceMutationService` commits them to disk.

### 3. Tool Inspector & Event Journal
The Tool Inspector provides a real-time execution timeline:
- Traces AI tool calls, inputs, outputs, and execution latencies.
- Records structured `RuntimeEvent` entries in an embedded SQLite journal (`mimo.db`).
- Tracks causation IDs and correlation IDs across all user actions and tool runs.

### 4. Code Editor & Live Preview
- **Editor**: Embedded CodeMirror 6 editor supporting JavaScript, TypeScript, Python, and JSON with syntax highlighting and file tree navigation.
- **Live Preview**: In-browser sandbox rendering web project entry points (`index.html`) with syntax-highlighted code previews.

### 5. Code Context Compiler (CCC) Integration
Integrated analysis pipeline that extracts symbol indices, API route catalogs, and dependency graphs into `.llm-context/` to ground AI model prompts with accurate codebase context.

---

## Quick Start

### Prerequisites
- **Node.js**: >= 18.0.0 (supports ES Modules and native TypeScript execution)
- **Package Manager**: `npm` (v9+) or `bun`
- **Operating System**: Linux, macOS, or Windows (via WSL2)

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/benneberg/bldr.git
   cd bldr
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` to configure your API keys (see [Configuration](#configuration) below).

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Configuration

All configuration is managed through environment variables:

| Variable | Description | Default | Required |
| :--- | :--- | :--- | :--- |
| `MIMO_API_KEY` | API key for Xiaomi MiMo AI model provider | — | Yes (for default AI chat) |
| `OPENAI_API_KEY` | API key for OpenAI model provider (fallback/alternative) | — | Optional |
| `GEMINI_API_KEY` | API key for Google Gemini (used in code formatting) | — | Optional |
| `PORT` | HTTP server port | `3000` | No |
| `WORKSPACE_ROOT` | Base directory for user workspace projects | `./workspace` | No |
| `DB_PATH` | Path to the SQLite database file | `./mimo.db` | No |
| `DATA_DIR` | Base directory for persistent volumes (Railway/Docker) | Project root | No |
| `CCC_RUNTIME_URL` | Optional HTTP URL for external CCC Python sidecar service | — | No |

---

## Development & Build

### Available Scripts

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts the Express server with Vite middleware in development mode (`tsx server.ts`) |
| `npm run build` | Compiles the React application into production static assets (`dist/`) |
| `npm run start` | Runs the production server (`node --import tsx server.ts`) serving `dist/` assets |
| `npm run lint` | Runs TypeScript static type checking (`tsc --noEmit`) |
| `npm run clean` | Removes the compiled `dist/` directory |

### Testing Status
Automated test suites are currently unset. Code verification is enforced via:
1. Static type checking: `npm run lint`
2. Production bundle compilation: `npm run build`

---

## Deployment

### Container Deployment
bldr can be packaged and deployed as a standard Docker container. The application binds to `0.0.0.0:3000`.

```bash
npm run build
npm run start
```

### Railway Deployment
When deploying to Railway:
1. **Add a Persistent Volume**: Mount a volume to `/app/data` in the Railway dashboard.
2. **Configure Environment Variables**: Set `DATA_DIR=/app/data`.
3. **Persistence Guarantee**: All project workspaces (`workspace/`), uploads (`uploads/`), and the SQLite journal (`mimo.db`) will persist across container restarts.

---

## API Overview

The Express backend exposes REST and WebSocket interfaces:

- **Workspaces**: `GET /api/projects`, `POST /api/projects`, `DELETE /api/projects/:id`
- **Files**: `GET /api/files/:projectId`, `POST /api/files/:projectId/content`
- **AI Proxy**: `POST /api/ai` (proxies streaming chat and tool execution requests)
- **Tools**: `POST /api/tools/search_files`, `POST /api/tools/write_file`, `POST /api/tools/replace_in_file`, `POST /api/tools/delete_file`, `POST /api/tools/format_code`
- **Telemetry & Debugging**: `GET /api/debug/events/:projectId`, `GET /api/debug/metrics`, `POST /api/debug/report_error`
- **Git Operations**: `GET /api/git/status`, `POST /api/git/commit`, `POST /api/git/push`
- **Real-Time Transport**: WebSocket events over `Socket.io` (`/socket.io`)

---

## Documentation Index

- **[ARCHITECTURE.md](./ARCHITECTURE.md)**: System topology, component responsibilities, data flow, mutation governance, SQLite schema, and invariants.
- **[CONTRIBUTING.md](./CONTRIBUTING.md)**: Development guidelines, coding conventions, mutation authority rules, and pull request workflow.
- **[SECURITY.md](./SECURITY.md)**: Security boundaries, path traversal guards, command execution isolation, and vulnerability reporting.
- **[.llm-context/context.md](./.llm-context/context.md)**: Specialized context, architectural constraints, and operational guidelines for AI coding agents.

---

## License

This project is open source and available under the MIT License.
