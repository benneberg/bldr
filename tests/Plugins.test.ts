import { describe, it, expect } from 'vitest';
import { GitHubPlugin } from '../src/services/plugins/GitHubPlugin.js';
import { FirebasePlugin } from '../src/services/plugins/FirebasePlugin.js';
import { WebScraperPlugin } from '../src/services/plugins/WebScraperPlugin.js';

describe('Expanded Plugin Ecosystem', () => {
  const dummyContext = {
    sessionId: 's-1',
    projectId: 'p-1',
    workspacePath: process.cwd(),
    runtime: { timestamp: Date.now(), environment: 'desktop' as const }
  };

  describe('GitHubPlugin', () => {
    const plugin = new GitHubPlugin();

    it('validates required action input', () => {
      expect(plugin.validate({ action: 'status' })).toBe(true);
      expect(plugin.validate({})).toBe(false);
      expect(plugin.validate(null)).toBe(false);
    });

    it('executes status action and returns artifact', async () => {
      const artifact = await plugin.execute({ action: 'status' }, dummyContext);
      expect(artifact).toBeDefined();
      expect(artifact.type).toBe('text');
      expect(artifact.source).toBe('system');
    });

    it('executes branch_info action and returns JSON metadata', async () => {
      const artifact = await plugin.execute({ action: 'branch_info' }, dummyContext);
      expect(artifact).toBeDefined();
      expect(artifact.type).toBe('json');
    });
  });

  describe('FirebasePlugin', () => {
    const plugin = new FirebasePlugin();

    it('validates security rules and flags unauthenticated open write', async () => {
      const badRules = `
        service cloud.firestore {
          match /databases/{database}/documents {
            match /{document=**} {
              allow read, write: if true;
            }
          }
        }
      `;

      const artifact = await plugin.execute({ action: 'rules.validate', rules: badRules }, dummyContext);
      expect(artifact.data.valid).toBe(false);
      expect(artifact.data.issues.length).toBeGreaterThan(0);
      expect(artifact.data.issues.some((i: string) => i.includes('Unauthenticated global write'))).toBe(true);
    });

    it('generates secure rules for collections', async () => {
      const artifact = await plugin.execute({ action: 'rules.generate', collections: ['posts', 'comments'] }, dummyContext);
      expect(artifact.type).toBe('text');
      expect(artifact.data).toContain("rules_version = '2';");
      expect(artifact.data).toContain('match /posts/{docId}');
      expect(artifact.data).toContain('match /comments/{docId}');
      expect(artifact.data).toContain('allow read, write: if request.auth != null;');
    });

    it('inspects blueprint entities', async () => {
      const blueprint = {
        version: '1.2.0',
        entities: {
          users: { fields: { email: 'string' } },
          tasks: { fields: { title: 'string' } }
        }
      };

      const artifact = await plugin.execute({ action: 'blueprint.inspect', blueprint }, dummyContext);
      expect(artifact.type).toBe('json');
      expect(artifact.data.entityCount).toBe(2);
      expect(artifact.data.entities).toContain('users');
      expect(artifact.data.entities).toContain('tasks');
    });
  });

  describe('WebScraperPlugin', () => {
    const plugin = new WebScraperPlugin();

    it('validates URL formatting', () => {
      expect(plugin.validate({ url: 'https://example.com' })).toBe(true);
      expect(plugin.validate({ url: 'not-a-url' })).toBe(true); // validates format in execute
      expect(plugin.validate({})).toBe(false);
    });

    it('rejects invalid non-HTTP protocol URLs', async () => {
      await expect(plugin.execute({ url: 'ftp://files.example.com' }, dummyContext)).rejects.toThrow(/valid HTTP\/HTTPS URL is required/);
    });
  });
});
