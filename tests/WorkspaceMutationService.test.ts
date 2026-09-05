import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { WorkspaceMutationService } from '../src/services/WorkspaceMutationService.js';
import { TelemetryService } from '../src/services/TelemetryService.js';
import { CCCService } from '../src/services/cccService.js';

describe('WorkspaceMutationService', () => {
  let db: any;
  let io: any;
  let ccc: any;
  let telemetry: TelemetryService;
  let service: WorkspaceMutationService;
  let tempDir: string;
  const projectId = 'test-project';

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bldr-test-'));
    db = new Database(':memory:');
    
    db.exec(`
      CREATE TABLE files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id TEXT,
        repository_id TEXT,
        path TEXT,
        size INTEGER,
        hash TEXT,
        modified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(project_id, path)
      );
      CREATE TABLE debug_events (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        session_id TEXT,
        correlation_id TEXT,
        causation_id TEXT,
        category TEXT,
        type TEXT,
        actor TEXT,
        branch TEXT,
        commit_hash TEXT,
        payload TEXT,
        metadata TEXT,
        replayable INTEGER,
        timestamp INTEGER
      );
      CREATE TABLE fs_mutations (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        path TEXT,
        diff TEXT,
        hash_before TEXT,
        hash_after TEXT,
        timestamp INTEGER
      );
    `);

    io = { 
      emit: vi.fn(),
      to: vi.fn().mockReturnValue({ emit: vi.fn() })
    };
    ccc = { run: vi.fn().mockResolvedValue({ status: 'success' }) };
    telemetry = new TelemetryService(db, io);
    service = new WorkspaceMutationService(db, io, ccc as unknown as CCCService, telemetry, tempDir);

    await fs.mkdir(path.join(tempDir, projectId), { recursive: true });
  });

  afterEach(async () => {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch (e) {}
    db.close();
  });

  describe('Path Sanitization & Security', () => {
    it('allows valid relative paths inside the workspace', () => {
      const { fullPath, relPath } = service.sanitizePath(projectId, 'src/index.ts');
      expect(relPath).toBe('src/index.ts');
      expect(fullPath).toBe(path.join(tempDir, projectId, 'src/index.ts'));
    });

    it('blocks directory traversal attempts using parent directories', () => {
      expect(() => {
        service.sanitizePath(projectId, '../../etc/passwd');
      }).toThrow(/Path traversal attempt blocked/);
    });

    it('blocks escaping via absolute paths outside project dir', () => {
      expect(() => {
        service.sanitizePath(projectId, '/etc/shadow');
      }).toThrow(/Path traversal attempt blocked/);
    });
  });

  describe('Hash Calculation', () => {
    it('computes sha256 checksums correctly', () => {
      const hash1 = service.calculateHash('hello world');
      const hash2 = service.calculateHash(Buffer.from('hello world'));
      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    });

    it('generates different hashes for different content', () => {
      const hash1 = service.calculateHash('content A');
      const hash2 = service.calculateHash('content B');
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('executeMutation & Concurrency Queue', () => {
    it('creates file and logs to database and fs_mutations', async () => {
      const event = await service.executeMutation({
        projectId,
        sessionId: 'test-session',
        actor: 'user',
        type: 'write',
        path: 'src/app.ts',
        content: 'console.log("test");'
      });

      expect(event).toBeDefined();
      expect(event.payload.path).toBe('src/app.ts');

      // Verify file written to disk
      const filePath = path.join(tempDir, projectId, 'src/app.ts');
      const diskContent = await fs.readFile(filePath, 'utf-8');
      expect(diskContent).toBe('console.log("test");');

      // Verify files table updated
      const fileRecord = db.prepare('SELECT * FROM files WHERE project_id = ? AND path = ?').get(projectId, 'src/app.ts') as any;
      expect(fileRecord).toBeDefined();
      expect(fileRecord.size).toBe('console.log("test");'.length);

      // Verify fs_mutations journal logged
      const journalRecord = db.prepare('SELECT * FROM fs_mutations WHERE path = ?').get('src/app.ts') as any;
      expect(journalRecord).toBeDefined();
      expect(journalRecord.hash_after).toBe(service.calculateHash('console.log("test");'));
      expect(journalRecord.hash_before).toBeNull();
    });

    it('serializes concurrent mutations sequentially without data race', async () => {
      const writes = [
        service.executeMutation({
          projectId,
          sessionId: 's1',
          actor: 'user',
          type: 'write',
          path: 'counter.txt',
          content: '1'
        }),
        service.executeMutation({
          projectId,
          sessionId: 's2',
          actor: 'ai',
          type: 'write',
          path: 'counter.txt',
          content: '2'
        }),
        service.executeMutation({
          projectId,
          sessionId: 's3',
          actor: 'system',
          type: 'write',
          path: 'counter.txt',
          content: '3'
        })
      ];

      await Promise.all(writes);

      const finalContent = await fs.readFile(path.join(tempDir, projectId, 'counter.txt'), 'utf-8');
      expect(finalContent).toBe('3');

      const mutationLogs = db.prepare('SELECT * FROM fs_mutations WHERE path = ? ORDER BY timestamp ASC').all('counter.txt') as any[];
      expect(mutationLogs.length).toBe(3);
    });

    it('deletes files and updates db & fs_mutations journal', async () => {
      await service.executeMutation({
        projectId,
        sessionId: 's1',
        actor: 'user',
        type: 'write',
        path: 'to-delete.txt',
        content: 'temp'
      });

      await service.executeMutation({
        projectId,
        sessionId: 's1',
        actor: 'user',
        type: 'delete',
        path: 'to-delete.txt'
      });

      const exists = await fs.access(path.join(tempDir, projectId, 'to-delete.txt')).then(() => true).catch(() => false);
      expect(exists).toBe(false);

      const fileRecord = db.prepare('SELECT * FROM files WHERE project_id = ? AND path = ?').get(projectId, 'to-delete.txt');
      expect(fileRecord).toBeUndefined();
    });
  });
});
