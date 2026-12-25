import React, { useState, useEffect, useRef } from 'react';
import { 
  FolderCode, 
  MessageSquare, 
  Play, 
  Database,
  ArrowLeft,
  Info,
  ChevronRight,
  Code,
  Activity,
  Terminal as TerminalIcon,
  Layers,
  Box,
  History,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  LogOut,
  Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { io, Socket } from 'socket.io-client';
import { ArchitecturePanel } from './components/arch/ArchitecturePanel';
import { ChatPanel } from './components/chat/ChatPanel';
import { ImportPanel, TabButton } from './components/panels/Common';
import { FilesPanel } from './components/panels/FilesPanel';
import { InfoPanel } from './components/panels/InfoPanel';
import { FileManagementMenu } from './components/panels/FileManagementMenu';
import { DebuggerPanel } from './components/panels/DebuggerPanel';
import { ToolInspector } from './components/ToolInspector';
import { PluginOutputPanel } from './components/PluginOutputPanel';
import { AuthGate } from './components/AuthGate';
import { ApprovalCard, ApprovalPreview } from './components/DiffViewer';
import { apiFetch, getAuthToken, setAuthToken, onUnauthorized } from './lib/api';
import { Project, Message } from './types';

// Global socket instance (initialized only after authentication)
let socket: Socket | null = null;

export default function App() {
  const [authState, setAuthState] = useState<{
    checked: boolean;
    authenticated: boolean;
    setupRequired: boolean;
    envOverride: boolean;
  }>({ checked: false, authenticated: false, setupRequired: false, envOverride: false });

  const [activeTab, setActiveTab] = useState<'chat' | 'files' | 'preview' | 'arch' | 'debug' | 'inspector' | 'artifacts'>('chat');
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [previewTicket, setPreviewTicket] = useState<string | null>(null);
  const [previewPath, setPreviewPath] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [planningMode, setPlanningMode] = useState(false);
  const [explanationRequest, setExplanationRequest] = useState<{ path: string; content: string } | null>(null);
  const [terminalOutput, setTerminalOutput] = useState<string[]>(['bldr Terminal v1.0.0', 'Ready (commands require approval)...']);
  const [pendingTermApproval, setPendingTermApproval] = useState<{ preview: ApprovalPreview; command: string } | null>(null);
  const [termApprovalBusy, setTermApprovalBusy] = useState(false);
  const [presenceCount, setPresenceCount] = useState(1);
  const [sandboxErrors, setSandboxErrors] = useState<any[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [healthStatus, setHealthStatus] = useState<{ status: 'healthy' | 'warning' | 'error', issues: string[] }>({ status: 'healthy', issues: [] });
  const [command, setCommand] = useState('');
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [isTerminalCollapsed, setIsTerminalCollapsed] = useState(false);
  const terminalRef = useRef<HTMLDivElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const toggleFullscreen = () => {
    if (!previewContainerRef.current) return;
    if (!document.fullscreenElement) {
      previewContainerRef.current.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  const checkAuthStatus = async () => {
    try {
      const res = await apiFetch('/api/auth/status');
      const data = await res.json();
      setAuthState({
        checked: true,
        authenticated: !!data.authenticated,
        setupRequired: !!data.setupRequired,
        envOverride: !!data.envOverride,
      });
    } catch {
      setAuthState({ checked: true, authenticated: false, setupRequired: false, envOverride: false });
    }
  };

  useEffect(() => {
    checkAuthStatus();
    const unsub = onUnauthorized(() => {
      if (socket) {
        socket.disconnect();
        socket = null;
      }
      setAuthState((prev) => ({ ...prev, authenticated: false }));
    });
    return unsub;
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    setAuthToken(null);
    if (socket) {
      socket.disconnect();
      socket = null;
    }
    setPreviewTicket(null);
    setSelectedProjectId(null);
    setProjects([]);
    await checkAuthStatus();
  };

  useEffect(() => {
    if (selectedProjectId && authState.authenticated) {
      const runHealthCheck = async () => {
        try {
          const res = await apiFetch(`/api/projects/${selectedProjectId}/health`);
          if (!res.ok) throw new Error(await res.text());
          const data = await res.json();
          if (data.status === 'warning' || data.stderr) {
            setHealthStatus({
              status: 'warning',
              issues: [data.stderr || 'Lint warnings detected'],
            });
          } else {
            setHealthStatus({ status: 'healthy', issues: [] });
          }
        } catch (e: any) {
          console.error('[HealthCheck] Failed:', e.message || e);
          setHealthStatus({ status: 'error', issues: ['Health check failed to execute'] });
        }
      };

      const refreshPreviewTicket = async () => {
        try {
          const res = await apiFetch(`/api/projects/${selectedProjectId}/preview-ticket`, { method: 'POST' });
          if (res.ok) {
            const data = await res.json();
            setPreviewTicket(data.ticket);
          }
        } catch {}
      };
      
      const healthInterval = setInterval(runHealthCheck, 60000);
      const ticketInterval = setInterval(refreshPreviewTicket, 8 * 60 * 1000);
      runHealthCheck();
      refreshPreviewTicket();
      return () => {
        clearInterval(healthInterval);
        clearInterval(ticketInterval);
      };
    }
  }, [selectedProjectId, authState.authenticated]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'SANDBOX_ERROR') {
        setSandboxErrors(prev => [...prev, { ...event.data, timestamp: Date.now() }]);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    if (!authState.authenticated) return;
    fetchProjects().then(() => {
      const savedProject = localStorage.getItem('bldr_last_project');
      if (savedProject) setSelectedProjectId(savedProject);
    });
  }, [authState.authenticated]);

  useEffect(() => {
    if (selectedProjectId && authState.authenticated) {
      localStorage.setItem('bldr_last_project', selectedProjectId);
      apiFetch(`/api/projects/${selectedProjectId}/chat`)
        .then(res => res.ok ? res.json() : [])
        .then(data => setMessages(Array.isArray(data) ? data : []));
    }
  }, [selectedProjectId, authState.authenticated]);

  useEffect(() => {
    if (selectedProjectId && authState.authenticated && messages.length > 0) {
      apiFetch(`/api/projects/${selectedProjectId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages })
      });
    }
  }, [messages, selectedProjectId, authState.authenticated]);

  useEffect(() => {
    if (selectedProjectId && authState.authenticated) {
      const token = getAuthToken();
      if (!token) return;
      if (!socket) {
        socket = io({ auth: { token } });
      }
      socket.emit('join_project', selectedProjectId);
      socket.on('presence_update', (count) => setPresenceCount(count));
      socket.on('fs_event', () => {
        setLastSync(Date.now());
        setTimeout(() => setLastSync(null), 3000);
      });
      return () => {
        socket?.off('presence_update');
        socket?.off('fs_event');
      };
    }
  }, [selectedProjectId, authState.authenticated]);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalOutput]);

  const fetchProjects = async () => {
    const res = await apiFetch('/api/projects');
    if (!res.ok) return;
    const data = await res.json();
    setProjects(Array.isArray(data) ? data : []);
  };

  const handleImport = async (url: string, name: string) => {
    setIsImporting(true);
    try {
      const res = await apiFetch('/api/import/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, name })
      });
      const data = await res.json();
      if (res.ok && data.id) {
        setSelectedProjectId(data.id);
        fetchProjects();
      }
    } finally {
      setIsImporting(false);
    }
  };

  const handleRunCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!command.trim() || !selectedProjectId) return;
    const cmdToRun = command.trim();
    setCommand('');
    setTerminalOutput(prev => [...prev, `> ${cmdToRun} (awaiting approval...)`]);
    try {
      const reqRes = await apiFetch('/api/approvals/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProjectId,
          tool: 'run_shell',
          args: { command: cmdToRun },
          requestedBy: 'user',
        }),
      });
      const preview = await reqRes.json().catch(() => ({}));
      if (!reqRes.ok || !preview.approvalId) {
        setTerminalOutput(prev => [...prev, `BLOCKED: ${preview.error || 'Command denied by policy'}`]);
        return;
      }
      setPendingTermApproval({ preview, command: cmdToRun });
    } catch {
      setTerminalOutput(prev => [...prev, 'System: Failed to create command approval request']);
    }
  };

  const handleTerminalApproval = async (decision: 'approve' | 'reject') => {
    if (!pendingTermApproval || !selectedProjectId || termApprovalBusy) return;
    setTermApprovalBusy(true);
    const { preview, command: cmdToRun } = pendingTermApproval;
    try {
      const decideRes = await apiFetch(`/api/approvals/${preview.approvalId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (!decideRes.ok) {
        const err = await decideRes.json().catch(() => ({}));
        setTerminalOutput(prev => [...prev, `ERROR: ${err.error || 'Decision failed'}`]);
        return;
      }
      if (decision === 'reject') {
        setTerminalOutput(prev => [...prev, `CANCELLED: ${cmdToRun}`]);
        return;
      }
      const res = await apiFetch('/api/tools/run_shell', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProjectId,
          command: cmdToRun,
          approvalId: preview.approvalId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.stdout) setTerminalOutput(prev => [...prev, data.stdout]);
      if (data.stderr) setTerminalOutput(prev => [...prev, `ERROR: ${data.stderr}`]);
      if (data.error) setTerminalOutput(prev => [...prev, `ERROR: ${data.error}`]);
    } catch {
      setTerminalOutput(prev => [...prev, 'System: Command failed to execute']);
    } finally {
      setTermApprovalBusy(false);
      setPendingTermApproval(null);
    }
  };

  if (!authState.checked) {
    return (
      <div className="min-h-screen bg-mimo-bg flex items-center justify-center text-mimo-accent">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (!authState.authenticated) {
    return (
      <AuthGate
        setupRequired={authState.setupRequired}
        envOverride={authState.envOverride}
        onAuthenticated={() => {
          setAuthState((prev) => ({ ...prev, authenticated: true, setupRequired: false }));
        }}
      />
    );
  }

  if (!selectedProjectId) {
    return (
      <div className="min-h-screen bg-mimo-bg flex flex-col items-center p-6 text-mimo-text">
        <div className="w-full max-w-md flex justify-end">
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-mimo-text-muted hover:text-mimo-accent transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
        <header className="w-full max-w-md text-center mb-12 mt-6">
          <div className="w-16 h-16 bg-mimo-bg border border-mimo-accent rounded-full flex items-center justify-center mx-auto mb-4 shadow-[0_0_20px_rgba(242,125,38,0.2)]">
            <div className="w-4 h-4 bg-mimo-accent rounded-full animate-pulse" />
          </div>
          <h1 className="text-4xl font-serif italic tracking-tight mb-2">bldr</h1>
          <p className="text-mimo-text-muted text-sm font-mono uppercase tracking-widest">Architecture-First AI IDE</p>
        </header>

        <div className="w-full max-w-md space-y-6">
          {projects.length > 0 && (
            <div className="bg-mimo-panel rounded-xl shadow-2xl border border-mimo-border overflow-hidden">
              <div className="px-4 py-3 border-b border-mimo-border flex items-center gap-2 text-[10px] font-mono text-mimo-text-muted uppercase tracking-widest">
                <Database className="w-3 h-3 text-mimo-accent" />
                Persistent Workspaces
              </div>
              <div className="divide-y divide-mimo-border">
                {projects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedProjectId(p.id)}
                    className="w-full px-4 py-5 flex items-center justify-between hover:bg-white/[0.02] transition-all group"
                  >
                    <div className="flex flex-col items-start transition-transform group-active:scale-95">
                      <span className="font-medium text-mimo-text">{p.name || 'Untitled Project'}</span>
                      <span className="text-[10px] font-mono text-mimo-text-muted">{new Date(p.createdAt || Date.now()).toLocaleDateString()}</span>
                    </div>
                    <ChevronRight className="w-5 h-5 text-mimo-border group-hover:text-mimo-accent transition-colors" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <ImportPanel
            onImport={handleImport}
            isImporting={isImporting}
            onProjectCreated={(newId) => {
              fetchProjects();
              setSelectedProjectId(newId);
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-mimo-bg text-mimo-text overflow-hidden selection:bg-mimo-accent/30 selection:text-white">
      <header className="h-14 border-b border-mimo-border flex items-center px-4 shrink-0 bg-mimo-panel/80 backdrop-blur-md z-30">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setSelectedProjectId(null)}
            className="p-2 hover:bg-white/5 rounded-lg transition-colors group"
          >
            <ArrowLeft className="w-5 h-5 text-mimo-text-muted group-hover:text-mimo-accent" />
          </button>
          <div className="flex flex-col">
            <h2 className="text-sm font-serif italic leading-none">{projects.find(p => p.id === selectedProjectId)?.name || 'Project'}</h2>
            <span className="text-[8px] font-mono text-mimo-text-muted uppercase tracking-widest">Active Workspace</span>
          </div>
        </div>

        <div className="flex items-center gap-4 ml-auto">
          <FileManagementMenu 
             projectId={selectedProjectId} 
             onImportSuccess={() => {
                // If it was a GitHub import, we might want to refresh files
                // but FilesPanel already listens to sync events.
                // We'll just trigger a local refresh if needed.
             }} 
          />
          <button 
            onClick={() => setIsInfoOpen(true)}
            className="p-2 hover:bg-white/5 rounded-lg transition-colors"
            title="Info"
          >
            <Info className="w-5 h-5" />
          </button>
          <button
            onClick={handleLogout}
            className="p-2 hover:bg-white/5 rounded-lg transition-colors text-mimo-text-muted hover:text-mimo-accent"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
          <div className="px-2 py-0.5 bg-mimo-bg rounded border border-mimo-border text-[9px] font-mono flex items-center gap-2">
            <div className={`w-1 h-1 rounded-full animate-pulse ${
              healthStatus.status === 'healthy' ? 'bg-green-500' : 
              healthStatus.status === 'warning' ? 'bg-yellow-500' : 'bg-red-500'
            }`} />
            {healthStatus.status.toUpperCase()}
          </div>
          <div className="px-2 py-0.5 bg-mimo-bg rounded border border-mimo-border text-[9px] font-mono text-mimo-text-muted flex items-center gap-2">
            <div className="w-1 h-1 rounded-full bg-green-500 animate-pulse" />
            {presenceCount > 1 ? `${presenceCount} ACTIVE USERS` : 'SYNCED'}
          </div>
          <AnimatePresence>
            {lastSync && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="px-2 py-0.5 bg-mimo-accent/20 text-mimo-accent text-[9px] font-mono rounded border border-mimo-accent/30 flex items-center gap-1.5"
              >
                <Activity className="w-2 h-2" />
                CONTEXT SYNCED
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      <main className="flex-1 relative overflow-hidden">
        <AnimatePresence mode="wait">
          {isInfoOpen && (
            <motion.div 
               initial={{ x: '100%' }}
               animate={{ x: 0 }}
               exit={{ x: '100%' }}
               transition={{ type: 'spring', damping: 20 }}
               className="absolute inset-0 z-50 overflow-hidden"
            >
               <InfoPanel onClose={() => setIsInfoOpen(false)} />
            </motion.div>
          )}

          {activeTab === 'chat' && (
            <motion.div 
              key="chat"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <ChatPanel 
                projectId={selectedProjectId}
                messages={messages}
                setMessages={setMessages}
                planningMode={planningMode}
                setPlanningMode={setPlanningMode}
                explanationRequest={explanationRequest}
                onExplanated={() => setExplanationRequest(null)}
                terminalOutput={terminalOutput}
                setTerminalOutput={setTerminalOutput}
              />
            </motion.div>
          )}
          {activeTab === 'files' && (
            <motion.div 
              key="files"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <FilesPanel 
                projectId={selectedProjectId} 
                onExplain={setExplanationRequest}
                onReview={(paths) => {
                   setActiveTab('chat');
                   // The AI will see the "activities" and know it's being asked for an audit
                }}
                sandboxErrors={sandboxErrors}
                socket={socket}
              />
            </motion.div>
          )}
          {activeTab === 'preview' && (
            <motion.div 
              key="preview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col sm:flex-row bg-mimo-bg"
            >
               <div className="flex-1 p-3 sm:p-6 flex flex-col min-w-0">
                  <div className="flex items-center gap-2 mb-3 px-1">
                    <div className="flex-1 bg-black/20 border border-mimo-border rounded-lg px-3 py-1.5 flex items-center gap-2 text-[10px] font-mono text-mimo-text-muted">
                      <Code className="w-3 h-3 text-mimo-accent" />
                      <span className="opacity-50">preview://</span>
                      <input 
                        type="text" 
                        defaultValue="/" 
                        id="preview-path-input"
                        className="bg-transparent border-none outline-none flex-1 text-mimo-text"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            setPreviewPath((e.target as HTMLInputElement).value.replace(/^\//, ''));
                          }
                        }}
                      />
                    </div>
                    <button 
                      onClick={toggleFullscreen}
                      className="p-1.5 bg-mimo-accent/10 border border-mimo-accent/20 rounded-lg hover:bg-mimo-accent/20 transition-colors"
                      title="Fullscreen"
                    >
                      <Maximize2 className="w-3 h-3 text-mimo-accent" />
                    </button>
                    <button 
                      onClick={() => {
                        const input = document.getElementById('preview-path-input') as HTMLInputElement;
                        if (input) {
                          setPreviewPath(input.value.replace(/^\//, ''));
                        }
                      }}
                      className="p-1.5 bg-mimo-accent/10 border border-mimo-accent/20 rounded-lg hover:bg-mimo-accent/20 transition-colors"
                    >
                      <Play className="w-3 h-3 text-mimo-accent" />
                    </button>
                  </div>

                  <div 
                    ref={previewContainerRef}
                    className="flex-1 bg-white rounded border border-mimo-border overflow-hidden relative shadow-inner group"
                  >
                    {previewTicket ? (
                      <iframe 
                        src={`/api/proxy/${selectedProjectId}/${previewPath}?ticket=${encodeURIComponent(previewTicket)}`}
                        className="w-full h-full border-none"
                        title="Project Preview"
                        id="preview-iframe"
                        sandbox="allow-scripts allow-forms allow-same-origin"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-mimo-panel text-mimo-text-muted text-xs font-mono">
                        Requesting scoped preview ticket...
                      </div>
                    )}
                    <div className="absolute top-2 right-2 flex gap-2">
                       <div className="px-2 py-0.5 bg-black/50 text-[8px] font-mono text-green-400 rounded backdrop-blur">
                         LIVE
                       </div>
                       <button 
                         onClick={toggleFullscreen}
                         className="p-1 bg-black/50 text-white rounded backdrop-blur opacity-0 group-hover:opacity-100 transition-opacity"
                       >
                         {document.fullscreenElement ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                       </button>
                    </div>
                  </div>

                  <div className={`${isTerminalCollapsed ? 'h-10' : 'flex-[2] min-h-[150px]'} bg-black m-3 sm:m-6 mt-4 rounded border border-mimo-border flex flex-col overflow-hidden transition-all duration-300`}>
                     <div 
                       className="px-4 py-2 border-b border-mimo-border bg-black/50 flex items-center gap-2 cursor-pointer select-none"
                       onClick={() => setIsTerminalCollapsed(!isTerminalCollapsed)}
                     >
                       <TerminalIcon className="w-3 h-3 text-mimo-accent" />
                       <span className="text-[9px] font-mono uppercase tracking-widest text-mimo-text-muted font-bold">bldr-term-v1</span>
                       {!isTerminalCollapsed && (
                         <div className="ml-4 flex items-center gap-3">
                           <div className="flex items-center gap-2">
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCommand('npm install');
                                }}
                                className="text-[8px] font-mono text-mimo-text-muted hover:text-white transition-colors"
                              >
                                [INSTALL]
                              </button>
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCommand('npm run build');
                                }}
                                className="text-[8px] font-mono text-mimo-text-muted hover:text-white transition-colors"
                              >
                                [BUILD]
                              </button>
                           </div>
                           <div className="w-px h-3 bg-mimo-border" />
                           <div className="flex items-center gap-1.5">
                             <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                             <span className="text-[8px] font-mono text-mimo-text-muted">ACTIVE</span>
                           </div>
                         </div>
                       )}
                       <div className="ml-auto flex items-center gap-2">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsTerminalCollapsed(!isTerminalCollapsed);
                            }}
                            className="p-1 hover:bg-white/10 rounded transition-colors"
                          >
                            {isTerminalCollapsed ? <ChevronUp className="w-3 h-3 text-mimo-text-muted" /> : <ChevronDown className="w-3 h-3 text-mimo-text-muted" />}
                          </button>
                       </div>
                     </div>
                     {!isTerminalCollapsed && (
                       <>
                         <div 
                           ref={terminalRef}
                           className="flex-1 overflow-y-auto p-4 font-mono text-[10px] text-green-500/90 space-y-1 selection:bg-green-500/20"
                         >
                           {terminalOutput.map((line, i) => (
                             <div key={i} className="whitespace-pre-wrap break-all border-l border-green-500/10 pl-2">
                               {line}
                             </div>
                           ))}
                         </div>
                         {pendingTermApproval && (
                           <div className="p-3 border-t border-mimo-border bg-mimo-panel max-h-64 overflow-y-auto">
                             <ApprovalCard
                               preview={pendingTermApproval.preview}
                               isBusy={termApprovalBusy}
                               onApprove={() => handleTerminalApproval('approve')}
                               onReject={() => handleTerminalApproval('reject')}
                             />
                           </div>
                         )}
                         <form onSubmit={handleRunCommand} className="p-3 bg-black/50 border-t border-mimo-border flex items-center gap-3">
                           <span className="text-mimo-accent font-bold">$</span>
                           <input 
                             type="text" 
                             value={command}
                             onChange={(e) => setCommand(e.target.value)}
                             placeholder="npm run build (requires approval)..."
                             className="flex-1 bg-transparent border-none focus:outline-none text-[10px] font-mono text-white placeholder:text-white/20"
                           />
                         </form>
                       </>
                     )}
                  </div>
               </div>
            </motion.div>
          )}
          {activeTab === 'arch' && (
            <motion.div 
              key="arch"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <ArchitecturePanel projectId={selectedProjectId!} />
            </motion.div>
          )}
          {activeTab === 'debug' && (
            <motion.div 
              key="debug"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <DebuggerPanel projectId={selectedProjectId!} socket={socket} />
            </motion.div>
          )}
          {activeTab === 'inspector' && (
            <motion.div 
              key="inspector"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <ToolInspector projectId={selectedProjectId!} />
            </motion.div>
          )}
          {activeTab === 'artifacts' && (
            <motion.div 
              key="artifacts"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0"
            >
              <PluginOutputPanel sessionId="ai-session" />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <nav className="h-16 border-t border-mimo-border bg-mimo-panel flex shrink-0 items-center px-6 gap-2">
        <TabButton 
          active={activeTab === 'chat'} 
          onClick={() => setActiveTab('chat')} 
          icon={<MessageSquare />} 
          label="Chat" 
        />
        <TabButton 
          active={activeTab === 'files'} 
          onClick={() => setActiveTab('files')} 
          icon={<FolderCode />} 
          label="Files" 
        />
        <TabButton 
          active={activeTab === 'preview'} 
          onClick={() => setActiveTab('preview')} 
          icon={<Play />} 
          label="Preview" 
        />
        <TabButton 
          active={activeTab === 'arch'} 
          onClick={() => setActiveTab('arch')} 
          icon={<Layers />} 
          label="Arch" 
        />
        <TabButton 
          active={activeTab === 'debug'} 
          onClick={() => setActiveTab('debug')} 
          icon={<History />} 
          label="CHD" 
        />
        <TabButton 
          active={activeTab === 'inspector'} 
          onClick={() => setActiveTab('inspector')} 
          icon={<TerminalIcon />} 
          label="Inspector" 
        />
        <TabButton 
          active={activeTab === 'artifacts'} 
          onClick={() => setActiveTab('artifacts')} 
          icon={<Box />} 
          label="Artifacts" 
        />
      </nav>
    </div>
  );
}
