# bldr — Build Anywhere, Intelligently

## Overview

**bldr** is an execution layer for developer intent, designed for high-density engineering and mobile-first productivity. It transitions software development from manual typing to instructing an AI system that manages development infrastructure, workspace files, and tool execution with deterministic mutation controls.

## Requirements

- **Node.js**: >= 18.0.0 (supports ES Modules and native TypeScript import flags)
- **Package Manager**: npm or bun
- **Operating System**: Linux, macOS, or Windows (WSL recommended)
- **API Key**: Google Gemini API key (`GEMINI_API_KEY`) for AI functionality

## Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd bldr
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   ```bash
   cp .env.example .env
   # Add your GEMINI_API_KEY to .env
   ```

## Configuration

Configuration is managed via environment variables and configuration files:

- `GEMINI_API_KEY`: API key for Google Gemini model orchestration.
- `PORT`: Server port (defaults to `3000`).
- `WORKSPACE_ROOT`: Directory where user project workspaces are stored (defaults to `./workspace`).
- `DB_PATH`: SQLite database file path (defaults to `./mimo.db`).

## Usage

### Development Mode

Start the full-stack Express server with Vite middleware:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### Key Workflows

- **AI Chat & Tools**: Send prompts in Chat panel to create, read, search (`search_files`), and delete (`delete_file`) files.
- **Dry-Run Approvals**: Review AI-proposed file creations, replacements, and deletions before committing them to disk.
- **Tool Inspector**: Monitor real-time execution traces, SQLite mutation logs, and artifact outputs.
- **Live Preview**: Preview web applications running inside the workspace with syntax-highlighted code inspection.

## Testing

UNSET

*Note: Automated test suite is currently UNSET in package.json. Run type verification with `npm run lint`.*

## Build

Compile the client single-page application:
```bash
npm run build
```
The compiled assets will be written to the `dist/` directory.

Run type-checking:
```bash
npm run lint
```

## Deployment

### Container / Production Server

Run the production server (serves static `dist/` assets with Express API endpoints):
```bash
npm run start
```

### Railway Deployment

For instructions on deploying bldr to Railway with persistent volume mounting for `/app/workspace` and `/app/mimo.db`, see [RAILWAY.md](./RAILWAY.md).

## Repository Structure

```
.
├── server.ts                    # Backend Express & Socket.io server, API routes, tool endpoints
├── index.html                   # HTML entry point for Vite application
├── vite.config.ts               # Vite bundler configuration
├── tsconfig.json                # TypeScript compiler options
├── package.json                 # Project manifest and scripts
├── src/
│   ├── main.tsx                 # React application mount point
│   ├── App.tsx                  # Root layout, panel state, and socket listeners
│   ├── components/              # UI components (ChatPanel, ToolInspector, FilesPanel, etc.)
│   ├── services/                # Backend & core services (WorkspaceMutationService, Telemetry, PluginRuntime)
│   └── types/                   # TypeScript interfaces (events, plugins)
├── workspace/                   # Local storage directory for user projects
└── mimo.db                      # SQLite database for audit journal and traces
```
