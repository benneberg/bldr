import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { WorkspaceMutationService } from '../src/services/WorkspaceMutationService.js';
import { TelemetryService } from '../src/services/TelemetryService.js';
import { CCCService } from '../src/services/cccService.js';
import { EventCategory, DomainEventType } from '../src/types/events.js';

describe('ReplayEngine & Causal Tracking', () => {
  let db: any;
  let io: any;
  let ccc: any;
  let telemetry: TelemetryService;
  let service: WorkspaceMutationService;
  let tempDir: string;
  const projectId = 'replay-test-project';

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bldr-replay-test-'));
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

  it('verifies state match against journaled hash after mutation', async () => {
    const event = await service.executeMutation({
      projectId,
      sessionId: 'session-alpha',
      actor: 'user',
      type: 'write',
      path: 'config.json',
      content: JSON.stringify({ mode: 'test' })
    });

    // Query journal record
    const journal = db.prepare('SELECT * FROM fs_mutations WHERE path = ?').get('config.json') as any;
    expect(journal).toBeDefined();

    // Verify current file on disk matches journal hash
    const filePath = path.join(tempDir, projectId, 'config.json');
    const diskContent = await fs.readFile(filePath);
    const currentHash = service.calculateHash(diskContent);

    expect(currentHash).toBe(journal.hash_after);
    expect(event.metadata.hashAfter).toBe(journal.hash_after);
  });

  it('tracks causal sequences of multiple dependent mutations', async () => {
    const parentEvent = await service.executeMutation({
      projectId,
      sessionId: 'session-alpha',
      actor: 'user',
      type: 'write',
      path: 'base.ts',
      content: 'export const base = 10;'
    });

    const childEvent = await service.executeMutation({
      projectId,
      sessionId: 'session-alpha',
      actor: 'ai',
      type: 'write',
      path: 'extended.ts',
      content: 'import { base } from "./base"; export const ext = base * 2;',
      metadata: {
        causationId: parentEvent.eventId,
        correlationId: parentEvent.correlationId
      }
    });

    expect(childEvent.causationId).toBe(parentEvent.eventId);
    expect(childEvent.correlationId).toBe(parentEvent.correlationId);

    // Verify retrieval by causal ID
    const relatedEvents = db.prepare(`
      SELECT * FROM debug_events 
      WHERE project_id = ? AND (causation_id = ? OR correlation_id = ? OR id = ?)
      ORDER BY timestamp ASC
    `).all(projectId, parentEvent.eventId, parentEvent.correlationId, parentEvent.eventId) as any[];

    expect(relatedEvents.length).toBe(2);
    expect(relatedEvents[0].id).toBe(parentEvent.eventId);
    expect(relatedEvents[1].id).toBe(childEvent.eventId);
  });
});
