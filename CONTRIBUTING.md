# Contributing to bldr

Thank you for contributing to **bldr**. This document outlines the development workflow, coding standards, and architectural conventions required when contributing to this project.

---

## 1. Development Workflow

### Prerequisites
- **Node.js**: >= 18.0.0 (supports modern ES Modules and TypeScript)
- **Package Manager**: `npm` (v9+) or `bun`
- **Git**: Installed and configured

### Setting Up Your Environment

1. **Fork and clone the repository:**
   ```bash
   git clone https://github.com/benneberg/bldr.git
   cd bldr
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure local environment variables:**
   ```bash
   cp .env.example .env
   ```
   Add your model provider API key (`MIMO_API_KEY`, `OPENAI_API_KEY`, or `GEMINI_API_KEY`) to `.env`.

4. **Start the local development server:**
   ```bash
   npm run dev
   ```
   This runs `tsx server.ts`, which boots Express and integrates the Vite development middleware on [http://localhost:3000](http://localhost:3000).

---

## 2. Code Quality & Verification Standards

Before submitting any code changes, ensure all verification checks pass:

### Static Type Checking
Run the TypeScript compiler in no-emit mode to check for type errors:
```bash
npm run lint
```
*Zero type errors are permitted. Do not use `@ts-ignore` unless interfacing with an un-typed third-party package.*

### Production Build Verification
Verify that Vite compiles the frontend bundle cleanly:
```bash
npm run build
```
The build must succeed and write production assets to `dist/`.

---

## 3. Architecture & Coding Conventions

### Mutation Authority Rule
**Critical Architectural Invariant:**
- **Never** write direct filesystem calls (`fs.promises.writeFile`, `fs.promises.unlink`, `fs.promises.mkdir`) in new Express routes or handlers.
- **Always** route filesystem modifications through `WorkspaceMutationService`. This guarantees atomic file writing, SHA-256 integrity hashing, Git staging, and recording in the SQLite `fs_mutations` journal.

### Component & File Naming
- **React Components**: Use `PascalCase` (e.g. `ChatPanel.tsx`, `ToolInspector.tsx`).
- **Services & Singletons**: Use `PascalCase` for class definitions and filenames (e.g. `WorkspaceMutationService.ts`, `TelemetryService.ts`).
- **Functions & Routes**: Use `camelCase` (e.g. `sanitizePath`, `processQueue`).
- **Icons**: Import exclusively from `lucide-react`. Do not introduce custom inline SVGs.
- **Animations**: Import animations from `motion/react`.

### API Key Security
- **Never expose private API keys to the browser.** All calls requiring `MIMO_API_KEY`, `OPENAI_API_KEY`, or `GEMINI_API_KEY` must execute in server-side routes (`/api/*`).
- Client-side code must access configuration strictly through server endpoints or public `VITE_` variables.

---

## 4. Pull Request Guidelines

1. **Branch Naming**: Use descriptive branch names:
   - `feat/feature-name`
   - `fix/bug-description`
   - `refactor/subsystem-name`
2. **Commit Messages**: Write clear, descriptive commit messages summarizing the functional changes.
3. **Scope Discipline**: Keep changes focused on a single responsibility. Do not bundle unrelated refactorings or dependency upgrades.
4. **Verification**: Confirm that both `npm run lint` and `npm run build` pass before opening your pull request.
