# Security Policy

This document details the security model, operational boundaries, and vulnerability reporting procedures for **bldr**.

---

## 1. Supported Versions

Security patches and updates are actively maintained on the latest commit of the default repository branch:

| Version / Branch | Supported |
| :--- | :--- |
| `main` | Yes |
| Pre-release / Prototype tags | Best effort |

---

## 2. Security Model & Operational Boundaries

bldr is a developer-focused local execution engine and AI orchestration runtime. Because it is designed to manipulate files, run local commands, and inspect project repositories, understanding its operational boundaries is essential:

### 2.1 Workspace Filesystem Isolation
- User project repositories are isolated under the configured `WORKSPACE_ROOT` (default: `./workspace`).
- All filesystem access utilities enforce path normalization and directory boundary validation to mitigate directory traversal (`../`) attacks.
- File writes, deletions, and replacements should exclusively route through `WorkspaceMutationService` to guarantee auditability and generate explicit unified diffs prior to disk commit.

### 2.2 Execution Boundaries & Sandboxing
- In its default configuration, bldr operates as a single-tenant developer tool running locally or in a sandboxed container.
- Certain development endpoints (such as terminal and shell tool execution) execute commands within the environment hosting the server process.
- **Operational Requirement**: When deploying bldr to cloud environments (e.g. Railway, Cloud Run), the server container must run in an isolated, non-root sandbox with restricted network egress and volume isolation.

### 2.3 Authentication Expectations
- Current prototype releases of bldr do not enforce multi-user authentication or session-based access control.
- Do not expose bldr instances directly to untrusted public networks without placing them behind an authenticating reverse proxy (e.g. Cloudflare Access, OAuth proxy, or private VPN).

### 2.4 API Keys and Secrets
- All model provider API keys (`MIMO_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`) are server-only secrets.
- Secrets must be declared in `.env` (never committed to version control) or injected via platform environment variables.
- Client-side code must never handle or store raw model API keys.

---

## 3. Reporting a Vulnerability

If you discover a security vulnerability within bldr, please report it responsibly:

1. **Do not create a public GitHub issue.**
2. Send a detailed description of the vulnerability, including reproduction steps and proof of concept, to the project maintainers via email or private security advisory.
3. You will receive an initial response within 48 hours acknowledging receipt of the report.
4. Once a fix has been developed and validated, a patch will be released along with appropriate attribution.
