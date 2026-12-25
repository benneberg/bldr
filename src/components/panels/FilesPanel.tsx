import React, { useState, useEffect, useRef } from 'react';
import { 
  FolderCode, 
  ArrowLeft, 
  Activity, 
  HelpCircle, 
  Save, 
  Check, 
  Loader2, 
  Plus, 
  Search, 
  ChevronDown, 
  ChevronRight, 
  FileCode,
  GitCommit,
  UploadCloud,
  FileX,
  RefreshCcw,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import { StreamLanguage, foldGutter } from '@codemirror/language';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { showMinimap } from '@replit/codemirror-minimap';
import { FileEntry, TreeNode } from '../../types';
import { Socket } from 'socket.io-client';
import { apiFetch } from '../../lib/api';

interface FilesPanelProps {
  projectId: string;
  onExplain: (req: { path: string; content: string }) => void;
  onReview: (paths: string[]) => void;
  sandboxErrors: any[];
  socket: Socket | null;
}

export function FilesPanel({ 
  projectId, 
  onExplain, 
  onReview,
  sandboxErrors,
  socket
}: FilesPanelProps) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [gitStatus, setGitStatus] = useState<Record<string, 'staged' | 'modified' | 'untracked' | 'deleted'>>({});
  const [showGitignore, setShowGitignore] = useState(false);
  const [gitignoreContent, setGitignoreContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(`bldr_open_${projectId}`);
    if (saved) handleOpenFile(saved);
  }, [projectId]);

  useEffect(() => {
    if (selectedFile) {
      localStorage.setItem(`bldr_open_${projectId}`, selectedFile);
    } else {
      localStorage.removeItem(`bldr_open_${projectId}`);
    }
  }, [selectedFile, projectId]);
  const [content, setContent] = useState<string | null>(null);
  const [editedContent, setEditedContent] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [remoteEditBy, setRemoteEditBy] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isGitOpen, setIsGitOpen] = useState(false);
  const [isFormatting, setIsFormatting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [showCommitModal, setShowCommitModal] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [showPushModal, setShowPushModal] = useState(false);
  const [pushRemote, setPushRemote] = useState('origin');
  const [pushBranch, setPushBranch] = useState('main');
  const [confirmResetSync, setConfirmResetSync] = useState(false);

  const editorRef = useRef<any>(null);

  const scrollToLine = (line: number) => {
    if (editorRef.current?.view) {
      const view = editorRef.current.view;
      const linePos = view.state.doc.line(Math.min(line, view.state.doc.lines)).from;
      view.dispatch({
        selection: { anchor: linePos, head: linePos },
        scrollIntoView: true
      });
    }
  };

  useEffect(() => {
    if (selectedFile && socket) {
      const handleRemoteChange = ({ path, changes, userId }: any) => {
        if (path === selectedFile) {
          setEditedContent(changes);
          setRemoteEditBy(userId.slice(0, 4));
          setTimeout(() => setRemoteEditBy(null), 2000);
        }
      };

      socket.on('remote_change', handleRemoteChange);
      return () => {
        socket.off('remote_change', handleRemoteChange);
      };
    }
  }, [selectedFile, socket]);

  const safeJsonFetch = async (url: string, options?: RequestInit, defaultValue: any = []) => {
    try {
      const res = await apiFetch(url, options);
      const text = await res.text();
      
      if (!res.ok) {
        if (res.status === 429 || text.toLowerCase().includes('rate')) {
          console.warn('[FilesPanel] Rate limit or high load detected. Throttling back.');
          return defaultValue;
        }
        throw new Error(`Server returned ${res.status}: ${text.slice(0, 100)}`);
      }

      try {
        return JSON.parse(text);
      } catch (e) {
        console.warn(`[FilesPanel] Non-JSON response from ${url}:`, text.slice(0, 50));
        return defaultValue;
      }
    } catch (e: any) {
      console.error(`[FilesPanel] Fetch failed for ${url}:`, e.message || e);
      return defaultValue;
    }
  };

  const fetchGitStatus = async () => {
    const data = await safeJsonFetch('/api/git/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId })
    }, { files: [] });

    const statusMap: Record<string, any> = {};
    data.files?.forEach((f: any) => {
      statusMap[f.path] = f.status;
    });
    setGitStatus(statusMap);
  };

  const fetchGitignore = async () => {
    const data = await safeJsonFetch(`/api/git/gitignore/${projectId}`, {}, { content: '' });
    setGitignoreContent(data.content || '');
  };

  const handleSaveGitignore = async () => {
    setIsLoading(true);
    try {
      await apiFetch('/api/git/gitignore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, content: gitignoreContent })
      });
      setShowGitignore(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSuggestGitignore = async () => {
    setIsLoading(true);
    try {
      const common = `# Node\nnode_modules/\ndist/\n.next/\n\n# AI Studio\nworkspace/\ncontext/\nmimo.db\n.env\n`;
      setGitignoreContent(prev => prev + (prev ? '\n' : '') + common);
    } finally {
      setIsLoading(false);
    }
  };
  
  const fetchFiles = async () => {
    const data = await safeJsonFetch(`/api/files/${projectId}`, {}, []);
    setFiles(Array.isArray(data) ? data : []);
  };

  useEffect(() => {
    fetchFiles();
    fetchGitStatus();

    if (socket) {
      let timeout: any;
      const debouncedFetch = () => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
          fetchFiles();
          fetchGitStatus();
        }, 5000); // Increased to 5s to reduce load
      };

      socket.on('fs_event', (event: any) => {
        console.log('[FilesPanel] Received fs_event:', event);
        // Refresh on any relevant change, but debounced
        debouncedFetch();
      });
      return () => {
        socket.off('fs_event');
        clearTimeout(timeout);
      };
    }
  }, [projectId, socket]);

  useEffect(() => {
    if (content !== null) {
      setEditedContent(content);
      setHasUnsavedChanges(false);
    }
  }, [content]);

  const handleOpenFile = async (path: string) => {
    setSelectedFile(path);
    setIsLoading(true);
    try {
      const res = await apiFetch(`/api/files/${projectId}/content?path=${encodeURIComponent(path)}`);
      const text = await res.text();
      setContent(text);
    } catch (e) {
      console.error('[FileOpen] Load failed:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!selectedFile || isSaving) return;
    setIsSaving(true);
    try {
      const res = await apiFetch(`/api/files/${projectId}/content`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: selectedFile, content: editedContent })
      });
      if (res.ok) {
        setContent(editedContent);
        setHasUnsavedChanges(false);
        setStatusMessage({ text: 'Saved successfully.' });
      } else {
        const err = await res.json().catch(() => ({}));
        setStatusMessage({ text: err.error || 'Save failed.', isError: true });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const filesToUpload = e.target.files;
    if (!filesToUpload || !projectId) return;
    setIsLoading(true);
    const formData = new FormData();
    Array.from(filesToUpload).forEach(f => formData.append('files', f as File));
    
    try {
      await apiFetch(`/api/projects/${projectId}/upload`, {
        method: 'POST',
        body: formData
      });
      const res = await apiFetch(`/api/files/${projectId}`);
      const data = await res.json();
      setFiles(Array.isArray(data) ? data : []);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGitCommitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMessage.trim()) return;
    setIsLoading(true);
    try {
      const res = await apiFetch('/api/git/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, message: commitMessage.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setStatusMessage({ text: 'Changes committed successfully.' });
        setCommitMessage('');
        setShowCommitModal(false);
        fetchGitStatus();
      } else {
        setStatusMessage({ text: 'Git Error: ' + (data.error || 'Commit failed'), isError: true });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGitPushSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const res = await apiFetch('/api/git/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, remote: pushRemote.trim() || 'origin', branch: pushBranch.trim() || 'main' })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setStatusMessage({ text: `Pushed to ${pushRemote || 'origin'}/${pushBranch || 'main'}.` });
        setShowPushModal(false);
      } else {
        setStatusMessage({ text: 'Git Push Error: ' + (data.error || 'Push failed'), isError: true });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleAIFormat = async () => {
    if (!selectedFile || !editedContent) return;
    setIsFormatting(true);
    try {
      const res = await apiFetch('/api/tools/format_code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          projectId, 
          path: selectedFile, 
          content: editedContent 
        })
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      if (data.formatted) {
        setEditedContent(data.formatted);
        setHasUnsavedChanges(data.formatted !== content);
      }
    } catch (e: any) {
      console.error('[AIFormat] Failed:', e.message);
      setStatusMessage({ text: 'AI formatting failed. Please try again.', isError: true });
    } finally {
      setIsFormatting(false);
    }
  };

  const getLanguageExtension = (path: string) => {
    const ext = path.split('.').pop()?.toLowerCase();
    switch (ext) {
      case 'js':
      case 'jsx':
      case 'ts':
      case 'tsx':
        return javascript({ jsx: true, typescript: true });
      case 'py':
        return python();
      case 'json':
        return json();
      case 'rb':
        return StreamLanguage.define(ruby);
      default:
        return javascript({ jsx: true, typescript: true });
    }
  };

  const tree = buildTree(files, gitStatus);

  if (selectedFile) {
    return (
      <div className="flex flex-col h-full bg-mimo-bg">
        <header className="px-6 h-12 border-b border-mimo-border flex items-center justify-between shrink-0 bg-mimo-panel sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button onClick={() => setSelectedFile(null)} className="p-1 hover:bg-white/5 rounded text-mimo-accent">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-[10px] font-mono text-mimo-accent uppercase tracking-widest truncate max-w-[120px]">{selectedFile.split('/').pop()}</span>
            {hasUnsavedChanges && <div className="w-1.5 h-1.5 rounded-full bg-mimo-accent animate-pulse" />}
            <AnimatePresence>
              {remoteEditBy && (
                <motion.div 
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="px-1.5 py-0.5 rounded bg-green-500/20 text-green-500 text-[8px] font-mono border border-green-500/30"
                >
                  USER {remoteEditBy} EDITING...
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={handleAIFormat}
              disabled={isFormatting}
              className="px-3 py-1 bg-white/5 border border-mimo-border hover:border-mimo-accent hover:text-mimo-accent rounded-full text-[9px] font-mono transition-all flex items-center gap-2"
            >
              {isFormatting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
              {isFormatting ? 'FORMATTING...' : 'AI FORMAT'}
            </button>
            <button 
              onClick={() => onReview([selectedFile])}
              className="px-3 py-1 bg-white/5 border border-mimo-border hover:border-mimo-accent hover:text-mimo-accent rounded-full text-[9px] font-mono transition-all flex items-center gap-2"
            >
              <Activity className="w-3 h-3" />
              REVIEW
            </button>
            <button 
              onClick={handleSave}
              disabled={!hasUnsavedChanges || isSaving}
              className={`px-3 py-1 flex items-center gap-2 rounded-full text-[9px] font-mono transition-all border ${
                hasUnsavedChanges 
                  ? 'bg-mimo-accent text-mimo-bg border-mimo-accent hover:opacity-90' 
                  : 'bg-white/5 border-mimo-border text-mimo-text-muted opacity-50 cursor-not-allowed'
              }`}
            >
              {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : hasUnsavedChanges ? <Save className="w-3 h-3" /> : <Check className="w-3 h-3" />}
              {isSaving ? 'SAVING...' : hasUnsavedChanges ? 'SAVE CHANGES' : 'SAVED'}
            </button>
            <button 
              onClick={() => onExplain({ path: selectedFile, content: editedContent || '' })}
              className="px-3 py-1 bg-white/5 border border-mimo-border hover:border-mimo-accent hover:text-mimo-accent rounded-full text-[9px] font-mono transition-all flex items-center gap-2"
            >
              <HelpCircle className="w-3 h-3" />
              AI EXPLAIN
            </button>
          </div>
        </header>

        {sandboxErrors
          .filter(err => err.source?.includes(selectedFile?.split('/').pop()))
          .map((err, i) => (
            <div key={i} className="px-6 py-2 bg-red-500/20 border-b border-red-500/30 flex items-center gap-3 text-red-500 text-[10px] font-mono">
              <Activity className="w-3 h-3 shrink-0" />
              <div className="flex-1 truncate">
                <span className="font-bold">RUNTIME ERROR:</span> {err.message} (Line {err.line}:{err.column})
              </div>
              <button 
                onClick={() => scrollToLine(err.line)}
                className="underline hover:no-underline px-2"
              >
                GO TO LINE
              </button>
            </div>
          ))}

        <div className="flex-1 overflow-auto bg-[#282c34]">
          {isLoading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="animate-spin text-mimo-accent" />
            </div>
          ) : (
            <CodeMirror
              ref={editorRef}
              value={editedContent}
              height="100%"
              theme={oneDark}
              extensions={[
                getLanguageExtension(selectedFile),
                foldGutter(),
                showMinimap.compute(['doc'], (state) => {
                  return {
                    showOverlay: 'always',
                    displayText: 'blocks',
                    create: () => ({ dom: document.createElement('div') })
                  };
                })
              ]}
              onChange={(value) => {
                setEditedContent(value);
                setHasUnsavedChanges(value !== content);
                if (socket && selectedFile) {
                  socket.emit('editor_change', { projectId, path: selectedFile, changes: value });
                }
              }}
              basicSetup={{
                lineNumbers: true,
                highlightActiveLine: true,
                bracketMatching: true,
                closeBrackets: true,
                autocompletion: true,
                foldGutter: true,
              }}
              className="text-[11px] sm:text-xs h-full"
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-mimo-bg overflow-hidden text-mimo-text">
      {showGitignore && (
        <div className="absolute inset-0 z-50 bg-mimo-bg/95 flex flex-col p-6 animate-in fade-in slide-in-from-bottom-4 duration-300">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileX className="w-5 h-5 text-mimo-accent" />
              <h2 className="font-serif italic text-lg uppercase">Ignore Patterns</h2>
            </div>
            <button onClick={() => setShowGitignore(false)} className="text-mimo-text-muted hover:text-white">CLOSE</button>
          </div>
          <textarea
            value={gitignoreContent}
            onChange={(e) => setGitignoreContent(e.target.value)}
            className="flex-1 bg-black/40 border border-mimo-border rounded-xl p-4 font-mono text-xs focus:outline-none focus:border-mimo-accent transition-all mb-4"
            placeholder="node_modules/..."
          />
          <div className="flex gap-4">
             <button 
                onClick={handleSuggestGitignore}
                className="flex-1 py-3 bg-white/5 border border-mimo-border rounded-full font-mono text-[10px] uppercase font-bold text-mimo-accent flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" />
                AI Generate
              </button>
              <button 
                onClick={handleSaveGitignore}
                className="flex-1 py-3 bg-mimo-accent text-mimo-bg rounded-full font-mono text-[10px] uppercase font-bold"
              >
                Apply Changes
              </button>
          </div>
        </div>
      )}
      <div className="px-6 py-4 border-b border-mimo-border bg-mimo-panel shrink-0 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-mimo-text">
            <FolderCode className="w-3 h-3 text-mimo-accent" />
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-mimo-text-muted">Repository</span>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => { 
                fetchFiles();
                fetchGitStatus(); 
              }}
              className="p-1.5 hover:bg-white/5 rounded-lg text-mimo-text-muted transition-all"
              title="Refresh Status"
            >
              <RefreshCcw className="w-3 h-3" />
            </button>
            <button 
              onClick={() => setConfirmResetSync(true)}
              className="px-3 py-1 bg-white/5 border border-mimo-border hover:border-red-500/50 hover:text-red-500 rounded-full text-[9px] font-mono transition-all flex items-center gap-2"
              title="Reset Sync"
            >
              <Activity className="w-3 h-3" />
              RESET SYNC
            </button>
            <button 
              onClick={() => setIsGitOpen(!isGitOpen)}
              className={`px-3 py-1 border transition-all rounded-full text-[9px] font-mono flex items-center gap-2 ${
                isGitOpen ? 'bg-mimo-accent text-mimo-bg border-mimo-accent' : 'bg-white/5 border-mimo-border text-mimo-text-muted hover:text-mimo-accent'
              }`}
            >
              <GitCommit className="w-3 h-3" />
              GIT {isGitOpen ? 'CLOSE' : 'OPEN'}
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className={`flex items-center justify-between text-[10px] font-mono px-3 py-2 rounded-lg border ${
            statusMessage.isError
              ? 'bg-red-500/10 border-red-500/30 text-red-400'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
          }`}>
            <span>{statusMessage.text}</span>
            <button onClick={() => setStatusMessage(null)} className="opacity-70 hover:opacity-100 ml-2">×</button>
          </div>
        )}

        {confirmResetSync && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center justify-between gap-3 text-[10px] font-mono">
            <span className="text-red-300">Rescan the entire workspace directory?</span>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  setConfirmResetSync(false);
                  setIsLoading(true);
                  await apiFetch(`/api/projects/${projectId}/reset-sync`, { method: 'POST' });
                  await fetchFiles();
                  setIsLoading(false);
                  setStatusMessage({ text: 'Workspace rescanned.' });
                }}
                className="px-3 py-1 bg-red-500 text-white rounded font-bold uppercase"
              >
                Confirm
              </button>
              <button
                onClick={() => setConfirmResetSync(false)}
                className="px-3 py-1 border border-white/20 text-mimo-text rounded uppercase"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {showCommitModal && (
          <form onSubmit={handleGitCommitSubmit} className="p-3 bg-black/30 border border-mimo-accent/40 rounded-xl space-y-2">
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Commit message..."
              className="w-full bg-mimo-bg border border-mimo-border rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-mimo-accent"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setShowCommitModal(false)} className="px-3 py-1 text-[9px] font-mono uppercase border border-mimo-border rounded">
                Cancel
              </button>
              <button type="submit" disabled={!commitMessage.trim() || isLoading} className="px-3 py-1 text-[9px] font-mono uppercase font-bold bg-mimo-accent text-mimo-bg rounded disabled:opacity-40">
                Commit
              </button>
            </div>
          </form>
        )}

        {showPushModal && (
          <form onSubmit={handleGitPushSubmit} className="p-3 bg-black/30 border border-mimo-accent/40 rounded-xl space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={pushRemote}
                onChange={(e) => setPushRemote(e.target.value)}
                placeholder="origin"
                className="bg-mimo-bg border border-mimo-border rounded-lg px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-mimo-accent"
              />
              <input
                type="text"
                value={pushBranch}
                onChange={(e) => setPushBranch(e.target.value)}
                placeholder="main"
                className="bg-mimo-bg border border-mimo-border rounded-lg px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-mimo-accent"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setShowPushModal(false)} className="px-3 py-1 text-[9px] font-mono uppercase border border-mimo-border rounded">
                Cancel
              </button>
              <button type="submit" disabled={isLoading} className="px-3 py-1 text-[9px] font-mono uppercase font-bold bg-mimo-accent text-mimo-bg rounded disabled:opacity-40">
                Push
              </button>
            </div>
          </form>
        )}

        <AnimatePresence>
          {isGitOpen && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden bg-black/20 rounded-xl border border-mimo-border"
            >
              <div className="p-3 flex flex-wrap gap-2">
                <button 
                  onClick={() => { fetchGitignore(); setShowGitignore(true); }}
                  className="px-3 py-1.5 bg-white/5 border border-mimo-border hover:border-mimo-accent hover:text-mimo-accent rounded-lg text-[9px] font-mono transition-all flex items-center gap-2"
                >
                  <FileX className="w-3 h-3" />
                  .gitignore
                </button>
                <button 
                  onClick={() => { setShowPushModal(false); setShowCommitModal(true); }}
                  className="px-3 py-1.5 bg-white/5 border border-mimo-border hover:border-mimo-accent hover:text-mimo-accent rounded-lg text-[9px] font-mono transition-all flex items-center gap-2"
                >
                  <GitCommit className="w-3 h-3" />
                  COMMIT
                </button>
                <button 
                  onClick={() => { setShowCommitModal(false); setShowPushModal(true); }}
                  className="px-3 py-1.5 bg-white/5 border border-mimo-border hover:border-mimo-accent hover:text-mimo-accent rounded-lg text-[9px] font-mono transition-all flex items-center gap-2"
                >
                  <UploadCloud className="w-3 h-3" />
                  PUSH
                </button>
                <button 
                  onClick={() => onReview(files.map(f => f.path))}
                  className="px-3 py-1.5 bg-mimo-accent/10 border border-mimo-accent/20 hover:border-mimo-accent text-mimo-accent rounded-lg text-[9px] font-mono transition-all flex items-center gap-2"
                >
                  <Sparkles className="w-3 h-3" />
                  AI AUDIT
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex gap-2">
          <div className="relative flex-1 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-mimo-text-muted group-focus-within:text-mimo-accent transition-colors" />
            <input 
              type="text" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search symbols or regex..."
              className="w-full bg-white/5 border border-mimo-border rounded-lg pl-9 pr-4 py-1.5 text-[10px] font-mono focus:outline-none focus:border-mimo-accent transition-all placeholder:text-white/10"
            />
          </div>
          <button 
            onClick={() => document.getElementById('file-upload-input')?.click()}
            className="px-4 bg-mimo-panel border border-mimo-border rounded-lg text-mimo-text-muted hover:text-mimo-accent transition-all"
            title="Upload Files"
          >
            <Plus className="w-4 h-4" />
          </button>
          <input 
            type="file" 
            multiple 
            onChange={handleFileUpload} 
            className="hidden" 
            id="file-upload-input" 
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {files.length === 0 ? (
          <div className="h-40 flex items-center justify-center text-center px-12">
            <p className="text-mimo-text-muted font-mono text-[10px] opacity-50 uppercase tracking-widest">No repositories synced. Use the button above to import your first service.</p>
          </div>
        ) : (
          <div className="space-y-1">
             <FileTree nodes={tree.children || {}} onSelect={handleOpenFile} level={0} searchQuery={searchQuery} />
          </div>
        )}
      </div>
    </div>
  );
}

function buildTree(files: FileEntry[], gitStatus: Record<string, string>): TreeNode {
  const root: TreeNode = { name: 'root', path: '', children: {} };
  files.forEach(file => {
    const parts = file.path.split('/');
    let current = root;
    parts.forEach((part, i) => {
      const currentPath = parts.slice(0, i + 1).join('/');
      if (!current.children) current.children = {};
      if (!current.children[part]) {
        current.children[part] = {
          name: part,
          path: currentPath,
          children: i < parts.length - 1 ? {} : undefined,
          size: i === parts.length - 1 ? file.size : undefined,
          gitStatus: gitStatus[currentPath] as any
        };
      }
      current = current.children[part];
      // Propagate status up to folders
      if (gitStatus[currentPath]) {
        current.gitStatus = gitStatus[currentPath] as any;
      }
    });
  });
  return root;
}

function FileTree({ nodes, onSelect, level, searchQuery }: { nodes: Record<string, TreeNode>, onSelect: (path: string) => void, level: number, searchQuery?: string }) {
  const sortedNodes = Object.values(nodes).sort((a, b) => {
    if (a.children && !b.children) return -1;
    if (!a.children && b.children) return 1;
    return a.name.localeCompare(b.name);
  });

  const filteredNodes = sortedNodes.filter(node => {
    if (!searchQuery) return true;
    const matchesNode = node.name.toLowerCase().includes(searchQuery.toLowerCase());
    if (matchesNode) return true;
    const hasMatchingDescendent = (n: TreeNode): boolean => {
      if (n.name.toLowerCase().includes(searchQuery.toLowerCase())) return true;
      if (n.children) return Object.values(n.children).some(c => hasMatchingDescendent(c));
      return false;
    };
    return hasMatchingDescendent(node);
  });

  return (
    <>
      {filteredNodes.map(node => (
        <FileTreeNode key={node.path} node={node} onSelect={onSelect} level={level} searchQuery={searchQuery} />
      ))}
    </>
  );
}

interface FileTreeNodeProps {
  node: TreeNode;
  onSelect: (path: string) => void;
  level: number;
  searchQuery?: string;
  key?: string;
}

function FileTreeNode(props: FileTreeNodeProps) {
  const { node, onSelect, level, searchQuery } = props;
  const [isOpen, setIsOpen] = useState(level === 0 || !!searchQuery);
  const isFolder = !!node.children;

  useEffect(() => {
    if (searchQuery) setIsOpen(true);
  }, [searchQuery]);

  const nameMatches = searchQuery && node.name.toLowerCase().includes(searchQuery.toLowerCase());

  return (
    <div className="select-none">
      <button
        onClick={() => {
          if (isFolder) setIsOpen(!isOpen);
          else onSelect(node.path);
        }}
        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded transition-all group ${
          isFolder ? 'hover:bg-white/5' : 'hover:bg-mimo-accent/10'
        } ${nameMatches ? 'bg-mimo-accent/10 border border-mimo-accent/20' : 'border border-transparent'}`}
        style={{ paddingLeft: `${(level + 1) * 12}px` }}
      >
        <span className="shrink-0 flex items-center justify-center w-4 text-mimo-text-muted group-hover:text-mimo-accent transition-colors">
          {isFolder ? (
            isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />
          ) : (
            <FileCode className="w-3 h-3" />
          )}
        </span>
        <span className={`text-[11px] font-mono truncate flex-1 ${isFolder ? 'font-bold text-white/80' : 'text-mimo-text'} ${nameMatches ? 'text-mimo-accent' : ''}`}>
          {node.name}
        </span>
        {node.gitStatus && (
          <span className={`text-[8px] font-mono uppercase px-1 rounded ${
            node.gitStatus === 'staged' ? 'bg-green-500/20 text-green-400' :
            node.gitStatus === 'modified' ? 'bg-yellow-500/20 text-yellow-400' :
            node.gitStatus === 'untracked' ? 'bg-blue-500/20 text-blue-400' :
            'bg-red-500/20 text-red-400'
          }`}>
            {node.gitStatus[0]}
          </span>
        )}
      </button>

      {isFolder && isOpen && (
        <div className="mt-0.5">
          <FileTree nodes={node.children!} onSelect={onSelect} level={level + 1} searchQuery={searchQuery} />
        </div>
      )}
    </div>
  );
}
