// Auto-extracted TypeScript type definitions
// Generated: 2026-08-27 10:56 UTC
// Types annotated with 'used in:' show cross-file import relationships.


// -- src/lib/mimo.ts --
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
// used in: src/components/chat/ChatPanel.tsx

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatResponse {
  choices: {
    message: {
      role: string;
      content: string | null;
      tool_calls?: ToolCall[];
    };
    finish_reason: string;
  }[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  model?: string;
}

export interface CallOptions {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  tool_choice?: 'auto' | 'none' | { type: 'function'; function: { name: string } };
  provider?: Provider;
  tier?: ModelTier;
  temperature?: number;
  /** Request timeout in ms. Default 55s (Railway hard limit is 60s) */
  timeoutMs?: number;
}


// -- src/lib/providers.ts --
export type Provider = 'mimo' | 'openai';
// used in: src/components/chat/ChatPanel.tsx

export type ModelTier = 'smart' | 'fast' | 'cheap';
// used in: src/components/chat/ChatPanel.tsx

export interface ProviderConfig {
  baseURL: string;
  /** env var NAME (not value) — key is read server-side only */
  apiKeyEnv: string;
}


// -- src/services/WorkspaceMutationService.ts --
export interface MutationIntent {
  projectId: string;
  sessionId: string;
  actor: 'user' | 'ai' | 'system';
  type: 'write' | 'delete' | 'rename' | 'patch';
  path: string;
  content?: string;
  newPath?: string;
  metadata?: any;
  skipCCC?: boolean;
}


// -- src/types.ts --
export interface Project {
  id: string;
  name: string;
  githubUrl?: string;
  createdAt: number;
}
// used in: src/App.tsx

export interface FileEntry {
  path: string;
  size: number;
  gitStatus?: 'staged' | 'modified' | 'untracked' | 'deleted';
}
// used in: src/components/panels/FilesPanel.tsx

export interface Message {
  role: 'user' | 'model';
  parts: { text: string }[];
  activities?: { name: string; args: any }[];
  metadata?: {
    model?: string;
    tokens?: {
      prompt: number;
      completion: number;
      total: number;
    };
    latency?: number;
    provider?: string;
  };
}
// used in: src/App.tsx, src/components/chat/ChatPanel.tsx

export interface TreeNode {
  name: string;
  path: string;
  size?: number;
  children?: Record<string, TreeNode>;
  gitStatus?: 'staged' | 'modified' | 'untracked' | 'deleted';
}
// used in: src/components/panels/FilesPanel.tsx

export type DebugEventType = 
  | "ai:action"
  | "git:commit"
  | "fs:change"
  | "runtime:error"
  | "runtime:log"
  | "runtime:preview";

export interface DebugEvent {
  id: string;
  parentId?: string;
  timestamp: number;
  sessionId: string;
  projectId: string;
  type: DebugEventType;
  gitRef: {
    branch: string;
    commit: string;
  };
  cccTier?: 1 | 2 | 3;
  replayable?: boolean;
  payload: any;
  links?: {
    causedBy?: string;
    resultedIn?: string;
  };
}
// used in: src/components/panels/DebuggerPanel.tsx


// -- src/types/events.ts --
export enum EventCategory {
  DOMAIN = 'DOMAIN',
  TRANSPORT = 'TRANSPORT',
  UI = 'UI',
  AUDIT = 'AUDIT'
}
// used in: server.ts, src/services/PluginRuntime.ts, src/services/TelemetryService.ts, src/services/WorkspaceMutationService.ts

export enum DomainEventType {
  FILE_UPDATED = 'FILE_UPDATED',
  FILE_DELETED = 'FILE_DELETED',
  PROJECT_IMPORTED = 'PROJECT_IMPORTED',
  AI_PATCH_APPLIED = 'AI_PATCH_APPLIED',
  CCC_REGENERATED = 'CCC_REGENERATED',
  AI_REQUEST = 'AI_REQUEST',
  TOOL_INVOKE = 'TOOL_INVOKE',
  PLUGIN_EXECUTE = 'PLUGIN_EXECUTE',
  MUTATION = 'MUTATION',
  ARTIFACT_CREATED = 'ARTIFACT_CREATED',
  CCC_ANALYSIS = 'CCC_ANALYSIS',
  FS_SYNC = 'FS_SYNC'
}
// used in: server.ts, src/services/PluginRuntime.ts, src/services/WorkspaceMutationService.ts, src/types/plugins.ts

export enum TransportEventType {
  SOCKET_CONNECTED = 'SOCKET_CONNECTED',
  SOCKET_SYNC = 'SOCKET_SYNC',
  CLIENT_RECONNECTED = 'CLIENT_RECONNECTED'
}

export interface RuntimeEvent<T = any> {
  eventId: string;
// used in: src/services/TelemetryService.ts, src/services/WorkspaceMutationService.ts


// -- src/types/plugins.ts --
export interface ToolContext {
  sessionId: string;
  projectId: string;
  userId?: string;
  workspacePath: string;
  ccc?: any;
  git?: any;
  runtime: {
    timestamp: number;
    environment: "mobile" | "desktop";
  };
}
// used in: src/services/MiMoAdapter.ts, src/services/PluginRuntime.ts, src/services/plugins/FilesystemPlugin.ts, src/services/plugins/MiMoPlugin.ts

export interface PluginArtifact {
  id: string;
  type: "image" | "video" | "audio" | "text" | "json" | "diff";
  source: "mimo" | "ccc" | "openai" | "system";
  data: any;
  metadata: {
    prompt?: string;
    model?: string;
    tokens?: number;
    executionTimeMs?: number;
    path?: string;
  };
  createdAt: number;
}
// used in: src/services/MiMoAdapter.ts, src/services/PluginRuntime.ts, src/services/plugins/FilesystemPlugin.ts, src/services/plugins/MiMoPlugin.ts

export interface Plugin {
  id: string;
  name: string;
  type: "image" | "video" | "audio" | "code" | "analysis" | "filesystem";
  capabilities: string[];
  execute(
    input: unknown,
    context: ToolContext
  ): Promise<PluginArtifact>;
  validate?(input: unknown): boolean;
}
// used in: src/services/PluginRuntime.ts, src/services/plugins/FilesystemPlugin.ts, src/services/plugins/MiMoPlugin.ts

export interface ToolTraceEvent {
  id: string;
  type:
    | "AI_CALL"
    | "TOOL_CALL"
    | "PLUGIN_EXECUTION"
    | "CCC_QUERY"
    | "FS_MUTATION"
    | "GIT_ACTION";
  input: any;
  output: any;
  timestamp: number;
  sessionId: string;
  correlationId: string;
}
