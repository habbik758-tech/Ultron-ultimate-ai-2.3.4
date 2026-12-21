import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  BellRing,
  Brain,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Terminal,
  Timer,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { ChatMessage, PendingAction, UltronSettings } from '../types';
import { SLASH_COMMANDS } from '../utils/instantCommands';
import { formatTimeAgo, getHostLabel, isSafeExternalUrl } from '../utils/ultronLogic';
import { ActionApprovalCard } from './ActionApprovalCard';
import { getAccentInk } from './M3UI';

function getDayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((startOfNow - startOfDate) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getDayKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={i}
          className="rounded-md border border-white/[0.08] bg-white/[0.07] px-1.5 py-0.5 font-mono text-[12px] text-zinc-100"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={i} className="italic text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

function CodeBlock({
  code,
  lang,
}: {
  code: string;
  lang: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <div className="my-2.5 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#08080C]">
      <div className="flex items-center justify-between border-b border-white/[0.06] bg-white/[0.02] px-3.5 py-2 text-[11px] text-zinc-400">
        <span className="font-mono">{lang || 'code'}</span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="inline-flex min-h-[26px] items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="ultron-scroll overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-zinc-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function RichReplyBody({ text }: { text: string }) {
  const segments = useMemo(() => {
    const out: Array<{ type: 'text' | 'code'; content: string; lang?: string }> = [];
    const regex = /```([\w+-]*)\n?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        out.push({ type: 'text', content: text.slice(lastIndex, match.index) });
      }
      out.push({
        type: 'code',
        lang: match[1] || '',
        content: (match[2] || '').replace(/\n$/, ''),
      });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      out.push({ type: 'text', content: text.slice(lastIndex) });
    }
    return out;
  }, [text]);

  return (
    <div className="space-y-1.5 text-[14.5px] leading-relaxed text-zinc-100 break-words">
      {segments.map((seg, segIdx) => {
        if (seg.type === 'code') {
          return <CodeBlock key={segIdx} code={seg.content} lang={seg.lang ?? ''} />;
        }
        const lines = seg.content.split('\n');
        return (
          <div key={segIdx} className="space-y-1.5">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={lineIdx} className="h-1" />;
              }
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <p key={lineIdx} className="pt-1 font-display text-sm font-semibold text-white">
                    {renderInlineMarkdown(trimmed.replace(/^#{1,3}\s+/, ''))}
                  </p>
                );
              }
              const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
              if (bulletMatch) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2.5 pl-0.5">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" />
                    <span className="min-w-0 flex-1">{renderInlineMarkdown(bulletMatch[1])}</span>
                  </div>
                );
              }
              const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={lineIdx} className="flex items-start gap-2 pl-0.5">
                    <span className="mt-[1px] shrink-0 font-mono text-xs tabular-nums text-zinc-400">
                      {numMatch[1]}.
                    </span>
                    <span className="min-w-0 flex-1">{renderInlineMarkdown(numMatch[2])}</span>
                  </div>
                );
              }
              return (
                <p key={lineIdx} className="whitespace-pre-wrap">
                  {renderInlineMarkdown(line)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

const STARTER_CARDS = [
  {
    prompt: 'Remind me to pay electricity bill Friday',
    label: 'Smart reminder',
    icon: BellRing,
  },
  {
    prompt: 'Remember my workspace is dark mode',
    label: 'Save to memory',
    icon: Brain,
  },
  {
    prompt: '5 minute ka timer lagao',
    label: 'Instant timer',
    icon: Timer,
  },
  {
    prompt: '/humanoid',
    label: 'Slash command',
    icon: Terminal,
  },
];

interface ChatViewProps {
  messages: ChatMessage[];
  settings: UltronSettings;
  accentColor: string;
  isSending: boolean;
  isListening: boolean;
  interimText: string;
  onSendMessage: (text: string) => void;
  onRunSlashCommand: (cmd: string) => void;
  onToggleListening: () => void;
  onOpenVision: () => void;
  onSpeakText: (text: string) => void;
  onApproveAction: (action: PendingAction) => void;
  onRejectAction: (actionId: string) => void;
  onClearChat: () => void;
}

export function ChatView({
  messages,
  settings,
  accentColor,
  isSending,
  isListening,
  interimText,
  onSendMessage,
  onRunSlashCommand,
  onToggleListening,
  onOpenVision,
  onSpeakText,
  onApproveAction,
  onRejectAction,
  onClearChat,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const accentInk = getAccentInk(accentColor);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior });
  }, []);

  useEffect(() => {
    scrollToBottom('smooth');
  }, [messages.length, isSending, scrollToBottom]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distance > 180);
  };

  const showPalette = paletteOpen || draft.startsWith('/');
  const filteredCommands = useMemo(() => {
    if (!showPalette) return [];
    const q = draft.startsWith('/') ? draft.toLowerCase().trim() : '/';
    if (q === '/' || q === '') return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (c) => c.cmd.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)
    );
  }, [draft, showPalette]);

  const sendDraft = useCallback(() => {
    const clean = draft.trim();
    if (!clean || isSending) return;
    setDraft('');
    setPaletteOpen(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    if (clean.startsWith('/')) {
      onRunSlashCommand(clean);
      return;
    }
    onSendMessage(clean);
  }, [draft, isSending, onRunSlashCommand, onSendMessage]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendDraft();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && paletteOpen) {
      e.preventDefault();
      setPaletteOpen(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendDraft();
    }
  };

  const handlePickCommand = (cmd: string) => {
    setDraft('');
    setPaletteOpen(false);
    onRunSlashCommand(cmd);
  };

  const handleTogglePalette = () => {
    setPaletteOpen((prev) => !prev);
    textareaRef.current?.focus();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const quickCommands = useMemo(() => SLASH_COMMANDS.slice(0, 4), []);

  return (
    <div className="m3-screen relative mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col bg-[#09090B]">
      {/* Subtle Ambient Top Wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 opacity-70"
        style={{
          backgroundImage: `radial-gradient(ellipse 70% 100% at 20% 0%, ${accentColor}1E 0%, transparent 72%)`,
        }}
      />

      {/* Sleek Console Header */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0B0B10]/80 px-4 py-3.5 backdrop-blur-xl sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.09] bg-[#14141B] p-2">
            <img
              src="/openultron/ultron-logo.png"
              alt=""
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold tracking-tight text-white leading-tight">
              Chat
            </h1>
            <p className="mt-0.5 truncate text-xs text-zinc-400 tabular-nums">
              {messages.length > 0
                ? `${messages.length} ${messages.length === 1 ? 'message' : 'messages'} · ${settings.language}`
                : `${settings.language} · Instant commands ready`}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePalette}
            aria-label="Toggle slash commands"
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              showPalette
                ? 'text-white'
                : 'border-white/[0.08] bg-[#14141B] text-zinc-300 hover:border-white/20 hover:text-white'
            }`}
            style={
              showPalette
                ? {
                    borderColor: `${accentColor}88`,
                    backgroundColor: `${accentColor}1E`,
                  }
                : undefined
            }
          >
            <Terminal className="h-3.5 w-3.5" style={{ color: showPalette ? accentColor : undefined }} />
            <span>Commands</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              aria-label="Clear chat history"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#14141B] text-zinc-400 transition-colors hover:border-white/20 hover:text-white cursor-pointer sm:w-auto sm:gap-1.5 sm:px-3"
            >
              <Trash2 className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-medium sm:inline">Clear</span>
            </button>
          )}
        </div>
      </header>

      {/* Scrollable Message Stream */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="ultron-scroll relative min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      >
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center px-1 py-6 text-center">
            {/* Ambient Crest */}
            <div className="relative flex h-24 w-24 items-center justify-center">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 rounded-full"
                style={{
                  background: `radial-gradient(circle closest-side, color-mix(in srgb, ${accentColor} 28%, transparent) 0%, color-mix(in srgb, ${accentColor} 10%, transparent) 45%, transparent 75%)`,
                }}
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 96 96"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
              >
                <circle
                  cx="48"
                  cy="48"
                  r="45"
                  fill="none"
                  stroke="white"
                  strokeWidth="0.7"
                  strokeDasharray="3 6"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="36"
                  fill="none"
                  stroke={accentColor}
                  strokeWidth="0.9"
                  strokeOpacity="0.65"
                />
              </svg>
              <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#12121A] p-2.5 shadow-xl">
                <img
                  src="/openultron/ultron-logo.png"
                  alt=""
                  className="h-full w-full object-contain"
                />
              </div>
            </div>

            <h2 className="mt-5 font-display text-2xl font-bold tracking-tight text-white sm:text-[26px]">
              What can I help with?
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Ask anything in English, Hinglish, or Hindi — or run instant actions with{' '}
              <span className="font-mono text-zinc-200">/</span> commands.
            </p>

            {/* Curated 2x2 Action Starter Grid */}
            <div className="mt-7 grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTER_CARDS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.prompt}
                    type="button"
                    onClick={() =>
                      item.prompt.startsWith('/')
                        ? onRunSlashCommand(item.prompt)
                        : onSendMessage(item.prompt)
                    }
                    className="group flex min-h-[76px] flex-col justify-between rounded-[20px] border border-white/[0.07] bg-[#111118] p-4 text-left transition-all hover:border-white/[0.18] hover:bg-[#171721] cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.06] bg-[#0B0B10]"
                        style={{ color: accentColor }}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-zinc-600 transition-colors group-hover:text-zinc-200" />
                    </div>
                    <div className="mt-3">
                      <p className="text-[11px] font-medium text-zinc-400">{item.label}</p>
                      <p className="mt-0.5 text-xs font-semibold leading-snug text-zinc-100">
                        {item.prompt}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Quick Command Strip */}
            {quickCommands.length > 0 && (
              <div className="mt-6 flex max-w-xl flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-zinc-500">
                <span className="text-zinc-500">Quick commands:</span>
                {quickCommands.map((c) => (
                  <button
                    key={c.cmd}
                    type="button"
                    onClick={() => handlePickCommand(c.cmd)}
                    className="font-mono text-zinc-300 underline-offset-4 transition-colors hover:text-white hover:underline cursor-pointer"
                  >
                    {c.cmd}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((msg, idx) => {
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const showDayDivider =
                !prevMsg || getDayKey(prevMsg.timestamp) !== getDayKey(msg.timestamp);

              return (
                <div key={msg.id} className="space-y-4">
                  {showDayDivider && (
                    <div className="flex items-center gap-3 py-1">
                      <span className="h-px flex-1 bg-white/[0.06]" />
                      <span className="font-mono text-[11px] text-zinc-500">
                        {getDayLabel(msg.timestamp)}
                      </span>
                      <span className="h-px flex-1 bg-white/[0.06]" />
                    </div>
                  )}

                  {msg.role === 'user' ? (
                    <div className="flex flex-col items-end">
                      <div
                        className="max-w-[86%] rounded-[22px] rounded-tr-md px-4 py-3 text-[14.5px] font-medium leading-relaxed shadow-sm sm:max-w-[74%]"
                        style={{ backgroundColor: accentColor, color: accentInk }}
                      >
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      </div>
                      <span className="mt-1.5 px-1 font-mono text-[11px] tabular-nums text-zinc-500">
                        {formatTimeAgo(msg.timestamp)}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      {/* Assistant Avatar Crest */}
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#13131B] p-1.5">
                        {msg.error ? (
                          <Sparkles className="h-4 w-4 text-rose-400" />
                        ) : (
                          <img
                            src="/openultron/ultron-logo.png"
                            alt=""
                            className="h-full w-full object-contain"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 max-w-[90%] sm:max-w-[84%]">
                        <div
                          className={`rounded-[22px] rounded-tl-md px-4 py-3.5 ${
                            msg.error
                              ? 'border border-rose-500/30 bg-rose-500/10 text-rose-200'
                              : 'border border-white/[0.07] bg-[#12121A] text-zinc-100'
                          }`}
                        >
                          <div className="mb-1.5 flex items-center gap-2 text-[11px]">
                            <span
                              className="font-semibold"
                              style={{ color: msg.error ? '#FDA4AF' : accentColor }}
                            >
                              Ultron
                            </span>
                            {!msg.error && (
                              <>
                                <span className="text-zinc-600">·</span>
                                <span className="font-mono tabular-nums text-zinc-400">
                                  {msg.instant
                                    ? '0ms'
                                    : typeof msg.latencyMs === 'number'
                                    ? `${msg.latencyMs}ms`
                                    : 'AI'}
                                </span>
                              </>
                            )}
                          </div>

                          {msg.error ? (
                            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                          ) : (
                            <RichReplyBody text={msg.text} />
                          )}

                          {msg.sources && msg.sources.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
                              {msg.sources
                                .filter((s) => isSafeExternalUrl(s.url))
                                .map((src) => (
                                  <a
                                    key={src.url}
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[30px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0B10] px-2.5 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                                  >
                                    <span className="truncate max-w-[180px]">
                                      {src.title ? src.title.slice(0, 32) : getHostLabel(src.url)}
                                    </span>
                                    <ExternalLink className="h-3 w-3 shrink-0 text-zinc-500" />
                                  </a>
                                ))}
                            </div>
                          )}
                        </div>

                        {msg.pendingActions && msg.pendingActions.length > 0 && (
                          <div className="mt-2.5 space-y-2">
                            {msg.pendingActions.map((act) => (
                              <ActionApprovalCard
                                key={act.id}
                                action={act}
                                accentColor={accentColor}
                                onApprove={onApproveAction}
                                onReject={onRejectAction}
                              />
                            ))}
                          </div>
                        )}

                        <div className="mt-1.5 flex flex-wrap items-center gap-2.5 px-1 text-[11px] text-zinc-500">
                          <span className="font-mono tabular-nums">{formatTimeAgo(msg.timestamp)}</span>
                          {!msg.error && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => void handleCopy(msg.id, msg.text)}
                                aria-label="Copy reply"
                                className="inline-flex min-h-[28px] items-center gap-1 text-zinc-400 transition-colors hover:text-white cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => onSpeakText(msg.text)}
                                aria-label="Read reply aloud"
                                className="inline-flex min-h-[28px] items-center gap-1 text-zinc-400 transition-colors hover:text-white cursor-pointer"
                              >
                                <Volume2 className="h-3 w-3" />
                                <span>Speak</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start gap-2.5 sm:gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#13131B]">
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: accentColor }} />
                </div>
                <div className="rounded-[22px] rounded-tl-md border border-white/[0.07] bg-[#12121A] px-4 py-3 text-xs font-medium text-zinc-300">
                  Thinking…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Floating Scroll-to-Bottom Button */}
      {showScrollBottom && messages.length > 0 && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          aria-label="Scroll to latest message"
          className="absolute bottom-[98px] right-5 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.12] bg-[#14141D]/95 text-zinc-200 shadow-lg backdrop-blur-md transition-colors hover:border-white/30 hover:text-white cursor-pointer sm:right-8"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Floating Glass Composer Dock */}
      <div className="relative z-20 shrink-0 px-3 pb-3 pt-2 sm:px-6 sm:pb-4">
        {/* Slash Command Palette */}
        {showPalette && filteredCommands.length > 0 && (
          <div
            role="listbox"
            aria-label="Command palette"
            className="ultron-scroll absolute bottom-full left-3 right-3 z-30 mb-2 max-h-64 overflow-y-auto rounded-[24px] border border-white/[0.1] bg-[#13131C]/95 p-2 shadow-2xl backdrop-blur-xl sm:left-6 sm:right-6"
          >
            <div className="flex items-center justify-between px-3 py-1.5 text-[11px] text-zinc-400">
              <span>Slash commands</span>
              <span className="font-mono">{filteredCommands.length}</span>
            </div>
            {filteredCommands.map((item) => (
              <button
                key={item.cmd}
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => handlePickCommand(item.cmd)}
                className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-2xl px-3 text-left text-xs transition-colors hover:bg-white/[0.07] cursor-pointer"
              >
                <span className="inline-flex shrink-0 items-center gap-2 font-mono font-semibold text-white">
                  <Terminal className="h-3.5 w-3.5" style={{ color: accentColor }} />
                  {item.cmd}
                </span>
                <span className="truncate text-zinc-400">{item.desc}</span>
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="mx-auto max-w-3xl rounded-[26px] border border-white/[0.09] bg-[#12121A]/95 p-2 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-colors focus-within:border-white/[0.2]"
          style={isListening ? { borderColor: `${accentColor}88` } : undefined}
        >
          {isListening && (
            <div className="flex items-center gap-2 px-3 pb-1.5 pt-1 text-xs font-medium" style={{ color: accentColor }}>
              <Mic className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Listening{interimText ? `: “${interimText}”` : '…'}
              </span>
            </div>
          )}

          <div className="flex items-end gap-1.5">
            <button
              type="button"
              onClick={onOpenVision}
              aria-label="Attach image with Vision"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              <Camera className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={onToggleListening}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors cursor-pointer ${
                isListening ? '' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white'
              }`}
              style={isListening ? { backgroundColor: accentColor, color: accentInk } : undefined}
            >
              {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            <label htmlFor="chat-composer-input" className="sr-only">
              Message Ultron
            </label>
            <textarea
              ref={textareaRef}
              id="chat-composer-input"
              rows={1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (paletteOpen && !e.target.value.startsWith('/')) {
                  setPaletteOpen(false);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder="Message Ultron or type /…"
              className="min-h-[44px] max-h-32 flex-1 min-w-0 resize-none bg-transparent px-2 py-2.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={!draft.trim() || isSending}
              aria-label="Send message"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-transform active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              <Send className="h-[18px] w-[18px]" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
