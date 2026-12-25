# Security Summary

**bldr** has been hardened so workspace access, Git operations, command execution, file changes, live previews, and real-time events are protected by login and server-enforced approvals:

1. **Mandatory Login & Session Protection**: All `/api/*` endpoints (including Git status, commit, and push), `/artifacts`, and Socket.io connections require a valid Bearer session token. When `BLDR_ADMIN_PASSWORD` is unset, the first visitor claims the instance with an admin password stored as a salted `scrypt` hash; setting `BLDR_ADMIN_PASSWORD` always overrides any stored password. Session tokens live strictly in browser memory (never `localStorage` or `sessionStorage`).
2. **Server-Enforced Single-Use Approvals with Real Diffs**: The misleading off-by-default browser toggle has been removed. Creating, modifying, replacing, renaming, deleting, generating PKML, and running commands all require a single-use approval created via `POST /api/approvals/request` and explicitly approved via `POST /api/approvals/:id/decide`. Each approval locks onto the operation fingerprint and the target file's current hash on disk—if the file changes between preview and execution, the server rejects the stale approval.
3. **Allowlisted, No-Shell Command Runner**: `run_shell`, Git helpers, and project health checks execute via `execFile` with `shell: false`. Command chaining, redirection, substitution operators, inline eval flags, mutating `find` flags, parent-directory escapes, and non-allowlisted programs are blocked before approval and before execution.
4. **Path, Symlink & Archive Containment**: All project IDs and file paths are validated with `resolveSafePath` (`path.sep` sibling-prefix boundaries plus `realpathSync` symlink checks). ZIP uploads and GitHub imports check for archive path escapes, enforce size/time caps, clean up temporary files, and route extracted files through `WorkspaceMutationService`.
5. **External URL, Origin & Preview Safety**: Outbound scraping and GitHub imports validate every URL and redirect hop, rejecting local, private, link-local, metadata, and hex-normalized IPv4-mapped IPv6 addresses. Inline preview scripts escape dynamic values, iframe previews use short-lived project-scoped tickets instead of leaking session tokens in URLs, Socket.io enforces same-host or `BLDR_ALLOWED_ORIGINS` origin checks, and all AI keys stay strictly server-side behind `/api/ai` and `/api/ai/gemini`.

### Remaining Items to Note
- **Set an admin password before sharing or deploying**: Claim the first-run password immediately or set `BLDR_ADMIN_PASSWORD` in Settings → Secrets.
- **Upstream dependency advisories**: `npm audit --omit=dev` currently reports 23 advisories (2 low, 5 moderate, 14 high, 2 critical — notably `adm-zip`, `vite`, `axios`, `ws`, and `socket.io-parser`). They were not auto-upgraded blindly to avoid breaking builds; upgrade them deliberately in targeted follow-up changes.
- **Single-admin scope**: Authentication protects a single admin account rather than separate team roles.

---

## PoC Verification

Each issue identified by the user and codebase review was verified against the updated code and automated unit tests:

| Issue | Verification Scenario | Expected & Verified Behavior |
| :--- | :--- | :--- |
| Unauthenticated Git / API / shell access | Request `/api/git/push`, `/api/tools/run_shell`, `/api/projects`, `/artifacts/*`, or connect to Socket.io without a Bearer token | Server returns `401 Unauthorized` (or rejects Socket.io handshake); only `/api/auth/*` and ticket-validated preview/proxy routes are reachable without a Bearer token. |
| Bypassed / off-by-default approvals | Call `/api/tools/write_file`, `/api/tools/replace_in_file`, `/api/tools/delete_file`, `/api/tools/rename_file`, `/api/tools/generate_pkml`, or `/api/tools/run_shell` directly with no `approvalId` or with a reused/rejected ID | Server rejects execution; browser no longer has a `dryRunEnabled` toggle to skip approval. |
| Missing true diff & stale-approval drift | Modify a file on disk after requesting approval for an edit | `POST /api/approvals/request` returns a real unified diff against disk (`--- a/...`, `+++ b/...`, `@@ ... @@`) and `hash_before`; execution fails if the current disk hash no longer matches `hash_before`. |
| Shell command chaining & injection | Run `ls; whoami`, `npm test && id`, `echo $(whoami)`, `rm -rf /`, `node -e "..."`, `python3 -c "..."`, `find . -delete`, or `git push origin main` | Blocked by `parseSafeShellCommand` (verified in `tests/security.test.ts`); allowed commands like `npm run lint` and `git status` run strictly as parsed argument arrays with `shell: false`. |
| Path traversal, sibling-prefix, & symlink escape | Access `../proj10/secret.txt`, `../../etc/passwd`, `/etc/passwd`, null-byte paths, or a symlink pointing outside the project | Rejected by `resolveSafePath` (verified in `tests/security.test.ts` including sibling `proj1`/`proj10` and symlink tests). |
| Git option injection | Pass `--exec=sh`, `-u`, `main..other`, or `main;id` as Git remote/branch | Rejected by `validateGitArg` (verified in `tests/security.test.ts`) and separated from flags with `--`. |
| Local / private / metadata URL fetching | Request `http://localhost:3000`, `http://127.0.0.1`, `http://[::1]`, `http://[::ffff:127.0.0.1]`, `http://169.254.169.254`, `http://10.0.0.1`, or non-GitHub hosts on repo import | Blocked by `validateExternalUrl` (including hex-normalized IPv4-mapped IPv6 `::ffff:7f00:1`, fixed and verified in `tests/security.test.ts`). |
| Client-side API key exposure | Search `src/` and `vite.config.ts` for `GEMINI_API_KEY` | Zero matches in browser components or Vite config; Gemini calls route through server-side `/api/ai/gemini`. |
| Inline preview script & origin safety | Serialize `</script><img src=x>&\u2028\u2029` with `safeJsonForScript`; test foreign origins with `isAllowedOrigin` | Script-breaking characters escaped as Unicode sequences; foreign origins rejected unless explicitly listed in `BLDR_ALLOWED_ORIGINS` (verified in `tests/security.test.ts`). |
| CI Node 20 / lockfile failure | Run `npm ci --dry-run` and check `.github/workflows/ci.yml` | `.github/workflows/ci.yml` now targets Node `22.x` (matching `vitest@5` engine requirements), uses `npm ci` without `--if-present` masks, and `package-lock.json` passes `npm ci --dry-run` cleanly. |
