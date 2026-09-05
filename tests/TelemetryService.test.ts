import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { TelemetryService } from '../src/services/TelemetryService.js';
import { EventCategory, DomainEventType } from '../src/types/events.js';

describe('TelemetryService', () => {
  let db: any;
  let io: any;
  let service: TelemetryService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(`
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
    `);
    io = { emit: vi.fn() };
    service = new TelemetryService(db, io);
  });

  afterEach(() => {
    db.close();
  });

  it('logs events and persists them to the debug_events table', () => {
    const event = service.logEvent({
      projectId: 'proj-1',
      sessionId: 'sess-1',
      category: EventCategory.DOMAIN,
      type: DomainEventType.FILE_UPDATED,
      actor: 'user',
      payload: { path: 'index.html', size: 120 }
    });

    expect(event.eventId).toBeDefined();
    expect(event.correlationId).toBeDefined();
    expect(event.timestamp).toBeGreaterThan(0);

    const saved = db.prepare('SELECT * FROM debug_events WHERE id = ?').get(event.eventId) as any;
    expect(saved).toBeDefined();
    expect(saved.project_id).toBe('proj-1');
    expect(JSON.parse(saved.payload)).toEqual({ path: 'index.html', size: 120 });
    expect(io.emit).toHaveBeenCalledWith('runtime:event', expect.objectContaining({ eventId: event.eventId }));
  });

  it('tracks causation and correlation chains', () => {
    const rootEvent = service.logEvent({
      projectId: 'proj-1',
      sessionId: 'sess-1',
      category: EventCategory.AUDIT,
      type: 'USER_ACTION',
      actor: 'user',
      payload: { action: 'click_button' }
    });

    const childEvent = service.logEvent({
      projectId: 'proj-1',
      sessionId: 'sess-1',
      category: EventCategory.DOMAIN,
      type: DomainEventType.FILE_UPDATED,
      actor: 'ai',
      causationId: rootEvent.eventId,
      correlationId: rootEvent.correlationId,
      payload: { path: 'generated.ts' }
    });

    expect(childEvent.causationId).toBe(rootEvent.eventId);
    expect(childEvent.correlationId).toBe(rootEvent.correlationId);

    const chain = db.prepare(`
      SELECT * FROM debug_events WHERE correlation_id = ? ORDER BY timestamp ASC
    `).all(rootEvent.correlationId) as any[];

    expect(chain.length).toBe(2);
    expect(chain[0].id).toBe(rootEvent.eventId);
    expect(chain[1].id).toBe(childEvent.eventId);
    expect(chain[1].causation_id).toBe(rootEvent.eventId);
  });
});
