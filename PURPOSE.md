# Product Purpose & Strategy: bldr

## 1. Product Summary

**bldr** is an execution layer for developer intent and a mobile-first AI development environment. It operates as a full-stack runtime combining an Express/SQLite backend with a React 19 single-page application. bldr enables developers to instruct AI models to inspect, search, create, replace, and delete codebase files with strict mutation authority, dry-run previews, and real-time causal telemetry.

## 2. Problem Statement

Traditional software development environments are built around keyboard typing and complex desktop-oriented IDEs that are inefficient on mobile form factors and prone to untracked, non-deterministic AI modifications. Developers lack a unified execution layer that guarantees filesystem integrity, provides causal event auditing, and presents AI-generated file changes as safe, user-approved pull request blocks.

## 3. Target Audience

- **Developers and Software Engineers**: Seeking to build, modify, and manage full-stack repositories using mobile-first interfaces and AI instructions.
- **Technical Creators & Prompt Engineers**: Requiring deterministic tool execution, visual diff approval, and real-time execution observability.

## 4. Value Proposition

- **Deterministic Mutation Governance**: Centralized through `WorkspaceMutationService` to guarantee every disk mutation is verified, recorded in a SQLite journal, and tracked causally.
- **Dry-Run Change Protection**: Visual approval workflows for all destructive or additive AI tool invocations (`write_file`, `replace_in_file`, `delete_file`).
- **Comprehensive Tool Observability**: The `ToolInspector` UI streams real-time AI reasoning, tool calls, and filesystem diffs.
- **Multi-Model Orchestration**: Support for Google Gemini models and extensible plugin adapters.
- **Code Context Compilation**: Automatic generation of tiered semantic context artifacts (`.bldr/WORKSPACE.md`, `.bldr/LLM.md`).

## 5. Feature Registry

### Verified Features (Directly Executing in Codebase)
- **AI Tool Runtime**:
  - `search_files`: Recursive pattern searching across workspace files with path filtering (`server.ts`).
  - `delete_file`: Deterministic file removal with mutation logging and dry-run approval gating (`server.ts`, `ChatPanel.tsx`).
  - `write_file` & `replace_in_file`: File creation and regex/string replacements with dry-run diffs (`server.ts`, `WorkspaceMutationService.ts`).
  - `read_file` & `list_dir`: Directory exploration and file content reading (`server.ts`).
- **Observability & Inspection**:
  - `ToolInspector`: Interactive timeline tracking tool executions, mutation diffs, and AI thought processes (`src/components/ToolInspector.tsx`).
  - `TelemetryService`: Causal correlation ID propagation and SQLite persistence (`src/services/TelemetryService.ts`).
- **Live Preview & Editor**:
  - Proxy preview with syntax highlighting for HTML, CSS, JavaScript, and TypeScript using `highlight.js` (`server.ts`).
  - CodeMirror editor panel with language highlighting and line numbers (`src/components/panels/FilesPanel.tsx`).
- **Context Generation**:
  - Automated project context compiler storing repository tree and conventions in `.bldr/WORKSPACE.md` and `.bldr/LLM.md` (`server.ts`).

### Inferred Features (Simulated / Partially Implemented)
- **Git Sessioning & Rollback**:
  - Transient branch-based commit tracking and revert logic (`server.ts`, `MIGRATION_PLAN.md`).
- **Multi-User Collaboration**:
  - Real-time presence transport foundations via Socket.io (`server.ts`).

### Future Features (Unimplemented Backlog / Roadmap)
- **Phase 5 Replay Engine**: CLI/system verification tool to validate disk state against SQLite journal (`MIGRATION_PLAN.md`, `todo.md`).
- **Phase 7 Tool Benchmarking**: Evaluation system for AI tool performance and accuracy (`todo.md`).
- **Phase 8 Plugin Expansion**: Dedicated integrations for GitHub, Firebase, Web Scraper, and PWA generation (`todo.md`).
