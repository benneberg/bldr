import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Search, 
  Database, 
  Terminal, 
  Cpu, 
  FileCode, 
  GitBranch, 
  ChevronRight, 
  ChevronDown,
  Box,
  Image as ImageIcon,
  Video,
  FileText,
  Clock,
  Play
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { apiFetch } from '../lib/api';

interface ToolEvent {
  id: string;
  type: string;
  timestamp: number;
  payload: any;
  actor: string;
  category: string;
  metadata?: any;
  correlationId?: string;
}

export const ToolInspector: React.FC<{ projectId: string; sessionId?: string }> = ({ projectId, sessionId }) => {
  const [events, setEvents] = useState<ToolEvent[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('ALL');
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [replayResult, setReplayResult] = useState<{ [eventId: string]: { message: string; isError?: boolean } }>({});
  const [causalFilter, setCausalFilter] = useState<string | null>(null);

  const fetchEvents = async () => {
    try {
      const url = causalFilter 
        ? `/api/debug/events/${projectId}/causal/${causalFilter}`
        : `/api/debug/events/${projectId}`;
      const response = await apiFetch(url);
      const text = await response.text();
      
      if (!response.ok) {
        if (response.status === 429 || text.toLowerCase().includes('rate')) {
          console.warn('[ToolInspector] Rate limit detected. Throttling.');
          return;
        }
        throw new Error(`Server returned ${response.status}: ${text.slice(0, 100)}`);
      }

      try {
        const data = JSON.parse(text);
        if (Array.isArray(data)) {
          setEvents(data.map((m: any) => ({
            ...m,
            payload: typeof m.payload === 'string' ? JSON.parse(m.payload) : m.payload,
            metadata: typeof m.metadata === 'string' ? JSON.parse(m.metadata) : (m.metadata || {})
          })));
        }
      } catch (parseError) {
        console.warn('[ToolInspector] Malformed JSON response:', text.slice(0, 50));
      }
    } catch (error: any) {
      console.error('[ToolInspector] Failed to fetch events:', error.message || error);
    }
  };

  const handleReplay = async (event: ToolEvent) => {
    setReplayingId(event.id);
    try {
      const res = await apiFetch('/api/debug/replay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: event.id, projectId, mode: 'verify' })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const hashStr = data.verification?.currentHash ? ` (hash: ${data.verification.currentHash.slice(0, 8)})` : '';
        const matchStr = data.verification?.hashMatch ? ' • Matches journal' : '';
        setReplayResult(prev => ({
          ...prev,
          [event.id]: { message: `Verified state${hashStr}${matchStr}` }
        }));
      } else {
        setReplayResult(prev => ({
          ...prev,
          [event.id]: { message: data.error || 'Replay verification failed', isError: true }
        }));
      }
    } catch (err: any) {
      setReplayResult(prev => ({
        ...prev,
        [event.id]: { message: err.message || 'Network error', isError: true }
      }));
    } finally {
      setReplayingId(null);
    }
  };

  const handleCausalLink = (event: ToolEvent) => {
    if (causalFilter === event.id) {
      setCausalFilter(null);
    } else {
      setCausalFilter(event.id);
    }
  };

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(fetchEvents, 10000);
    return () => clearInterval(interval);
  }, [projectId, causalFilter]);

  const filteredEvents = events.filter(e => filter === 'ALL' || e.category === filter || e.type === filter);

  const getIcon = (type: string) => {
    switch (type) {
      case 'AI_REQUEST': return <Cpu className="w-4 h-4 text-purple-400" />;
      case 'TOOL_INVOKE': return <Box className="w-4 h-4 text-blue-400" />;
      case 'FILE_UPDATED': return <FileCode className="w-4 h-4 text-green-400" />;
      case 'GIT_COMMIT_CREATED': return <GitBranch className="w-4 h-4 text-orange-400" />;
      case 'METRIC': return <Activity className="w-4 h-4 text-pink-400" />;
      case 'ARTIFACT_CREATED': return <ImageIcon className="w-4 h-4 text-cyan-400" />;
      default: return <Terminal className="w-4 h-4 text-gray-400" />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0a0a0a] text-white font-sans border-l border-[#222]">
      <div className="p-4 border-b border-[#222] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-purple-500" />
          <h2 className="text-sm font-medium tracking-tight">Tool Inspector</h2>
        </div>
        <div className="flex items-center gap-2">
          {causalFilter && (
            <button
              onClick={() => setCausalFilter(null)}
              className="bg-purple-950/70 border border-purple-800/80 text-purple-300 text-[10px] px-2 py-0.5 rounded flex items-center gap-1 hover:bg-purple-900 transition-colors"
              title="Clear causal chain filter"
            >
              <span>Chain: {causalFilter.slice(0, 6)}...</span>
              <span className="text-purple-400 font-bold">×</span>
            </button>
          )}
          <select 
            className="bg-[#1a1a1a] border border-[#333] text-[10px] px-2 py-1 rounded outline-none"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="ALL">All Events</option>
            <option value="DOMAIN">Domain</option>
            <option value="AUDIT">Audit</option>
            <option value="METRIC">Metrics</option>
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-2">
        <div className="space-y-1">
          {filteredEvents.map((event) => (
            <div key={event.id} className="group">
              <div 
                onClick={() => setExpandedId(expandedId === event.id ? null : event.id)}
                className={`flex items-center gap-3 p-2 rounded-md transition-colors cursor-pointer ${
                  expandedId === event.id ? 'bg-[#1a1a1a]' : 'hover:bg-[#151515]'
                }`}
              >
                <div className="flex-shrink-0">
                  {getIcon(event.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium truncate uppercase tracking-wider text-gray-400">
                      {event.type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[9px] text-gray-600 font-mono">
                      {new Date(event.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-[10px] text-gray-500 truncate">
                    {event.actor} • {event.id.slice(0, 8)}
                  </div>
                </div>
                {expandedId === event.id ? <ChevronDown className="w-3 h-3 text-gray-600" /> : <ChevronRight className="w-3 h-3 text-gray-600 opacity-0 group-hover:opacity-100" />}
              </div>

              <AnimatePresence>
                {expandedId === event.id && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden bg-[#111] mx-2 rounded-b-md border-x border-b border-[#222]"
                  >
                    <div className="p-3 space-y-3">
                      <div>
                        <span className="text-[9px] text-gray-500 uppercase tracking-widest font-semibold">Payload</span>
                        <pre className="mt-1 text-[10px] font-mono text-gray-300 bg-black/30 p-2 rounded max-h-40 overflow-y-auto whitespace-pre-wrap">
                          {JSON.stringify(event.payload, null, 2)}
                        </pre>
                      </div>
                      
                      {Object.keys(event.metadata || {}).length > 0 && (
                        <div>
                          <span className="text-[9px] text-gray-500 uppercase tracking-widest font-semibold">Metadata</span>
                          <div className="mt-1 flex flex-wrap gap-2">
                            {Object.entries(event.metadata).map(([k, v]) => (
                              <div key={k} className="flex gap-1 items-center bg-[#222] px-2 py-1 rounded text-[9px]">
                                <span className="text-gray-400">{k}:</span>
                                <span className="text-purple-300">
                                  {typeof v === 'number' ? `${v}ms` : String(v)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2 pt-2 border-t border-[#222]">
                        <div className="flex gap-2">
                          <button 
                            onClick={() => handleReplay(event)}
                            disabled={replayingId === event.id}
                            className={`flex items-center gap-1 text-[9px] px-2 py-1 rounded transition-colors ${
                              replayingId === event.id 
                                ? 'bg-blue-900/40 text-blue-300 animate-pulse' 
                                : 'bg-blue-950/40 text-blue-400 hover:bg-blue-900/50 hover:text-blue-300'
                            }`}
                          >
                            <Play className={`w-3 h-3 ${replayingId === event.id ? 'animate-spin' : ''}`} /> 
                            {replayingId === event.id ? 'Verifying...' : 'Replay / Verify'}
                          </button>
                          <button 
                            onClick={() => handleCausalLink(event)}
                            className={`flex items-center gap-1 text-[9px] px-2 py-1 rounded transition-colors ${
                              causalFilter === event.id
                                ? 'bg-purple-900/60 text-purple-300 border border-purple-700/60'
                                : 'bg-[#1e1e1e] text-gray-400 hover:text-gray-200 hover:bg-[#252525]'
                            }`}
                          >
                            <Clock className="w-3 h-3" /> 
                            {causalFilter === event.id ? 'Active Filter' : 'Causal Link'}
                          </button>
                        </div>
                        {replayResult[event.id] && (
                          <div className={`text-[10px] px-2 py-1 rounded ${
                            replayResult[event.id].isError ? 'bg-red-950/40 text-red-400 border border-red-900/40' : 'bg-emerald-950/40 text-emerald-400 border border-emerald-900/40'
                          }`}>
                            {replayResult[event.id].message}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>

      <div className="p-3 border-t border-[#222] bg-[#0c0c0c] flex items-center justify-between text-[10px] text-gray-500">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
          <span>Runtime: Active</span>
        </div>
        <div className="font-mono">
          {events.length} Events Total
        </div>
      </div>
    </div>
  );
};
