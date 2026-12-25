# Repository Status Audit: bldr

**Auditor:** Evidence-Based Repository Assessment  
**Assessment Date:** 2026-12-24  
**Target Repository:** `bldr` (`bldr@1.0.0`, `"private": false` in `package.json`)  
**Methodology:** Verified against current codebase, test results, lockfile state, and CI configuration

---

## Summary

- **Status:** Hardened Alpha / Functional Local-First Developer Runtime
- **Working:** Yes (Auth gate, server-enforced approvals with unified diffs, safe allowlisted command runner, CodeMirror editing, Git status/commit/push, replay engine, plugin runtime, and 40/40 automated tests pass; live multimodal generation requires `GEMINI_API_KEY` and otherwise explicitly flags fallback mode)
- **Portfolio Value:** **HIGH** (Cohesive full-stack architecture, real security engineering with server-enforced single-use diff approvals, clean React 19 UI, and passing automated security/unit test suite)
- **Production Readiness:** **MEDIUM** (Core auth, approval, command-execution, path, URL, and CI gaps are fixed; upstream dependency advisories, single-admin model, and reverse-proxy TLS remain before multi-user public hosting)

---

## Findings

| Area | Status | Evidence |
| :--- | :--- | :--- |
| **Visibility** | **UNKNOWN** | `package.json` sets `"private": false`. `README.md` references `github.com/benneberg/bldr`, but remote visibility cannot be confirmed without network access. |
| **Implementation** | **Built** | Full-stack Express 4.22 + React 19 + Vite 6 + SQLite WAL (`better-sqlite3`) + CodeMirror 6 + D3 app with `src/server/security.ts`, `AuthGate`, `DiffViewer`/`ApprovalCard`, `WorkspaceMutationService`, `TelemetryService`, replay engine, and 3 plugins (`GitHub`, `Firebase`, `WebScraper`). |
| **Functionality** | **Working** | `npm run lint`, `npm test` (6 files, 40 tests), and `npm run build` all pass cleanly. `/api/ai/gemini` proxies Gemini server-side. `MiMoAdapter` tags fallback outputs explicitly with `fallback: true` and UI badge. |
| **README** | **Accurate** | `README.md` matches current auth, approvals, Node >=22.12 requirement, scripts, API routes, CI workflow, and badges (no broken license link). |
| **Architecture** | **Accurate** | `ARCHITECTURE.md` matches current 12-table SQLite WAL schema, approval/hash-drift lifecycle, Socket.io auth, and security helpers. |
| **Tags** | **UNKNOWN** | No `.git` metadata directory present in this workspace snapshot. |
| **Tests / CI** | **Passing / Fixed** | Fixed `.github/workflows/ci.yml`: removed incompatible Node `20.x` (required `>=22.12.0` for `vitest@5`), synchronized `package-lock.json` (`npm ci --dry-run` passes), switched to `npm ci`, and removed `--if-present` masks. 40/40 tests pass across 6 Vitest files (`security`, `WorkspaceMutationService`, `Plugins`, `ReplayEngine`, `PluginRuntime`, `TelemetryService`). |
| **Security** | **Hardened (with Known Upstream Advisories)** | Bearer auth protects all `/api/*`, Git routes, `/artifacts`, and Socket.io; single-use, hash-drift-checked server approvals gate mutations and `run_shell`; `execFile` (`shell: false`) replaces shell interpolation; path/symlink/Zip Slip/URL/origin/script defenses tested. `npm audit --omit=dev` reports 23 upstream dependency advisories (2 low, 5 moderate, 14 high, 2 critical). |
| **Demo** | **Available (Preview Environment)** | Runs on `0.0.0.0:3000` with authenticated preview tickets and iframe-safe UI (zero `alert`/`prompt`/`confirm`). |
| **Installable / Published** | **Source Install Only** | Installable via `git clone && npm ci`. Not published to npm. |
| **Portfolio** | **Strong** | Demonstrates disciplined full-stack systems engineering, authentic security hardening, real diff-based change governance, and honest disclosure of remaining dependency/hosting requirements. |

---

## Remaining Risks

1. **Upstream Dependency Advisories**: `npm audit --omit=dev` reports 23 advisories (2 low, 5 moderate, 14 high, 2 critical), notably `adm-zip`, `vite`, `proxy-addr`, `axios`, `body-parser`, `compression`, `engine.io`, `follow-redirects`, `form-data`, `socket.io-parser`, and `ws`.
2. **Single-Admin Model**: Authentication protects a single admin identity (no multi-user RBAC or audit attribution per human user).
3. **External Hosting Controls**: TLS termination, container non-root sandboxing, and setting `BLDR_ADMIN_PASSWORD` must be configured by the deployer before exposing port `3000`.
4. **Live Multimodal Keys**: Image/video synthesis requires server-side `GEMINI_API_KEY`; without it, `MiMoAdapter` operates in explicitly labeled fallback mode.

---

## Recommended Next Improvements

1. **Dependency Upgrades**: Remediate `adm-zip`, `vite`, `axios`, `ws`, and `socket.io-parser` advisories via targeted upgrades and re-run `npm test` + `npm run build`.
2. **HTTP Integration Tests**: Add supertest-based endpoint tests exercising live `401` rejections, first-run claim lock, approval consumption/drift rejection, and Socket.io auth handshakes end-to-end.
3. **Multi-User RBAC (if shared hosting is planned)**: Extend `auth_config` and `sessions` with user identities and per-user approval audit trails.
4. **Add a LICENSE File**: Commit an explicit `LICENSE` file if open-source redistribution is intended.

---

## Final Verdict

**bldr** is now well-positioned to showcase in a technical portfolio as a serious local-first AI developer environment. Previously critical gaps—unauthenticated Git/shell endpoints, bypassable browser-only approvals, missing real diffs, absent tests, and failing Node 20/lockfile CI—have been resolved and verified with 40 passing tests. Before public multi-user production deployment, address the upstream `npm audit` dependency advisories, configure `BLDR_ADMIN_PASSWORD` and TLS at the ingress proxy, and consider adding HTTP-level integration tests.
