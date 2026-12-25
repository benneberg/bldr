import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  hashPassword,
  verifyPassword,
  verifyPlaintextTimingSafe,
  generateSessionToken,
  hashSessionToken,
  computeApprovalFingerprint,
  validateProjectId,
  resolveProjectDir,
  resolveSafePath,
  createUnifiedDiff,
  validateExternalUrl,
  validateGitArg,
  parseSafeShellCommand,
  safeJsonForScript,
  isAllowedOrigin,
} from '../src/server/security';
import { WorkspaceMutationService } from '../src/services/WorkspaceMutationService';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures in temp dir
    }
  }
});

describe('Password & Session Helpers', () => {
  it('hashes and verifies passwords with unique random salts', () => {
    const hashA = hashPassword('correct-horse-battery-staple');
    const hashB = hashPassword('correct-horse-battery-staple');
    expect(hashA).not.toEqual(hashB);
    expect(hashA.startsWith('scrypt:')).toBe(true);
    expect(verifyPassword('correct-horse-battery-staple', hashA)).toBe(true);
    expect(verifyPassword('wrong-password', hashA)).toBe(false);
    expect(verifyPassword('test', 'invalid-format')).toBe(false);
  });

  it('compares plaintext secrets with timing-safe equality helper', () => {
    expect(verifyPlaintextTimingSafe('secret-123', 'secret-123')).toBe(true);
    expect(verifyPlaintextTimingSafe('secret-123', 'secret-124')).toBe(false);
    expect(verifyPlaintextTimingSafe('', 'secret-123')).toBe(false);
  });

  it('generates high-entropy session tokens and deterministic SHA-256 hashes', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).toHaveLength(64);
    expect(t1).not.toEqual(t2);
    expect(hashSessionToken(t1)).toHaveLength(64);
    expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
    expect(hashSessionToken(t1)).not.toBe(t1);
  });

  it('produces distinct approval fingerprints when target or payload changes', () => {
    const base = computeApprovalFingerprint('proj1', 'write_file', {
      path: 'src/index.ts',
      content: 'export const a = 1;',
    });
    const diffPath = computeApprovalFingerprint('proj1', 'write_file', {
      path: 'src/other.ts',
      content: 'export const a = 1;',
    });
    const diffContent = computeApprovalFingerprint('proj1', 'write_file', {
      path: 'src/index.ts',
      content: 'export const a = 2;',
    });
    const diffTool = computeApprovalFingerprint('proj1', 'run_shell', {
      command: 'npm run build',
    });
    expect(base).not.toBe(diffPath);
    expect(base).not.toBe(diffContent);
    expect(base).not.toBe(diffTool);
  });
});

describe('Path & Project Confinement', () => {
  it('validates project IDs and rejects traversal or separators', () => {
    expect(validateProjectId('my-project_1.0')).toBe('my-project_1.0');
    expect(() => validateProjectId('')).toThrow();
    expect(() => validateProjectId('..')).toThrow();
    expect(() => validateProjectId('../escape')).toThrow();
    expect(() => validateProjectId('a/b')).toThrow();
    expect(() => validateProjectId('a\\b')).toThrow();
    expect(() => validateProjectId('bad\0id')).toThrow();
  });

  it('allows valid files inside the project and blocks traversal and sibling-prefix escapes', () => {
    const root = makeTempDir('bldr-sec-root-');
    const proj1 = path.join(root, 'proj1');
    const proj10 = path.join(root, 'proj10');
    fs.mkdirSync(path.join(proj1, 'src'), { recursive: true });
    fs.mkdirSync(proj10, { recursive: true });
    fs.writeFileSync(path.join(proj10, 'secret.txt'), 'nope');

    expect(resolveProjectDir(root, 'proj1')).toBe(proj1);

    const safe = resolveSafePath(root, 'proj1', 'src/app.ts');
    expect(safe.fullPath).toBe(path.join(proj1, 'src', 'app.ts'));
    expect(safe.relPath).toBe(path.join('src', 'app.ts'));

    expect(() => resolveSafePath(root, 'proj1', '../proj10/secret.txt')).toThrow(/traversal/i);
    expect(() => resolveSafePath(root, 'proj1', '../../etc/passwd')).toThrow(/traversal/i);
    expect(() => resolveSafePath(root, 'proj1', '/etc/passwd')).toThrow(/traversal/i);
    expect(() => resolveSafePath(root, 'proj1', 'src/file\0.ts')).toThrow(/traversal/i);
  });

  it('blocks symlink escapes pointing outside the project directory', () => {
    const root = makeTempDir('bldr-sec-sym-');
    const outside = makeTempDir('bldr-sec-out-');
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj, { recursive: true });
    const outsideFile = path.join(outside, 'secret.txt');
    fs.writeFileSync(outsideFile, 'secret');

    const linkPath = path.join(proj, 'escape-link');
    fs.symlinkSync(outsideFile, linkPath);

    expect(() => resolveSafePath(root, 'proj', 'escape-link')).toThrow(/traversal/i);
  });
});

describe('Unified Diff Generator & Preview', () => {
  it('generates standard unified diff headers, hunk lines, and counts for modifications', () => {
    const before = 'line 1\nline 2\nline 3\nline 4\n';
    const after = 'line 1\nline TWO\nline 3\nline 4\nline 5\n';
    const result = createUnifiedDiff('src/demo.ts', before, after);

    expect(result.diff).toContain('--- a/src/demo.ts');
    expect(result.diff).toContain('+++ b/src/demo.ts');
    expect(result.diff).toContain('@@ ');
    expect(result.diff).toContain('-line 2');
    expect(result.diff).toContain('+line TWO');
    expect(result.diff).toContain('+line 5');
    expect(result.added).toBe(2);
    expect(result.removed).toBe(1);
    expect(result.truncated).toBe(false);
  });

  it('handles new files, deletions, and identical content cleanly', () => {
    const created = createUnifiedDiff('new.ts', '', 'hello\nworld');
    expect(created.diff).toContain('--- /dev/null');
    expect(created.added).toBe(2);
    expect(created.removed).toBe(0);

    const deleted = createUnifiedDiff('old.ts', 'gone\nsoon', '');
    expect(deleted.diff).toContain('+++ /dev/null');
    expect(deleted.added).toBe(0);
    expect(deleted.removed).toBe(2);

    const same = createUnifiedDiff('same.ts', 'abc', 'abc');
    expect(same.added).toBe(0);
    expect(same.removed).toBe(0);
    expect(same.diff).toContain('(no changes)');
  });

  it('returns real unified diffs from WorkspaceMutationService.previewMutation', async () => {
    const root = makeTempDir('bldr-mut-diff-');
    const proj = path.join(root, 'demo');
    fs.mkdirSync(proj, { recursive: true });
    fs.writeFileSync(path.join(proj, 'index.ts'), 'export const v = 1;\n');

    const svc = new WorkspaceMutationService({} as any, {} as any, {} as any, {} as any, root);
    const preview = await svc.previewMutation({
      projectId: 'demo',
      sessionId: 'sess-1',
      actor: 'ai',
      path: 'index.ts',
      content: 'export const v = 2;\nexport const ok = true;\n',
      type: 'write',
    });

    expect(preview.exists).toBe(true);
    expect(preview.hashBefore).toBeDefined();
    expect(preview.diff.diff).toContain('--- a/index.ts');
    expect(preview.diff.diff).toContain('+++ b/index.ts');
    expect(preview.diff.diff).toContain('-export const v = 1;');
    expect(preview.diff.diff).toContain('+export const v = 2;');
    expect(preview.diff.diff).toContain('+export const ok = true;');
  });
});

describe('External URL Validation', () => {
  it('allows public HTTPS URLs and enforces optional host allowlists', () => {
    const url = validateExternalUrl('https://github.com/user/repo', {
      allowedHosts: ['github.com', 'api.github.com'],
      allowHttp: false,
    });
    expect(url.hostname).toBe('github.com');

    expect(() =>
      validateExternalUrl('https://example.com/archive.zip', {
        allowedHosts: ['github.com'],
      })
    ).toThrow(/not permitted/i);

    expect(() =>
      validateExternalUrl('http://github.com/user/repo', {
        allowHttp: false,
      })
    ).toThrow();
  });

  it('blocks non-HTTP protocols, embedded credentials, loopback, private, and metadata targets', () => {
    const blocked = [
      'file:///etc/passwd',
      'ftp://example.com/file',
      'https://user:pass@example.com/path',
      'http://localhost:3000/api/projects',
      'http://sub.localhost/test',
      'http://127.0.0.1:8080/admin',
      'http://[::1]/secret',
      'http://[::ffff:127.0.0.1]/secret',
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://10.0.0.1/internal',
      'http://172.16.0.5/internal',
      'http://192.168.1.10/router',
      'http://100.64.0.1/internal',
      'http://my-service.local/status',
    ];

    for (const target of blocked) {
      expect(() => validateExternalUrl(target), `expected ${target} to be blocked`).toThrow();
    }
  });
});

describe('Git Argument Validation', () => {
  it('allows normal remote and branch names', () => {
    expect(validateGitArg('origin', 'remote')).toBe('origin');
    expect(validateGitArg('main', 'branch')).toBe('main');
    expect(validateGitArg('feature/auth-hardening_1', 'branch')).toBe('feature/auth-hardening_1');
  });

  it('blocks option flags, traversal sequences, and shell metacharacters', () => {
    expect(() => validateGitArg('--exec=sh', 'remote')).toThrow();
    expect(() => validateGitArg('-u', 'branch')).toThrow();
    expect(() => validateGitArg('main..other', 'branch')).toThrow();
    expect(() => validateGitArg('main;id', 'branch')).toThrow();
    expect(() => validateGitArg('main branch', 'branch')).toThrow();
    expect(() => validateGitArg('', 'remote')).toThrow();
  });
});

describe('Safe Shell Command Parser', () => {
  it('parses allowlisted read/build/test commands without invoking a shell', () => {
    expect(parseSafeShellCommand('npm run lint')).toEqual({
      bin: 'npm',
      args: ['run', 'lint'],
      display: 'npm run lint',
    });
    expect(parseSafeShellCommand('git status')).toEqual({
      bin: 'git',
      args: ['status'],
      display: 'git status',
    });
    expect(parseSafeShellCommand('ls -la src')).toEqual({
      bin: 'ls',
      args: ['-la', 'src'],
      display: 'ls -la src',
    });
    expect(parseSafeShellCommand('cat "src/app.ts"')).toEqual({
      bin: 'cat',
      args: ['src/app.ts'],
      display: 'cat src/app.ts',
    });
  });

  it('blocks chaining, redirection, substitution, non-allowlisted binaries, eval flags, and traversal', () => {
    const blocked = [
      'ls; whoami',
      'cat package.json | grep express',
      'npm test && id',
      'npm test || id',
      'echo `whoami`',
      'echo $(whoami)',
      'ls > out.txt',
      'cat < /etc/passwd',
      'rm -rf /',
      'curl https://evil.example',
      'bash -c "id"',
      'node -e "process.exit(1)"',
      'python3 -c "print(1)"',
      'find . -exec id {} ;',
      'find . -delete',
      'git push origin main',
      'cat ../secret.txt',
      'ls ~/Desktop',
    ];

    for (const cmd of blocked) {
      expect(() => parseSafeShellCommand(cmd), `expected "${cmd}" to be blocked`).toThrow();
    }
  });
});

describe('Script Escaping & Origin Checking', () => {
  it('escapes HTML-significant characters and Unicode line separators for inline scripts', () => {
    const encoded = safeJsonForScript('</script><img src=x onerror=1>&\u2028\u2029');
    expect(encoded).not.toContain('</script>');
    expect(encoded).not.toContain('<');
    expect(encoded).not.toContain('>');
    expect(encoded).not.toContain('&');
    expect(encoded).toContain('\\u003c/script\\u003e');
    expect(encoded).toContain('\\u0026');
    expect(encoded).toContain('\\u2028');
    expect(encoded).toContain('\\u2029');
  });

  it('validates same-host and explicitly allowed origins while rejecting foreign origins', () => {
    expect(isAllowedOrigin(undefined, 'localhost:3000')).toBe(true);
    expect(isAllowedOrigin('http://localhost:3000', 'localhost:3000')).toBe(true);
    expect(isAllowedOrigin('https://app.example.com', 'localhost:3000', 'https://app.example.com')).toBe(true);
    expect(isAllowedOrigin('https://evil.example.com', 'localhost:3000', 'https://app.example.com')).toBe(false);
    expect(isAllowedOrigin('not-a-url', 'localhost:3000')).toBe(false);
  });
});
