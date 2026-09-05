import { Plugin, PluginArtifact, ToolContext } from '../../types/plugins.js';
import { v4 as uuidv4 } from 'uuid';

export class FirebasePlugin implements Plugin {
  id = 'tool.firebase';
  name = 'Firebase Integration Service';
  type = 'analysis' as const;
  capabilities = ['rules.validate', 'rules.generate', 'blueprint.inspect'];

  async execute(input: any, context: ToolContext): Promise<PluginArtifact> {
    const { action, rules, collections } = input;
    const startTime = Date.now();

    switch (action) {
      case 'rules.validate': {
        const issues: string[] = [];
        const rawRules = String(rules || '');

        if (!rawRules.includes('rules_version = \'2\';')) {
          issues.push('Missing "rules_version = \'2\';" declaration at top level.');
        }
        if (!rawRules.includes('service cloud.firestore')) {
          issues.push('Missing "service cloud.firestore" block declaration.');
        }
        if (rawRules.includes('allow read, write: if true;') || rawRules.includes('allow write: if true;')) {
          issues.push('Security Warning: Unauthenticated global write permissions detected.');
        }

        return {
          id: uuidv4(),
          type: 'json',
          source: 'system',
          data: {
            valid: issues.length === 0,
            issueCount: issues.length,
            issues
          },
          metadata: {
            executionTimeMs: Date.now() - startTime
          },
          createdAt: Date.now()
        };
      }

      case 'rules.generate': {
        const collectionList: string[] = Array.isArray(collections) ? collections : ['users', 'items'];
        const generatedRules = [
          "rules_version = '2';",
          "service cloud.firestore {",
          "  match /databases/{database}/documents {",
          ...collectionList.map((col) => [
            `    match /${col}/{docId} {`,
            `      allow read, write: if request.auth != null;`,
            `    }`
          ].join('\n')),
          "  }",
          "}"
        ].join('\n');

        return {
          id: uuidv4(),
          type: 'text',
          source: 'system',
          data: generatedRules,
          metadata: {
            executionTimeMs: Date.now() - startTime
          },
          createdAt: Date.now()
        };
      }

      case 'blueprint.inspect': {
        const blueprint = input.blueprint || {};
        const entities = Object.keys(blueprint.entities || {});
        return {
          id: uuidv4(),
          type: 'json',
          source: 'system',
          data: {
            schemaVersion: blueprint.version || '1.0.0',
            entities,
            entityCount: entities.length
          },
          metadata: {
            executionTimeMs: Date.now() - startTime
          },
          createdAt: Date.now()
        };
      }

      default:
        throw new Error(`Unsupported Firebase action: ${action}`);
    }
  }

  validate(input: any): boolean {
    return !!(input && input.action && typeof input.action === 'string');
  }
}
