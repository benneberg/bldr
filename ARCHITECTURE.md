# bldr Architecture & System Design

This document is the authoritative architectural specification for **bldr**. It describes the system components, data flow, persistence layer, mutation authority, and operational invariants of the current implementation.

---

## 1. Architectural Philosophy

bldr is a **local-first, filesystem-authoritative AI development environment and runtime**.

The core operational principle is:
> **The filesystem is the single source of truth (SSOT).**
> Databases, caches, watchers, and memory representations are derivative, observational, or transport layers.

Code state is always stored directly on disk in standard directory trees. If a conflict occurs between the database cache and the filesystem, the filesystem state wins.

---

## 2. System Topology

```
+-------------------------------------------------------------------+
|                        Client Layer (Browser)                     |
|  React 19 + TypeScript + Vite + Tailwind CSS + Framer Motion      |
|  [ChatPanel] [FilesPanel / CodeMirror] [ToolInspector] [Preview]  |
+---------------------------------+---------------------------------+
                                  | HTTP REST / WebSocket (Socket.io)
                                  v
+-------------------------------------------------------------------+
|                        Server Runtime Layer                       |
|  Node.js (ESM) + Express 4.22.1 (:3000)                           |
|                                                                   |
|  +---------------------------+   +------------------------------+ |
|  |       AI Model Proxy      |   |   WorkspaceMutationService   | |
|  |  (MiMo, OpenAI, Gemini)   |   |   (Exclusive Disk Mutator)   | |
|  +---------------------------+   +------------------------------+ |
|                                                                   |
|  +---------------------------+   +------------------------------+ |
|  |     TelemetryService      |   |        PluginRuntime         | |
|  |  (Causal Event Tracking)  |   |   (Tool Dispatch & Stubs)    | |
|  +---------------------------+   +------------------------------+ |
|                                                                   |
|  +---------------------------+   +------------------------------+ |
|  |    Code Context Compiler  |   |        Chokidar Watcher      | |
|  |   (CCC Service / Sidecar) |   |      (Passive FS Observer)   | |
|  +---------------------------+   +------------------------------+ |
+------------------+-------------------------------+----------------+
                   |                               |
                   v                               v
+----------------------------------+   +----------------------------+
|        Filesystem (SSOT)         |   |    SQLite Database (WAL)   |
|  - workspace/ (User Projects)    |   |  - mimo.db                 |
|  - uploads/   (Temporary Staging)|   |  - Audit Journal & Events  |
|  - artifacts/ (Generated Assets) |   |  - Tool Traces & Projects  |
|  - .llm-context/ (CCC Artifacts) |   |  - File Metadata Cache     |
+----------------------------------+   +----------------------------+
```

---

## 3. Core Subsystems & Responsibilities

### 3.1 Frontend Client (`/src`)
- **App Shell (`src/App.tsx`)**: Responsive, 7-tab interface managing active workspace selection, socket event listeners, and global panel state (`chat`, `files`, `preview`, `arch`, `debug`, `inspector`, `artifacts`).
- **Chat Panel (`src/components/chat/ChatPanel.tsx`)**: Primary conversational interface. Formulates user prompts, defines AI tool JSON schemas, handles streaming token output, and renders interactive dry-run diff approval dialogs.
- **Files Panel (`src/components/panels/FilesPanel.tsx`)**: File explorer tree with CodeMirror 6 code editing, search filtering, and manual Git commit/push triggers.
- **Tool Inspector (`src/components/ToolInspector.tsx`)**: Real-time observability dashboard displaying chronological tool invocations, inputs, outputs, and diff visualizers.
- **Preview Sandbox**: Iframe proxying `/preview/:projectId/index.html` with syntax-highlighted code rendering.
- **Architecture Panel (`src/components/arch/ArchitecturePanel.tsx`)**: D3 force-directed dependency graph visualizing workspace imports.

### 3.2 Backend Server (`/server.ts`)
- **Lifecycle & Routing**: Configured Express server running on port `3000` (`0.0.0.0`), serving Vite middleware in development and static `dist/` assets in production.
- **Socket.io Transport**: Bi-directional event channel broadcasting file updates, terminal logs, and debug events to connected clients.
- **Tool Execution Gateway**: HTTP endpoints (`/api/tools/*`) routing agent tool calls to backend services.

### 3.3 Workspace Mutation Service (`src/services/WorkspaceMutationService.ts`)
The central authority for all filesystem write operations.
- **Dry-Run Preview (`preview`)**: Generates unified diffs using `jsdiff` without writing to disk.
- **Atomic Writes (`apply`)**: Writes file contents atomically, ensuring parent directories exist.
- **Integrity Verification**: Computes SHA-256 hashes (`hashBefore`, `hashAfter`) for every modified file.
- **Audit Logging**: Persists each mutation record directly into the SQLite `fs_mutations` table.
- **Git Synchronization**: Stages applied changes immediately via `git.add()` to prepare session commits.
- **Deletions (`deleteFile`, `deleteDirectory`)**: Validates paths within workspace roots and logs deletion metadata.

### 3.4 Telemetry & Event Journal (`src/services/TelemetryService.ts`)
- **Causal Graph**: Assigns `causationId` and `correlationId` to every operational event.
- **Taxonomy**: Categorizes events into `DOMAIN_EVENT` (state-modifying), `TRANSPORT_EVENT` (connectivity), `AUDIT_EVENT` (journal), and `METRIC_EVENT` (latencies).
- **SQLite Persistence**: Appends events synchronously to the `debug_events` table in SQLite.

### 3.5 Sync Engine (Chokidar Watcher)
- **Passive Observer Mode**: Monitors `./workspace` for external filesystem modifications (e.g. manual edits, Git checkouts).
- **Debounced Updates**: Employs a stability threshold debounce window to batch burst events and prevent high-frequency write churn.
- **Drift Logging**: Changes detected by the watcher that do not correlate with an active `WorkspaceMutationService` transaction are recorded as external observations.

### 3.6 Context Engine (Code Context Compiler / `src/services/cccService.ts`)
- Generates tiered repository context stored in `/.llm-context/`:
  - **Tier 1 (Local)**: File-level symbol definitions and routes.
  - **Tier 2 (Architectural)**: Conventions, environment shapes, and dependency boundaries.
  - **Tier 3 (Structural)**: Full workspace trees and component manifests.
- **Execution Model**: Supports dual-mode execution:
  - Local CLI execution via `ccc` commands.
  - Remote HTTP sidecar execution when `CCC_RUNTIME_URL` is configured.
- **Sequential Queue**: Enforces a FIFO queue to prevent concurrent context compilation operations from racing.

### 3.7 Plugin & Multimodal Layer (`src/services/PluginRuntime.ts`, `MiMoAdapter.ts`)
- Registers and dispatches extensible tool plugins (e.g. `FilesystemPlugin`).
- `MiMoAdapter`: Provides generation stubs for image, video, and audio synthesis, returning typed `PluginArtifact` records persisted in SQLite.

---

## 4. Data Flow & Execution Lifecycle

### 4.1 AI-Driven Mutation Lifecycle

```
[User Prompt in ChatPanel]
           │
           ▼
[POST /api/ai] ───► [AI Model Proxy: MiMo / OpenAI]
           │
           ▼
[AI Emits Tool Call: e.g. write_file / replace_in_file]
           │
           ▼
[Dry-Run Preview Generated via WorkspaceMutationService.preview()]
           │
           ▼
[Unified Diff Rendered in ChatPanel UI]
           │
     User Approves?
     ├── NO  ──► Operation Cancelled (Event logged as REJECTED)
     └── YES ──►
           │
           ▼
[POST /api/tools/write_file]
           │
           ▼
[WorkspaceMutationService.apply()]
  ├─ Read existing content & calculate hashBefore
  ├─ Write new content to disk
  ├─ Calculate hashAfter
  ├─ Insert record into SQLite fs_mutations
  ├─ Stage change via git.add()
  └─ Return MutationResult
           │
           ▼
[TelemetryService.logDomainEvent()] ──► SQLite debug_events
           │
           ▼
[Socket.io Broadcast: 'file:changed'] ──► Client Updates FilesPanel & Preview
```

---

## 5. Persistence & Database Schema

All database state is stored in a single SQLite database file (`mimo.db`), initialized with Write-Ahead Logging (`WAL`) mode for high-concurrency read operations.

### Tables & Schemas

| Table | Purpose | Key Columns |
| :--- | :--- | :--- |
| `projects` | Workspace container registry | `id`, `name`, `created_at`, `settings` |
| `repositories` | Linked Git repositories | `id`, `project_id`, `url`, `branch`, `status` |
| `files` | File index and hash cache | `id`, `project_id`, `path`, `content`, `size`, `hash`, `updated_at` |
| `conversations` | Chat message history | `project_id`, `messages`, `updated_at` |
| `debug_events` | Causal event journal | `id`, `causation_id`, `correlation_id`, `project_id`, `type`, `payload`, `replayable`, `timestamp` |
| `artifacts` | Multimodal artifacts | `id`, `session_id`, `type`, `source`, `data`, `metadata`, `created_at` |
| `tool_traces` | Agent tool execution log | `id`, `session_id`, `type`, `input`, `output`, `timestamp` |
| `fs_mutations` | Filesystem mutation log | `id`, `project_id`, `type`, `path`, `content_before`, `content_after`, `status`, `timestamp` |

---

## 6. Deployment & Infrastructure Topology

### 6.1 Single-Service Container (Default)
In standard deployments (Docker / Railway single service):
- Express serves both API endpoints and the compiled Vite static assets from `dist/`.
- The Node.js process manages local SQLite operations and workspace disk storage.
- When deploying to Railway, mount a persistent volume at `/app/data` and configure `DATA_DIR=/app/data`.

### 6.2 Dual-Service Topology (Optional CCC Sidecar)
For advanced analysis workloads, bldr supports splitting compute between two services:
1. **Service A (`bldr`)**: Node.js runtime executing the UI, AI proxy, mutation authority, and Git sessions.
2. **Service B (`ccc-runtime`)**: Python FastAPI sidecar executing AST parsing, symbol extraction, and dependency graph generation.
- **Communication**: Strict HTTP-only communication via `CCC_RUNTIME_URL` (e.g. `http://ccc-runtime.railway.internal:8000`).
- **Shared Volume**: Both services mount the same shared disk volume at `/app/data` to share workspace sources and `/.llm-context/` artifacts without network file transfer.

---

## 7. Architectural Invariants

The following invariants must be maintained by any code modifications:

1. **Filesystem Primacy**: File content on disk is always authoritative. The database index is derivative and must never overwrite disk content without explicit user instruction.
2. **Centralized Mutation Authority**: All programmatically introduced disk mutations (creations, edits, deletions) must pass through `WorkspaceMutationService`. Direct, unmediated `fs.promises` calls in route handlers violate audit integrity.
3. **Passive Watcher Isolation**: The filesystem watcher (`chokidar`) must remain strictly observational. It must never initiate write mutations, preventing infinite event loops.
4. **Context Update Sequencing**: CCC context compilation must occur *after* filesystem mutations have flushed to disk. Context artifacts must never precede the physical code change.
5. **Deterministic Event Sequencing**: Every event emitted to `debug_events` must carry a monotonically increasing timestamp and propagate `correlationId` and `causationId`.
6. **Path Traversal Containment**: All file operations must be resolved against `WORKSPACE_ROOT` and verified to remain strictly within project container boundaries.
7. **Fixed Ingress Port**: The HTTP server must bind to `0.0.0.0` on port `3000` to satisfy container ingress routing requirements.
