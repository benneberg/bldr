import fs from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Database } from 'better-sqlite3';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { RuntimeEvent, DomainEventType, EventCategory } from '../types/events.js';
import { TelemetryService } from './TelemetryService.js';
import { CCCService } from './cccService.js';
import { resolveSafePath, createUnifiedDiff, UnifiedDiffResult } from '../server/security.js';

const execFileAsync = promisify(execFile);

export interface MutationIntent {
  projectId: string;
  sessionId: string;
  actor: 'user' | 'ai' | 'system';
  type: 'write' | 'delete' | 'rename' | 'patch';
  path: string;
  content?: string | Buffer;
  newPath?: string;
  metadata?: any;
  skipCCC?: boolean;
}

export class WorkspaceMutationService {
  private mutationQueues: Map<string, Promise<any>> = new Map();

  constructor(
    private db: Database,
    private io: Server,
    private ccc: CCCService,
    private telemetry: TelemetryService,
    private workspaceRoot: string
  ) {}

  sanitizePath(projectId: string, userPath: string) {
    return resolveSafePath(this.workspaceRoot, projectId, userPath);
  }

  async executeMutation(intent: MutationIntent): Promise<RuntimeEvent> {
    const { projectId } = intent;
    const currentQueue = this.mutationQueues.get(projectId) || Promise.resolve();

    const nextQueue = currentQueue
      .catch(() => undefined)
      .then(() => this.processMutation(intent));

    this.mutationQueues.set(projectId, nextQueue);
    nextQueue.finally(() => {
      if (this.mutationQueues.get(projectId) === nextQueue) {
        this.mutationQueues.delete(projectId);
      }
    }).catch(() => undefined);

    return nextQueue;
  }

  private async processMutation(intent: MutationIntent): Promise<RuntimeEvent> {
    const { projectId, type, path: userPath, content, actor, sessionId } = intent;
    const { fullPath, relPath, projectDir } = this.sanitizePath(projectId, userPath);
    const causationId = intent.metadata?.causationId;
    const correlationId = intent.metadata?.correlationId || uuidv4();

    const startTime = Date.now();
    let hashBefore: string | undefined;
    
    if (existsSync(fullPath)) {
      const existing = await fs.readFile(fullPath);
      hashBefore = this.calculateHash(existing);
    }

    // Execute mutation
    switch (type) {
      case 'write':
        if (content === undefined) throw new Error('Content required for write mutation');
        const dir = path.dirname(fullPath);
        if (!existsSync(dir)) await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(fullPath, content);
        break;
      case 'delete':
        if (existsSync(fullPath)) {
          await fs.unlink(fullPath);
        }
        break;
      case 'rename':
        if (!intent.newPath) throw new Error('New path required for rename mutation');
        const { fullPath: newFullPath } = this.sanitizePath(projectId, intent.newPath);
        const newDir = path.dirname(newFullPath);
        if (!existsSync(newDir)) await fs.mkdir(newDir, { recursive: true });
        await fs.rename(fullPath, newFullPath);
        break;
      default:
        throw new Error(`Unsupported mutation type: ${type}`);
    }

    const hashAfter = type === 'delete' ? undefined : this.calculateHash(await fs.readFile(type === 'rename' ? this.sanitizePath(projectId, intent.newPath!).fullPath : fullPath));
    const duration = Date.now() - startTime;

    // Update DB
    if (type === 'delete') {
      this.db.prepare('DELETE FROM files WHERE project_id = ? AND path = ?').run(projectId, relPath);
    } else {
      const finalPath = type === 'rename' ? intent.newPath! : relPath;
      const stats = await fs.stat(type === 'rename' ? this.sanitizePath(projectId, intent.newPath!).fullPath : fullPath);
      this.db.prepare(`
        INSERT INTO files (project_id, path, size, hash, modified_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(project_id, path) DO UPDATE SET 
          size = excluded.size,
          hash = excluded.hash,
          modified_at = CURRENT_TIMESTAMP
      `).run(projectId, finalPath, stats.size, hashAfter);
    }

    // Record in fs_mutations table
    try {
      this.db.prepare(`
        INSERT INTO fs_mutations (id, session_id, path, diff, hash_before, hash_after, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        uuidv4(),
        sessionId || 'system',
        relPath,
        intent.metadata?.diff ? JSON.stringify(intent.metadata.diff) : null,
        hashBefore || null,
        hashAfter || null,
        Date.now()
      );
    } catch (journalErr) {
      console.warn('Failed to insert into fs_mutations journal:', journalErr);
    }

    // Git Sessioning (Post-Mutation Staging) using safe execFile when initialized
    if (actor === 'ai' && existsSync(path.join(projectDir, '.git'))) {
      try {
        await execFileAsync('git', ['add', '.'], { cwd: projectDir });
      } catch (e) {
        console.warn('Git staging failed during ai mutation:', e);
      }
    }

    // CCC Invalidation
    let cccResult = null;
    if (!intent.skipCCC) {
      cccResult = await this.ccc.run(projectId);
    }

    // Create Domain Event
    const event: RuntimeEvent = {
      eventId: uuidv4(),
      causationId,
      correlationId,
      timestamp: Date.now(),
      sessionId,
      projectId,
      source: 'MutationService',
      actor,
      replayable: true,
      category: EventCategory.DOMAIN,
      type: type === 'delete' ? DomainEventType.FILE_DELETED : DomainEventType.FILE_UPDATED,
      payload: { 
        type, 
        path: relPath, 
        newPath: intent.newPath,
        ccc: cccResult 
      },
      payloadVersion: '1.0.0',
      metadata: {
        ...(intent.metadata || {}),
        hashBefore,
        hashAfter,
        timing: duration
      }
    };

    // Log and Broadcast
    this.telemetry.logEvent(event);
    if (this.io && typeof (this.io as any).to === 'function') {
      this.io.to(projectId).emit('fs_event', { 
        type: type === 'delete' ? 'delete' : 'write', 
        path: relPath, 
        projectId,
        eventId: event.eventId
      });
    } else if (this.io && typeof this.io.emit === 'function') {
      this.io.emit('fs_event', { 
        type: type === 'delete' ? 'delete' : 'write', 
        path: relPath, 
        projectId,
        eventId: event.eventId
      });
    }

    return event;
  }

  async previewMutation(intent: MutationIntent): Promise<{
    path: string;
    exists: boolean;
    hashBefore?: string;
    type: string;
    diff: UnifiedDiffResult;
  }> {
    const { fullPath, relPath } = this.sanitizePath(intent.projectId, intent.path);
    const exists = existsSync(fullPath);
    let hashBefore: string | undefined;
    let beforeContent = '';
    if (exists) {
      const existing = await fs.readFile(fullPath);
      hashBefore = this.calculateHash(existing);
      beforeContent = existing.toString('utf-8');
    }
    const afterContent =
      intent.type === 'delete'
        ? ''
        : typeof intent.content === 'string'
        ? intent.content
        : intent.content
        ? intent.content.toString('utf-8')
        : beforeContent;
    const diff = createUnifiedDiff(relPath, beforeContent, afterContent);
    return {
      path: relPath,
      exists,
      hashBefore,
      type: intent.type,
      diff,
    };
  }

  calculateHash(data: string | Buffer): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }
}
