import { useState } from 'react';
import { Copy, Download, Trash2 } from 'lucide-react';
import type { LogEntry } from '../types';
import { M3Card } from './M3UI';

interface LogsViewProps {
  logs: LogEntry[];
  onClearLogs: () => void;
}

export function LogsView({ logs, onClearLogs }: LogsViewProps) {
  const [filter, setFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [copied, setCopied] = useState(false);

  const visible = filter === 'all' ? logs : logs.filter((l) => l.level === filter);

  const formatLine = (l: LogEntry) => {
    const t = new Date(l.timestamp).toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return `${t} [${l.level}] [${l.category}] ${l.message}${l.latencyMs ? ` (${l.latencyMs}ms)` : ''}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(visible.map(formatLine).join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(visible, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'openultron-logs.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="m3-screen mx-auto w-full max-w-5xl px-4 py-4 sm:px-6 lg:py-8 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-white">Activity logs</h1>
          <p className="mt-0.5 text-xs text-[#A1A1AA]">
            {logs.length} trace events · Commands, latency, approvals & agent runs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#191920] px-3.5 text-xs font-medium text-white hover:bg-[#22222B] cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#191920] px-3.5 text-xs font-medium text-white hover:bg-[#22222B] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={onClearLogs}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-white/[0.08] bg-[#191920] px-3.5 text-xs font-medium text-[#A1A1AA] hover:text-rose-300 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/[0.06] bg-[#141419] p-1 ultron-scroll sm:inline-flex">
        {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setFilter(lvl)}
            className={`min-h-[36px] shrink-0 rounded-xl px-3.5 text-xs font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
              filter === lvl ? 'bg-[#191920] text-white' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            {lvl}
          </button>
        ))}
      </div>

      <M3Card className="bg-[#141419] p-4 font-mono text-xs max-h-[65dvh] overflow-y-auto overflow-x-auto ultron-scroll">
        {visible.length === 0 ? (
          <p className="py-10 text-center font-sans text-sm text-[#71717A]">
            No log entries match this filter.
          </p>
        ) : (
          <ul className="space-y-2">
            {visible.slice().reverse().map((l) => (
              <li
                key={l.id}
                className={`whitespace-pre-wrap break-words leading-relaxed ${
                  l.level === 'error'
                    ? 'text-rose-300'
                    : l.level === 'warn'
                    ? 'text-[#FFB938]'
                    : 'text-[#E4E4E7]'
                }`}
              >
                {formatLine(l)}
              </li>
            ))}
          </ul>
        )}
      </M3Card>
    </div>
  );
}
