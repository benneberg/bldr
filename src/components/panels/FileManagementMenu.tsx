import React, { useState } from 'react';
import { 
  Upload, 
  Download, 
  Github, 
  FileArchive, 
  RefreshCw,
  FolderOpen,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { apiFetch } from '../../lib/api';

interface FileManagementMenuProps {
  projectId: string;
  onImportSuccess: () => void;
}

export function FileManagementMenu({ projectId, onImportSuccess }: FileManagementMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showGithubForm, setShowGithubForm] = useState(false);
  const [ghUrl, setGhUrl] = useState('');
  const [ghName, setGhName] = useState('');
  const [status, setStatus] = useState<{ text: string; isError?: boolean } | null>(null);

  const handleExport = async () => {
    try {
      const res = await apiFetch(`/api/projects/${projectId}/export`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStatus({ text: err.error || 'Export failed', isError: true });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `project-${projectId.slice(0, 8)}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatus({ text: 'Workspace exported.' });
    } catch {
      setStatus({ text: 'Network error during export.', isError: true });
    }
  };

  const handleGitHubImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ghUrl.trim() || !ghName.trim()) return;
    setStatus(null);
    try {
      const res = await apiFetch('/api/import/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: ghUrl.trim(), name: ghName.trim(), projectId })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onImportSuccess();
        setShowGithubForm(false);
        setGhUrl('');
        setGhName('');
        setStatus({ text: 'Repository imported into workspace.' });
      } else {
        setStatus({ text: 'Import failed: ' + (data.error || 'Unknown error'), isError: true });
      }
    } catch {
      setStatus({ text: 'Network error during import.', isError: true });
    }
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatus(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', file.name.replace(/\.zip$/i, ''));

    try {
      const res = await apiFetch('/api/import/zip', {
        method: 'POST',
        body: formData
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onImportSuccess();
        setStatus({ text: `Imported workspace "${data.id?.slice(0, 8)}". Return to project picker to open it.` });
      } else {
        setStatus({ text: 'Upload failed: ' + (data.error || 'Unknown error'), isError: true });
      }
    } catch {
      setStatus({ text: 'ZIP upload failed.', isError: true });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="relative">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 hover:bg-white/5 rounded-lg transition-colors flex items-center gap-2 text-mimo-text"
      >
        <FolderOpen className="w-5 h-5 text-mimo-accent" />
        <span className="text-[10px] font-mono font-bold uppercase tracking-widest hidden sm:inline">Project</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div 
              className="fixed inset-0 z-40" 
              onClick={() => setIsOpen(false)} 
            />
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              className="absolute right-0 mt-2 w-72 bg-mimo-panel border border-mimo-border rounded-xl shadow-2xl z-50 overflow-hidden"
            >
              <div className="p-2 space-y-1">
                <div className="px-3 py-2 text-[8px] font-mono text-mimo-text-muted uppercase tracking-widest border-b border-mimo-border mb-1">
                  Workspace Management
                </div>

                {status && (
                  <div className={`mx-2 px-3 py-2 rounded-lg text-[10px] font-mono flex items-start justify-between gap-2 ${
                    status.isError ? 'bg-red-500/10 text-red-400 border border-red-500/30' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                  }`}>
                    <span>{status.text}</span>
                    <button onClick={() => setStatus(null)}><X className="w-3 h-3" /></button>
                  </div>
                )}

                {showGithubForm ? (
                  <form onSubmit={handleGitHubImportSubmit} className="p-2 space-y-2 bg-black/20 rounded-lg mx-1">
                    <input
                      type="text"
                      value={ghUrl}
                      onChange={(e) => setGhUrl(e.target.value)}
                      placeholder="https://github.com/org/repo"
                      className="w-full bg-mimo-bg border border-mimo-border rounded px-2.5 py-1.5 text-[10px] font-mono focus:outline-none focus:border-mimo-accent"
                      autoFocus
                    />
                    <input
                      type="text"
                      value={ghName}
                      onChange={(e) => setGhName(e.target.value)}
                      placeholder="Service name"
                      className="w-full bg-mimo-bg border border-mimo-border rounded px-2.5 py-1.5 text-[10px] font-mono focus:outline-none focus:border-mimo-accent"
                    />
                    <div className="flex gap-2 justify-end">
                      <button type="button" onClick={() => setShowGithubForm(false)} className="px-2 py-1 text-[9px] font-mono uppercase border border-mimo-border rounded">
                        Cancel
                      </button>
                      <button type="submit" className="px-2.5 py-1 text-[9px] font-mono uppercase font-bold bg-mimo-accent text-mimo-bg rounded">
                        Import
                      </button>
                    </div>
                  </form>
                ) : (
                  <button 
                    onClick={() => setShowGithubForm(true)}
                    className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 text-mimo-text transition-colors rounded-lg text-left"
                  >
                    <Github className="w-4 h-4 text-mimo-accent" />
                    <div className="flex flex-col">
                      <span className="text-[11px] font-bold">Import from GitHub</span>
                      <span className="text-[9px] text-mimo-text-muted">Add repo to current workspace</span>
                    </div>
                  </button>
                )}

                <label className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 text-mimo-text transition-all rounded-lg cursor-pointer">
                  <Upload className="w-4 h-4 text-mimo-accent" />
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold">Upload Files</span>
                    <span className="text-[9px] text-mimo-text-muted">Multi-file local upload</span>
                  </div>
                  <input 
                    type="file" 
                    multiple 
                    onChange={async (e) => {
                      const files = e.target.files;
                      if (!files?.length) return;
                      const formData = new FormData();
                      Array.from(files).forEach((f: File) => formData.append('files', f));
                      try {
                        const res = await apiFetch(`/api/projects/${projectId}/upload`, {
                          method: 'POST',
                          body: formData
                        });
                        if (res.ok) {
                          onImportSuccess();
                          setStatus({ text: `Uploaded ${files.length} file(s).` });
                        } else {
                          setStatus({ text: 'Upload failed.', isError: true });
                        }
                      } catch {
                        setStatus({ text: 'Upload failed.', isError: true });
                      }
                      e.target.value = '';
                    }} 
                    className="hidden" 
                  />
                </label>

                <label className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 text-mimo-text transition-all rounded-lg cursor-pointer">
                  <FileArchive className="w-4 h-4 text-mimo-accent" />
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold">Import from ZIP</span>
                    <span className="text-[9px] text-mimo-text-muted">Create new project from ZIP</span>
                  </div>
                  <input type="file" accept=".zip" onChange={handleZipUpload} className="hidden" />
                </label>

                <div className="my-1 border-t border-mimo-border" />

                <button 
                  onClick={handleExport}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 text-mimo-text transition-colors rounded-lg text-left"
                >
                  <Download className="w-4 h-4 text-mimo-accent" />
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold">Export Workspace</span>
                    <span className="text-[9px] text-mimo-text-muted">Download all files as .zip</span>
                  </div>
                </button>

                <button 
                  onClick={async () => {
                    setIsSyncing(true);
                    await apiFetch(`/api/projects/${projectId}/reset-sync`, { method: 'POST' });
                    setIsSyncing(false);
                    setIsOpen(false);
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-white/5 text-mimo-text transition-colors rounded-lg text-left"
                >
                  <RefreshCw className={`w-4 h-4 text-mimo-accent ${isSyncing ? 'animate-spin' : ''}`} />
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold">Force Re-sync</span>
                    <span className="text-[9px] text-mimo-text-muted">Fix missing files in UI</span>
                  </div>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
