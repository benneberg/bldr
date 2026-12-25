# Security Policy

This document describes the enforced security model, operational boundaries, remaining considerations, and vulnerability reporting procedures for **bldr**.

---

## 1. Supported Versions

| Version / Branch | Supported |
| :--- | :--- |
| `main` | Yes |
| Pre-release / Prototype tags | Best effort |

---

## 2. Enforced Security Controls

### 2.1 Authentication & Session Management
- **Mandatory login**: All `/api/*` endpoints (including Git commit/push, file tools, imports, exports, and `run_shell`), `/artifacts`, and Socket.io connections require a valid `Authorization: Bearer <token>` header (or Socket.io handshake token).
- **First-run claim & environment override**: When `BLDR_ADMIN_PASSWORD` is unset, the first user claims the instance via `POST /api/auth/setup` (atomic one-time write storing a random-salted `scrypt` hash in SQLite `auth_config`). Setting `BLDR_ADMIN_PASSWORD` always overrides any stored database hash and disables setup.
- **Session storage**: Raw tokens are held strictly in browser JS memory (never `localStorage`/`sessionStorage`) and stored hashed (SHA-256) in SQLite `sessions`.
- **Rate limiting**: Authentication and sensitive endpoints apply sliding-window rate limits.
- **Scoped preview access**: Embedded preview iframes use short-lived (10-minute), project-scoped preview tickets instead of exposing main session tokens in URLs.

### 2.2 Server-Enforced Approval Workflow
- Mutating endpoints (`/api/tools/write_file`, `/api/tools/replace_in_file`, `/api/tools/delete_file`, `/api/tools/rename_file`, `/api/tools/generate_pkml`, `/api/tools/run_shell`) refuse requests lacking a valid `approvalId`.
- `POST /api/approvals/request` generates a real unified diff against the current file on disk (or parsed executable and argument array for `run_shell`), locks the operation with a canonical SHA-256 fingerprint, and records `hash_before`.
- Approval consumption is atomic, single-use, time-bounded, scoped to project and tool, and aborts if the target file's hash on disk changed after preview.

### 2.3 Safe Command Runner (No Shell Interpolation)
- `/api/tools/run_shell` and server-side Git/health helpers execute via `child_process.execFile` with `shell: false`.
- Commands are tokenized by `parseSafeShellCommand`, which rejects chaining, redirection, and substitution characters (`;`, `&`, `|`, `` ` ``, `$`, `<`, `>`, `(`, `)`, newlines, null bytes), enforces an allowlist of development binaries and subcommands (`npm`, `npx`, `node`, `tsc`, `vitest`, read-only `git`, etc.), blocks inline evaluation and mutating `find` flags, and rejects `..` or `~` path arguments.
- Git `remote` and `branch` parameters pass `validateGitArg` and are separated from flags with `--`.

### 2.4 Workspace Filesystem & Archive Isolation
- All workspace operations resolve targets through `resolveSafePath` (`src/server/security.ts`), enforcing strict `projectId` validation, `path.sep` sibling-prefix containment, null-byte rejection, and `fs.realpathSync` symlink escape protection.
- `/api/import/zip` and `/api/import/github` validate archive entries against path traversal (Zip Slip), enforce size/timeout limits, clean up temporary files in `finally`, and route extracted writes through `WorkspaceMutationService`.

### 2.5 External URL & Origin Protections
- `WebScraperPlugin` and `/api/import/github` validate URLs and redirect hops via `validateExternalUrl`, blocking non-HTTP(S) schemes, embedded credentials, `localhost`/`.local`/`.internal`/metadata hosts, private/loopback/link-local/CGNAT/NAT64 IPs (including hex-normalized IPv4-mapped IPv6), and enforcing GitHub host allowlists for repo imports.
- Express and Socket.io reject cross-origin browser requests unless the origin matches the request host or `BLDR_ALLOWED_ORIGINS` (no wildcard `*`).
- Inline preview scripts escape dynamic values via `safeJsonForScript`, and preview `postMessage` uses `window.location.origin`.

### 2.6 Secrets & Transport Headers
- `GEMINI_API_KEY`, `MIMO_API_KEY`, and `OPENAI_API_KEY` remain strictly server-side; browser requests proxy through `/api/ai` and `/api/ai/gemini`.
- Baseline headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`) are set on responses. `X-Frame-Options` is intentionally omitted to support embedded preview iframes.
- Request logging redacts query strings.

---

## 3. Operational Requirements & Known Limitations

- **Single-admin model**: bldr currently authenticates a single admin instance (no multi-user RBAC). Do not share an admin password across untrusted users.
- **Claim before exposure**: Always set `BLDR_ADMIN_PASSWORD` in environment secrets or complete the first-run claim immediately before exposing a running instance.
- **Container sandboxing**: Even with an allowlisted command runner, run production containers as non-root with isolated volumes and TLS termination at your reverse proxy.
- **Dependency advisories**: `npm audit --omit=dev` currently reports 23 upstream dependency advisories (2 low, 5 moderate, 14 high, 2 critical — including `adm-zip`, `vite`, `axios`, `ws`, and `socket.io-parser`). Review and upgrade dependencies deliberately in isolated PRs after regression testing.

---

## 4. Reporting a Vulnerability

If you discover a security vulnerability in bldr:

1. **Do not create a public GitHub issue.**
2. Share reproduction steps and impact privately with the repository maintainers via GitHub Security Advisories or private email.
3. Expect an initial acknowledgement within 48 hours.
4. Patches are validated with regression tests before release.
