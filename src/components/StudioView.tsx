import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Clapperboard,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  Globe,
  Loader2,
  Mail,
  MessageSquareText,
  Monitor,
  NotebookPen,
  Save,
  Smartphone,
  Sparkles,
  Terminal,
  Volume2,
} from 'lucide-react';
import type { AIProviderPreference, GroqModelId, Language, StudioMode } from '../types';
import { getAccentInk } from './M3UI';

interface StudioViewProps {
  initialMode: StudioMode;
  starterPrompt?: string;
  accentColor: string;
  language: Language;
  aiProvider?: AIProviderPreference;
  groqModel?: GroqModelId;
  onSpeakText: (text: string) => void;
  onSaveDoc: (name: string, size: number, text: string) => void;
}

type WriteFormat = 'Note' | 'Email' | 'Code' | 'Caption' | 'Blog Post' | 'Script';
type WriteTone = 'Friendly' | 'Professional' | 'Creative' | 'Concise';

const FORMAT_META: Array<{
  id: WriteFormat;
  label: string;
  hint: string;
  sample: string;
  tint: string;
  icon: typeof FileText;
}> = [
  {
    id: 'Note',
    label: 'Note',
    hint: 'Clean summary',
    sample: 'Organize key takeaways for a 7-day focus sprint',
    tint: '#34d399',
    icon: NotebookPen,
  },
  {
    id: 'Email',
    label: 'Email',
    hint: 'Crisp message',
    sample: 'Follow-up email asking a client for project feedback',
    tint: '#38bdf8',
    icon: Mail,
  },
  {
    id: 'Code',
    label: 'Code',
    hint: 'Ready snippet',
    sample: 'React countdown timer component with pause and reset',
    tint: '#a78bfa',
    icon: Terminal,
  },
  {
    id: 'Caption',
    label: 'Caption',
    hint: 'Social hook',
    sample: 'Short caption for a late-night coding setup reel',
    tint: '#f472b6',
    icon: MessageSquareText,
  },
  {
    id: 'Blog Post',
    label: 'Blog Post',
    hint: 'Long form',
    sample: 'Why local-first voice assistants feel faster on mobile',
    tint: '#fbbf24',
    icon: BookOpen,
  },
  {
    id: 'Script',
    label: 'Script',
    hint: 'Spoken flow',
    sample: '45-second YouTube intro script for an AI project demo',
    tint: '#fb7185',
    icon: Clapperboard,
  },
];

const WRITE_TONES: WriteTone[] = ['Friendly', 'Professional', 'Creative', 'Concise'];

const WEBSITE_STARTERS = [
  { label: 'Cafe site', prompt: 'ek cafe ki website banao' },
  { label: 'Portfolio', prompt: 'modern photographer portfolio' },
  { label: 'Fitness gym', prompt: 'fitness gym landing page' },
  { label: 'Study tracker', prompt: 'personal study tracker app page' },
];

export function StudioView({
  initialMode,
  starterPrompt = '',
  accentColor,
  language,
  aiProvider,
  groqModel,
  onSpeakText,
  onSaveDoc,
}: StudioViewProps) {
  const accentInk = getAccentInk(accentColor);
  const [mode, setMode] = useState<StudioMode>(initialMode);

  // Write state
  const [writeFormat, setWriteFormat] = useState<WriteFormat>('Note');
  const [writeTone, setWriteTone] = useState<WriteTone>('Friendly');
  const [writePrompt, setWritePrompt] = useState(
    initialMode === 'write' ? starterPrompt : ''
  );
  const [writeOutput, setWriteOutput] = useState('');
  const [writeLoading, setWriteLoading] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Website Builder state
  const [webPrompt, setWebPrompt] = useState(
    initialMode === 'website' ? starterPrompt : ''
  );
  const [webHtml, setWebHtml] = useState<string>(() => {
    try {
      return localStorage.getItem('ultron_last_website_html') || '';
    } catch {
      return '';
    }
  });
  const [webView, setWebView] = useState<'preview' | 'code'>('preview');
  const [webViewport, setWebViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [webLoading, setWebLoading] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    if (starterPrompt) {
      if (initialMode === 'write') {
        setWritePrompt(starterPrompt);
      } else if (initialMode === 'website') {
        setWebPrompt(starterPrompt);
      }
    }
  }, [initialMode, starterPrompt]);

  const activeFormatMeta = useMemo(
    () => FORMAT_META.find((f) => f.id === writeFormat) ?? FORMAT_META[0],
    [writeFormat]
  );

  const outputStats = useMemo(() => {
    if (!writeOutput) return null;
    const words = writeOutput.trim().split(/\s+/).filter(Boolean).length;
    const lines = writeOutput.split('\n').length;
    return { words, chars: writeOutput.length, lines };
  }, [writeOutput]);

  const htmlStats = useMemo(() => {
    if (!webHtml) return null;
    const lines = webHtml.split('\n').length;
    const kb = Math.max(1, Math.round(webHtml.length / 1024));
    return { lines, kb };
  }, [webHtml]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleGenerateWrite = async () => {
    const clean = writePrompt.trim();
    if (!clean || writeLoading) return;
    setWriteLoading(true);
    setWriteError(null);
    try {
      const res = await fetch('/api/ultron/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          format: writeFormat,
          tone: writeTone,
          language,
          aiProvider,
          groqModel,
        }),
      });
      const data = (await res.json()) as { content?: string; error?: string };
      if (!res.ok || !data.content) {
        setWriteError(data.error || 'Could not generate content.');
        return;
      }
      setWriteOutput(data.content);
    } catch {
      setWriteError('Network error while writing.');
    } finally {
      setWriteLoading(false);
    }
  };

  const handleDownloadWrite = () => {
    if (!writeOutput) return;
    const blob = new Blob([writeOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ultron-${writeFormat.toLowerCase().replace(/\s+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateWebsite = async (overridePrompt?: string) => {
    const clean = (overridePrompt ?? webPrompt).trim();
    if (!clean || webLoading) return;
    if (overridePrompt) setWebPrompt(overridePrompt);
    setWebLoading(true);
    setWebError(null);
    try {
      const res = await fetch('/api/ultron/website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: clean,
          language,
          aiProvider,
          groqModel,
        }),
      });
      const data = (await res.json()) as { html?: string; error?: string };
      if (!res.ok || !data.html) {
        setWebError(data.error || 'Could not build website.');
        return;
      }
      setWebHtml(data.html);
      setWebView('preview');
      try {
        localStorage.setItem('ultron_last_website_html', data.html);
      } catch {
        // ignore quota errors
      }
    } catch {
      setWebError('Network error while building website.');
    } finally {
      setWebLoading(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!webHtml) return;
    const blob = new Blob([webHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ultron-website.html';
    a.click();
    URL.revokeObjectURL(url);
  };

  const isCodeFormat = writeFormat === 'Code';

  return (
    <div className="m3-screen mx-auto w-full max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:py-8">
      {/* Studio Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] p-5 sm:p-6"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 0%, ${accentColor}24 0%, transparent 48%), radial-gradient(circle at 92% 95%, rgba(52, 211, 153, 0.14) 0%, transparent 46%)`,
        }}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 max-w-xl">
            <p className="text-xs font-medium text-zinc-400">
              Creative workbench · {language}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Draft &amp; Code
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
              Write crisp notes, emails, scripts, and ready-to-run code, or spin up responsive websites with instant preview.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-6 border-t border-white/[0.07] pt-3 sm:border-t-0 sm:pt-0">
            <div>
              <p className="text-xs text-zinc-500">Formats</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-white">
                {FORMAT_META.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Active draft</p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-300">
                {mode === 'write'
                  ? outputStats
                    ? `${outputStats.words}w`
                    : '—'
                  : htmlStats
                  ? `${htmlStats.kb} KB`
                  : '—'}
              </p>
            </div>
          </div>
        </div>

        {/* Underline Mode Switcher */}
        <nav
          role="tablist"
          aria-label="Studio mode"
          className="mt-5 flex gap-6 overflow-x-auto border-t border-white/[0.07] pt-1 ultron-scroll"
        >
          {[
            { id: 'write' as StudioMode, label: 'Write & Code', icon: FileText },
            { id: 'website' as StudioMode, label: 'Website Builder', icon: Globe },
          ].map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(id)}
                className={`relative flex min-h-[44px] shrink-0 items-center gap-2 px-0.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" style={active ? { color: accentColor } : undefined} />
                <span>{label}</span>
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full"
                    style={{ backgroundColor: accentColor }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* WRITE & CODE SPLIT WORKBENCH */}
      {mode === 'write' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Composer Column */}
          <section className="space-y-5 rounded-3xl border border-white/[0.07] bg-[#111117] p-5 lg:col-span-5">
            <div>
              <p className="text-xs font-medium text-zinc-400">Choose format</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
                {FORMAT_META.map(({ id, label, hint, tint, icon: Icon }) => {
                  const active = writeFormat === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setWriteFormat(id)}
                      className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#171722]'
                          : 'border-white/[0.06] bg-[#0B0B10] hover:border-white/[0.15] hover:bg-white/[0.03]'
                      }`}
                      style={
                        active
                          ? {
                              borderColor: `${accentColor}88`,
                              backgroundImage: `radial-gradient(circle at 100% 0%, ${tint}18 0%, transparent 60%)`,
                            }
                          : undefined
                      }
                    >
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-[#101016]"
                        style={{ color: tint }}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">{label}</p>
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500">{hint}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-zinc-400">Tone</p>
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.06] bg-[#0B0B10] p-1 sm:grid-cols-4 lg:grid-cols-2">
                {WRITE_TONES.map((t) => {
                  const active = writeTone === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setWriteTone(t)}
                      className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white/[0.13] text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="studio-write-prompt" className="text-xs font-medium text-zinc-400">
                  Prompt
                </label>
                <button
                  type="button"
                  onClick={() => setWritePrompt(activeFormatMeta.sample)}
                  className="text-xs text-zinc-400 underline-offset-4 hover:text-white hover:underline cursor-pointer"
                >
                  Try example
                </button>
              </div>
              <textarea
                id="studio-write-prompt"
                rows={4}
                value={writePrompt}
                onChange={(e) => setWritePrompt(e.target.value)}
                placeholder={`What should I draft in ${language}? e.g. "${activeFormatMeta.sample}"`}
                className="mt-2 w-full rounded-2xl border border-white/[0.1] bg-[#0B0B10] p-3.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={!writePrompt.trim() || writeLoading}
              onClick={() => void handleGenerateWrite()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold transition-opacity disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              {writeLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>{writeLoading ? 'Drafting…' : `Generate ${writeFormat}`}</span>
            </button>

            {writeError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {writeError}
              </p>
            )}
          </section>

          {/* Right Output Canvas */}
          <section className="flex flex-col rounded-3xl border border-white/[0.07] bg-[#111117] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-white">
                  {writeFormat} canvas
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                  {outputStats
                    ? `${writeTone} · ${outputStats.words} words · ${outputStats.lines} lines`
                    : `${writeTone} tone · Ready to generate`}
                </p>
              </div>

              {writeOutput && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyText('write', writeOutput)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3 text-xs font-medium text-white hover:bg-white/[0.07] cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'write' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'write' ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSpeakText(writeOutput.slice(0, 600))}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3 text-xs font-medium text-white hover:bg-white/[0.07] cursor-pointer whitespace-nowrap"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Speak</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveDoc(
                        `${writeFormat}-${new Date().toISOString().slice(0, 10)}.md`,
                        writeOutput.length,
                        writeOutput
                      )
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3 text-xs font-medium text-white hover:bg-white/[0.07] cursor-pointer whitespace-nowrap"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadWrite}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3 text-xs font-medium text-white hover:bg-white/[0.07] cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export</span>
                  </button>
                </div>
              )}
            </div>

            {writeOutput ? (
              <div className="mt-4 flex-1 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0B0B10]">
                {isCodeFormat && (
                  <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2 text-[11px] text-zinc-500">
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      <span className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-white/[0.12]" />
                    </div>
                    <span className="font-mono">snippet</span>
                  </div>
                )}
                <pre
                  className={`ultron-scroll max-h-[62dvh] overflow-auto p-4 sm:p-5 whitespace-pre-wrap ${
                    isCodeFormat
                      ? 'font-mono text-xs leading-relaxed text-zinc-100'
                      : 'font-sans text-sm leading-7 text-zinc-100'
                  }`}
                >
                  {writeOutput}
                </pre>
              </div>
            ) : (
              <div className="mt-4 flex flex-1 min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-[#0B0B10] p-6 text-center">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#111117]"
                  style={{ color: activeFormatMeta.tint }}
                >
                  <activeFormatMeta.icon className="h-5 w-5" />
                </div>
                <p className="mt-4 font-display text-base font-semibold text-white">
                  Ready to draft your {writeFormat.toLowerCase()}
                </p>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400">
                  Your output will appear right here with instant copy, read-aloud, local vault saving, and markdown export.
                </p>
                <button
                  type="button"
                  onClick={() => setWritePrompt(activeFormatMeta.sample)}
                  className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#111117] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" style={{ color: accentColor }} />
                  <span>Load example prompt</span>
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* WEBSITE BUILDER STUDIO */}
      {mode === 'website' && (
        <div className="space-y-5">
          {/* Prompt & Starter Showcase */}
          <section className="rounded-3xl border border-white/[0.07] bg-[#111117] p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {WEBSITE_STARTERS.map((starter, idx) => (
                <button
                  key={starter.prompt}
                  type="button"
                  disabled={webLoading}
                  onClick={() => void handleGenerateWebsite(starter.prompt)}
                  className="flex flex-col items-start rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5 text-left transition-colors hover:border-white/[0.18] hover:bg-white/[0.03] disabled:opacity-50 cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-xs font-semibold text-white">{starter.label}</span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-zinc-400">
                    {starter.prompt}
                  </p>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="studio-web-prompt" className="block text-xs font-medium text-zinc-400">
                  Website brief
                </label>
                <textarea
                  id="studio-web-prompt"
                  rows={2}
                  value={webPrompt}
                  onChange={(e) => setWebPrompt(e.target.value)}
                  placeholder='Describe your website… e.g. "ek rooftop cafe ki website banao menu aur booking button ke saath"'
                  className="mt-1.5 w-full rounded-2xl border border-white/[0.1] bg-[#0B0B10] p-3.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={!webPrompt.trim() || webLoading}
                onClick={() => void handleGenerateWebsite()}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-2xl px-6 text-sm font-semibold transition-opacity disabled:opacity-40 cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: accentColor, color: accentInk }}
              >
                {webLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Globe className="h-4 w-4" />
                )}
                <span>{webLoading ? 'Building…' : 'Build website'}</span>
              </button>
            </div>

            {webError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {webError}
              </p>
            )}
          </section>

          {/* Live Browser Frame Stage */}
          {webHtml ? (
            <section className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111117]">
              {/* Minimal Browser Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#14141C] px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-white/[0.14]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-white/[0.14]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-white/[0.14]" />
                  </div>
                  <div className="inline-flex gap-1 rounded-xl border border-white/[0.06] bg-[#0B0B10] p-1">
                    <button
                      type="button"
                      onClick={() => setWebView('preview')}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                        webView === 'preview' ? 'bg-white/[0.12] text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWebView('code')}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                        webView === 'code' ? 'bg-white/[0.12] text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>Code</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {webView === 'preview' && (
                    <div className="hidden gap-1 rounded-xl border border-white/[0.06] bg-[#0B0B10] p-1 sm:inline-flex">
                      <button
                        type="button"
                        aria-label="Mobile preview"
                        onClick={() => setWebViewport('mobile')}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                          webViewport === 'mobile' ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                        }`}
                      >
                        <Smartphone className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Desktop preview"
                        onClick={() => setWebViewport('desktop')}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                          webViewport === 'desktop' ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                        }`}
                      >
                        <Monitor className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => void copyText('web', webHtml)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#0B0B10] px-3 text-xs font-medium text-white hover:bg-white/[0.07] cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'web' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedKey === 'web' ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadHtml}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: accentColor, color: accentInk }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download HTML</span>
                  </button>
                </div>
              </div>

              {webView === 'preview' ? (
                <div className="flex justify-center overflow-hidden bg-[#09090B] p-3 sm:p-5">
                  <iframe
                    title="Generated website preview"
                    srcDoc={webHtml}
                    sandbox="allow-scripts"
                    className={`h-[64dvh] rounded-2xl border border-white/[0.08] bg-white shadow-2xl transition-all duration-300 ${
                      webViewport === 'mobile' ? 'w-full max-w-[400px]' : 'w-full'
                    }`}
                  />
                </div>
              ) : (
                <div className="bg-[#09090B]">
                  {htmlStats && (
                    <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2 font-mono text-[11px] tabular-nums text-zinc-500">
                      <span>index.html</span>
                      <span>
                        {htmlStats.lines} lines · {htmlStats.kb} KB
                      </span>
                    </div>
                  )}
                  <pre className="ultron-scroll max-h-[64dvh] overflow-auto p-4 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre">
                    {webHtml}
                  </pre>
                </div>
              )}
            </section>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/[0.12] bg-[#111117] px-6 py-14 text-center">
              <Globe className="h-8 w-8 text-zinc-600" />
              <p className="mt-3 font-display text-base font-semibold text-white">
                No website built yet
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">
                Pick one of the starter templates above or describe your own page to preview it live in mobile and desktop view.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
