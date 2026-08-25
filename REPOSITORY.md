schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

overview:
  value: "bldr is a mobile-first, instruction-driven developer environment and execution OS featuring deterministic workspace mutations, real-time tool observability, and AI orchestration."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "README.md"
    - "metadata.json"
    - "server.ts"
  notes: ""

purpose:
  value: "Provide an execution layer for developer intent that orchestrates AI tool calls, guarantees filesystem integrity, and enables mobile-friendly code modification and preview."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "README.md"
    - "ARCHITECTURE_RUNTIME.md"
  notes: ""

scope:
  value: "Full-stack single-repository web application managing local workspace projects, executing AI tools, logging causal telemetry, and rendering responsive IDE panels."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts Express endpoints"
    - "src/App.tsx React component hierarchy"
  notes: ""

capabilities:
  value:
    - "Workspace project management and directory traversal"
    - "Centralized filesystem mutations (write, delete, rename, replace)"
    - "Multi-provider AI chat integration with Gemini, MiMo, and custom tools"
    - "Live preview iframe with syntax-highlighted code rendering"
    - "Tool Inspector with real-time trace streaming and diff visualization"
    - "Code Context Compiler (CCC) context generation (.bldr/WORKSPACE.md, .bldr/LLM.md)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
    - "src/services/WorkspaceMutationService.ts"
    - "src/components/ToolInspector.tsx"
    - "src/components/chat/ChatPanel.tsx"
  notes: ""

verified_features:
  value:
    - "search_files endpoint with query and optional subpath parameter"
    - "delete_file endpoint integrated with WorkspaceMutationService"
    - "dry-run and user approval workflow for file mutations in chat"
    - "syntax-highlighted code preview in proxy route using highlight.js"
    - "SQLite audit journal for filesystem mutations and telemetry events"
    - "CodeMirror editor with JavaScript, Python, JSON, and theme extensions"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts lines 650-700, 800-840"
    - "src/components/chat/ChatPanel.tsx"
    - "package.json dependencies"
  notes: ""

inferred_features:
  value:
    - "Git session rollback via transient branch checkouts"
    - "Multi-user live presence sync over Socket.io"
  evidence_state: INFERRED
  confidence: MEDIUM
  evidence:
    - "README.md mentions Git-backed sessions and collaboration"
    - "socket.io in package.json and server.ts socket handlers"
  notes: ""

future_indicators:
  value:
    - "Phase 7 tool benchmarking and real-world evaluation mode"
    - "Phase 8 plugin ecosystem (GitHub, Firebase, Web Scraper, PWA Generator)"
    - "Phase 5 replay engine CLI / verification system"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "todo.md lines 71, 84-97"
    - "MIGRATION_PLAN.md lines 21-23"
  notes: ""

technology_stack:
  value:
    frontend:
      - "React 19.0.1"
      - "Vite 6.2.3"
      - "Tailwind CSS 4.1.14"
      - "CodeMirror 6"
      - "Motion (Framer Motion) 12.23.24"
      - "Lucide React 0.546.0"
    backend:
      - "Node.js (ESM)"
      - "Express 4.22.1"
      - "better-sqlite3 12.9.0"
      - "Socket.io 4.8.3"
      - "highlight.js 11.11.1"
      - "Chokidar 5.0.0"
    ai_sdk:
      - "@google/genai 1.29.0"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json"
  notes: ""

repository_structure:
  value:
    - "server.ts: Backend server, API routes, socket handler, proxy"
    - "src/App.tsx: Main client application UI layout"
    - "src/components/: UI panels (ChatPanel, ToolInspector, FilesPanel, ArchitecturePanel)"
    - "src/services/: Business logic (WorkspaceMutationService, TelemetryService, PluginRuntime, MiMoAdapter)"
    - "src/types/: TypeScript contracts and interfaces"
    - "workspace/: Local directory containing user projects"
    - "artifacts/: Store for generated plugin artifacts"
    - "mimo.db: SQLite database for events, mutations, and traces"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Filesystem tree listing"
  notes: ""

configuration:
  value:
    - "PORT (bound to 3000 in server.ts)"
    - "GEMINI_API_KEY (server-side environment variable)"
    - ".env.example"
    - "tsconfig.json"
    - "vite.config.ts"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - ".env.example"
    - "server.ts"
    - "tsconfig.json"
  notes: ""

build_process:
  value:
    - "Development: npm run dev -> tsx server.ts"
    - "Production Build: npm run build -> vite build"
    - "Production Start: npm run start -> node --import tsx server.ts"
    - "Lint: npm run lint -> tsc --noEmit"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json scripts"
  notes: ""

deployment:
  value:
    - "Railway dual-service or Docker container deployment with persistent disk volume mounted at /app/workspace and /app/mimo.db"
    - "Google Cloud Run / AI Studio container hosting"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "RAILWAY.md"
    - "railway.toml"
  notes: ""

repository_boundaries:
  value:
    - "Workspaces are confined under WORKSPACE_ROOT (./workspace)"
    - "Mutations are mediated via WorkspaceMutationService to prevent path traversal"
    - "Static file server serves dist/ in production and Vite middleware in development"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
    - "src/services/WorkspaceMutationService.ts"
  notes: ""

known_unknowns:
  value:
    - "Comprehensive integration test coverage metrics"
    - "Multi-tenant auth token validation strategy in multi-user mode"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Lack of test framework declarations in package.json"
  notes: ""

confidence_summary:
  value:
    overall_confidence: HIGH
    extracted_features_confidence: HIGH
    architecture_confidence: HIGH
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Full codebase inspected and verified through build/lint tools"
  notes: ""
