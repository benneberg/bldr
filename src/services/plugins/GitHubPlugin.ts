import { Plugin, PluginArtifact, ToolContext } from '../../types/plugins.js';
import { v4 as uuidv4 } from 'uuid';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { validateGitArg } from '../../server/security.js';

const execFileAsync = promisify(execFile);

export class GitHubPlugin implements Plugin {
  id = 'tool.github';
  name = 'GitHub Synchronization';
  type = 'code' as const;
  capabilities = ['sync', 'pull', 'status', 'branch_info'];

  async execute(input: any, context: ToolContext): Promise<PluginArtifact> {
    const { action, remote = 'origin', branch } = input;
    const startTime = Date.now();
    const projectDir = context.workspacePath;

    switch (action) {
      case 'status': {
        try {
          const { stdout } = await execFileAsync('git', ['status', '--porcelain', '-b'], { cwd: projectDir });
          return {
            id: uuidv4(),
            type: 'text',
            source: 'system',
            data: stdout || 'Clean working tree',
            metadata: {
              executionTimeMs: Date.now() - startTime
            },
            createdAt: Date.now()
          };
        } catch (err: any) {
          return {
            id: uuidv4(),
            type: 'text',
            source: 'system',
            data: `Git status error: ${err.message}`,
            metadata: { executionTimeMs: Date.now() - startTime },
            createdAt: Date.now()
          };
        }
      }

      case 'branch_info': {
        try {
          const { stdout: currentBranch } = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: projectDir });
          const { stdout: commits } = await execFileAsync('git', ['log', '-n', '5', '--oneline'], { cwd: projectDir });
          return {
            id: uuidv4(),
            type: 'json',
            source: 'system',
            data: {
              branch: currentBranch.trim(),
              recentCommits: commits.trim().split('\n').filter(Boolean)
            },
            metadata: { executionTimeMs: Date.now() - startTime },
            createdAt: Date.now()
          };
        } catch (err: any) {
          return {
            id: uuidv4(),
            type: 'json',
            source: 'system',
            data: { error: err.message },
            metadata: { executionTimeMs: Date.now() - startTime },
            createdAt: Date.now()
          };
        }
      }

      case 'sync':
      case 'pull': {
        const targetBranch = validateGitArg(branch || 'main', 'branch');
        const targetRemote = validateGitArg(remote || 'origin', 'remote');
        try {
          const { stdout } = await execFileAsync('git', ['pull', '--', targetRemote, targetBranch], { cwd: projectDir });
          return {
            id: uuidv4(),
            type: 'text',
            source: 'system',
            data: stdout || 'Already up to date',
            metadata: { executionTimeMs: Date.now() - startTime },
            createdAt: Date.now()
          };
        } catch (err: any) {
          return {
            id: uuidv4(),
            type: 'text',
            source: 'system',
            data: `Git sync failed: ${err.message}`,
            metadata: { executionTimeMs: Date.now() - startTime },
            createdAt: Date.now()
          };
        }
      }

      default:
        throw new Error(`Unsupported GitHub action: ${action}`);
    }
  }

  validate(input: any): boolean {
    return !!(input && input.action && typeof input.action === 'string');
  }
}
