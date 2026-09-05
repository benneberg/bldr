import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { PluginRuntime } from '../src/services/PluginRuntime.js';
import { TelemetryService } from '../src/services/TelemetryService.js';
import { Plugin } from '../src/types/plugins.js';

describe('PluginRuntime', () => {
  let db: any;
  let io: any;
  let telemetry: TelemetryService;
  let runtime: PluginRuntime;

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
      CREATE TABLE artifacts (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        type TEXT,
        source TEXT,
        data TEXT,
        metadata TEXT,
        created_at INTEGER
      );
      CREATE TABLE tool_traces (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        event_type TEXT,
        input TEXT,
        output TEXT,
        correlation_id TEXT,
        timestamp INTEGER
      );
    `);
    io = { emit: vi.fn() };
    telemetry = new TelemetryService(db, io);
    runtime = new PluginRuntime(telemetry, db);
  });

  afterEach(() => {
    db.close();
  });

  it('registers and executes custom plugins and persists artifacts', async () => {
    const mockPlugin: Plugin = {
      id: 'mock-formatter',
      name: 'Mock Formatter',
      type: 'code',
      capabilities: ['formatting'],
      validate: (input: any) => !!input?.text,
      execute: async (input: any, ctx) => {
        return {
          id: 'art-1',
          type: 'text',
          source: 'system',
          data: input.text.toUpperCase(),
          metadata: { path: 'formatted.txt', executionTimeMs: 10 },
          createdAt: Date.now()
        };
      }
    };

    runtime.registerPlugin(mockPlugin);

    const artifact = await runtime.executeTool('mock-formatter', { text: 'hello' }, {
      projectId: 'p1',
      sessionId: 's1',
      workspacePath: '/tmp',
      runtime: { timestamp: Date.now(), environment: 'desktop' }
    });

    expect(artifact).toBeDefined();
    expect(artifact.data).toBe('HELLO');

    // Verify artifact saved in sqlite
    const saved = db.prepare('SELECT * FROM artifacts WHERE id = ?').get('art-1') as any;
    expect(saved).toBeDefined();
    expect(JSON.parse(saved.data)).toBe('HELLO');
  });

  it('validates plugin inputs and throws when validation fails', async () => {
    const mockPlugin: Plugin = {
      id: 'strict-plugin',
      name: 'Strict',
      type: 'code',
      capabilities: ['validation'],
      validate: (input: any) => typeof input?.number === 'number',
      execute: async () => ({ 
        id: '1', 
        type: 'text', 
        source: 'system', 
        data: 'ok', 
        metadata: {}, 
        createdAt: Date.now() 
      })
    };

    runtime.registerPlugin(mockPlugin);

    await expect(runtime.executeTool('strict-plugin', { number: 'not-a-number' }, {
      projectId: 'p1',
      sessionId: 's1',
      workspacePath: '/tmp',
      runtime: { timestamp: Date.now(), environment: 'desktop' }
    })).rejects.toThrow(/Invalid input/);
  });
});
