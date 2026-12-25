# bldr — Coding Agent Context & Invariants

Operational guidelines, critical invariants, and traps for AI coding agents working on **bldr**.

---

## 1. Authoritative Documentation

- **Identity, Setup, API & Capabilities**: [`/README.md`](../README.md)
- **Architecture, Auth, Approvals & Schema**: [`/ARCHITECTURE.md`](../ARCHITECTURE.md)
- **Security Controls & Limitations**: [`/SECURITY.md`](../SECURITY.md)
- **Development & Testing Guidelines**: [`/CONTRIBUTING.md`](../CONTRIBUTING.md)

---

## 2. Critical Invariants

1. **Authentication Across All Protected Routes**:
   - Every `/api/*` endpoint (except `/api/auth/*`, ticket-checked `/api/proxy/*`, and ticket-checked `/api/debug/report_error`), `/artifacts`, and Socket.io requires Bearer authentication.
   - Client session tokens live only in memory (`src/lib/api.ts`). Never store them in `localStorage` or `sessionStorage`.
   - `BLDR_ADMIN_PASSWORD` overrides any claimed SQLite hash in `auth_config`.

2. **Server-Enforced Single-Use Approvals**:
   - `/api/tools/write_file`, `/api/tools/replace_in_file`, `/api/tools/delete_file`, `/api/tools/rename_file`, `/api/tools/generate_pkml`, and `/api/tools/run_shell` MUST call `consumeApprovedAction(...)`.
   - Never add a client-side toggle that bypasses approval or skips hash-drift verification.

3. **Mutation Authority & Filesystem SSOT**:
   - Route programmatic workspace writes/deletes/renames through `src/services/WorkspaceMutationService.ts` so SHA-256 hashes and `fs_mutations` journal rows are always recorded.
   - The filesystem on disk is authoritative; SQLite `files` is a derivative index.

4. **Safe Execution & Path/URL Validation**:
   - Reuse helpers in `src/server/security.ts` (`resolveSafePath`, `createUnifiedDiff`, `validateExternalUrl`, `validateGitArg`, `parseSafeShellCommand`, `safeJsonForScript`, `isAllowedOrigin`).
   - Never use `child_process.exec` or shell interpolation; use `execFile` with `shell: false`.

5. **Server-Side AI Keys & Iframe-Safe UI**:
   - Never expose `GEMINI_API_KEY`, `MIMO_API_KEY`, or `OPENAI_API_KEY` in client code or `vite.config.ts`. Route Gemini calls through `POST /api/ai/gemini`.
   - Never use `window.alert`/`prompt`/`confirm`/`open` or set `X-Frame-Options` (preview uses an iframe).
   - Keep the server bound to `0.0.0.0:3000`.

6. **Passive Watcher Isolation**:
   - `chokidar` in `server.ts` must remain observational only.

---

## 3. Common Traps & Notes

- **Multimodal Fallback Flagging**: `src/services/MiMoAdapter.ts` connects to Gemini via `@google/genai` when configured and explicitly sets `metadata.providerMode: 'fallback'` and `metadata.fallback: true` when falling back; preserve those fields so `PluginOutputPanel.tsx` displays the amber `Fallback` badge.
- **Replay Engine**: `/api/debug/replay` and `/api/debug/events/:projectId/causal/:causationId` are implemented and verified in `tests/ReplayEngine.test.ts`.
- **Node Engine & Lockfile**: `vitest@5` requires Node `>=22.12.0`. Keep `package-lock.json` synced with `package.json` for CI (`npm ci`).

---

## 4. Verification Commands

```bash
npm run dev    # Express + Vite middleware on :3000
npm run lint   # tsc --noEmit
npm test       # vitest run (6 test files, 40 tests)
npm run build  # vite build -> dist/
npm run start  # Production server on 0.0.0.0:3000
```
