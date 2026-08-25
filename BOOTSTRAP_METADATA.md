schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

generator:
  value: "Repository Bootstrap Engine"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "System instructions and deterministic audit workflow"
  notes: ""

schema_version:
  value: 1
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Output contract schema specification"
  notes: ""

generation_mode:
  value: STATIC_AND_DYNAMIC_VERIFICATION
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Executed lint_applet and compile_applet commands during analysis"
  notes: ""

execution_mode:
  value: VERIFIED
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "tsc --noEmit (lint) succeeded"
    - "vite build (compile) succeeded"
  notes: ""

detected_languages:
  value:
    - TypeScript
    - JavaScript
    - HTML
    - CSS
    - SQL (SQLite)
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json, tsconfig.json, server.ts, src/**/*.tsx, src/index.css"
  notes: ""

detected_frameworks:
  value:
    - React (v19)
    - Express (v4)
    - Tailwind CSS (v4)
    - Socket.io (v4)
    - CodeMirror (v6)
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json dependencies"
  notes: ""

detected_build_system:
  value: Vite
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "vite.config.ts"
    - "package.json build script"
  notes: ""

detected_package_manager:
  value: npm
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package-lock.json present in root"
  notes: ""

files_analysed:
  value:
    - "package.json"
    - "server.ts"
    - "metadata.json"
    - "tsconfig.json"
    - "vite.config.ts"
    - "MIGRATION_PLAN.md"
    - "ARCHITECTURE_RUNTIME.md"
    - "todo.md"
    - "RAILWAY.md"
    - "src/App.tsx"
    - "src/services/WorkspaceMutationService.ts"
    - "src/services/TelemetryService.ts"
    - "src/services/PluginRuntime.ts"
    - "src/services/MiMoAdapter.ts"
    - "src/services/plugins/FilesystemPlugin.ts"
    - "src/components/chat/ChatPanel.tsx"
    - "src/components/ToolInspector.tsx"
    - "src/components/panels/FilesPanel.tsx"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Direct file reads during audit session"
  notes: ""

evidence_coverage:
  value: 95
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Full source code, manifests, and runtime service files available and verified"
  notes: "Score 95/100"

unknown_coverage:
  value: 5
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Automated unit test execution details are UNSET"
  notes: "Score 5/100"

overall_confidence:
  value: HIGH
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Zero build errors, verified TypeScript types, and validated file existence"
  notes: ""

ccc_compatibility:
  value:
    - COMPLIANT
    - TIER_1_WORKSPACE_CONTEXT
    - TIER_2_ARCHITECTURAL_CONVENTIONS
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts generateProjectContext writes .bldr/WORKSPACE.md and .bldr/LLM.md"
  notes: ""

purpose:
  value: "Provide an intermediate representation (IR) of the repository that is deterministic, machine-readable, and stable across executions."
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Prompt specification"
  notes: ""
