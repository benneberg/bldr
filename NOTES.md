# Task Status & Verification Tracker

## Completed Hardening & Production-Readiness Tasks

- [x] **Authentication & Access Control Across All Routes**
  - Protected `/api/*` (including Git status/commit/push), `/artifacts`, `/preview/*` (via short-lived project-scoped tickets), and Socket.io handshakes with Bearer session tokens.
  - Added first-run admin claim (`POST /api/auth/setup`) with salted `scrypt` hashing and `BLDR_ADMIN_PASSWORD` environment override.
  - Kept client session tokens strictly in JS memory (`src/lib/api.ts`).

- [x] **Server-Enforced Single-Use Approvals & True Unified Diffs**
  - Removed the off-by-default `dryRunEnabled` browser toggle.
  - Added `POST /api/approvals/request` and `POST /api/approvals/:id/decide` with atomic single-use `consumeApprovedAction(...)`, canonical fingerprinting, expiry, and `hash_before` drift detection.
  - Enforced approval checks on `write_file`, `replace_in_file`, `delete_file`, `rename_file`, `generate_pkml`, and `run_shell`.
  - Built `DiffViewer` and `ApprovalCard` displaying real unified diffs against disk and parsed executable/args previews for `run_shell`.

- [x] **Safe Command Execution, Path Confinement & URL/Origin Hardening**
  - Removed `child_process.exec` shell interpolation in favor of `execFile` (`shell: false`) with `parseSafeShellCommand`.
  - Hardened path/symlink/Zip Slip checks (`resolveSafePath`) and routed `/api/import/zip` writes through `WorkspaceMutationService`.
  - Added `validateExternalUrl` (including hex-normalized IPv4-mapped IPv6 blocking) and redirect-hop checks in `WebScraperPlugin` and `/api/import/github`.
  - Added `validateGitArg` + `--` separator on Git remote/branch arguments.
  - Removed client-side `GEMINI_API_KEY` from `vite.config.ts` and `ChatPanel.tsx`; proxied Gemini through `/api/ai/gemini`.
  - Escaped inline preview scripts (`safeJsonForScript`), restricted Socket.io/CORS origins (`isAllowedOrigin`), and removed all `alert()`/`prompt()`/`confirm()` dialogs.

- [x] **CI Workflow & Lockfile Repair**
  - Updated `.github/workflows/ci.yml` Node matrix from `[20.x, 22.x]` to `[22.x]` (matching `vitest@5` engine requirement `>=22.12.0`).
  - Added `"engines": { "node": ">=22.12.0" }` to `package.json`.
  - Synchronized `package-lock.json` (`npm ci --dry-run` succeeds cleanly) and removed `--if-present` masks from lint/test/build steps.

- [x] **Security & Regression Test Suite**
  - Added `tests/security.test.ts` (18 tests) covering hashing, session tokens, approval fingerprints, path/symlink confinement, unified diffs, URL/IPv6 validation, Git arg checks, command parsing, script escaping, and origin validation.
  - Fixed hex-normalized IPv4-mapped IPv6 handling (`::ffff:7f00:1`) discovered by the new test suite.

- [x] **Prior Completed Architecture Tasks**
  - Mutation authority refactoring to `WorkspaceMutationService` with serialized promise-chain queue.
  - Journal Replay Engine (`/api/debug/replay`, causal traversal).
  - Live `MiMoAdapter` Gemini integration with explicit fallback UI badge.
  - Plugin ecosystem (`GitHubPlugin`, `FirebasePlugin`, `WebScraperPlugin`).

---

## Remaining Follow-Up Items

- [ ] Review and upgrade upstream dependencies flagged by `npm audit --omit=dev` (23 advisories: 2 low, 5 moderate, 14 high, 2 critical).
- [ ] Add end-to-end HTTP integration tests covering auth rejection, approval replay/drift, and Socket.io handshakes.
- [ ] Add an explicit `LICENSE` file if public redistribution is intended.

---

## Verification Summary

- **Tests**: `npm test` — 6 test files, 40/40 tests passing.
- **Lockfile**: `npm ci --dry-run` — exits 0 cleanly.
- **Docs**: `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CONTRIBUTING.md`, `.llm-context/context.md`, `REPOSITORY_STATUS.md`, `NOTES.md`, and `walkthrough.md` aligned with current implementation.
