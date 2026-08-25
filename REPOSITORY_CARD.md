schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

name:
  value: bldr
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "metadata.json name: 'bldr'"
    - "README.md title: 'bldr — Build Anywhere, Intelligently'"
  notes: ""

short_description:
  value: "Mobile-first AI-powered development environment with deterministic AI tool control."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "metadata.json description field"
  notes: ""

category:
  value: "Developer Tools / AI Development Environment"
  evidence_state: INFERRED
  confidence: HIGH
  evidence:
    - "README.md: 'execution layer for developer intent'"
    - "todo.md: 'AI Execution Runtime + Plugin-Based Multimodal Development OS'"
  notes: ""

repository_type:
  value: WEB_APP
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json: Express backend and React frontend"
    - "server.ts and src/App.tsx"
  notes: ""

repository_status:
  value: ACTIVE
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Active phase tasks in MIGRATION_PLAN.md and todo.md"
  notes: ""

complexity:
  value: MODERATE
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Full-stack server with SQLite persistence, WebSockets, CodeMirror, and LLM tool execution"
  notes: ""

primary_technologies:
  value:
    - TypeScript
    - React 19
    - Vite
    - Express
    - SQLite (better-sqlite3)
    - Socket.io
    - Tailwind CSS
    - Google GenAI SDK (@google/genai)
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json dependencies"
  notes: ""

problem_solved:
  value: "Enables mobile-first, instruction-driven software development with deterministic tool control, dry-run change inspection, and causal history tracing."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "README.md Core Features"
    - "ARCHITECTURE_RUNTIME.md Operational Philosophy"
  notes: ""

target_audience:
  value: "Software engineers and technical creators building and debugging applications via instruction-first interfaces."
  evidence_state: INFERRED
  confidence: MEDIUM
  evidence:
    - "README.md: 'transitions development from typing in an IDE to instructing an AI system'"
  notes: ""

primary_users:
  value: "Developers navigating, editing, running tools, and inspecting AI code modifications."
  evidence_state: INFERRED
  confidence: MEDIUM
  evidence:
    - "README.md: 'Instruction-First UI', 'Dry Run Protection', 'Causal History Debugger'"
  notes: ""

unique_characteristics:
  value:
    - "Filesystem-authoritative mutation governance via WorkspaceMutationService"
    - "Causal History Debugger with SQLite event journal"
    - "Code Context Compiler (CCC) generating tiered artifacts (.bldr/WORKSPACE.md, .bldr/LLM.md, PKML.md)"
    - "Multi-provider AI adapter support with dry-run mutation diffs and live tool inspector"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "ARCHITECTURE_RUNTIME.md"
    - "todo.md"
    - "src/services/WorkspaceMutationService.ts"
    - "src/components/ToolInspector.tsx"
  notes: ""

primary_entry_points:
  value:
    - "server.ts (Backend HTTP & WebSocket Server)"
    - "src/main.tsx (Frontend React Entry)"
    - "src/App.tsx (Main Application Shell)"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json dev/start/build scripts"
    - "index.html module script tag"
  notes: ""

current_state:
  value: "Functional full-stack prototype with active tool execution, workspace file editing, CCC bootstrapping, and live tool inspection."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "compile_applet and lint_applet successful executions"
    - "server.ts routes for tools, workspace, mutations, and proxy"
  notes: ""

key_risks:
  value:
    - "No automated unit or integration test suite declared in package.json"
    - "Concurrent filesystem mutation handling relies on single-node process state"
    - "API rate limits and provider credential requirements for external LLMs"
  evidence_state: INFERRED
  confidence: HIGH
  evidence:
    - "Lack of test script in package.json"
    - "Single SQLite database instance mimo.db"
  notes: ""

overall_confidence:
  value: HIGH
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "All attributes verified directly against codebase artifacts"
  notes: ""
