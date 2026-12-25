import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import net from 'net';
import type { Request, Response, NextFunction } from 'express';

// --- Password & Session Security ---

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const expected = Buffer.from(hexKey, 'hex');
    const derived = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

export function verifyPlaintextTimingSafe(candidate: string, expected: string): boolean {
  if (typeof candidate !== 'string' || typeof expected !== 'string') return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function computeSha256(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function computeApprovalFingerprint(
  projectId: string,
  tool: string,
  payload: Record<string, any>
): string {
  const canonical = JSON.stringify({
    projectId,
    tool,
    path: payload.path ?? null,
    newPath: payload.newPath ?? null,
    content: payload.content ?? null,
    find: payload.find ?? null,
    replace: payload.replace ?? null,
    command: payload.command ?? null,
  });
  return computeSha256(canonical);
}

// --- Path & Project ID Confinement ---

export function validateProjectId(projectId: string): string {
  if (!projectId || typeof projectId !== 'string') {
    throw new Error('Invalid projectId');
  }
  if (
    projectId.includes('\0') ||
    projectId.includes('/') ||
    projectId.includes('\\') ||
    projectId === '.' ||
    projectId === '..' ||
    projectId.includes('..')
  ) {
    throw new Error('Invalid projectId');
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(projectId)) {
    throw new Error('Invalid projectId');
  }
  return projectId;
}

function findNearestExistingPath(targetPath: string): string | null {
  let current = targetPath;
  while (true) {
    if (fs.existsSync(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export function resolveProjectDir(workspaceRoot: string, projectId: string): string {
  const safeId = validateProjectId(projectId);
  const rootResolved = path.resolve(workspaceRoot);
  const projectDir = path.resolve(rootResolved, safeId);
  if (projectDir !== rootResolved && !projectDir.startsWith(rootResolved + path.sep)) {
    throw new Error('Path traversal attempt blocked');
  }
  if (fs.existsSync(rootResolved) && fs.existsSync(projectDir)) {
    const realRoot = fs.realpathSync(rootResolved);
    const realProject = fs.realpathSync(projectDir);
    if (realProject !== realRoot && !realProject.startsWith(realRoot + path.sep)) {
      throw new Error('Path traversal attempt blocked');
    }
  }
  return projectDir;
}

export function resolveSafePath(
  workspaceRoot: string,
  projectId: string,
  userPath: string
): { fullPath: string; relPath: string; projectDir: string } {
  if (typeof userPath !== 'string' || userPath.includes('\0')) {
    throw new Error('Path traversal attempt blocked');
  }
  const projectDir = resolveProjectDir(workspaceRoot, projectId);
  const resolvedPath = path.resolve(projectDir, userPath);
  if (resolvedPath !== projectDir && !resolvedPath.startsWith(projectDir + path.sep)) {
    throw new Error('Path traversal attempt blocked');
  }

  // Symlink containment check against existing directory/file
  if (fs.existsSync(projectDir)) {
    const realProject = fs.realpathSync(projectDir);
    const nearest = findNearestExistingPath(resolvedPath);
    if (nearest) {
      const realNearest = fs.realpathSync(nearest);
      if (realNearest !== realProject && !realNearest.startsWith(realProject + path.sep)) {
        throw new Error('Path traversal attempt blocked');
      }
    }
  }

  return {
    fullPath: resolvedPath,
    relPath: path.relative(projectDir, resolvedPath),
    projectDir,
  };
}

// --- Unified Diff Generator ---

export interface UnifiedDiffResult {
  diff: string;
  added: number;
  removed: number;
  truncated: boolean;
}

type DiffOp = { type: 'equal' | 'insert' | 'delete'; line: string };

function computeLineOps(beforeLines: string[], afterLines: string[]): DiffOp[] {
  const n = beforeLines.length;
  const m = afterLines.length;

  // Guard against extreme memory/CPU on huge files
  if (n * m > 400_000) {
    return [
      ...beforeLines.map((line) => ({ type: 'delete' as const, line })),
      ...afterLines.map((line) => ({ type: 'insert' as const, line })),
    ];
  }

  const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (beforeLines[i] === afterLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (beforeLines[i] === afterLines[j]) {
      ops.push({ type: 'equal', line: beforeLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'delete', line: beforeLines[i] });
      i++;
    } else {
      ops.push({ type: 'insert', line: afterLines[j] });
      j++;
    }
  }
  while (i < n) {
    ops.push({ type: 'delete', line: beforeLines[i++] });
  }
  while (j < m) {
    ops.push({ type: 'insert', line: afterLines[j++] });
  }
  return ops;
}

export function createUnifiedDiff(
  filePath: string,
  beforeContent: string,
  afterContent: string,
  contextLines = 3
): UnifiedDiffResult {
  if (beforeContent === afterContent) {
    return {
      diff: `--- a/${filePath}\n+++ b/${filePath}\n(no changes)`,
      added: 0,
      removed: 0,
      truncated: false,
    };
  }

  const beforeLines = beforeContent === '' ? [] : beforeContent.replace(/\r\n/g, '\n').split('\n');
  const afterLines = afterContent === '' ? [] : afterContent.replace(/\r\n/g, '\n').split('\n');

  const ops = computeLineOps(beforeLines, afterLines);
  let added = 0;
  let removed = 0;
  for (const op of ops) {
    if (op.type === 'insert') added++;
    if (op.type === 'delete') removed++;
  }

  // Group changed indices into hunks with surrounding context
  const changedIndices: number[] = [];
  ops.forEach((op, idx) => {
    if (op.type !== 'equal') changedIndices.push(idx);
  });

  const ranges: Array<[number, number]> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    if (ranges.length === 0 || start > ranges[ranges.length - 1][1] + 1) {
      ranges.push([start, end]);
    } else {
      ranges[ranges.length - 1][1] = end;
    }
  }

  const headerOld = beforeContent === '' ? '/dev/null' : `a/${filePath}`;
  const headerNew = afterContent === '' ? '/dev/null' : `b/${filePath}`;
  const out: string[] = [`--- ${headerOld}`, `+++ ${headerNew}`];

  // Track 1-based line numbers
  let oldLine = 1;
  let newLine = 1;
  let opCursor = 0;

  for (const [start, end] of ranges) {
    while (opCursor < start) {
      const op = ops[opCursor++];
      if (op.type !== 'insert') oldLine++;
      if (op.type !== 'delete') newLine++;
    }
    const hunkOldStart = oldLine;
    const hunkNewStart = newLine;
    let hunkOldCount = 0;
    let hunkNewCount = 0;
    const hunkBody: string[] = [];

    for (let k = start; k <= end; k++) {
      const op = ops[k];
      if (op.type === 'equal') {
        hunkBody.push(` ${op.line}`);
        hunkOldCount++;
        hunkNewCount++;
        oldLine++;
        newLine++;
      } else if (op.type === 'delete') {
        hunkBody.push(`-${op.line}`);
        hunkOldCount++;
        oldLine++;
      } else {
        hunkBody.push(`+${op.line}`);
        hunkNewCount++;
        newLine++;
      }
    }
    opCursor = end + 1;
    out.push(`@@ -${hunkOldStart},${hunkOldCount} +${hunkNewStart},${hunkNewCount} @@`);
    out.push(...hunkBody);
  }

  const maxLines = 400;
  let truncated = false;
  let finalLines = out;
  if (out.length > maxLines) {
    finalLines = out.slice(0, maxLines);
    finalLines.push(`... (diff truncated: ${out.length - maxLines} more lines)`);
    truncated = true;
  }

  return {
    diff: finalLines.join('\n'),
    added,
    removed,
    truncated,
  };
}

// --- External URL Validation ---

function isPrivateOrReservedIp(ip: string): boolean {
  let normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    const tail = normalized.slice(7);
    if (net.isIP(tail) === 4) {
      normalized = tail;
    } else {
      // Node's URL parser normalizes ::ffff:127.0.0.1 to ::ffff:7f00:1
      const hexParts = tail.split(':');
      if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        normalized = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      } else {
        return true; // Fail closed on unusual IPv4-mapped representations
      }
    }
  }

  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (/^(0+:){7}0+$/.test(normalized) || /^(0+:){7}0*1$/.test(normalized)) return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (normalized.startsWith('fe80:')) return true; // link-local
    if (normalized.startsWith('ff')) return true; // multicast
    if (normalized.startsWith('64:ff9b:')) return true; // NAT64 well-known prefix
    return false;
  }

  return false;
}

export interface ExternalUrlOptions {
  allowedHosts?: string[];
  allowHttp?: boolean;
}

export function validateExternalUrl(rawUrl: string, options: ExternalUrlOptions = {}): URL {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('A valid HTTP/HTTPS URL is required');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('A valid HTTP/HTTPS URL is required');
  }

  const allowedProtocols = options.allowHttp === false ? ['https:'] : ['http:', 'https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new Error('A valid HTTP/HTTPS URL is required');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not allowed');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new Error('URL hostname is required');
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata.goog'
  ) {
    throw new Error('Requests to internal or local addresses are blocked');
  }

  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    throw new Error('Requests to private or reserved IP addresses are blocked');
  }

  if (options.allowedHosts && options.allowedHosts.length > 0) {
    const allowed = options.allowedHosts.map((h) => h.toLowerCase());
    if (!allowed.includes(hostname)) {
      throw new Error(`Host "${hostname}" is not permitted for this operation`);
    }
  }

  return parsed;
}

// --- Git Argument Validation ---

export function validateGitArg(value: string, fieldName: string): string {
  if (!value || typeof value !== 'string') {
    throw new Error(`Invalid ${fieldName}`);
  }
  if (value.startsWith('-')) {
    throw new Error(`Invalid ${fieldName}: options are not allowed`);
  }
  if (value.length > 128) {
    throw new Error(`Invalid ${fieldName}: exceeds maximum length`);
  }
  if (!/^[a-zA-Z0-9._\/-]+$/.test(value)) {
    throw new Error(`Invalid ${fieldName}: contains disallowed characters`);
  }
  if (value.includes('..') || value.includes('//')) {
    throw new Error(`Invalid ${fieldName}: contains invalid path sequence`);
  }
  return value;
}

// --- Safe Shell Command Parser (No Shell Interpolation) ---

export interface ParsedShellCommand {
  bin: string;
  args: string[];
  display: string;
}

const FORBIDDEN_SHELL_TOKENS = /[;&|`$<>()\n\r\0]/;

const ALLOWED_BINARIES = new Set([
  'npm',
  'npx',
  'node',
  'tsc',
  'vitest',
  'git',
  'ls',
  'cat',
  'head',
  'tail',
  'wc',
  'grep',
  'find',
  'pwd',
  'echo',
  'python3',
  'pytest',
]);

const ALLOWED_GIT_SUBCOMMANDS = new Set([
  'status',
  'log',
  'diff',
  'branch',
  'show',
  'rev-parse',
]);

const ALLOWED_NPM_SUBCOMMANDS = new Set([
  'install',
  'ci',
  'run',
  'test',
  'ls',
  'outdated',
]);

function tokenizeCommand(command: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else if (ch === '\\' && quote === '"' && i + 1 < command.length) {
        current += command[++i];
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }

  if (quote) {
    throw new Error('Unterminated quote in command');
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

export function parseSafeShellCommand(command: string): ParsedShellCommand {
  if (!command || typeof command !== 'string') {
    throw new Error('Command string is required');
  }
  const trimmed = command.trim();
  if (!trimmed) {
    throw new Error('Command string is required');
  }
  if (trimmed.length > 512) {
    throw new Error('Command exceeds maximum length');
  }
  if (FORBIDDEN_SHELL_TOKENS.test(trimmed)) {
    throw new Error('Command blocked: shell chaining, redirection, and substitution operators are not permitted');
  }

  const tokens = tokenizeCommand(trimmed);
  if (tokens.length === 0) {
    throw new Error('Command string is required');
  }

  const [bin, ...args] = tokens;
  if (!ALLOWED_BINARIES.has(bin)) {
    throw new Error(`Command "${bin}" is not in the allowed command list`);
  }

  if (bin === 'git') {
    const sub = args[0];
    if (!sub || !ALLOWED_GIT_SUBCOMMANDS.has(sub)) {
      throw new Error(`Git subcommand "${sub || ''}" is not permitted via command runner`);
    }
  }

  if (bin === 'npm') {
    const sub = args[0];
    if (!sub || !ALLOWED_NPM_SUBCOMMANDS.has(sub)) {
      throw new Error(`npm subcommand "${sub || ''}" is not permitted`);
    }
    if (sub === 'run' && (!args[1] || !/^[a-zA-Z0-9:_-]+$/.test(args[1]))) {
      throw new Error('Invalid npm script name');
    }
  }

  if (bin === 'node' && args.some((a) => a === '-e' || a === '--eval' || a === '-p' || a === '--print')) {
    throw new Error('Inline code evaluation flags are not permitted');
  }

  if (bin === 'python3' && args.some((a) => a === '-c')) {
    throw new Error('Inline code evaluation flags are not permitted');
  }

  if (bin === 'find' && args.some((a) => a === '-exec' || a === '-execdir' || a === '-ok' || a === '-delete')) {
    throw new Error('Mutating find flags are not permitted');
  }

  // Prevent obvious parent-dir escapes inside arguments
  for (const arg of args) {
    if (arg === '~' || arg.startsWith('~/') || /(^|\/)\.\.(\/|$)/.test(arg)) {
      throw new Error('Command blocked: parent directory or home traversal is not permitted');
    }
  }

  return {
    bin,
    args,
    display: [bin, ...args].join(' '),
  };
}

// --- Safe Inline Script Encoding ---

export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// --- Origin Check (No Wildcard CORS) ---

export function isAllowedOrigin(
  origin: string | undefined,
  requestHost: string | undefined,
  configuredOriginsEnv?: string
): boolean {
  if (!origin) return true; // Non-browser / same-origin requests without Origin header
  try {
    const parsedOrigin = new URL(origin);
    if (requestHost && parsedOrigin.host.toLowerCase() === requestHost.toLowerCase()) {
      return true;
    }
    if (configuredOriginsEnv) {
      const allowedList = configuredOriginsEnv
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (allowedList.includes(origin.toLowerCase())) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

// --- In-Memory Sliding-Window Rate Limiter ---

export function createRateLimiter(options: { windowMs: number; max: number; message?: string }) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const timestamps = (hits.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= options.max) {
      res.status(429).json({
        error: options.message || 'Too many requests. Please wait before trying again.',
      });
      return;
    }

    timestamps.push(now);
    hits.set(key, timestamps);

    // Opportunistic cleanup so map stays bounded
    if (hits.size > 1000) {
      for (const [k, v] of hits.entries()) {
        const fresh = v.filter((t) => t > cutoff);
        if (fresh.length === 0) hits.delete(k);
        else hits.set(k, fresh);
      }
    }

    next();
  };
}
