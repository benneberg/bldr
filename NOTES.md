Potential add GitHub Issues

Technical Debt & Code Quality
Refactor Residual Server Routes to WorkspaceMutationService:

Description: Migrate direct calls to fs.promises.writeFile, fs.promises.unlink, and fs.promises.mkdir in server.ts (/api/tools/write_file, /api/tools/delete_file, /api/projects/:projectId/upload, /api/import/zip) into WorkspaceMutationService to guarantee 100% journal coverage.

Labels: technical-debt, backend, high-priority

Implement Automated Unit & Integration Testing:

Description: Introduce a test runner (e.g. Vitest) and write unit tests for WorkspaceMutationService, TelemetryService, and PluginRuntime. Add a standard npm test script.

Labels: testing, ci-cd, quality

Parameterize & Escape Shell Commands:

Description: Refactor child_process.exec invocations in server.ts (/api/git/*, /api/tools/run_shell) to use array-based execFile or spawn to prevent command injection risks.

Labels: security, hardening

Feature Roadmap
Phase 5: Implement Journal Replay Engine:

Description: Build backend logic to verify and reconstruct filesystem states directly from the SQLite fs_mutations and debug_events journals, connecting the Replay button in ToolInspector.

Labels: enhancement, observability

Phase 3: Connect Live Multimodal Provider to MiMoAdapter:

Description: Replace the mock placeholder URLs in src/services/MiMoAdapter.ts with real model API calls for image and media generation.

Labels: feature, ai-providers

Phase 8: Expand Tool Plugin Ecosystem:

Description: Implement official plugins for GitHub synchronization, Firebase integration, and web scraping within src/services/plugins/.

Labels: plugins, ecosystem

Introduce Mutex / In-Memory Mutation Backpressure Queue:

Description: Add an asynchronous queue (AsyncQueue) to WorkspaceMutationService to serialize concurrent file mutations and prevent write race conditions under high load.

Labels: performance, architecture

6. Verification Summary
Syntax & Type Checking: Executed npm run lint (tsc --noEmit) with 0 errors.

Production Build: Executed compile_applet (vite build) producing complete bundle assets in dist/ with 0 errors.

File System Cleanliness: Verified that only canonical markdown files exist in the repository root and .llm-context/.