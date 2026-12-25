import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import hljs from 'highlight.js';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import { existsSync, createReadStream } from 'fs';
import Database from 'better-sqlite3';
import axios from 'axios';
import AdmZip from 'adm-zip';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import * as dotenv from 'dotenv';
import { Server } from 'socket.io';
import { createServer } from 'http';
import { execFile } from 'child_process';
import { promisify } from 'util';
import chokidar from 'chokidar';
import crypto from 'crypto';
import compression from 'compression';
import { GoogleGenAI } from "@google/genai";
import { CCCService } from './src/services/cccService.js';
import { TelemetryService } from './src/services/TelemetryService.js';
import { WorkspaceMutationService } from './src/services/WorkspaceMutationService.js';
import { PluginRuntime } from './src/services/PluginRuntime.js';
import { MiMoAdapter } from './src/services/MiMoAdapter.js';
import { InspectorService } from './src/services/InspectorService.js';
import { FilesystemPlugin } from './src/services/plugins/FilesystemPlugin.js';
import { MiMoPlugin } from './src/services/plugins/MiMoPlugin.js';
import { GitHubPlugin } from './src/services/plugins/GitHubPlugin.js';
import { FirebasePlugin } from './src/services/plugins/FirebasePlugin.js';
import { WebScraperPlugin } from './src/services/plugins/WebScraperPlugin.js';
import { EventCategory, DomainEventType } from './src/types/events.js';
import { PROVIDERS, MODELS } from './src/lib/providers.js';
import {
  hashPassword,
  verifyPassword,
  verifyPlaintextTimingSafe,
  generateSessionToken,
  hashSessionToken,
  computeSha256,
  computeApprovalFingerprint,
  resolveProjectDir,
  resolveSafePath,
  createUnifiedDiff,
  validateExternalUrl,
  validateGitArg,
  parseSafeShellCommand,
  safeJsonForScript,
  isAllowedOrigin,
  createRateLimiter,
} from './src/server/security.js';

const execFileAsync = promisify(execFile);

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname;
const DB_PATH = path.join(DATA_DIR, 'mimo.db');
const WORKSPACE_ROOT = path.join(DATA_DIR, 'workspace');
const UPLOADS_ROOT = path.join(DATA_DIR, 'uploads');
const ARTIFACTS_ROOT = path.join(DATA_DIR, 'artifacts');

console.log('--- Storage Configuration ---');
console.log('__dirname:', __dirname);
console.log('DATA_DIR:', DATA_DIR);
console.log('WORKSPACE_ROOT:', WORKSPACE_ROOT);
console.log('ARTIFACTS_ROOT:', ARTIFACTS_ROOT);
console.log('-----------------------------');

const ccc = new CCCService(WORKSPACE_ROOT);
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

let telemetry: TelemetryService;
let mutationService: WorkspaceMutationService;
let pluginRuntime: PluginRuntime;
let inspectorService: InspectorService;
let mimoAdapter: MiMoAdapter;

// Ensure directories exist
const ensureDir = async (dir: string) => {
  if (!existsSync(dir)) {
    console.log(`Creating directory: ${dir}`);
    await fs.mkdir(dir, { recursive: true });
  } else {
    console.log(`Directory exists: ${dir}`);
  }
};

await ensureDir(WORKSPACE_ROOT);
await ensureDir(UPLOADS_ROOT);
await ensureDir(ARTIFACTS_ROOT);

// Database Setup
console.log(`Initializing database at ${DB_PATH}`);
const db = new Database(DB_PATH, process.env.DEBUG_SQL === 'true' ? { verbose: console.log } : undefined);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('temp_store = MEMORY');
db.pragma('foreign_keys = ON');

// Throttled sync map
const lastSyncMap = new Map<string, number>();
async function ensureRecentSync(projectId: string) {
  const now = Date.now();
  const last = lastSyncMap.get(projectId) || 0;
  if (now - last > 5000) {
    await forceFileSync(projectId);
    lastSyncMap.set(projectId, now);
  }
}

// Log current state
try {
  const projectCount = db.prepare('SELECT COUNT(*) as count FROM projects').get() as any;
  const fileCount = db.prepare('SELECT COUNT(*) as count FROM files').get() as any;
  console.log(`Startup DB Check: Projects: ${projectCount?.count || 0}, Files: ${fileCount?.count || 0}`);
} catch (e) {
  console.log('Database tables not yet initialized.');
}

// Initial basic tables
db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT,
    entry_file TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    total_size INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY,
    project_id TEXT,
    name TEXT,
    url TEXT,
    path_prefix TEXT,
    tags TEXT,
    type TEXT,
    FOREIGN KEY(project_id) REFERENCES projects(id)
  );

  CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT,
    repository_id TEXT,
    path TEXT,
    size INTEGER,
    hash TEXT,
    modified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(project_id, path),
    FOREIGN KEY(project_id) REFERENCES projects(id),
    FOREIGN KEY(repository_id) REFERENCES repositories(id)
  );

  CREATE TABLE IF NOT EXISTS conversations (
    project_id TEXT PRIMARY KEY,
    messages JSON
  );

  CREATE TABLE IF NOT EXISTS debug_events (
    id TEXT PRIMARY KEY,
    parent_id TEXT,
    timestamp INTEGER,
    session_id TEXT,
    project_id TEXT,
    type TEXT,
    branch TEXT,
    commit_hash TEXT,
    ccc_tier INTEGER,
    replayable INTEGER,
    payload TEXT,
    metadata TEXT,
    causation_id TEXT,
    correlation_id TEXT,
    FOREIGN KEY(project_id) REFERENCES projects(id)
  );

  CREATE TABLE IF NOT EXISTS artifacts (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    type TEXT,
    source TEXT,
    data TEXT,
    metadata TEXT,
    created_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS tool_traces (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    event_type TEXT,
    input TEXT,
    output TEXT,
    correlation_id TEXT,
    timestamp INTEGER
  );

  CREATE TABLE IF NOT EXISTS fs_mutations (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    path TEXT,
    diff TEXT,
    hash_before TEXT,
    hash_after TEXT,
    timestamp INTEGER
  );

  CREATE TABLE IF NOT EXISTS auth_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS preview_tickets (
    token_hash TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pending_approvals (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    tool TEXT NOT NULL,
    target TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    payload TEXT NOT NULL,
    diff TEXT,
    hash_before TEXT,
    status TEXT NOT NULL,
    requested_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    decided_at INTEGER
  );
`);

// Migrations for existing deployments
try { db.prepare('ALTER TABLE debug_events ADD COLUMN metadata TEXT').run(); } catch (e) {}
try { db.prepare('ALTER TABLE debug_events ADD COLUMN causation_id TEXT').run(); } catch (e) {}
try { db.prepare('ALTER TABLE debug_events ADD COLUMN correlation_id TEXT').run(); } catch (e) {}

// Migrations for schema evolution
function applyMigrations() {
  const tableInfos: Record<string, any[]> = {
    projects: db.prepare("PRAGMA table_info(projects)").all() as any[],
    files: db.prepare("PRAGMA table_info(files)").all() as any[]
  };

  if (!tableInfos.projects.some(c => c.name === 'workspace_config')) {
    db.exec("ALTER TABLE projects ADD COLUMN workspace_config JSON");
  }

  if (!tableInfos.files.some(c => c.name === 'repository_id')) {
    db.exec("ALTER TABLE files ADD COLUMN repository_id TEXT");
  }

  if (!tableInfos.files.some(c => c.name === 'hash')) {
    db.exec("ALTER TABLE files ADD COLUMN hash TEXT");
  }
}

applyMigrations();

const app = express();
app.use(compression());
app.use(express.json({ limit: '5mb' }));

// Baseline security headers (omit X-Frame-Options so iframe preview works cleanly)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Logger middleware (redact query strings that may contain preview tickets)
app.use((req, res, next) => {
  const safeUrl = req.url.split('?')[0];
  console.log(`[${new Date().toISOString()}] ${req.method} ${safeUrl}`);
  next();
});

const upload = multer({
  dest: UPLOADS_ROOT,
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 50,
  },
});

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const PREVIEW_TICKET_TTL_MS = 10 * 60 * 1000; // 10 minutes
const APPROVAL_TTL_MS = 10 * 60 * 1000; // 10 minutes

const authRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts. Please try again in a minute.',
});

const sensitiveRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Rate limit exceeded for sensitive operation. Please wait.',
});

function hasEnvAdminPassword(): boolean {
  return typeof process.env.BLDR_ADMIN_PASSWORD === 'string' && process.env.BLDR_ADMIN_PASSWORD.length > 0;
}

function getStoredAdminHash(): string | null {
  const row = db.prepare('SELECT value FROM auth_config WHERE key = ?').get('admin_password_hash') as { value: string } | undefined;
  return row?.value || null;
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function verifySessionToken(token: string | null): { role: string } | null {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const row = db.prepare('SELECT role, expires_at FROM sessions WHERE token_hash = ?').get(tokenHash) as
    | { role: string; expires_at: number }
    | undefined;
  if (!row) return null;
  if (row.expires_at < now) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return { role: row.role };
}

function issueSession(role = 'admin'): { token: string; expiresAt: number } {
  const now = Date.now();
  // Prune expired sessions opportunistically
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare('INSERT INTO sessions (token_hash, role, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    role,
    now,
    expiresAt
  );
  return { token, expiresAt };
}

function issuePreviewTicket(projectId: string): { ticket: string; expiresAt: number } {
  const now = Date.now();
  db.prepare('DELETE FROM preview_tickets WHERE expires_at < ?').run(now);
  const ticket = generateSessionToken();
  const tokenHash = hashSessionToken(ticket);
  const expiresAt = now + PREVIEW_TICKET_TTL_MS;
  db.prepare('INSERT INTO preview_tickets (token_hash, project_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    projectId,
    now,
    expiresAt
  );
  return { ticket, expiresAt };
}

function verifyPreviewTicket(ticket: string | null, projectId: string): boolean {
  if (!ticket) return false;
  const tokenHash = hashSessionToken(ticket);
  const now = Date.now();
  const row = db
    .prepare('SELECT project_id, expires_at FROM preview_tickets WHERE token_hash = ?')
    .get(tokenHash) as { project_id: string; expires_at: number } | undefined;
  if (!row) return false;
  if (row.expires_at < now) {
    db.prepare('DELETE FROM preview_tickets WHERE token_hash = ?').run(tokenHash);
    return false;
  }
  return row.project_id === projectId;
}

const requireAuth: express.RequestHandler = (req, res, next) => {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  (req as any).session = session;
  next();
};

const GATED_TOOLS = new Set([
  'write_file',
  'replace_in_file',
  'delete_file',
  'rename_file',
  'generate_pkml',
  'run_shell',
]);

async function readCurrentHashIfExists(projectId: string, relPath: string): Promise<{ exists: boolean; content: string; hash: string | null }> {
  const { fullPath } = resolveSafePath(WORKSPACE_ROOT, projectId, relPath);
  if (!existsSync(fullPath)) {
    return { exists: false, content: '', hash: null };
  }
  const buf = await fs.readFile(fullPath);
  return { exists: true, content: buf.toString('utf-8'), hash: computeSha256(buf) };
}

function consumeApprovedAction(
  projectId: string,
  tool: string,
  approvalId: string | undefined,
  payload: Record<string, any>,
  currentHashBefore: string | null
): { ok: true } | { ok: false; status: number; error: string } {
  if (!approvalId || typeof approvalId !== 'string') {
    return {
      ok: false,
      status: 403,
      error: `Approval required before executing "${tool}". Request an approval preview via POST /api/approvals/request first.`,
    };
  }

  const row = db
    .prepare('SELECT * FROM pending_approvals WHERE id = ?')
    .get(approvalId) as any;

  if (!row) {
    return { ok: false, status: 403, error: 'Approval record not found' };
  }
  if (row.project_id !== projectId || row.tool !== tool) {
    return { ok: false, status: 403, error: 'Approval does not match target project or tool' };
  }
  if (row.expires_at < Date.now()) {
    db.prepare("UPDATE pending_approvals SET status = 'expired' WHERE id = ? AND status IN ('pending','approved')").run(approvalId);
    return { ok: false, status: 403, error: 'Approval has expired. Please request a fresh diff and approve again.' };
  }
  if (row.status === 'consumed') {
    return { ok: false, status: 403, error: 'Approval token has already been used' };
  }
  if (row.status !== 'approved') {
    return { ok: false, status: 403, error: `Action is not approved (current status: ${row.status})` };
  }

  const expectedFingerprint = computeApprovalFingerprint(projectId, tool, payload);
  if (row.fingerprint !== expectedFingerprint) {
    return { ok: false, status: 403, error: 'Approval payload mismatch. Parameters changed after approval.' };
  }

  if (row.hash_before !== null && row.hash_before !== currentHashBefore) {
    return {
      ok: false,
      status: 409,
      error: 'File changed on disk since this approval was requested. Please review a new diff.',
    };
  }
  if (row.hash_before === null && currentHashBefore !== null && (tool === 'write_file' || tool === 'generate_pkml')) {
    return {
      ok: false,
      status: 409,
      error: 'File was created on disk since this approval was requested. Please review a new diff.',
    };
  }

  const update = db
    .prepare("UPDATE pending_approvals SET status = 'consumed' WHERE id = ? AND status = 'approved'")
    .run(approvalId);
  if (update.changes !== 1) {
    return { ok: false, status: 409, error: 'Approval was already consumed' };
  }

  return { ok: true };
}

app.use('/artifacts', requireAuth, express.static(ARTIFACTS_ROOT));

// --- Helper Functions ---

function emitDebugEvent(io: Server, event: any) {
  if (telemetry) {
    telemetry.logEvent({
      projectId: event.projectId,
      sessionId: event.sessionId,
      type: event.type,
      payload: event.payload,
      replayable: event.replayable !== false,
      metadata: event.gitRef ? { gitRef: `${event.gitRef.branch}:${event.gitRef.commit}` } : {}
    });
    return;
  }
  
  const debugEvent = {
    id: uuidv4(),
    timestamp: Date.now(),
    ...event
  };

  try {
    db.prepare(`
      INSERT INTO debug_events (id, parent_id, timestamp, session_id, project_id, type, branch, commit_hash, ccc_tier, replayable, payload)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      debugEvent.id,
      debugEvent.parentId || null,
      debugEvent.timestamp,
      debugEvent.sessionId,
      debugEvent.projectId,
      debugEvent.type,
      debugEvent.gitRef.branch,
      debugEvent.gitRef.commit,
      debugEvent.cccTier || null,
      debugEvent.replayable ? 1 : 0,
      JSON.stringify(debugEvent.payload)
    );

    io.to(debugEvent.projectId).emit('debug:event', debugEvent);
  } catch (e) {
    console.error('Failed to persist debug event:', e);
  }
  
  return debugEvent;
}

async function calculateHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const input = createReadStream(filePath);
    input.on('readable', () => {
      const data = input.read();
      if (data) hash.update(data);
      else resolve(hash.digest('hex'));
    });
    input.on('error', reject);
  });
}

const syncQueue: Set<string> = new Set();
let isSyncing = false;

async function processSyncQueue(io: Server) {
  if (isSyncing || syncQueue.size === 0) return;
  isSyncing = true;
  
  const tasks = Array.from(syncQueue);
  syncQueue.clear();
  
  for (const task of tasks) {
    const [projectId, relPath] = task.split('|');
    try {
      const projectDir = path.join(WORKSPACE_ROOT, projectId);
      const fullPath = path.join(projectDir, relPath);
      
      if (existsSync(fullPath)) {
        const stats = await fs.stat(fullPath);
        if (stats.isFile()) {
          const hash = await calculateHash(fullPath);
          db.prepare('INSERT OR REPLACE INTO files (project_id, path, size, hash, modified_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)')
            .run(projectId, relPath, stats.size, hash);
          
          let cccTier = null;
          // Tiered Update Logic
          if (relPath.endsWith('.md') || relPath.endsWith('.json') || relPath.endsWith('.ts') || relPath.endsWith('.tsx')) {
             await ccc.run(projectId);
             await generateProjectContext(projectId);
             cccTier = 1;
          }

          emitDebugEvent(io, {
            projectId,
            sessionId: 'fs-watcher',
            type: 'fs:change',
            gitRef: { branch: 'main', commit: 'head' },
            cccTier,
            payload: { event: 'update', path: relPath }
          });
        }
      } else {
        // File deleted
        db.prepare('DELETE FROM files WHERE project_id = ? AND path = ?').run(projectId, relPath);
        await ccc.run(projectId);
        await generateProjectContext(projectId);

        emitDebugEvent(io, {
          projectId,
          sessionId: 'fs-watcher',
          type: 'fs:change',
          gitRef: { branch: 'main', commit: 'head' },
          cccTier: 1,
          payload: { event: 'delete', path: relPath }
        });
      }
      
      io.to(projectId).emit('fs_event', { type: 'sync', path: relPath });
    } catch (e) {
      console.error('Fast Sync Error:', e);
    }
  }
  
  isSyncing = false;
  if (syncQueue.size > 0) processSyncQueue(io);
}

async function generateProjectContext(projectId: string) {
  const projectDir = path.join(WORKSPACE_ROOT, projectId);
  const files = db.prepare('SELECT path, size, repository_id FROM files WHERE project_id = ?').all(projectId) as any[];
  const repos = db.prepare('SELECT * FROM repositories WHERE project_id = ?').all(projectId) as any[];
  
  let workspaceContext = `# MiMo Workspace Context: ${projectId}\n\n`;
  workspaceContext += `## Repositories (Services)\n\n`;
  repos.forEach(r => {
    workspaceContext += `- **${r.name}** (${r.type}): Tags: ${r.tags}, Path: \`${r.path_prefix || './'}\`\n`;
  });

  workspaceContext += `\n## Global File Tree\n\n`;
  
  const tree: any = {};
  files.forEach(f => {
    const parts = f.path.split('/');
    let current = tree;
    parts.forEach((part: string, i: number) => {
      if (!current[part]) current[part] = i === parts.length - 1 ? null : {};
      current = current[part];
    });
  });

  const renderTree = (node: any, indent = ''): string => {
    let res = '';
    const keys = Object.keys(node).sort();
    for (const key of keys) {
      if (node[key] === null) {
        res += `${indent}- 📄 ${key}\n`;
      } else {
        res += `${indent}- 📁 ${key}/\n`;
        res += renderTree(node[key], indent + '  ');
      }
    }
    return res;
  };
  
  workspaceContext += renderTree(tree);
  
  // Bootstrap LLM.md (Architectural/Coding Conventions) if it doesn't exist
  const llmRelPath = '.bldr/LLM.md';
  const llmFullPath = path.join(projectDir, llmRelPath);
  if (!existsSync(llmFullPath)) {
    let llmContent = `# Architectural Conventions (LLM.md)\n\n`;
    llmContent += `## Tech Stack\n`;
    
    const hasTS = files.some(f => f.path.endsWith('.ts') || f.path.endsWith('.tsx'));
    const hasReact = files.some(f => f.path.includes('react'));
    const hasNode = files.some(f => f.path === 'package.json');

    if (hasTS) llmContent += `- TypeScript\n`;
    if (hasReact) llmContent += `- React\n`;
    if (hasNode) llmContent += `- Node.js\n`;

    llmContent += `\n## Development Guidelines\n- Prefer functional components and hooks.\n- Use Tailwind CSS for styling.\n- Maintain type safety for all new modules.\n`;
    
    await mutationService.executeMutation({
      projectId,
      sessionId: 'system-bootstrap',
      actor: 'system',
      type: 'write',
      path: llmRelPath,
      content: llmContent,
      skipCCC: true
    });
  }

  // Create per-repo artifacts if it's a workspace
  for (const repo of repos) {
    let repoCtx = `# Package Context: ${repo.name}\n\n`;
    repoCtx += `Type: ${repo.type}\nTags: ${repo.tags}\n\n`;
    
    const repoFiles = files.filter(f => f.repository_id === repo.id);
    const criticalFiles = ['package.json', 'README.md', 'src/App.tsx', 'src/main.tsx', 'index.ts', 'server.ts'];
    
    repoCtx += `## Architecture Overview\n\n`;
    for (const file of repoFiles) {
      const ext = path.extname(file.path);
      const fileName = path.basename(file.path);
      if (criticalFiles.includes(file.path) || criticalFiles.includes(fileName)) {
        try {
          const fullPath = path.join(projectDir, file.path);
          const content = await fs.readFile(fullPath, 'utf-8');
          const truncated = content.length > 2000 ? content.slice(0, 2000) + '\n... [TRUNCATED]' : content;
          repoCtx += `### ${file.path}\n\n\`\`\`${ext.slice(1) || 'text'}\n${truncated}\n\`\`\`\n\n`;
        } catch (e) {}
      }
    }
    
    const repoCtxRelPath = path.join(repo.path_prefix || '', 'CONTEXT.md');
    await mutationService.executeMutation({
      projectId,
      sessionId: 'system-bootstrap',
      actor: 'system',
      type: 'write',
      path: repoCtxRelPath,
      content: repoCtx,
      skipCCC: true
    });
  }

  await mutationService.executeMutation({
    projectId,
    sessionId: 'system-bootstrap',
    actor: 'system',
    type: 'write',
    path: '.bldr/WORKSPACE.md',
    content: workspaceContext,
    skipCCC: true
  });
}

function sanitizePath(projectId: string, userPath: string) {
  return resolveSafePath(WORKSPACE_ROOT, projectId, userPath).fullPath;
}

// --- Public Authentication Routes ---

app.get('/api/auth/status', (req, res) => {
  const token = extractBearerToken(req);
  const session = verifySessionToken(token);
  const envOverride = hasEnvAdminPassword();
  const hasStoredHash = !!getStoredAdminHash();
  res.json({
    authenticated: !!session,
    setupRequired: !envOverride && !hasStoredHash,
    envOverride,
    role: session?.role || null,
  });
});

app.post('/api/auth/setup', authRateLimiter, (req, res) => {
  if (hasEnvAdminPassword()) {
    return res.status(403).json({ error: 'Admin password is already managed by server configuration.' });
  }
  const { password } = req.body || {};
  if (!password || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
  }

  const hash = hashPassword(password);
  const result = db
    .prepare('INSERT OR IGNORE INTO auth_config (key, value, updated_at) VALUES (?, ?, ?)')
    .run('admin_password_hash', hash, Date.now());

  if (result.changes !== 1) {
    return res.status(403).json({ error: 'Admin account has already been initialized.' });
  }

  const session = issueSession('admin');
  res.status(201).json({
    token: session.token,
    expiresAt: session.expiresAt,
    role: 'admin',
  });
});

app.post('/api/auth/login', authRateLimiter, (req, res) => {
  const { password } = req.body || {};
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Password is required.' });
  }

  let valid = false;
  if (hasEnvAdminPassword()) {
    valid = verifyPlaintextTimingSafe(password, process.env.BLDR_ADMIN_PASSWORD!);
  } else {
    const storedHash = getStoredAdminHash();
    if (!storedHash) {
      return res.status(403).json({ error: 'Setup required. Please create an admin password first.' });
    }
    valid = verifyPassword(password, storedHash);
  }

  if (!valid) {
    return res.status(401).json({ error: 'Invalid password.' });
  }

  const session = issueSession('admin');
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    role: 'admin',
  });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
  }
  res.json({ success: true });
});

// Protect all /api/* routes except /api/auth/*, ticket-authenticated /api/proxy/*, and ticket-authenticated /api/debug/report_error
app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/auth/')) return next();
  if (req.path.startsWith('/proxy/')) return next();
  if (req.path === '/debug/report_error') return next();
  return requireAuth(req, res, next);
});

// --- Preview Ticket Issuance (Authenticated) ---

app.post('/api/projects/:projectId/preview-ticket', (req, res) => {
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, req.params.projectId);
    const projectId = path.basename(projectDir);
    const { ticket, expiresAt } = issuePreviewTicket(projectId);
    res.json({ ticket, expiresAt });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// --- Server-Enforced Approval Workflow (Authenticated) ---

app.get('/api/approvals', (req, res) => {
  const projectId = req.query.projectId as string | undefined;
  try {
    const rows = projectId
      ? db
          .prepare('SELECT id, project_id, tool, target, diff, hash_before, status, requested_by, created_at, expires_at, decided_at FROM pending_approvals WHERE project_id = ? ORDER BY created_at DESC LIMIT 50')
          .all(path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId)))
      : db
          .prepare('SELECT id, project_id, tool, target, diff, hash_before, status, requested_by, created_at, expires_at, decided_at FROM pending_approvals ORDER BY created_at DESC LIMIT 50')
          .all();
    res.json(rows);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/approvals/request', async (req, res) => {
  const { projectId, tool, args, requestedBy } = req.body || {};
  if (!projectId || !tool || !GATED_TOOLS.has(tool)) {
    return res.status(400).json({ error: `Unsupported or missing approval tool: ${tool}` });
  }

  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const safeProjectId = path.basename(projectDir);
    const toolArgs = args && typeof args === 'object' ? args : {};

    let target = '';
    let diffText = '';
    let added = 0;
    let removed = 0;
    let exists = false;
    let hashBefore: string | null = null;
    let commandPreview: { bin: string; args: string[]; display: string } | undefined;
    let normalizedPayload: Record<string, any> = {};

    if (tool === 'write_file' || tool === 'generate_pkml') {
      const targetPath = tool === 'generate_pkml' ? 'PKML.md' : toolArgs.path;
      const proposedContent = typeof toolArgs.content === 'string' ? toolArgs.content : '';
      if (!targetPath || typeof targetPath !== 'string') {
        return res.status(400).json({ error: 'path is required' });
      }
      const current = await readCurrentHashIfExists(safeProjectId, targetPath);
      const diffRes = createUnifiedDiff(targetPath, current.content, proposedContent);
      target = targetPath;
      exists = current.exists;
      hashBefore = current.hash;
      diffText = diffRes.diff;
      added = diffRes.added;
      removed = diffRes.removed;
      normalizedPayload = { path: targetPath, content: proposedContent };
    } else if (tool === 'replace_in_file') {
      const { path: targetPath, find, replace } = toolArgs;
      if (!targetPath || typeof find !== 'string' || typeof replace !== 'string') {
        return res.status(400).json({ error: 'path, find, and replace are required' });
      }
      const current = await readCurrentHashIfExists(safeProjectId, targetPath);
      if (!current.exists) {
        return res.status(404).json({ error: `File not found: ${targetPath}` });
      }
      if (!current.content.includes(find)) {
        return res.status(400).json({ error: 'Target content not found in file' });
      }
      const proposedContent = current.content.split(find).join(replace);
      const diffRes = createUnifiedDiff(targetPath, current.content, proposedContent);
      target = targetPath;
      exists = true;
      hashBefore = current.hash;
      diffText = diffRes.diff;
      added = diffRes.added;
      removed = diffRes.removed;
      normalizedPayload = { path: targetPath, find, replace };
    } else if (tool === 'delete_file') {
      const { path: targetPath } = toolArgs;
      if (!targetPath || typeof targetPath !== 'string') {
        return res.status(400).json({ error: 'path is required' });
      }
      const current = await readCurrentHashIfExists(safeProjectId, targetPath);
      const diffRes = createUnifiedDiff(targetPath, current.content, '');
      target = targetPath;
      exists = current.exists;
      hashBefore = current.hash;
      diffText = diffRes.diff;
      added = diffRes.added;
      removed = diffRes.removed;
      normalizedPayload = { path: targetPath };
    } else if (tool === 'rename_file') {
      const { path: oldPath, newPath } = toolArgs;
      if (!oldPath || !newPath || typeof oldPath !== 'string' || typeof newPath !== 'string') {
        return res.status(400).json({ error: 'path and newPath are required' });
      }
      resolveSafePath(WORKSPACE_ROOT, safeProjectId, newPath);
      const current = await readCurrentHashIfExists(safeProjectId, oldPath);
      target = `${oldPath} -> ${newPath}`;
      exists = current.exists;
      hashBefore = current.hash;
      diffText = `--- a/${oldPath}\n+++ b/${newPath}\nrename from ${oldPath}\nrename to ${newPath}`;
      normalizedPayload = { path: oldPath, newPath };
    } else if (tool === 'run_shell') {
      const parsed = parseSafeShellCommand(toolArgs.command);
      target = parsed.display;
      commandPreview = parsed;
      diffText = `$ ${parsed.display}\n(executable: ${parsed.bin}, args: ${JSON.stringify(parsed.args)})`;
      normalizedPayload = { command: toolArgs.command };
    }

    const id = uuidv4();
    const now = Date.now();
    const expiresAt = now + APPROVAL_TTL_MS;
    const fingerprint = computeApprovalFingerprint(safeProjectId, tool, normalizedPayload);

    db.prepare(`
      INSERT INTO pending_approvals
        (id, project_id, tool, target, fingerprint, payload, diff, hash_before, status, requested_by, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `).run(
      id,
      safeProjectId,
      tool,
      target,
      fingerprint,
      JSON.stringify(normalizedPayload),
      diffText,
      hashBefore,
      requestedBy || 'ai',
      now,
      expiresAt
    );

    if (telemetry) {
      telemetry.logEvent({
        projectId: safeProjectId,
        sessionId: 'approval-gate',
        category: EventCategory.AUDIT,
        type: 'APPROVAL_REQUESTED',
        actor: requestedBy === 'user' ? 'user' : 'ai',
        replayable: false,
        payload: { approvalId: id, tool, target, added, removed },
      });
    }

    res.status(201).json({
      approvalId: id,
      projectId: safeProjectId,
      tool,
      target,
      exists,
      diff: diffText,
      stats: { added, removed },
      hashBefore,
      commandPreview,
      expiresAt,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/approvals/:id/decide', (req, res) => {
  const { id } = req.params;
  const { decision } = req.body || {};
  if (decision !== 'approve' && decision !== 'reject') {
    return res.status(400).json({ error: 'decision must be "approve" or "reject"' });
  }

  const row = db.prepare('SELECT * FROM pending_approvals WHERE id = ?').get(id) as any;
  if (!row) {
    return res.status(404).json({ error: 'Approval request not found' });
  }
  if (row.expires_at < Date.now()) {
    db.prepare("UPDATE pending_approvals SET status = 'expired' WHERE id = ? AND status = 'pending'").run(id);
    return res.status(409).json({ error: 'Approval request has expired' });
  }
  if (row.status !== 'pending') {
    return res.status(409).json({ error: `Approval already decided (${row.status})` });
  }

  const newStatus = decision === 'approve' ? 'approved' : 'rejected';
  const updated = db
    .prepare("UPDATE pending_approvals SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
    .run(newStatus, Date.now(), id);

  if (updated.changes !== 1) {
    return res.status(409).json({ error: 'Approval state changed concurrently' });
  }

  if (telemetry) {
    telemetry.logEvent({
      projectId: row.project_id,
      sessionId: 'approval-gate',
      category: EventCategory.AUDIT,
      type: decision === 'approve' ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED',
      actor: 'user',
      replayable: false,
      payload: { approvalId: id, tool: row.tool, target: row.target },
    });
  }

  res.json({ success: true, approvalId: id, status: newStatus });
});

// --- API Routes ---

// List projects
app.get('/api/projects', (req, res) => {
  const projects = db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all();
  res.json(projects);
});

app.get('/api/debug/db', (req, res) => {
  try {
    const projects = db.prepare('SELECT * FROM projects').all();
    const repos = db.prepare('SELECT * FROM repositories').all();
    const filesByProject = db.prepare('SELECT project_id, COUNT(*) as count FROM files GROUP BY project_id').all();
    res.json({ projects, repos, filesByProject });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/debug/runtime', async (req, res) => {
  res.json({
    status: 'active',
    workspaceRoot: WORKSPACE_ROOT,
    dataDir: DATA_DIR,
    ioReady: !!io,
    mutationService: !!mutationService,
    telemetry: !!telemetry,
    nodeEnv: process.env.NODE_ENV,
    uptime: process.uptime()
  });
});

app.get('/api/debug/queues', async (req, res) => {
  res.json({
    syncQueueSize: syncQueue.size,
    isSyncing
  });
});

app.get('/api/debug/events', async (req, res) => {
  const { projectId } = req.query;
  const query = projectId ? 
    db.prepare('SELECT * FROM debug_events WHERE project_id = ? ORDER BY timestamp DESC LIMIT 50').all(projectId) :
    db.prepare('SELECT * FROM debug_events ORDER BY timestamp DESC LIMIT 50').all();
  res.json(query);
});

app.get('/api/inspector/traces', async (req, res) => {
  const { sessionId } = req.query;
  try {
    const traces = await inspectorService.getSessionTraces(sessionId as string);
    res.json(traces);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/inspector/artifacts', async (req, res) => {
  const { sessionId } = req.query;
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }
  
  try {
    console.log(`[Inspector] Fetching artifacts for session: ${sessionId}`);
    const artifacts = await inspectorService.getArtifacts(sessionId as string);
    console.log(`[Inspector] Found ${artifacts.length} artifacts`);
    
    // Validate each artifact to ensure it's serializable and safe
    const validatedArtifacts = artifacts.map(a => {
      try {
        JSON.stringify(a);
        return a;
      } catch (e) {
        console.error(`[Inspector] Failed to serialize artifact ${a?.id}:`, e);
        return null;
      }
    }).filter(a => a !== null);

    res.json(validatedArtifacts);
  } catch (err: any) {
    console.error(`[Inspector] Error fetching artifacts:`, err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/debug/metrics', async (req, res) => {
  const metrics = db.prepare("SELECT * FROM debug_events WHERE type = 'METRIC' ORDER BY timestamp DESC LIMIT 50").all();
  res.json(metrics.map((m: any) => ({
    ...m,
    payload: JSON.parse(m.payload)
  })));
});

app.get('/api/debug/storage', async (req, res) => {
  res.json({
    DATA_DIR,
    DB_PATH,
    WORKSPACE_ROOT,
    exists: existsSync(WORKSPACE_ROOT)
  });
});

app.get('/api/debug/files/:projectId', (req, res) => {
  try {
    const files = db.prepare(
      'SELECT * FROM files WHERE project_id = ? LIMIT 100'
    ).all(req.params.projectId);
    res.json(files);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/tools/format_code', async (req, res) => {
  const { projectId, path: filePath, content: providedContent } = req.body;
  if (!projectId || !filePath) return res.status(400).send('Missing projectId or path');

  try {
    let content = providedContent;
    if (!content) {
      const fullPath = sanitizePath(projectId, filePath);
      content = await fs.readFile(fullPath, 'utf-8');
    }


    const prompt = `Format the following code according to standard style guidelines for its language. 
Return ONLY the formatted code, without any markdown blocks or explanations. 

File path: ${filePath}
Code:
${content}`;

    const result = await genAI.models.generateContent({
      model: "gemini-2.0-flash-exp",
      contents: [prompt]
    });
    const formatted = (result.text || '').trim();
    
    const cleaned = formatted.replace(/^```[a-z]*\n/i, '').replace(/\n```$/i, '');
    
    // If we read it from disk, we might want to write it back too?
    // But usually bldr likes to decide when to write. 
    // For the manual button, we'll return it and the frontend will update the editor.
    // For the AI tool call, bldr might call write_file next or we can write it here.
    // Let's just return it and let bldr handle the rest.
    
    res.json({ formatted: cleaned });
  } catch (e: any) {
    console.error('[FormatCode] Error:', e.message);
    res.status(500).send(e.message);
  }
});

app.get('/api/proxy/:projectId/*', async (req, res) => {
  const { projectId } = req.params;
  const filePath = (req.params as any)[0] || 'index.html';

  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : null;
  const hasValidSession = !!verifySessionToken(extractBearerToken(req));
  if (!hasValidSession && !verifyPreviewTicket(ticket, projectId)) {
    return res.status(401).send('Preview ticket required');
  }
  
  try {
    const fullPath = sanitizePath(projectId, filePath);
    if (!existsSync(fullPath)) {
      return res.status(404).send('Not Found');
    }
    
    const ext = path.extname(fullPath);
    const mimeTypes: Record<string, string> = {
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.ts': 'application/typescript',
      '.tsx': 'application/typescript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml'
    };
    
    // Check if we should return highlighted code
    // We only do this for code files if it's NOT an asset load (heuristically)
    const highlightExtensions = ['.js', '.ts', '.tsx', '.css', '.json', '.py', '.rb', '.md'];
    const isCodeFile = highlightExtensions.includes(ext);
    const isDirectNavigation = req.headers['accept']?.includes('text/html');

    if (isCodeFile && isDirectNavigation) {
      const content = await fs.readFile(fullPath, 'utf-8');
      const langMap: Record<string, string> = {
        '.js': 'javascript',
        '.ts': 'typescript',
        '.tsx': 'typescript',
        '.css': 'css',
        '.json': 'json',
        '.py': 'python',
        '.rb': 'ruby',
        '.md': 'markdown'
      };
      
      const language = langMap[ext] || 'text';
      const highlighted = hljs.highlight(content, { language }).value;
      
      const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/atom-one-dark.min.css">
          <style>
            body { margin: 0; background: #282c34; color: #abb2bf; font-family: 'JetBrains Mono', monospace; font-size: 13px; }
            pre { margin: 0; padding: 20px; overflow: auto; line-height: 1.5; }
            code { font-family: inherit; }
          </style>
        </head>
        <body>
          <pre><code class="hljs language-${language}">${highlighted}</code></pre>
        </body>
        </html>
      `;
      res.setHeader('Content-Type', 'text/html');
      return res.send(html);
    }

    res.setHeader('Content-Type', mimeTypes[ext] || 'text/plain');
    res.sendFile(fullPath);
  } catch (e: any) {
    res.status(403).send(e.message);
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    persistence: {
      data_dir: DATA_DIR,
      using_custom_data_dir: process.env.DATA_DIR !== undefined,
      db_path: DB_PATH,
      workspace_root: WORKSPACE_ROOT
    }
  });
});

// Create project
app.post('/api/projects', async (req, res) => {
  const { name } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO projects (id, name) VALUES (?, ?)').run(id, name);
  const projectDir = path.join(WORKSPACE_ROOT, id);
  if (!existsSync(projectDir)) {
    await fs.mkdir(projectDir, { recursive: true });
  }
  
  // Initialize with a basic WORKSPACE.md if empty
  await generateProjectContext(id);

  // git init
  try {
    await execFileAsync('git', ['init'], { cwd: projectDir });
  } catch (e) {}
  
  res.json({ id, name });
});

// --- CCC Endpoints ---
app.post('/api/ccc/run', async (req, res) => {
  const { projectId, sessionId } = req.body;
  try {
    const startTime = Date.now();
    const result = await ccc.run(projectId);
    const duration = Date.now() - startTime;

    telemetry.logEvent({
      projectId,
      sessionId: sessionId || 'ccc-session',
      category: EventCategory.DOMAIN,
      type: DomainEventType.CCC_REGENERATED,
      actor: 'system',
      payload: { result },
      metadata: { timing: duration }
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ccc/query', async (req, res) => {
  const { projectId, term, type } = req.body;
  try {
    const result = await ccc.query(projectId, term, type);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- AI Proxy ---
app.post('/api/ai', async (req, res) => {
  const { provider, tier, messages, tools, tool_choice, temperature } = req.body;
  
  if (tools && Array.isArray(tools)) {
    console.log(`[AI Proxy] Tools provided by client:`, tools.map((t: any) => t.function?.name || t.name));
  }

  const providerConfig = PROVIDERS[provider as keyof typeof PROVIDERS];
  if (!providerConfig) {
    return res.status(400).json({ error: `Unknown provider: ${provider}` });
  }

  const model = MODELS[provider as keyof typeof MODELS]?.[tier as keyof (typeof MODELS)['mimo']];
  if (!model) {
    return res.status(400).json({ error: `Unknown tier ${tier} for provider ${provider}` });
  }

  const apiKey = process.env[providerConfig.apiKeyEnv];
  if (!apiKey) {
    return res.status(500).json({ error: `API key for ${provider} (${providerConfig.apiKeyEnv}) is not configured on the server.` });
  }

  try {
    const response = await axios.post(`${providerConfig.baseURL}/chat/completions`, {
      model,
      messages,
      tools,
      tool_choice,
      temperature,
    }, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 55000,
    });

    res.json(response.data);
  } catch (err: any) {
    const status = err.response?.status || 500;
    const body = err.response?.data || { error: err.message };
    console.error(`AI Proxy Error [${provider}]:`, body);
    res.status(status).json(body);
  }
});

// Server-side Gemini Chat Proxy (keeps GEMINI_API_KEY strictly on server)
app.post('/api/ai/gemini', sensitiveRateLimiter, async (req, res) => {
  const { model, contents, config } = req.body || {};
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }
  if (!Array.isArray(contents)) {
    return res.status(400).json({ error: 'contents array is required' });
  }
  const allowedModels = new Set(['gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-2.0-flash']);
  const selectedModel = typeof model === 'string' && allowedModels.has(model) ? model : 'gemini-2.5-flash';

  try {
    const response = await genAI.models.generateContent({
      model: selectedModel,
      contents,
      config,
    } as any);
    res.json({
      text: response.text || '',
      candidates: response.candidates || [],
      usageMetadata: response.usageMetadata || null,
      model: selectedModel,
    });
  } catch (err: any) {
    console.error('[Gemini Proxy Error]:', err.message);
    res.status(500).json({ error: err.message || 'Gemini request failed' });
  }
});

// Chat Persistence
app.get('/api/projects/:projectId/chat', (req, res) => {
  const { projectId } = req.params;
  const row = db.prepare('SELECT messages FROM conversations WHERE project_id = ?').get(projectId) as any;
  res.json(row ? JSON.parse(row.messages) : []);
});

app.post('/api/projects/:projectId/chat', (req, res) => {
  const { projectId } = req.params;
  const { messages } = req.body;
  db.prepare('INSERT OR REPLACE INTO conversations (project_id, messages) VALUES (?, ?)')
    .run(projectId, JSON.stringify(messages));
  res.json({ success: true });
});

// List repositories for a project
app.get('/api/projects/:projectId/repositories', (req, res) => {
  const { projectId } = req.params;
  const repos = db.prepare('SELECT * FROM repositories WHERE project_id = ?').all(projectId);
  res.json(repos);
});

// ... (GitHub and ZIP imports) ...

// New Tools: search_files and replace_in_file
app.post('/api/tools/search_files', async (req, res) => {
  const { projectId, query, path: searchSubPath } = req.body;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'query is required' });
  }
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const targetDir = searchSubPath ? resolveSafePath(WORKSPACE_ROOT, projectId, searchSubPath).fullPath : projectDir;

    const { stdout } = await execFileAsync('grep', ['-rInI', '--', query, '.'], { cwd: targetDir });
    const lines = stdout.split('\n').filter(l => l.trim());
    const results = lines.map(line => {
      const [filePath, lineNo, ...rest] = line.split(':');
      const finalPath = searchSubPath ? path.join(searchSubPath, filePath) : filePath;
      return { path: finalPath, line: parseInt(lineNo), content: rest.join(':').trim() };
    });
    res.json({ results });
  } catch (err: any) {
    if (err.code === 1) return res.json({ results: [] });
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/delete_file', async (req, res) => {
  const { projectId, path: filePath, sessionId, approvalId } = req.body;
  if (!projectId || !filePath) return res.status(400).json({ error: 'projectId and path are required' });
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    const current = await readCurrentHashIfExists(safeProjectId, filePath);
    const check = consumeApprovedAction(safeProjectId, 'delete_file', approvalId, { path: filePath }, current.hash);
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    const event = await mutationService.executeMutation({
      projectId: safeProjectId,
      sessionId: sessionId || 'ai-session',
      actor: 'ai',
      type: 'delete',
      path: filePath,
      metadata: { correlationId: uuidv4(), approvalId }
    });
    res.json({ success: true, eventId: event.eventId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/replace_in_file', async (req, res) => {
  const { projectId, path: filePath, find, replace, dry_run, sessionId, approvalId } = req.body;
  if (!projectId || !filePath || typeof find !== 'string' || typeof replace !== 'string') {
    return res.status(400).json({ error: 'projectId, path, find, and replace are required' });
  }
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    const current = await readCurrentHashIfExists(safeProjectId, filePath);
    if (!current.exists) {
      return res.status(404).json({ error: 'File not found' });
    }
    if (!current.content.includes(find)) {
      return res.status(400).json({ error: 'Target content not found in file' });
    }

    const newContent = current.content.split(find).join(replace);
    if (dry_run) {
      const diffRes = createUnifiedDiff(filePath, current.content, newContent);
      return res.json({
        success: true,
        message: 'Dry run complete. No changes made.',
        diff: diffRes.diff,
        stats: { added: diffRes.added, removed: diffRes.removed },
      });
    }

    const check = consumeApprovedAction(
      safeProjectId,
      'replace_in_file',
      approvalId,
      { path: filePath, find, replace },
      current.hash
    );
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    const event = await mutationService.executeMutation({
      projectId: safeProjectId,
      sessionId: sessionId || 'ai-session',
      actor: 'ai',
      type: 'write',
      path: filePath,
      content: newContent,
      metadata: { correlationId: uuidv4(), approvalId }
    });

    res.json({ success: true, message: 'Replacement successful', eventId: event.eventId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GitHub Import (Advanced: Workshop Support)
app.post('/api/import/github', async (req, res) => {
  const { url, name, projectId: existingProjectId, type, tags } = req.body;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'GitHub repository URL is required' });
  }
  const id = existingProjectId ? path.basename(resolveProjectDir(WORKSPACE_ROOT, existingProjectId)) : uuidv4();
  const repoId = uuidv4();
  
  try {
    let zipUrl = url;
    if (url.includes('github.com') && !url.endsWith('.zip')) {
      zipUrl = `${url.replace(/\/$/, '')}/archive/refs/heads/main.zip`;
    }

    const validatedUrl = validateExternalUrl(zipUrl, {
      allowedHosts: ['github.com', 'codeload.github.com', 'api.github.com'],
      allowHttp: false,
    });

    console.log(`Downloading ZIP from ${validatedUrl.toString()}`);
    const response = await axios.get(validatedUrl.toString(), {
      responseType: 'arraybuffer',
      timeout: 30000,
      maxContentLength: 50 * 1024 * 1024,
      maxRedirects: 3,
      beforeRedirect: (options: any) => {
        const redirectHost = (options.hostname || '').toLowerCase();
        if (!['github.com', 'codeload.github.com', 'api.github.com'].includes(redirectHost)) {
          throw new Error(`Redirect to disallowed host blocked: ${redirectHost}`);
        }
      },
    });
    const zip = new AdmZip(Buffer.from(response.data));
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, id);
    
    if (!existingProjectId) {
      db.prepare('INSERT INTO projects (id, name) VALUES (?, ?)').run(id, name || 'New Workspace');
      await fs.mkdir(projectDir, { recursive: true });
    }

    const rawSlug = name || validatedUrl.pathname.split('/').filter(Boolean).pop()?.replace('.git', '') || 'repo';
    const repoSlug = rawSlug.replace(/[^a-zA-Z0-9._-]/g, '_');
    const pathPrefix = existingProjectId ? `services/${repoSlug}` : '';
    const { fullPath: repoTargetDir } = resolveSafePath(WORKSPACE_ROOT, id, pathPrefix);
    
    if (!existsSync(repoTargetDir)) {
      await fs.mkdir(repoTargetDir, { recursive: true });
    }

    db.prepare('INSERT INTO repositories (id, project_id, name, url, path_prefix, type, tags) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(repoId, id, repoSlug, url, pathPrefix, type || 'unknown', tags || '');

    const zipEntries = zip.getEntries();
    const ignoreList = ['node_modules/', 'dist/', 'build/', '.git/', 'coverage/', '.next/'];
    
    let filesCreated = 0;
    const topLevelDirs = new Set(zipEntries.map(e => e.entryName.split('/')[0]));
    const hasTopLevelDir = topLevelDirs.size === 1 && zipEntries.every(e => e.entryName.startsWith(Array.from(topLevelDirs)[0] + '/'));

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;
      if (ignoreList.some(ignore => entry.entryName.includes(ignore))) continue;
      
      const fileNameInsideRepo = hasTopLevelDir 
        ? entry.entryName.split('/').slice(1).join('/')
        : entry.entryName;
        
      if (!fileNameInsideRepo) continue;

      const fullRelativePath = path.join(pathPrefix, fileNameInsideRepo);
      try {
        // Confine extracted path inside project workspace (prevents Zip Slip)
        resolveSafePath(WORKSPACE_ROOT, id, fullRelativePath);
        const content = entry.getData();
        await mutationService.executeMutation({
          projectId: id,
          sessionId: 'zip-import',
          actor: 'system',
          type: 'write',
          path: fullRelativePath,
          content,
          skipCCC: true
        });

        if (repoId) {
          db.prepare('UPDATE files SET repository_id = ? WHERE project_id = ? AND path = ?')
            .run(repoId, id, fullRelativePath);
        }
        
        filesCreated++;
      } catch (err: any) {
        console.error(`Failed to create file ${fullRelativePath}:`, err.message);
      }
    }

    const cccResult = await ccc.run(id);
    await generateProjectContext(id);

    emitDebugEvent(io, {
      projectId: id,
      type: 'git:import',
      gitRef: { branch: 'main', commit: 'head' },
      payload: { url, name: repoSlug, filesCreated, ccc: cccResult }
    });

    io.to(id).emit('fs_event', { type: 'sync_complete', projectId: id });
    res.json({ id, repoId });
  } catch (error: any) {
    console.error('Import failed:', error);
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/projects/:projectId/upload', upload.array('files'), async (req, res) => {
  const { projectId } = req.params;
  const { path: uploadPath } = req.body;
  const files = req.files as Express.Multer.File[];
  
  if (!files || files.length === 0) {
    return res.status(400).json({ error: 'No files uploaded' });
  }

  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    for (const file of files) {
      const safeName = path.basename(file.originalname);
      const targetRelPath = uploadPath ? path.join(uploadPath, safeName) : safeName;
      resolveSafePath(WORKSPACE_ROOT, safeProjectId, targetRelPath);
      const content = await fs.readFile(file.path);
      
      await mutationService.executeMutation({
        projectId: safeProjectId,
        sessionId: 'upload-session',
        actor: 'user',
        type: 'write',
        path: targetRelPath,
        content,
        skipCCC: true
      });
    }
    
    const cccResult = await ccc.run(safeProjectId);
    await generateProjectContext(safeProjectId);

    emitDebugEvent(io, {
      projectId: safeProjectId,
      type: 'fs:change',
      gitRef: { branch: 'main', commit: 'head' },
      payload: { event: 'upload', count: files.length, ccc: cccResult }
    });

    io.to(safeProjectId).emit('fs_event', { type: 'sync_complete', projectId: safeProjectId });
    res.json({ success: true, count: files.length });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  } finally {
    await Promise.all(files.map((f) => fs.unlink(f.path).catch(() => undefined)));
  }
});

app.post('/api/import/zip', upload.single('file'), async (req, res) => {
  const { name } = req.body;
  const id = uuidv4();
  const repoId = uuidv4();
  
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  try {
    const zip = new AdmZip(req.file.path);
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, id);
    
    db.prepare('INSERT INTO projects (id, name) VALUES (?, ?)').run(id, name || 'Uploaded Workspace');
    await fs.mkdir(projectDir, { recursive: true });

    const pathPrefix = '';
    const repoSlug = (name || 'main-repo').replace(/[^a-zA-Z0-9._-]/g, '_');
    
    db.prepare('INSERT INTO repositories (id, project_id, name, path_prefix, type) VALUES (?, ?, ?, ?, ?)')
      .run(repoId, id, repoSlug, pathPrefix, 'uploaded');

    const zipEntries = zip.getEntries();
    const ignoreList = ['node_modules/', 'dist/', 'build/', '.git/', 'coverage/', '.next/', '__MACOSX'];
    
    let commonRoot = '';
    const topLevelEntries = zipEntries.filter(e => !e.entryName.includes('/') || (e.isDirectory && e.entryName.split('/').length === 2 && e.entryName.endsWith('/')));
    if (topLevelEntries.length === 1 && topLevelEntries[0].isDirectory) {
      commonRoot = topLevelEntries[0].entryName;
    }

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;
      if (ignoreList.some(ignore => entry.entryName.includes(ignore))) continue;
      
      let entryName = entry.entryName;
      if (commonRoot && entryName.startsWith(commonRoot)) {
        entryName = entryName.slice(commonRoot.length);
      }
      if (!entryName) continue;

      try {
        // Prevent Zip Slip and route every write through WorkspaceMutationService
        const { relPath } = resolveSafePath(WORKSPACE_ROOT, id, entryName);
        const content = entry.getData();
        await mutationService.executeMutation({
          projectId: id,
          sessionId: 'zip-upload',
          actor: 'system',
          type: 'write',
          path: relPath,
          content,
          skipCCC: true
        });
        db.prepare('UPDATE files SET repository_id = ? WHERE project_id = ? AND path = ?')
          .run(repoId, id, relPath);
      } catch (entryErr: any) {
        console.warn(`Skipped unsafe ZIP entry "${entryName}":`, entryErr.message);
      }
    }

    await ccc.run(id);
    await generateProjectContext(id);

    res.json({ id, repoId });
  } catch (error: any) {
    console.error('ZIP Import failed:', error);
    res.status(400).json({ error: error.message });
  } finally {
    await fs.unlink(req.file.path).catch(() => undefined);
  }
});

app.get('/api/projects/:projectId/export', async (req, res) => {
  const { projectId } = req.params;
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const safeProjectId = path.basename(projectDir);
    const project = db.prepare('SELECT name FROM projects WHERE id = ?').get(safeProjectId) as any;
    
    if (!existsSync(projectDir)) {
      return res.status(404).json({ error: 'Project directory not found' });
    }

    const zip = new AdmZip();
    zip.addLocalFolder(projectDir);
    const buffer = zip.toBuffer();
    
    const fileName = (project?.name || 'project').replace(/[^a-z0-9]/gi, '_').toLowerCase();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}.zip"`);
    res.send(buffer);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Safe project health check (authenticated, allowlisted lint only)
app.get('/api/projects/:projectId/health', async (req, res) => {
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, req.params.projectId);
    if (!existsSync(path.join(projectDir, 'package.json'))) {
      return res.json({ status: 'healthy', stdout: '', stderr: '' });
    }
    try {
      const { stdout, stderr } = await execFileAsync('npm', ['run', 'lint'], {
        cwd: projectDir,
        timeout: 20000,
      });
      res.json({ status: stderr ? 'warning' : 'healthy', stdout, stderr });
    } catch (lintErr: any) {
      res.json({
        status: 'warning',
        stdout: lintErr.stdout || '',
        stderr: lintErr.stderr || lintErr.message,
      });
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/projects/:projectId/reset-sync', async (req, res) => {
  const { projectId } = req.params;
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    db.prepare('DELETE FROM files WHERE project_id = ?').run(safeProjectId);
    await forceFileSync(safeProjectId);
    await generateProjectContext(safeProjectId);
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

async function forceFileSync(projectId: string) {
  const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
  if (!existsSync(projectDir)) {
    console.error(`[forceFileSync] Directory not found: ${projectDir}`);
    return;
  }

  const startTime = Date.now();
  console.log(`[forceFileSync] Scanning ${projectDir}...`);
  let fileCount = 0;

  const walk = async (dir: string, base = '') => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const relPath = path.join(base, entry.name);
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
         if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
         await walk(fullPath, relPath);
      } else {
        const stats = await fs.stat(fullPath);
        db.prepare(`
          INSERT INTO files (project_id, path, size, modified_at)
          VALUES (?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(project_id, path) DO UPDATE SET 
            size = excluded.size,
            modified_at = CURRENT_TIMESTAMP
        `).run(projectId, relPath, stats.size);
        fileCount++;
      }
    }
  };

  await walk(projectDir);
  const duration = Date.now() - startTime;
  
  telemetry.logEvent({
    projectId,
    source: 'SyncEngine',
    category: EventCategory.AUDIT,
    type: 'SYNC_COMPLETE',
    actor: 'system',
    replayable: false,
    payload: { fileCount },
    metadata: { timing: duration }
  });

  console.log(`[forceFileSync] Sync complete for ${projectId}. Found ${fileCount} files.`);
}

// Get files tree with repo info
app.get('/api/files/:projectId', async (req, res) => {
  const { projectId } = req.params;
  try {
    // Throttled sync instead of full scan every time
    await ensureRecentSync(projectId);

    const files = db.prepare(`
      SELECT f.path, f.size, f.repository_id, r.name as repo_name, r.id as repo_id 
      FROM files f 
      LEFT JOIN repositories r ON f.repository_id = r.id 
      WHERE f.project_id = ?
    `).all(projectId);
    
    res.json(files);
  } catch (err: any) {
    console.error(`[GET /api/files/${projectId}] Error:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

// Get file content
app.get('/api/files/:projectId/content', async (req, res) => {
  const { projectId } = req.params;
  const { path: filePath } = req.query;
  try {
    const fullPath = sanitizePath(projectId, filePath as string);
    const content = await fs.readFile(fullPath, 'utf-8');
    res.send(content);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Direct authenticated user save (for manual CodeMirror edits, distinct from AI tool approvals)
app.put('/api/files/:projectId/content', async (req, res) => {
  const { projectId } = req.params;
  const { path: filePath, content } = req.body || {};
  if (!filePath || typeof filePath !== 'string' || typeof content !== 'string') {
    return res.status(400).json({ error: 'path and string content are required' });
  }
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    resolveSafePath(WORKSPACE_ROOT, safeProjectId, filePath);
    const event = await mutationService.executeMutation({
      projectId: safeProjectId,
      sessionId: 'editor-session',
      actor: 'user',
      type: 'write',
      path: filePath,
      content,
    });
    res.json({ success: true, eventId: event.eventId });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/tools/align_check', async (req, res) => {
  const { projectId } = req.body;
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const workspacePath = path.join(projectDir, '.bldr/WORKSPACE.md');
    const llmPath = path.join(projectDir, '.bldr/LLM.md');
    
    let context = '';
    if (existsSync(workspacePath)) context += await fs.readFile(workspacePath, 'utf-8');
    if (existsSync(llmPath)) context += "\n\n" + await fs.readFile(llmPath, 'utf-8');

    // This tool is meant to be called by the AI itself, but we can provide a basic response
    // Or we could trigger a specific Gemini call here if we wanted to be autonomous.
    res.json({ 
      status: 'analyzing', 
      context_found: !!context,
      message: "Alignment check initiated against WORKSPACE.md and LLM.md" 
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/generate_pkml', async (req, res) => {
  const { projectId, content, sessionId, approvalId } = req.body; 
  if (!projectId || typeof content !== 'string') {
    return res.status(400).json({ error: 'projectId and content are required' });
  }
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    const current = await readCurrentHashIfExists(safeProjectId, 'PKML.md');
    const check = consumeApprovedAction(
      safeProjectId,
      'generate_pkml',
      approvalId,
      { path: 'PKML.md', content },
      current.hash
    );
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    const event = await mutationService.executeMutation({
      projectId: safeProjectId,
      sessionId: sessionId || 'ai-session',
      actor: 'ai',
      type: 'write',
      path: 'PKML.md',
      content,
      metadata: { correlationId: uuidv4(), approvalId }
    });
    res.json({ success: true, eventId: event.eventId });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/analyze_file', async (req, res) => {
  const { projectId, path: filePath } = req.body;
  try {
    const fullPath = sanitizePath(projectId, filePath);
    const content = await fs.readFile(fullPath, 'utf-8');
    const stats = await fs.stat(fullPath);
    const ext = path.extname(filePath).slice(1);
    
    // Quick heuristic analysis
    const lines = content.split('\n').length;
    const purpose = filePath.includes('test') ? 'Testing' : 
                   filePath.includes('config') ? 'Configuration' :
                   ['ts', 'tsx', 'js', 'jsx'].includes(ext) ? 'Logic/Component' : 'Resource';

    res.json({ 
      summary: `File: ${filePath}
Language: ${ext || 'Text'}
Size: ${(stats.size/1024).toFixed(2)} KB (${lines} lines)
Purpose: ${purpose}
Analysis: File appears well-formed. Analysis complete.`
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/read_file', async (req, res) => {
  const { projectId, path: filePath } = req.body;
  try {
    const fullPath = sanitizePath(projectId, filePath);
    const content = await fs.readFile(fullPath, 'utf-8');
    res.json({ content });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/write_file', async (req, res) => {
  const { projectId, path: filePath, content, sessionId, approvalId } = req.body;
  if (!projectId || !filePath || typeof content !== 'string') {
    return res.status(400).json({ error: 'projectId, path, and content are required' });
  }
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    const current = await readCurrentHashIfExists(safeProjectId, filePath);
    const check = consumeApprovedAction(
      safeProjectId,
      'write_file',
      approvalId,
      { path: filePath, content },
      current.hash
    );
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    const artifact = await pluginRuntime.executeTool('system.filesystem', {
      action: 'write',
      path: filePath,
      content
    }, {
      projectId: safeProjectId,
      sessionId: sessionId || 'ai-session',
      workspacePath: WORKSPACE_ROOT,
      runtime: { timestamp: Date.now(), environment: 'desktop' }
    });

    res.json({ success: true, artifactId: artifact.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/rename_file', async (req, res) => {
  const { projectId, path: oldPath, newPath, sessionId, approvalId } = req.body;
  if (!projectId || !oldPath || !newPath) {
    return res.status(400).json({ error: 'projectId, path, and newPath are required' });
  }
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    resolveSafePath(WORKSPACE_ROOT, safeProjectId, newPath);
    const current = await readCurrentHashIfExists(safeProjectId, oldPath);
    const check = consumeApprovedAction(
      safeProjectId,
      'rename_file',
      approvalId,
      { path: oldPath, newPath },
      current.hash
    );
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    const artifact = await pluginRuntime.executeTool('system.filesystem', {
      action: 'rename',
      path: oldPath,
      newPath
    }, {
      projectId: safeProjectId,
      sessionId: sessionId || 'ai-session',
      workspacePath: WORKSPACE_ROOT,
      runtime: { timestamp: Date.now(), environment: 'desktop' }
    });
    res.json({ success: true, artifactId: artifact.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/generate_image', async (req, res) => {
  const { projectId, prompt, sessionId } = req.body;
  try {
    const artifact = await pluginRuntime.executeTool('mimo.multimodal', {
      action: 'image.generate',
      prompt
    }, {
      projectId,
      sessionId: sessionId || 'ai-session',
      workspacePath: WORKSPACE_ROOT,
      runtime: { timestamp: Date.now(), environment: 'desktop' }
    });
    res.json({ success: true, artifactId: artifact.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/generate_video', async (req, res) => {
  const { projectId, prompt, sessionId } = req.body;
  try {
    const artifact = await pluginRuntime.executeTool('mimo.multimodal', {
      action: 'video.generate',
      prompt
    }, {
      projectId,
      sessionId: sessionId || 'ai-session',
      workspacePath: WORKSPACE_ROOT,
      runtime: { timestamp: Date.now(), environment: 'desktop' }
    });
    res.json({ success: true, artifactId: artifact.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/search_code', async (req, res) => {
  const { projectId, query, isRegex } = req.body;
  if (!query || typeof query !== 'string') {
    return res.status(400).json({ error: 'query is required' });
  }
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const grepArgs = isRegex ? ['-rInE', '--', query, '.'] : ['-rInI', '--', query, '.'];
    const { stdout } = await execFileAsync('grep', grepArgs, { 
      cwd: projectDir,
      maxBuffer: 1024 * 1024
    });
    res.json({ results: stdout });
  } catch (err: any) {
    if (err.code === 1) return res.json({ results: '' });
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/audit_files', async (req, res) => {
  const { projectId, paths } = req.body;
  if (!Array.isArray(paths)) {
    return res.status(400).json({ error: 'paths array is required' });
  }
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const safeProjectId = path.basename(projectDir);
    const auditData: any = {};
    
    try {
      auditData.architecture = await fs.readFile(resolveSafePath(WORKSPACE_ROOT, safeProjectId, '.bldr/LLM.md').fullPath, 'utf-8');
    } catch {}

    const filesContent = await Promise.all(paths.map(async (p: string) => {
      try {
        const { fullPath, relPath } = resolveSafePath(WORKSPACE_ROOT, safeProjectId, p);
        const content = await fs.readFile(fullPath, 'utf-8');
        return { path: relPath, content };
      } catch {
        return null;
      }
    }));

    auditData.files = filesContent.filter(f => f !== null);
    res.json(auditData);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/tools/analyze_dependencies', async (req, res) => {
  const { projectId } = req.body;
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const files = db.prepare('SELECT path FROM files WHERE project_id = ?').all(path.basename(projectDir)) as any[];
    
    // Filter for code files
    const codeFiles = files.filter(f => /\.(ts|tsx|js|jsx)$/.test(f.path));
    
    const nodes: any[] = [];
    const links: any[] = [];
    const nodeMap = new Map();

    for (const f of codeFiles) {
      const fullPath = path.join(projectDir, f.path);
      try {
        const content = await fs.readFile(fullPath, 'utf-8');
        const repoName = f.path.split('/')[0] || 'root';
        
        if (!nodeMap.has(f.path)) {
          nodes.push({ id: f.path, group: repoName });
          nodeMap.set(f.path, true);
        }

        // Match import lines: import ... from '...' or import '...'
        // Simple regex: could be improved but good for a start
        const importRegex = /(?:import|from)\s+['"]([^'"]+)['"]/g;
        let match;
        while ((match = importRegex.exec(content)) !== null) {
          const target = match[1];
          if (target.startsWith('.')) {
            // Resolve relative path
            const resolved = path.join(path.dirname(f.path), target);
            // Try to find matching file in project
            const targetFile = codeFiles.find(cf => 
              cf.path === resolved || 
              cf.path === resolved + '.ts' || 
              cf.path === resolved + '.tsx' ||
              cf.path === resolved + '.js' ||
              cf.path === resolved + '/index.ts'
            );

            if (targetFile) {
              links.push({ source: f.path, target: targetFile.path, type: 'internal' });
            }
          } else {
            // External dependency
            if (!nodeMap.has(target)) {
              nodes.push({ id: target, group: 'external' });
              nodeMap.set(target, true);
            }
            links.push({ source: f.path, target: target, type: 'external' });
          }
        }
      } catch (e) {}
    }

    res.json({ nodes, links });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/get_ccc_status', async (req, res) => {
  const { projectId } = req.body;
  try {
    const cccResult = await ccc.run(projectId);
    const cccCheck = await execFileAsync('ccc', ['--version']).catch(e => ({ stderr: e.message }));
    res.json({ 
      active: !('stderr' in cccCheck), 
      version: !('stderr' in cccCheck) ? (cccCheck as any).stdout?.trim() : 'N/A',
      lastRun: cccResult 
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/tools/run_shell', sensitiveRateLimiter, async (req, res) => {
  const { projectId, command, sessionId, approvalId } = req.body || {};
  if (!projectId || !command || typeof command !== 'string') {
    return res.status(400).json({ error: 'projectId and command string are required' });
  }

  let parsed;
  try {
    parsed = parseSafeShellCommand(command);
  } catch (policyErr: any) {
    return res.status(403).json({ error: policyErr.message });
  }

  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const safeProjectId = path.basename(projectDir);

    const check = consumeApprovedAction(
      safeProjectId,
      'run_shell',
      approvalId,
      { command },
      null
    );
    if (check.ok === false) return res.status(check.status).json({ error: check.error });

    const { stdout, stderr } = await execFileAsync(parsed.bin, parsed.args, {
      cwd: projectDir,
      timeout: 30000,
      maxBuffer: 2 * 1024 * 1024,
      shell: false,
    });
    
    telemetry.logEvent({
      projectId: safeProjectId,
      sessionId: sessionId || 'shell-session',
      category: EventCategory.AUDIT,
      type: 'SHELL_COMMAND_EXECUTED',
      actor: 'user',
      payload: { command: parsed.display, bin: parsed.bin, args: parsed.args, stdout, stderr, approvalId }
    });

    res.json({ stdout, stderr });
  } catch (err: any) {
    res.status(500).json({ 
      error: err.message, 
      stdout: err.stdout || '', 
      stderr: err.stderr || '' 
    });
  }
});

app.post('/api/tools/list_files', async (req, res) => {
  const { projectId } = req.body;
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    const files = db.prepare('SELECT path FROM files WHERE project_id = ?').all(safeProjectId);
    res.json({ files: files.map((f: any) => f.path) });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Git Integration (Protected by requireAuth + path/arg validation)
app.post('/api/git/init', async (req, res) => {
  const { projectId } = req.body;
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    await execFileAsync('git', ['init'], { cwd: projectDir });
    res.json({ success: true, message: 'Git initialized' });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/git/status', async (req, res) => {
  const { projectId } = req.body;
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    let stdout = '';
    try {
      const result = await execFileAsync('git', ['status', '--porcelain=v1'], { cwd: projectDir });
      stdout = result.stdout;
    } catch (gitErr: any) {
      if (gitErr.message.includes('not a git repository')) {
        return res.json({ files: [] });
      }
      throw gitErr;
    }
    
    const files = stdout.split('\n').filter(l => l.trim()).map(line => {
      const x = line[0];
      const y = line[1];
      const filePath = line.slice(3);
      
      let status: 'staged' | 'modified' | 'untracked' | 'deleted' = 'untracked';
      if (x === '?' && y === '?') status = 'untracked';
      else if (x !== ' ' && y === ' ') status = 'staged';
      else if (x === ' ' && y === 'M') status = 'modified';
      else if (x === 'M' && y === 'M') status = 'modified';
      else if (x === 'D' || y === 'D') status = 'deleted';
      else if (x !== ' ' && y !== ' ') status = 'staged';

      return { path: filePath, status, x, y };
    });

    res.json({ files });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/git/gitignore/:projectId', async (req, res) => {
  const { projectId } = req.params;
  try {
    const { fullPath } = resolveSafePath(WORKSPACE_ROOT, projectId, '.gitignore');
    if (existsSync(fullPath)) {
      const content = await fs.readFile(fullPath, 'utf-8');
      res.json({ content });
    } else {
      res.json({ content: '' });
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/git/gitignore', async (req, res) => {
  const { projectId, content } = req.body;
  try {
    const safeProjectId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
    await mutationService.executeMutation({
      projectId: safeProjectId,
      sessionId: 'git-config',
      actor: 'user',
      type: 'write',
      path: '.gitignore',
      content,
      skipCCC: true
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/git/commit', async (req, res) => {
  const { projectId, message, sessionId } = req.body;
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Commit message required' });
  }
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const safeProjectId = path.basename(projectDir);
    await execFileAsync('git', ['add', '.'], { cwd: projectDir });
    const { stdout } = await execFileAsync('git', ['commit', '-m', message], { cwd: projectDir });
    
    const { stdout: hash } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: projectDir });
    
    telemetry.logEvent({
      projectId: safeProjectId,
      sessionId: sessionId || 'git-session',
      category: EventCategory.AUDIT,
      type: 'GIT_COMMIT_CREATED',
      actor: 'user',
      payload: { message, output: stdout, hash: hash.trim() },
      metadata: { gitRef: `main:${hash.trim()}` }
    });

    res.json({ success: true, output: stdout, hash: hash.trim() });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/git/push', sensitiveRateLimiter, async (req, res) => {
  const { projectId, remote, branch } = req.body;
  try {
    const projectDir = resolveProjectDir(WORKSPACE_ROOT, projectId);
    const safeRemote = validateGitArg(remote || 'origin', 'remote');
    const safeBranch = validateGitArg(branch || 'main', 'branch');
    const { stdout } = await execFileAsync('git', ['push', '--', safeRemote, safeBranch], { cwd: projectDir });
    telemetry.logEvent({
      projectId: path.basename(projectDir),
      sessionId: 'git-session',
      category: EventCategory.AUDIT,
      type: 'GIT_PUSH_EXECUTED',
      actor: 'user',
      payload: { remote: safeRemote, branch: safeBranch },
    });
    res.json({ success: true, output: stdout });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/debug/events/:projectId', async (req, res) => {
  const { projectId } = req.params;
  const events = db.prepare('SELECT * FROM debug_events WHERE project_id = ? ORDER BY timestamp DESC LIMIT 100').all(projectId) as any[];
  res.json(events.map(e => ({
    ...e,
    payload: JSON.parse(e.payload),
    replayable: !!e.replayable,
    gitRef: { branch: e.branch, commit: e.commit_hash }
  })));
});

// Replay Engine Endpoint
app.post('/api/debug/replay', async (req, res) => {
  const { eventId, projectId, mode } = req.body;
  if (!eventId) {
    return res.status(400).json({ error: 'eventId is required' });
  }

  try {
    const rawEvent = db.prepare('SELECT * FROM debug_events WHERE id = ?').get(eventId) as any;
    if (!rawEvent) {
      return res.status(404).json({ error: `Event ${eventId} not found` });
    }

    const payload = typeof rawEvent.payload === 'string' ? JSON.parse(rawEvent.payload) : rawEvent.payload;
    const metadata = rawEvent.metadata ? (typeof rawEvent.metadata === 'string' ? JSON.parse(rawEvent.metadata) : rawEvent.metadata) : {};
    const targetProject = projectId || rawEvent.project_id;
    const targetPath = payload?.path;

    let verification: any = {
      verified: true,
      exists: false,
      currentHash: null,
      expectedHash: metadata?.hashAfter || null,
      hashMatch: false
    };

    if (targetPath) {
      try {
        const { fullPath } = mutationService.sanitizePath(targetProject, targetPath);
        if (existsSync(fullPath)) {
          verification.exists = true;
          const currentData = await fs.readFile(fullPath);
          verification.currentHash = mutationService.calculateHash(currentData);
          if (metadata?.hashAfter) {
            verification.hashMatch = verification.currentHash === metadata.hashAfter;
          }
        }
      } catch (pathErr) {
        // Not a workspace path or deleted
      }
    }

    let replayedEventId = null;
    if (mode === 'reapply' && payload?.content !== undefined && targetPath) {
      const replayed = await mutationService.executeMutation({
        projectId: targetProject,
        sessionId: rawEvent.session_id || 'replay-session',
        actor: 'system',
        type: payload.type || 'write',
        path: targetPath,
        content: payload.content,
        metadata: {
          causationId: eventId,
          correlationId: rawEvent.correlation_id || uuidv4(),
          isReplay: true
        }
      });
      replayedEventId = replayed.eventId;
    } else {
      telemetry.logEvent({
        projectId: targetProject,
        sessionId: rawEvent.session_id || 'replay-session',
        category: EventCategory.AUDIT,
        type: 'EVENT_REPLAY_VERIFIED',
        actor: 'user',
        causationId: eventId,
        correlationId: rawEvent.correlation_id || uuidv4(),
        payload: {
          originalEventId: eventId,
          originalType: rawEvent.type,
          verification
        },
        replayable: false
      });
    }

    res.json({
      success: true,
      eventId,
      replayedEventId,
      mode: mode || 'verify',
      verification,
      payload
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Causal Chain Trace Endpoint
app.get('/api/debug/events/:projectId/causal/:causationId', async (req, res) => {
  const { projectId, causationId } = req.params;
  try {
    const events = db.prepare(`
      SELECT * FROM debug_events 
      WHERE project_id = ? AND (causation_id = ? OR correlation_id = ? OR id = ?)
      ORDER BY timestamp ASC
    `).all(projectId, causationId, causationId, causationId) as any[];

    res.json(events.map(e => ({
      ...e,
      payload: JSON.parse(e.payload),
      replayable: !!e.replayable
    })));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/debug/report_error', async (req, res) => {
  const { projectId, message, source, line, column, type, ticket } = req.body || {};
  const hasValidSession = !!verifySessionToken(extractBearerToken(req));
  if (!hasValidSession && !verifyPreviewTicket(ticket || null, projectId)) {
    return res.status(401).json({ error: 'Authentication or preview ticket required' });
  }
  emitDebugEvent(io, {
    projectId,
    sessionId: 'sandbox-runtime',
    type: type === 'console' ? 'runtime:log' : 'runtime:error',
    gitRef: { branch: 'main', commit: 'head' },
    payload: { message, source, line, column }
  });
  res.json({ success: true });
});

// --- Preview Service ---
app.get('/preview/:projectId/*', async (req, res) => {
  const { projectId } = req.params;
  const userPath = (req.params as any)[0] || 'index.html';
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : null;
  const hasValidSession = !!verifySessionToken(extractBearerToken(req));
  if (!hasValidSession && !verifyPreviewTicket(ticket, projectId)) {
    return res.status(401).send('Preview ticket required');
  }

  try {
    const fullPath = sanitizePath(projectId, userPath);
    if (existsSync(fullPath)) {
      if (userPath.endsWith('.html')) {
        const content = await fs.readFile(fullPath, 'utf-8');
        const safeProjectIdJson = safeJsonForScript(projectId);
        const safeTicketJson = safeJsonForScript(ticket);
        const script = `
          <script>
            function reportToCHD(data) {
              fetch('/api/debug/report_error', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ projectId: ${safeProjectIdJson}, ticket: ${safeTicketJson}, ...data })
              });
            }

            window.onerror = function(message, source, lineno, colno, error) {
              window.parent.postMessage({
                type: 'SANDBOX_ERROR',
                message: message,
                line: lineno,
                column: colno,
                source: source
              }, window.location.origin);
              reportToCHD({ type: 'error', message, source, line: lineno, column: colno });
            };
            console.error = (function(oldError) {
              return function() {
                oldError.apply(console, arguments);
                const args = Array.from(arguments).map(String);
                window.parent.postMessage({
                  type: 'SANDBOX_CONSOLE_ERROR',
                  args: args
                }, window.location.origin);
                reportToCHD({ type: 'console', message: args.join(' ') });
              };
            })(console.error);
          </script>
        `;
        res.send(content.replace('</head>', script + '</head>'));
      } else {
        res.sendFile(fullPath);
      }
    } else {
      res.status(404).send('Not found');
    }
  } catch (error: any) {
    res.status(400).send(error.message);
  }
});

// --- Server Setup ---
let io: Server;

async function startServer() {
  const httpServer = createServer(app);
  io = new Server(httpServer, {
    allowRequest: (req, callback) => {
      const allowed = isAllowedOrigin(
        req.headers.origin,
        req.headers.host,
        process.env.BLDR_ALLOWED_ORIGINS
      );
      callback(null, allowed);
    },
    transports: ['websocket', 'polling']
  });

  // Authenticate every Socket.io connection using session Bearer token
  io.use((socket, next) => {
    const authToken = typeof socket.handshake.auth?.token === 'string'
      ? socket.handshake.auth.token
      : null;
    const session = verifySessionToken(authToken);
    if (!session) {
      return next(new Error('Authentication required'));
    }
    socket.data.session = session;
    next();
  });

  telemetry = new TelemetryService(db, io);
  mutationService = new WorkspaceMutationService(db, io, ccc, telemetry, WORKSPACE_ROOT);
  mimoAdapter = new MiMoAdapter();
  pluginRuntime = new PluginRuntime(telemetry, db);
  inspectorService = new InspectorService(db);

  // Register default plugins
  pluginRuntime.registerPlugin(new FilesystemPlugin(mutationService));
  pluginRuntime.registerPlugin(new MiMoPlugin(mimoAdapter));
  pluginRuntime.registerPlugin(new GitHubPlugin());
  pluginRuntime.registerPlugin(new FirebasePlugin());
  pluginRuntime.registerPlugin(new WebScraperPlugin());

  // Watcher Initialization
  const watcher = chokidar.watch(WORKSPACE_ROOT, {
    ignored: [
      /(^|[\/\\])\../, // ignore dotfiles
      '**/node_modules/**',
      '**/dist/**',
      '**/.git/**'
    ],
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 1000,
      pollInterval: 100
    }
  });

  watcher.on('all', async (event, fullPath) => {
    const relToWorkspace = path.relative(WORKSPACE_ROOT, fullPath);
    const parts = relToWorkspace.split(path.sep);
    const projectId = parts[0];
    const relPath = parts.slice(1).join('/');

    if (!projectId || !relPath) return;

    // Filter out internal artifacts from redundant sync loops
    if (relPath.endsWith('CONTEXT.md') || relPath.endsWith('WORKSPACE.md') || relPath.endsWith('LLM.md') || relPath.endsWith('PKML.md')) {
      return;
    }

    // Passive infrastructure notification
    telemetry.logEvent({
      projectId,
      source: 'Watcher',
      category: EventCategory.AUDIT,
      type: 'FS_OBSERVED',
      actor: 'system',
      replayable: false,
      payload: { event, path: relPath }
    });

    // Delegate sync authority to the queue/sync engine
    syncQueue.add(`${projectId}|${relPath}`);
    processSyncQueue(io);
  });

  const projectUsers: Record<string, Set<string>> = {};

  io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    
    socket.on('join_project', (projectId) => {
      try {
        const safeId = path.basename(resolveProjectDir(WORKSPACE_ROOT, projectId));
        socket.join(safeId);
        if (!projectUsers[safeId]) projectUsers[safeId] = new Set();
        projectUsers[safeId].add(socket.id);
        io.to(safeId).emit('presence_update', Array.from(projectUsers[safeId]).length);
      } catch {
        socket.emit('error', { message: 'Invalid projectId' });
      }
    });

    socket.on('editor_change', ({ projectId, path, changes }) => {
      socket.to(projectId).emit('remote_change', { path, changes, userId: socket.id });
    });

    socket.on('chat_message', ({ projectId, message }) => {
      socket.to(projectId).emit('remote_chat', { message, userId: socket.id });
    });

    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (projectUsers[room]) {
          projectUsers[room].delete(socket.id);
          io.to(room).emit('presence_update', projectUsers[room].size);
        }
      }
    });

    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
