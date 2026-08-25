schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

correctness:
  value:
    - issue: "search_files subpath concatenation and traversal validation"
      severity: LOW
      evidence:
        - "server.ts lines 800-820 path resolve checks"
      impact: "Sanitized path check ensures query targets stay within project root."
      recommendation: "Ensure absolute path inputs are normalized consistently before search."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

security:
  value:
    - issue: "Unauthenticated shell execution endpoints in development server"
      severity: MEDIUM
      evidence:
        - "server.ts child_process execAsync calls in /api/terminal and git operations"
      impact: "Allows local command execution within sandboxed container workspace."
      recommendation: "Maintain container sandboxing boundaries and enforce input sanitization on command strings."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

dependencies:
  value:
    - issue: "Dependencies aligned with modern ecosystem"
      severity: INFO
      evidence:
        - "React 19.0.1, Vite 6.2.3, Express 4.22.1, better-sqlite3 12.9.0, highlight.js 11.11.1"
      impact: "All libraries build cleanly without deprecation failure."
      recommendation: "Maintain automated dependency auditing."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

performance:
  value:
    - issue: "Synchronous SQLite operations using better-sqlite3"
      severity: LOW
      evidence:
        - "better-sqlite3 WAL mode enabled in SQLite initialization"
      impact: "Fast local disk read/writes with minimal latency for single-tenant dev usage."
      recommendation: "Retain WAL mode for concurrent read performance."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

maintainability:
  value:
    - issue: "Service abstraction layer in place"
      severity: INFO
      evidence:
        - "WorkspaceMutationService, TelemetryService, PluginRuntime in src/services/"
      impact: "Modular separation of concerns between HTTP routes and core business logic."
      recommendation: "Continue migrating all residual inline routes to services as planned in MIGRATION_PLAN.md."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

code_quality:
  value:
    - issue: "TypeScript strict type checking passes cleanly"
      severity: INFO
      evidence:
        - "tsc --noEmit exits with code 0 (lint_applet clean)"
      impact: "No type errors or missing symbol imports."
      recommendation: "Maintain zero type error policy on builds."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

technical_debt:
  value:
    - issue: "Incomplete Phase 3 mutation migration"
      severity: MEDIUM
      evidence:
        - "MIGRATION_PLAN.md Phase 3: 'Migrate all remaining fs.writeFile, fs.unlink calls'"
      impact: "Some secondary routes may write without full mutation service metadata."
      recommendation: "Complete remaining route refactorings to ensure 100% mutation coverage."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

observability:
  value:
    - issue: "Comprehensive telemetry and event journal"
      severity: INFO
      evidence:
        - "TelemetryService, ToolInspector, and SQLite causal logging table"
      impact: "Full traceability of AI tool executions, mutations, and user dry-run actions."
      recommendation: "Ensure frontend event listeners subscribe to all domain event channels."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

testing:
  value:
    - issue: "No automated test suite configured"
      severity: HIGH
      evidence:
        - "package.json lacks 'test' script and testing libraries (vitest/jest)"
      impact: "Regression testing relies on manual verification and static TypeScript analysis."
      recommendation: "Introduce Vitest and Playwright test suites for unit and e2e mutation validation."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

documentation:
  value:
    - issue: "Architectural documentation present and aligned"
      severity: INFO
      evidence:
        - "ARCHITECTURE_RUNTIME.md, MIGRATION_PLAN.md, RAILWAY.md, todo.md"
      impact: "Provides clear guidance for runtime lifecycle and governance."
      recommendation: "Keep architectural documents synchronized with codebase changes."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""

ci_cd:
  value:
    - issue: "No CI workflow file detected in repository"
      severity: MEDIUM
      evidence:
        - "Absence of .github/workflows or CI configuration files"
      impact: "Builds and typechecks are verified locally during build/dev steps."
      recommendation: "Add GitHub Actions workflow to automate lint and build verification on push."
      confidence: HIGH
      evidence_state: OBSERVED
      notes: ""
