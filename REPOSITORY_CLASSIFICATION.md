schema:
  version: 1
  compatible_with:
    - CCC
  generated_by: Repository Bootstrap Prompt
  generated_at: "2026-08-25T03:43:54-07:00"
  repository: bldr

repository_type:
  value: WEB_APP
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json dependencies: express, react, react-dom, vite"
    - "server.ts full-stack web and API server"
    - "src/App.tsx single page application frontend"
  notes: "Full-stack mobile-first web application and developer OS."

repository_status:
  value: ACTIVE
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "MIGRATION_PLAN.md active phase migration milestones"
    - "todo.md tracked feature roadmap and plugin runtime expansion"
  notes: ""

complexity:
  value: MODERATE
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Multi-tier architecture with Express, SQLite, Socket.io, React, and LLM orchestration"
    - "Plugin runtime and file mutation lifecycle governance"
  notes: ""

primary_language:
  value: TypeScript
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "tsconfig.json present"
    - "*.ts and *.tsx source files in root and src/"
    - "package.json devDependencies: typescript ~5.8.2"
  notes: ""

secondary_languages:
  value:
    - JavaScript
    - HTML
    - CSS
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "index.html in root"
    - "src/index.css Tailwind stylesheet"
    - "Vite compilation configuration"
  notes: ""

primary_framework:
  value: React
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json dependencies: react ^19.0.1, react-dom ^19.0.1"
    - "src/main.tsx and src/App.tsx entry points"
  notes: ""

build_system:
  value: Vite
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "vite.config.ts"
    - "package.json build script: vite build"
  notes: ""

package_manager:
  value: npm
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "package.json"
    - "package-lock.json"
    - "bun.lock"
  notes: ""

test_framework:
  value: UNSET
  evidence_state: UNSET
  confidence: NONE
  evidence: []
  notes: "No automated unit or integration test framework (e.g. Jest, Vitest, Playwright) is declared in package.json."

workspace_or_single_repository:
  value: Single Repository
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Single root package.json without npm/pnpm/yarn workspace definitions"
  notes: ""

repository_maturity:
  value: PROTOTYPE
  evidence_state: INFERRED
  confidence: HIGH
  evidence:
    - "package.json version: 0.0.0"
    - "MIGRATION_PLAN.md tracks active architectural phase transitions"
    - "todo.md lists pending plugins and replay features"
  notes: ""

overall_confidence:
  value: HIGH
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Complete package manifests, server runtime, and UI source code present"
  notes: ""

evidence_summary:
  value:
    - "Verified package.json configuration, Express server, SQLite database, React 19 UI, and plugin runtime"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "server.ts"
    - "package.json"
    - "src/"
  notes: ""

unknown_areas:
  value:
    - "Automated testing pipeline and CI/CD test configuration"
    - "Remote production multi-tenant authentication integration"
  evidence_state: OBSERVED
  confidence: HIGH
  evidence:
    - "Lack of test runner in package.json scripts"
  notes: ""
