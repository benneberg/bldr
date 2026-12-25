# Contributing to bldr

Thank you for contributing to **bldr**. This document outlines the development workflow, testing standards, and architectural invariants required for changes.

---

## 1. Development Workflow

### Prerequisites
- **Node.js**: >= 22.12.0 (matches `vitest@5` and CI)
- **Package Manager**: `npm` (v10+)
- **Git**: Installed and configured

### Setting Up Your Environment

1. **Clone the repository:**
   ```bash
   git clone https://github.com/benneberg/bldr.git
   cd bldr
   ```

2. **Install dependencies:**
   ```bash
   npm ci
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Set `BLDR_ADMIN_PASSWORD` (recommended) and any AI provider keys (`GEMINI_API_KEY`, `MIMO_API_KEY`, `OPENAI_API_KEY`).

4. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## 2. Verification Standards

All pull requests must pass CI (`.github/workflows/ci.yml`, Node.js `22.x`):

```bash
npm run lint   # tsc --noEmit (zero errors required)
npm test       # vitest run (all unit & security tests must pass)
npm run build  # vite build (clean production bundle to dist/)
```

When modifying `package.json`, always keep `package-lock.json` synchronized so `npm ci` passes cleanly.

---

## 3. Architecture & Security Conventions

### Mutation Authority
- Always route programmatic workspace file writes, deletes, and renames through `WorkspaceMutationService` so SHA-256 hashes and `fs_mutations` records stay authoritative.

### Authentication & Approvals
- Never add unauthenticated `/api/*` routes for workspace state, Git actions, artifacts, or tools.
- Never bypass `consumeApprovedAction` on mutating tool routes or `/api/tools/run_shell`.
- Keep session tokens strictly in JS memory on the client (never `localStorage` or `sessionStorage`).

### Command Execution, Paths & URLs
- Never use `child_process.exec` or shell string interpolation; use `execFile` with `shell: false` and helpers from `src/server/security.ts`.
- Validate every user-supplied workspace path with `resolveSafePath`.
- Validate every outbound URL and redirect hop with `validateExternalUrl`.
- Validate every Git remote/branch argument with `validateGitArg`.

### Client UI & Secrets
- Never expose `GEMINI_API_KEY`, `MIMO_API_KEY`, or `OPENAI_API_KEY` in client code or `vite.config.ts`.
- Avoid `window.alert`, `window.prompt`, `window.confirm`, and `window.open`; use inline banners or modals so the app works reliably inside iframes.
- Use `apiFetch` from `src/lib/api.ts` for authenticated API requests.
- Use `lucide-react` for icons and `motion/react` for animations.

---

## 4. Pull Request Guidelines

1. Use descriptive branch names (`feat/...`, `fix/...`, `security/...`, `docs/...`).
2. Keep PRs focused on a single concern.
3. Add or update unit tests in `tests/` for behavioral and security changes (especially `tests/security.test.ts`).
4. Ensure `npm run lint`, `npm test`, and `npm run build` succeed before requesting review.
