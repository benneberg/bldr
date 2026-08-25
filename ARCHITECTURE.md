schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

architecture_style:
  value: "Local-first, Filesystem-Authoritative Full-Stack Event-Driven Architecture"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "ARCHITECTURE_RUNTIME.md: 'local-first, filesystem-authoritative AI development runtime'"
    - "server.ts and src/services/WorkspaceMutationService.ts"
  notes: ""

major_components:
  value:
    - name: "WorkspaceMutationService"
      type: "Backend Service"
      path: "src/services/WorkspaceMutationService.ts"
    - name: "TelemetryService"
      type: "Backend Service"
      path: "src/services/TelemetryService.ts"
    - name: "PluginRuntime"
      type: "Backend Service"
      path: "src/services/PluginRuntime.ts"
    - name: "MiMoAdapter"
      type: "Integration Adapter"
      path: "src/services/MiMoAdapter.ts"
    - name: "InspectorService"
      type: "Observability Service"
      path: "src/services/InspectorService.ts"
    - name: "ChatPanel"
      type: "Frontend Component"
      path: "src/components/chat/ChatPanel.tsx"
    - name: "ToolInspector"
      type: "Frontend Component"
      path: "src/components/ToolInspector.tsx"
    - name: "FilesPanel & CodeEditor"
      type: "Frontend Component"
      path: "src/components/panels/FilesPanel.tsx"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Source files under src/services/ and src/components/"
  notes: ""

responsibilities:
  value:
    - component: "WorkspaceMutationService"
      duty: "Central authority for disk mutations (write, delete, rename, replace), mutation logging to SQLite, and event emission."
    - component: "TelemetryService"
      duty: "Records domain, audit, and transport events with causal correlation IDs in SQLite."
    - component: "PluginRuntime"
      duty: "Executes registered plugins (e.g. system.filesystem, mimo), outputs unified artifacts, and records execution traces."
    - component: "Express HTTP & Proxy Server"
      duty: "Exposes REST API endpoints, proxies running workspace preview with syntax highlighting, and provides WebSocket broadcast."
    - component: "ChatPanel & Tool UI"
      duty: "Multi-model prompt engineering, tool dispatching, dry-run change approval, and chat interaction."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "ARCHITECTURE_RUNTIME.md"
    - "server.ts"
    - "src/services/"
  notes: ""

dependency_flow:
  value:
    - "Frontend (React UI) -> HTTP/WebSocket -> server.ts (Express/Socket.io)"
    - "server.ts -> WorkspaceMutationService / PluginRuntime / TelemetryService"
    - "WorkspaceMutationService -> Node.js fs/promises (disk) + better-sqlite3 (mimo.db)"
    - "PluginRuntime -> registered plugins (FilesystemPlugin, MiMoPlugin)"
    - "server.ts -> @google/genai (Gemini API)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts imports"
    - "src/services/ imports"
  notes: ""

data_flow:
  value:
    - "User prompts AI in ChatPanel -> API sends message to Gemini or local proxy -> AI requests tool call"
    - "If tool call is write/replace/delete: Dry-run modal presented -> User approves"
    - "Tool execution triggers WorkspaceMutationService -> Writes/Deletes file in ./workspace/{projectId}/"
    - "WorkspaceMutationService logs mutation to SQLite (mimo.db) -> Emits WebSocket event"
    - "UI updates file tree, editor, and ToolInspector timeline in real-time"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "src/components/chat/ChatPanel.tsx"
    - "src/services/WorkspaceMutationService.ts"
    - "server.ts"
  notes: ""

source_of_truth:
  value: "Filesystem (Workspace Root) is the Single Source of Truth (SSOT). SQLite is the derivative audit journal."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "ARCHITECTURE_RUNTIME.md: 'The filesystem is the only authoritative source for file content and structure.'"
  notes: ""

entry_points:
  value:
    - "server.ts (Backend runtime listener on port 3000)"
    - "src/main.tsx (React DOM client root)"
    - "index.html (HTML entry point)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json scripts"
    - "index.html"
  notes: ""

external_systems:
  value:
    - "Google Gemini API via @google/genai"
    - "External Git repositories via git clone/fetch"
    - "Local shell execution via child_process (execAsync)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
    - "package.json dependencies"
  notes: ""

extension_points:
  value:
    - "PluginRuntime plugin registry for new domain plugins"
    - "Tool definition array in ChatPanel.tsx and server.ts"
    - "Custom CodeMirror language extensions and themes"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "src/services/PluginRuntime.ts"
    - "src/services/plugins/"
    - "src/components/chat/ChatPanel.tsx"
  notes: ""

configuration:
  value:
    - "PORT: Application server port (default: 3000)"
    - "GEMINI_API_KEY: Authentication key for Google GenAI models"
    - "WORKSPACE_ROOT: Directory path where workspace projects reside (default: ./workspace)"
    - "DB_PATH: Location of SQLite database file (default: ./mimo.db)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
    - ".env.example"
  notes: ""

constraints:
  value:
    - "Single port 3000 requirement for cloud ingress"
    - "Client-side preview sandboxing within iframe"
    - "Path validation preventing traversal outside project directories"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts path.resolve checks"
    - "metadata.json"
  notes: ""

architecture_risks:
  value:
    - "Direct shell command execution (execAsync) requires strict parameter sanitation"
    - "Single SQLite file locking under heavy concurrent writes"
  evidence_state: INFERRED
  confidence: HIGH
  evidence:
    - "server.ts execAsync calls"
    - "better-sqlite3 file-based database"
  notes: ""

improvement_opportunities:
  value:
    - "Complete transition of all residual direct fs calls to WorkspaceMutationService"
    - "Implement comprehensive unit and integration test suite"
    - "Add automated replay engine to verify SQLite journal consistency against disk"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "MIGRATION_PLAN.md Phase 3 & Phase 5"
    - "todo.md"
  notes: ""

unknown_areas:
  value:
    - "Multi-user authentication and authorization enforcement at service layer"
  evidence_state: OBSERVED
  confidence: MEDIUM
  evidence:
    - "No session auth middleware in server.ts"
  notes: ""
