import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, ChevronDown, ChevronRight, Terminal, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { ToolTraceItem } from '../types';

export function ToolTraceList({ traces, pendingTool }: { traces: ToolTraceItem[]; pendingTool?: string | null }) {
  const [expanded, setExpanded] = useState(false);

  if ((!traces || traces.length === 0) && !pendingTool) return null;

  return (
    <div className="neu-inset mb-2.5 rounded-xl p-2.5 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between text-left font-medium text-[#D6D0DF] hover:text-white"
      >
        <span className="flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-[#F3BF4C]" />
          <span className="font-mono text-[11px]">
            MCP Tool Trace ({traces.length} call{traces.length === 1 ? '' : 's'})
          </span>
          {pendingTool && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-[#F3BF4C]/20 px-2 py-0.5 text-[10px] font-semibold text-[#F3BF4C] animate-pulse">
              running {pendingTool}...
            </span>
          )}
        </span>
        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>

      {!expanded && traces.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {traces.map((t) => (
            <span
              key={t.id}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] ${
                t.ok
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-red-500/15 text-red-300'
              }`}
            >
              {t.ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
              {t.tool}
              <span className="text-[10px] opacity-70">{t.duration_ms}ms</span>
            </span>
          ))}
        </div>
      )}

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-2 space-y-2 overflow-hidden"
          >
            {traces.map((t) => (
              <div key={t.id} className="rounded-lg bg-[#2C2830] border border-white/8 p-2 font-mono text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#F4F1F8] flex items-center gap-1">
                    {t.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-red-400" />
                    )}
                    {t.tool}
                  </span>
                  <span className="text-[#9E95AC]">{t.duration_ms} ms</span>
                </div>
                {Object.keys(t.args || {}).length > 0 && (
                  <div className="mt-1 text-[#B6B0BF] break-all">args: {JSON.stringify(t.args)}</div>
                )}
                <div className="mt-1 text-[#E8E3F0] font-sans">{t.result_summary}</div>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
