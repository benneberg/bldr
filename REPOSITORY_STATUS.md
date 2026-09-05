# Repository Status Audit: bldr

**Auditor:** Automated Repository Assessment Engine  
**Assessment Date:** 2026-09-01  
**Target Repository:** `bldr` (`react-example@0.0.0` in `package.json`)  
**Methodology:** Evidence-based code and configuration audit (Implemented vs. Documented vs. Unknown)

---

## Summary

- **Status:** Functional Prototype / Alpha Proof-of-Concept (PoC)
- **Working:** Partially (Core UI, CodeMirror editor, project management, SQLite event logging, and dry-run diff generation work; agent loop requires specific provider keys; multimodal generation and replay features are stubs)
- **Portfolio Value:** **MEDIUM** (High visual craft, solid UI architecture, and cohesive concept; limited by absence of automated tests, stubbed multimodal/replay features, and raw shell execution security concerns)
- **Production Readiness:** **LOW** (No authentication, open shell execution vectors, no rate-limiting, and 0 automated unit/integration test coverage)

---

## Findings

| Area | Status | Evidence |
| :--- | :--- | :--- |
| **Visibility** | **UNKNOWN** | `package.json` specifies `"private": true`. `README.md` and `.github/workflows/ci.yml` reference public GitHub URL `benneberg/bldr`, but remote repository visibility cannot be directly confirmed from local filesystem. |
| **Implementation** | **Built (Core) / Designed (Advanced)** | Full-stack application implemented with Express 4.22 backend, React 19 / Vite 6 frontend, SQLite (`better-sqlite3`), and CodeMirror 6. Advanced items (full replay engine, live multimodal generation) remain UI stubs or mock adapters (`src/services/MiMoAdapter.ts`). |
| **Functionality** | **Partially Working** | TypeScript compilation (`tsc --noEmit`) and Vite bundle build (`vite build`) succeed with 0 errors. App renders 7 functional panels. `/api/ai` proxy works when `MIMO_API_KEY` or `OPENAI_API_KEY` is provided; fails with 500 if missing. Multimodal outputs use static placeholder URLs (`picsum.photos`). |
| **README** | **Accurate** | Canonical `README.md` accurately describes current prerequisites, available npm scripts, environment variables, SQLite persistence, and API routes without false feature claims. |
| **Architecture** | **Accurate** | `ARCHITECTURE.md` accurately maps data flow, SQLite WAL schema (8 tables), Vite-Express middleware architecture, and `WorkspaceMutationService` invariants. |
| **Tags** | **UNKNOWN** | No `.git` metadata directory exists in the environment to inspect git tags or release versions. |
| **Tests / CI** | **Inadequate / Passing via Fallback** | CI workflow (`.github/workflows/ci.yml`) executes `npm test --if-present`. `package.json` contains no `test` script and 0 test files (`*.test.ts` / `*.spec.ts`) exist. `npm run lint` and `npm run build` pass. |
| **Security** | **Critical Concerns** | All API routes (`/api/*`) are unauthenticated. Direct shell execution via `child_process.exec` in `/api/tools/run_shell`, `/api/git/commit`, and `/api/git/push` exposes command injection risks. Server must only be run in sandboxed environments. |
| **Demo** | **Available (Development / Preview)** | Live deployment accessible via cloud preview instances (`ais-dev-*.run.app` / `ais-pre-*.run.app`). |
| **Installable / Published** | **Source Install Only** | Marked `"private": true` in `package.json`. Not published to npm. Installable directly from source via `git clone && npm install`. |
| **Portfolio** | **Viable with Caveats** | Demonstrates strong frontend engineering (React 19, Tailwind, Motion, D3 graphs, CodeMirror) and full-stack systems design. Must be presented honestly as an architectural prototype rather than a production-ready product. |

---

## Risks

1. **Remote Command Injection (CWE-78)**: Multiple endpoints (`server.ts` lines 654, 708, 725 and `cccService.ts` line 110) use unescaped string interpolation with `child_process.exec`, allowing arbitrary command execution if exposed to untrusted input.
2. **Zero Authentication & Access Control (CWE-306)**: Every API endpoint (including file writes, deletions, and project teardowns) is completely unauthenticated and accessible to any client reaching port 3000.
3. **Absence of Test Suite**: Zero automated unit or integration tests exist in the codebase. CI passes solely because `npm test --if-present` exits cleanly when no test script is defined.
4. **Mocked Multimodal Pipeline**: `MiMoAdapter.ts` returns hardcoded external assets (Lorem Picsum images and static video links). If shown as a live AI generator, this could be perceived as deceptive unless explicitly framed as a placeholder adapter.
5. **Partial Mutation Authority Bypass**: `server.ts` retains direct `fs.promises` operations in select endpoints (`/api/tools/write_file`, `/api/tools/delete_file`, `/api/projects/:projectId/upload`, `/api/import/zip`), bypassing the `fs_mutations` journal.

---

## Recommended Fixes

1. **Implement Automated Test Suite (Impact: High)**:
   Install Vitest (`npm install -D vitest`) and implement unit tests for `WorkspaceMutationService` (diff generation, atomic writes, deletion bounds), `TelemetryService`, and core API routes. Add `"test": "vitest run"` to `package.json`.
2. **Sanitize and Parameterize Command Execution (Impact: High)**:
   Replace all `child_process.exec` string concatenations with array-based `child_process.execFile` or `spawn` in `server.ts` and `cccService.ts`, and restrict `/api/tools/run_shell` behind strict sandboxing or configuration flags.
3. **Route All Filesystem I/O Through `WorkspaceMutationService` (Impact: Medium)**:
   Refactor remaining direct `fs.promises` calls in `server.ts` to delegate exclusively to `WorkspaceMutationService` to ensure 100% audit journal coverage.
4. **Connect Real Multimodal AI Model or Explicitly Label Stubs (Impact: Medium)**:
   Replace mock URLs in `MiMoAdapter.ts` with real model generation endpoints (e.g. Gemini Imagen / Vision via `@google/genai`) or display clear "Mock Provider" badges in the UI.

---

## Final Verdict

**bldr** is an impressive architectural prototype demonstrating advanced full-stack proficiency, sophisticated UI design (CodeMirror integration, D3 graphs, real-time telemetry, and diff viewers), and thoughtful local-first systems thinking. However, it should **only be shown to a recruiter as an experimental / architectural prototype**, with transparent disclosure of its mock components and prototype security model. Presenting it as a "production-ready IDE" without automated tests or authentication would invite valid technical scrutiny from senior engineering interviewers.
