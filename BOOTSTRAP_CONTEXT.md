schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

repository_summary:
  value: "bldr is a mobile-first full-stack AI development environment providing instruction-first IDE capabilities, deterministic workspace mutations, and real-time tool observability."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "README.md"
    - "metadata.json"
  notes: ""

technology_summary:
  value: "React 19, Vite, Tailwind CSS, TypeScript, Express, better-sqlite3, Socket.io, CodeMirror 6, and @google/genai."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json"
  notes: ""

architecture_summary:
  value: "Filesystem-authoritative local-first system. File mutations route exclusively through WorkspaceMutationService, logged to SQLite and broadcast via Socket.io."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "ARCHITECTURE_RUNTIME.md"
  notes: ""

coding_patterns:
  value:
    - "Async/await with structured try/catch error handling"
    - "Centralized service singletons (workspaceMutationService, telemetryService, pluginRuntime)"
    - "React functional components with custom hooks, Lucide icons, and Tailwind utility classes"
    - "Dry-run Promise resolution pattern for user-gated AI mutations"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
    - "src/services/"
    - "src/components/chat/ChatPanel.tsx"
  notes: ""

naming_patterns:
  value:
    - "PascalCase for React components and Service classes (e.g. ChatPanel.tsx, WorkspaceMutationService.ts)"
    - "camelCase for functions, variables, and route instances"
    - "kebab-case or UPPERCASE for configuration and documentation files"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Project file listing"
  notes: ""

important_conventions:
  value:
    - "All disk modifications must pass through WorkspaceMutationService; direct fs writes outside the service are prohibited."
    - "Port 3000 is the required bound host for dev server and Express listener."
    - "Context files are stored in .bldr/ directory (.bldr/WORKSPACE.md, .bldr/LLM.md)."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "ARCHITECTURE_RUNTIME.md"
    - "server.ts"
  notes: ""

critical_files:
  value:
    - "server.ts: Central server, proxy, and tool execution gateway"
    - "src/services/WorkspaceMutationService.ts: Centralized filesystem mutation and SQLite audit logger"
    - "src/services/TelemetryService.ts: Causal event tracing"
    - "src/services/PluginRuntime.ts: Plugin abstraction and tool dispatcher"
    - "src/App.tsx: Main client application UI layout"
    - "src/components/chat/ChatPanel.tsx: AI tool definitions and dry-run confirmation flow"
    - "src/components/ToolInspector.tsx: Real-time tool execution timeline"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Codebase analysis"
  notes: ""

primary_entry_points:
  value:
    - "server.ts"
    - "src/main.tsx"
    - "index.html"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json scripts"
  notes: ""

dangerous_areas:
  value:
    - "Direct shell command execution routes (/api/terminal, /api/git/*)"
    - "Path traversal vectors if unvalidated relative paths bypass resolve checks"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts execAsync usages"
  notes: ""

files_likely_to_change:
  value:
    - "server.ts (during route and tool expansion)"
    - "src/components/chat/ChatPanel.tsx (tool additions, model prompt tuning)"
    - "src/services/plugins/ (adding new plugins)"
    - "MIGRATION_PLAN.md and todo.md (tracking roadmap completion)"
  evidence_state: INFERRED
  confidence: HIGH
  evidence:
    - "MIGRATION_PLAN.md"
    - "todo.md"
  notes: ""

generated_files:
  value:
    - ".bldr/WORKSPACE.md"
    - ".bldr/LLM.md"
    - "PKML.md"
    - "mimo.db, mimo.db-shm, mimo.db-wal"
    - "dist/ (on production build)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts generateProjectContext"
    - "package.json build script"
  notes: ""

repository_gaps:
  value:
    - "No automated unit or integration test suite"
    - "Residual unmigrated fs operations noted in MIGRATION_PLAN.md"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "MIGRATION_PLAN.md Phase 3"
    - "package.json scripts"
  notes: ""

known_unknowns:
  value:
    - "Multi-user authentication implementation roadmap"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
  notes: ""

overall_confidence:
  value: HIGH
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Codebase structure and execution paths directly examined"
  notes: ""
