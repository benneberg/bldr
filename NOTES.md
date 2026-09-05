# Task Status & Verification Tracker

## Technical Debt & Code Quality

- [x] **Refactor Residual Server Routes to WorkspaceMutationService**
  - Migrated direct `fs` calls across `/api/tools/write_file`, `/api/tools/delete_file`, `/api/projects/:projectId/upload`, and `/api/import/zip` into `WorkspaceMutationService.executeMutation()`.
  - Guaranteed 100% journal coverage across SQLite `fs_mutations` and `debug_events`.
  - Labels: `technical-debt`, `backend`, `completed`

- [x] **Implement Automated Unit & Integration Testing**
  - Integrated Vitest with standard `npm test` script.
  - Implemented comprehensive test suites across 5 modules: `WorkspaceMutationService.test.ts`, `TelemetryService.test.ts`, `PluginRuntime.test.ts`, `ReplayEngine.test.ts`, and `Plugins.test.ts`.
  - 22/22 unit and integration tests passing green.
  - Labels: `testing`, `ci-cd`, `quality`, `completed`

- [x] **Parameterize & Escape Shell Commands**
  - Refactored all `child_process.exec` invocations in `server.ts` to parameterized array-based `execFileAsync` (`git`, `grep`, `find`).
  - Added strict shell command guards blocking destructive and interactive execution patterns.
  - Labels: `security`, `hardening`, `completed`

## Feature Roadmap

- [x] **Phase 5: Implement Journal Replay Engine**
  - Built `/api/debug/replay` verifying disk hash against SQLite `fs_mutations` journal.
  - Built `/api/debug/events/:projectId/causal/:causationId` traversing causal and correlation ID chains.
  - Integrated interactive Replay and Causal Filter triggers in `ToolInspector.tsx`.
  - Labels: `enhancement`, `observability`, `completed`

- [x] **Phase 3: Connect Live Multimodal Provider to MiMoAdapter**
  - Integrated Gemini Imagen 3 (`imagen-3.0-generate-002`) and Gemini 2.5 Flash (`gemini-2.5-flash`) via `@google/genai` in `MiMoAdapter.ts`.
  - Configured resilient fallbacks for offline or unauthenticated environments.
  - Labels: `feature`, `ai-providers`, `completed`

- [x] **Phase 8: Expand Tool Plugin Ecosystem**
  - Implemented `GitHubPlugin` (`tool.github`) for repo status, commit inspection, and branch synchronization.
  - Implemented `FirebasePlugin` (`tool.firebase`) for security rules audit, collection rule generation, and blueprint schema parsing.
  - Implemented `WebScraperPlugin` (`tool.webscraper`) for HTTP scraping, metadata extraction, link discovery, and text sanitization.
  - Registered all plugins with `PluginRuntime` on server startup.
  - Labels: `plugins`, `ecosystem`, `completed`

- [x] **Introduce Mutex / In-Memory Mutation Backpressure Queue**
  - Implemented serialized per-project promise-chain queue (`mutationQueues`) inside `WorkspaceMutationService`.
  - Verified race-condition resistance with concurrent mutation unit tests.
  - Labels: `performance`, `architecture`, `completed`

---

## Verification Summary

- **Unit & Integration Tests**: `vitest run` passed with 5 test suites and 22 tests passing.
- **Type Checking & Linting**: `npm run lint` (`tsc --noEmit`) passed with 0 errors.
- **Production Compilation**: `npm run build` (`vite build`) succeeded with 0 errors.
