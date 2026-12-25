import React from 'react';
import { ShieldCheck, Terminal as TerminalIcon, FilePlus2, Trash2, ArrowRightLeft } from 'lucide-react';

export interface ApprovalPreview {
  approvalId: string;
  projectId: string;
  tool: string;
  target: string;
  exists: boolean;
  diff: string;
  stats: { added: number; removed: number };
  hashBefore: string | null;
  commandPreview?: { bin: string; args: string[]; display: string };
  expiresAt: number;
}

interface ApprovalCardProps {
  preview: ApprovalPreview;
  onApprove: () => void;
  onReject: () => void;
  isBusy?: boolean;
}

export function DiffViewer({ diff }: { diff: string }) {
  const lines = (diff || '').split('\n');

  return (
    <div className="bg-black/60 border border-white/10 rounded-lg font-mono text-[10px] leading-relaxed max-h-64 overflow-auto">
      {lines.map((line, i) => {
        let cls = 'px-3 py-0.5 whitespace-pre-wrap break-all text-mimo-text-muted';
        if (line.startsWith('+++') || line.startsWith('---')) {
          cls = 'px-3 py-0.5 whitespace-pre-wrap break-all bg-white/5 text-white/80 font-bold';
        } else if (line.startsWith('@@')) {
          cls = 'px-3 py-0.5 whitespace-pre-wrap break-all bg-blue-500/10 text-blue-300';
        } else if (line.startsWith('+')) {
          cls = 'px-3 py-0.5 whitespace-pre-wrap break-all bg-green-500/15 text-green-300 border-l-2 border-green-500';
        } else if (line.startsWith('-')) {
          cls = 'px-3 py-0.5 whitespace-pre-wrap break-all bg-red-500/15 text-red-300 border-l-2 border-red-500';
        }
        return (
          <div key={i} className={cls}>
            {line || ' '}
          </div>
        );
      })}
    </div>
  );
}

export function ApprovalCard({ preview, onApprove, onReject, isBusy = false }: ApprovalCardProps) {
  const isShell = preview.tool === 'run_shell';
  const isDelete = preview.tool === 'delete_file';
  const isRename = preview.tool === 'rename_file';
  const isNewFile = (preview.tool === 'write_file' || preview.tool === 'generate_pkml') && !preview.exists;

  return (
    <div className="bg-mimo-accent/10 border border-mimo-accent rounded-lg p-4 space-y-3 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-mimo-accent">
          {isShell ? (
            <TerminalIcon className="w-4 h-4" />
          ) : isDelete ? (
            <Trash2 className="w-4 h-4 text-red-400" />
          ) : isRename ? (
            <ArrowRightLeft className="w-4 h-4" />
          ) : isNewFile ? (
            <FilePlus2 className="w-4 h-4 text-green-400" />
          ) : (
            <ShieldCheck className="w-4 h-4" />
          )}
          <h4 className="font-bold uppercase text-[10px] tracking-widest">
            Approval Required — {preview.tool.replace(/_/g, ' ')}
          </h4>
        </div>
        {!isShell && !isRename && (
          <div className="flex items-center gap-2 text-[10px] font-mono">
            {isNewFile && <span className="text-green-400 uppercase font-bold">New</span>}
            {isDelete && <span className="text-red-400 uppercase font-bold">Delete</span>}
            <span className="text-green-400">+{preview.stats.added}</span>
            <span className="text-red-400">-{preview.stats.removed}</span>
          </div>
        )}
      </div>

      <div className="text-xs font-mono text-mimo-text truncate">
        Target: <span className="text-mimo-accent">{preview.target}</span>
      </div>

      {isShell && preview.commandPreview && (
        <div className="bg-black/60 border border-white/10 rounded-lg p-3 font-mono text-[11px] space-y-1">
          <div className="text-green-400">$ {preview.commandPreview.display}</div>
          <div className="text-[10px] text-mimo-text-muted">
            Executable: <span className="text-white">{preview.commandPreview.bin}</span> • Args:{' '}
            <span className="text-white">{JSON.stringify(preview.commandPreview.args)}</span>
          </div>
        </div>
      )}

      {!isShell && <DiffViewer diff={preview.diff} />}

      {preview.hashBefore && (
        <div className="text-[9px] font-mono text-mimo-text-muted">
          Locked to file hash {preview.hashBefore.slice(0, 12)}… (single-use approval)
        </div>
      )}

      <div className="flex gap-3 pt-1">
        <button
          onClick={onApprove}
          disabled={isBusy}
          className="flex-1 py-2 bg-mimo-accent text-mimo-bg rounded font-bold text-[10px] uppercase tracking-wider hover:opacity-90 disabled:opacity-40"
        >
          {isShell ? 'Approve & Run' : 'Approve & Apply'}
        </button>
        <button
          onClick={onReject}
          disabled={isBusy}
          className="flex-1 py-2 border border-mimo-accent text-mimo-accent rounded font-bold text-[10px] uppercase tracking-wider hover:bg-mimo-accent/10 disabled:opacity-40"
        >
          Reject
        </button>
      </div>
    </div>
  );
}
