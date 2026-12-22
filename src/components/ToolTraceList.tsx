import { CheckCircle2, ChevronDown, ChevronRight, Terminal, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { ToolTraceItem } from '../types';

export function ToolTraceList({ traces, pendingTool }: { traces: ToolTraceItem[]; pendingTool?: string | null }) {
  const [expanded, setExpanded] = useState(false);

  if ((!traces || traces.length === 0) && !pendingTool) return null;

  return (
    <div className="mb-2.5 rounded-xl border border-stone-200 bg-stone-50/90 p-2.5 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between text-left font-medium text-stone-700 hover:text-stone-950"
      >
        <span className="flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-orange-600" />
          <span>MCP Tool Trace ({traces.length} call{traces.length === 1 ? '' : 's'})</span>
          {pendingTool && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700 animate-pulse">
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
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                t.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {t.ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
              {t.tool}
              <span className="text-[10px] opacity-65">{t.duration_ms}ms</span>
            </span>
          ))}
        </div>
      )}

      {expanded && (
        <div className="mt-2 space-y-2">
          {traces.map((t) => (
            <div key={t.id} className="rounded-lg border border-stone-200 bg-white p-2 font-mono text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-stone-900 flex items-center gap-1">
                  {t.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-red-600" />
                  )}
                  {t.tool}
                </span>
                <span className="text-stone-400">{t.duration_ms} ms</span>
              </div>
              {Object.keys(t.args || {}).length > 0 && (
                <div className="mt-1 text-stone-500 break-all">args: {JSON.stringify(t.args)}</div>
              )}
              <div className="mt-1 text-stone-700 font-sans">{t.result_summary}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
