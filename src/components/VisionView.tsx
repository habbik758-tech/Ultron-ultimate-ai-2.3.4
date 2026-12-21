import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Box,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  FileText,
  GitCompare,
  HelpCircle,
  ImagePlus,
  Lightbulb,
  Link2,
  ListChecks,
  Loader2,
  PawPrint,
  Plus,
  RotateCcw,
  ScanEye,
  Send,
  Sparkles,
  SwitchCamera,
  Trash2,
  Trees,
  User,
  Utensils,
  Volume2,
  X,
} from 'lucide-react';
import { ACCENTS, type UltronSettings } from '../types';
import { getAccentInk } from './M3UI';
import {
  buildVisionSpeakText,
  clearVisionSession,
  detectDocumentIntent,
  detectOcrIntent,
  safeLoadVisionSession,
  safeSaveVisionSession,
  type VisionAnalysis,
  type VisionEntityCategory,
  type VisionLanguage,
  type VisionMode,
  type VisionOverallConfidence,
  type VisionTurn,
} from '../lib/vision';

interface VisionViewProps {
  settings: UltronSettings;
  onSpeakText: (text: string) => void;
}

interface ImageAttachment {
  id: string;
  label: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
}

type PresetMode = Exclude<VisionMode, 'followup'>;

const MAX_IMAGES = 4;
const LANGUAGES: VisionLanguage[] = ['English', 'Hinglish', 'Hindi'];

const MODE_PRESETS: Array<{
  id: PresetMode;
  label: string;
  hint: string;
  icon: typeof ScanEye;
  prompts: Record<VisionLanguage, string>;
}> = [
  {
    id: 'scene',
    label: 'Scene',
    hint: 'Depth & objects',
    icon: ScanEye,
    prompts: {
      English:
        'Give a deep scene analysis: setting/lighting/depth, objects, people, animals, buildings, surroundings, activities, object relationships, evidence-based reasoning, and separate confirmed observations from uncertain guesses.',
      Hinglish:
        'Is image ka deep scene analysis karo: setting/lighting/depth, objects, log, animals, buildings, surroundings, activities, relationships, evidence-based reasoning, aur confirmed vs uncertain baatein alag batao.',
      Hindi:
        'इस चित्र का गहन दृश्य विश्लेषण करें: वातावरण/प्रकाश/गहराई, वस्तुएँ, लोग, जानवर, इमारतें, गतिविधियाँ, आपसी संबंध, प्रमाण-आधारित तर्क, और पक्की बातें व अनिश्चित अनुमान अलग बताएं।',
    },
  },
  {
    id: 'compare',
    label: 'Compare',
    hint: 'Side-by-side',
    icon: GitCompare,
    prompts: {
      English:
        'Compare all attached images side-by-side: similarities, exact differences with evidence, what changed, and flag anything uncertain.',
      Hinglish:
        'Sabhi attached images ko side-by-side compare karo: similarities, exact differences evidence ke saath, kya badla hai, aur jo unclear ho woh clearly batao.',
      Hindi:
        'सभी संलग्न चित्रों की तुलना करें: समानताएँ, प्रमाण सहित अंतर, क्या बदला है, और जो स्पष्ट न हो उसे अलग से बताएं।',
    },
  },
  {
    id: 'document',
    label: 'Read / Doc',
    hint: 'OCR & fields',
    icon: FileSearch,
    prompts: {
      English:
        'Read all visible text line-by-line (mark unreadable parts as [unclear]), detect document type/title, extract key-value fields with confidence, and summarize.',
      Hinglish:
        'Saara visible text exact line-by-line padho (saaf na dikhe to [unclear]), document type/title pehchano, key fields confidence ke saath nikalo aur short summary do.',
      Hindi:
        'सभी स्पष्ट पाठ पंक्ति-दर-पंक्ति पढ़ें (अस्पष्ट को [unclear] लिखें), दस्तावेज़ का प्रकार/शीर्षक पहचानें, मुख्य फ़ील्ड विश्वास स्तर सहित निकालें और सारांश दें।',
    },
  },
  {
    id: 'explain',
    label: 'Explain',
    hint: 'Step by step',
    icon: Lightbulb,
    prompts: {
      English:
        'Explain step by step what is happening in this image, screen, page, or diagram using concrete visual evidence.',
      Hinglish:
        'Step-by-step samjhao ki is image, screen, page ya diagram mein kya ho raha hai — sirf visible evidence ke basis par.',
      Hindi:
        'ठोस दृश्य प्रमाणों के आधार पर चरण-दर-चरण समझाएं कि इस चित्र, स्क्रीन, पेज या आरेख में क्या हो रहा है।',
    },
  },
  {
    id: 'food',
    label: 'Food check',
    hint: 'Nutrition est.',
    icon: Utensils,
    prompts: {
      English:
        'Identify the visible food or drink, serving context, confirmed items, uncertain ingredients, and a rough nutritional estimate.',
      Hinglish:
        'Isme kaunsa food ya drink hai, serving context, confirmed items aur uncertain ingredients alag batao, aur approximate nutrition estimate do.',
      Hindi:
        'दिखाई देने वाला भोजन या पेय पहचानें, पक्की व अनिश्चित सामग्री अलग बताएं, और अनुमानित पोषण जानकारी दें।',
    },
  },
];

const CATEGORY_META: Record<
  VisionEntityCategory,
  { label: string; icon: typeof Box; iconClass: string; bgClass: string }
> = {
  object: {
    label: 'Object',
    icon: Box,
    iconClass: 'text-sky-300',
    bgClass: 'bg-sky-500/12',
  },
  person: {
    label: 'Person',
    icon: User,
    iconClass: 'text-violet-300',
    bgClass: 'bg-violet-500/12',
  },
  animal: {
    label: 'Animal',
    icon: PawPrint,
    iconClass: 'text-amber-300',
    bgClass: 'bg-amber-500/12',
  },
  building: {
    label: 'Building',
    icon: Building2,
    iconClass: 'text-cyan-300',
    bgClass: 'bg-cyan-500/12',
  },
  surroundings: {
    label: 'Surroundings',
    icon: Trees,
    iconClass: 'text-emerald-300',
    bgClass: 'bg-emerald-500/12',
  },
  activity: {
    label: 'Activity',
    icon: Activity,
    iconClass: 'text-rose-300',
    bgClass: 'bg-rose-500/12',
  },
};

const CONFIDENCE_TEXT: Record<VisionOverallConfidence, { label: string; className: string }> = {
  high: { label: 'High confidence', className: 'text-emerald-300' },
  medium: { label: 'Medium confidence', className: 'text-amber-300' },
  low: { label: 'Low confidence', className: 'text-rose-300' },
};

const MODE_LABELS: Record<string, string> = {
  scene: 'Scene',
  compare: 'Compare',
  document: 'Document',
  explain: 'Explain',
  food: 'Food check',
  followup: 'Follow-up',
};

const QUICK_FOLLOWUPS: Record<VisionLanguage, string[]> = {
  English: ['Read any visible text', 'Explain the activities in detail', 'What is unclear here?'],
  Hinglish: ['Isme koi text likha hai?', 'Activities aur detail mein batao', 'Kya cheez unclear hai?'],
  Hindi: ['इसमें कोई लिखा हुआ पाठ है?', 'गतिविधियाँ विस्तार से बताएं', 'क्या स्पष्ट नहीं है?'],
};

function readFileAsOptimizedImage(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Selected image appears empty.'));
        return;
      }

      if (file.size <= 1_600_000) {
        resolve({
          dataUrl: rawDataUrl,
          base64: rawDataUrl.split(',')[1] ?? '',
          mimeType: file.type,
        });
        return;
      }

      const img = new Image();
      img.onerror = () => {
        resolve({
          dataUrl: rawDataUrl,
          base64: rawDataUrl.split(',')[1] ?? '',
          mimeType: file.type,
        });
      };
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl: rawDataUrl,
            base64: rawDataUrl.split(',')[1] ?? '',
            mimeType: file.type,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
        const optimizedUrl = canvas.toDataURL(outMime, 0.86);
        resolve({
          dataUrl: optimizedUrl,
          base64: optimizedUrl.split(',')[1] ?? '',
          mimeType: outMime,
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function ViewfinderBrackets({ color, active }: { color: string; active: boolean }) {
  const stroke = active ? color : 'rgba(255,255,255,0.28)';
  return (
    <div className="pointer-events-none absolute inset-3 z-10">
      <span
        className="absolute left-0 top-0 h-5 w-5 rounded-tl-md border-l-[1.5px] border-t-[1.5px] transition-colors"
        style={{ borderColor: stroke }}
      />
      <span
        className="absolute right-0 top-0 h-5 w-5 rounded-tr-md border-r-[1.5px] border-t-[1.5px] transition-colors"
        style={{ borderColor: stroke }}
      />
      <span
        className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-md border-b-[1.5px] border-l-[1.5px] transition-colors"
        style={{ borderColor: stroke }}
      />
      <span
        className="absolute bottom-0 right-0 h-5 w-5 rounded-br-md border-b-[1.5px] border-r-[1.5px] transition-colors"
        style={{ borderColor: stroke }}
      />
    </div>
  );
}

function AnalysisCard({
  analysis,
  accentColor,
  onSpeakText,
  onAskSuggestion,
  disabled,
}: {
  analysis: VisionAnalysis;
  accentColor: string;
  onSpeakText: (text: string) => void;
  onAskSuggestion: (question: string) => void;
  disabled: boolean;
}) {
  const [copiedOcr, setCopiedOcr] = useState(false);

  const handleCopyOcr = async () => {
    if (!analysis.ocrText) return;
    try {
      await navigator.clipboard.writeText(analysis.ocrText);
      setCopiedOcr(true);
      window.setTimeout(() => setCopiedOcr(false), 1600);
    } catch {
      // clipboard blocked
    }
  };

  const confidenceMeta = analysis.overallConfidence
    ? CONFIDENCE_TEXT[analysis.overallConfidence]
    : null;
  const modeLabel = analysis.mode ? MODE_LABELS[analysis.mode] ?? analysis.mode : null;

  return (
    <div className="space-y-3.5">
      {/* Main optical dossier response */}
      <article className="rounded-[22px] border border-white/[0.08] bg-[#16161E] p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-zinc-400">
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: accentColor }}>
                <Sparkles className="h-3.5 w-3.5" />
                Ultron Vision
              </span>
              {modeLabel && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="text-zinc-300">{modeLabel}</span>
                </>
              )}
              {confidenceMeta && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className={confidenceMeta.className}>{confidenceMeta.label}</span>
                </>
              )}
              {typeof analysis.imageCount === 'number' && analysis.imageCount > 1 && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="tabular-nums text-zinc-300">{analysis.imageCount} frames</span>
                </>
              )}
              {typeof analysis.latencyMs === 'number' && (
                <>
                  <span className="text-zinc-600">·</span>
                  <span className="font-mono tabular-nums text-zinc-500">
                    {(analysis.latencyMs / 1000).toFixed(1)}s
                  </span>
                </>
              )}
            </div>

            <p className="mt-3 text-[15px] leading-relaxed text-zinc-100 whitespace-pre-wrap">
              {analysis.reply || analysis.summary}
            </p>
            {analysis.summary && analysis.summary !== analysis.reply && (
              <p className="mt-2.5 border-t border-white/[0.06] pt-2.5 text-xs leading-relaxed text-zinc-400 whitespace-pre-wrap">
                {analysis.summary}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSpeakText(buildVisionSpeakText(analysis))}
            aria-label="Read analysis aloud"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0B10] text-zinc-300 transition-colors hover:border-white/20 hover:text-white cursor-pointer"
          >
            <Volume2 className="h-4 w-4" />
          </button>
        </div>

        {(analysis.sceneContext || analysis.happening) && (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {analysis.sceneContext && (
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5">
                <p className="text-xs font-semibold text-zinc-300">Scene context</p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  {analysis.sceneContext}
                </p>
              </div>
            )}
            {analysis.happening && (
              <div className="rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5">
                <p className="text-xs font-semibold text-zinc-300">What is happening</p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  {analysis.happening}
                </p>
              </div>
            )}
          </div>
        )}
      </article>

      {/* Multi-image Comparison */}
      {analysis.comparison && (
        <section className="rounded-[22px] border border-violet-400/20 bg-[#13111C] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-violet-300">
            <GitCompare className="h-4 w-4" />
            <span>Side-by-side comparison</span>
          </div>

          {analysis.comparison.overview && (
            <p className="text-xs leading-relaxed text-zinc-200">{analysis.comparison.overview}</p>
          )}

          {analysis.comparison.differences.length > 0 && (
            <div className="space-y-2.5">
              {analysis.comparison.differences.map((diff, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-white/[0.07] bg-[#0B0B10] p-3.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-violet-300/80">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <p className="font-semibold text-white">{diff.aspect}</p>
                  </div>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5">
                      <span className="text-[11px] font-medium text-zinc-400">Frame 01</span>
                      <p className="mt-1 text-zinc-100 leading-relaxed">{diff.imageA || '—'}</p>
                    </div>
                    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5">
                      <span className="text-[11px] font-medium text-zinc-400">Frame 02</span>
                      <p className="mt-1 text-zinc-100 leading-relaxed">{diff.imageB || '—'}</p>
                    </div>
                  </div>
                  {diff.evidence && (
                    <p className="mt-2 text-[11px] text-zinc-400">Evidence: {diff.evidence}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {(analysis.comparison.similarities.length > 0 ||
            analysis.comparison.changes.length > 0) && (
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
              {analysis.comparison.similarities.length > 0 && (
                <div className="rounded-2xl bg-emerald-500/[0.06] p-3.5">
                  <p className="text-xs font-semibold text-emerald-300">Similarities</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-zinc-300">
                    {analysis.comparison.similarities.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {analysis.comparison.changes.length > 0 && (
                <div className="rounded-2xl bg-amber-500/[0.06] p-3.5">
                  <p className="text-xs font-semibold text-amber-300">Notable changes</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-zinc-300">
                    {analysis.comparison.changes.map((c, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/80" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Clarification needed */}
      {analysis.clarifyingQuestion && (
        <div className="rounded-[20px] border border-amber-500/25 bg-amber-500/[0.08] p-4">
          <div className="flex items-start gap-3">
            <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <p className="text-xs font-semibold text-amber-200">Clarification needed</p>
              <p className="mt-1 text-xs leading-relaxed text-amber-100/90">
                {analysis.clarifyingQuestion}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Document understanding ledger */}
      {analysis.documentInfo && (
        <section className="rounded-[22px] border border-cyan-400/20 bg-[#0D1419] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
              <FileSearch className="h-4 w-4" />
              <span>Document intelligence</span>
            </div>
            {analysis.documentInfo.docType && (
              <span className="text-xs text-cyan-200/80">{analysis.documentInfo.docType}</span>
            )}
          </div>
          {analysis.documentInfo.title && (
            <p className="text-sm font-semibold text-white">{analysis.documentInfo.title}</p>
          )}
          {analysis.documentInfo.summary && (
            <p className="text-xs leading-relaxed text-zinc-300">{analysis.documentInfo.summary}</p>
          )}
          {analysis.documentInfo.keyFields.length > 0 && (
            <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0B0B10]">
              {analysis.documentInfo.keyFields.map((f, idx) => (
                <div key={idx} className="flex items-start justify-between gap-4 px-3.5 py-2.5 text-xs">
                  <span className="shrink-0 text-zinc-400">{f.key}</span>
                  <span className="text-right font-medium text-zinc-100 tabular-nums">
                    {f.value}
                    {f.confidence === 'uncertain' && (
                      <span className="ml-2 text-[11px] font-normal text-amber-300">
                        (uncertain)
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* OCR sheet */}
      {analysis.ocrText && (
        <section className="rounded-[22px] border border-sky-400/20 bg-[#0D1219] p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
              <FileText className="h-4 w-4" />
              <span>Visible text (OCR)</span>
            </div>
            <button
              type="button"
              onClick={handleCopyOcr}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0B10] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
            >
              {copiedOcr ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedOcr ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="mt-3 max-h-60 overflow-auto rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3.5 font-mono text-xs leading-relaxed text-zinc-100 whitespace-pre-wrap break-words ultron-scroll">
            {analysis.ocrText}
          </pre>
        </section>
      )}

      {/* Activities & Actions */}
      {analysis.activities && analysis.activities.length > 0 && (
        <section className="rounded-[22px] border border-white/[0.08] bg-[#14141B] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Activity className="h-4 w-4" style={{ color: accentColor }} />
            <span>Activities & actions</span>
          </div>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {analysis.activities.map((act, idx) => (
              <li key={idx} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-zinc-100">{act.actor}</span>
                  <ArrowRight className="h-3 w-3 text-zinc-500" />
                  <span className="font-medium" style={{ color: accentColor }}>
                    {act.action}
                  </span>
                  {act.confidence === 'uncertain' && (
                    <span className="text-[11px] text-amber-300">· uncertain</span>
                  )}
                </div>
                {act.evidence && (
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    Evidence: {act.evidence}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Detected Entities Grid */}
      {analysis.entities.length > 0 && (
        <section className="rounded-[22px] border border-white/[0.08] bg-[#14141B] p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-zinc-200">Detected entities</p>
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {analysis.entities.length}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {analysis.entities.map((ent, idx) => {
              const meta = CATEGORY_META[ent.category] ?? CATEGORY_META.object;
              const Icon = meta.icon;
              return (
                <div
                  key={`${ent.label}_${idx}`}
                  className="flex items-start gap-2.5 rounded-2xl border border-white/[0.06] bg-[#0B0B10] p-3 text-xs"
                >
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${meta.bgClass} ${meta.iconClass}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span className="font-semibold text-zinc-100">{ent.label}</span>
                      <span className="text-[11px] text-zinc-500">{meta.label}</span>
                      {ent.confidence === 'uncertain' && (
                        <span className="text-[11px] text-amber-300">· uncertain</span>
                      )}
                    </div>
                    {ent.details && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                        {ent.details}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Relationships */}
      {analysis.relationships.length > 0 && (
        <section className="rounded-[22px] border border-white/[0.08] bg-[#14141B] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Link2 className="h-4 w-4 text-zinc-400" />
            <span>Object relationships</span>
          </div>
          <ul className="mt-3 divide-y divide-white/[0.06]">
            {analysis.relationships.map((rel, idx) => (
              <li
                key={`${rel.subject}_${rel.object}_${idx}`}
                className="py-2.5 first:pt-0 last:pb-0 text-xs"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-zinc-100">
                  <span className="font-semibold">{rel.subject}</span>
                  <span className="text-[11px] text-zinc-500">—</span>
                  <span className="text-[11px] font-medium" style={{ color: accentColor }}>
                    {rel.relation}
                  </span>
                  <ArrowRight className="h-3 w-3 text-zinc-500" />
                  <span className="font-semibold">{rel.object}</span>
                </div>
                {rel.evidence && (
                  <p className="mt-1 text-[11px] text-zinc-400">Evidence: {rel.evidence}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Reasoning timeline */}
      {analysis.reasoningSteps && analysis.reasoningSteps.length > 0 && (
        <section className="rounded-[22px] border border-white/[0.08] bg-[#14141B] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <ListChecks className="h-4 w-4 text-emerald-400" />
            <span>Evidence-based reasoning</span>
          </div>
          <ol className="mt-3 space-y-3">
            {analysis.reasoningSteps.map((rs, idx) => (
              <li key={idx} className="relative flex gap-3 text-xs">
                <div className="flex flex-col items-center">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#0B0B10] font-mono text-[10px] tabular-nums text-zinc-300">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  {idx < analysis.reasoningSteps!.length - 1 && (
                    <span className="mt-1 h-full w-px bg-white/[0.08]" />
                  )}
                </div>
                <div className="min-w-0 pb-1">
                  <p className="font-medium leading-relaxed text-zinc-200">{rs.step}</p>
                  {rs.evidence && (
                    <p className="mt-0.5 text-[11px] text-zinc-400">Cue: {rs.evidence}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Confirmed vs Uncertain */}
      {(analysis.confirmedObservations.length > 0 || analysis.uncertainGuesses.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {analysis.confirmedObservations.length > 0 && (
            <section className="rounded-[22px] border border-emerald-500/20 bg-emerald-500/[0.05] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirmed</span>
              </div>
              <ul className="mt-2.5 space-y-2.5">
                {analysis.confirmedObservations.map((obs, idx) => (
                  <li key={idx} className="text-xs">
                    <p className="font-medium leading-relaxed text-zinc-100">{obs.claim}</p>
                    {obs.evidence && (
                      <p className="mt-0.5 text-[11px] text-emerald-200/75">{obs.evidence}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analysis.uncertainGuesses.length > 0 && (
            <section className="rounded-[22px] border border-amber-500/20 bg-amber-500/[0.05] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <AlertTriangle className="h-4 w-4" />
                <span>Uncertain / unclear</span>
              </div>
              <ul className="mt-2.5 space-y-2.5">
                {analysis.uncertainGuesses.map((item, idx) => (
                  <li key={idx} className="text-xs">
                    <p className="font-medium leading-relaxed text-amber-100">{item.guess}</p>
                    {item.reason && (
                      <p className="mt-0.5 text-[11px] text-amber-200/75">{item.reason}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Suggested follow-ups */}
      {analysis.suggestedQuestions.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {analysis.suggestedQuestions.map((q, idx) => (
            <button
              key={`${q}_${idx}`}
              type="button"
              disabled={disabled}
              onClick={() => onAskSuggestion(q)}
              className="group inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.09] bg-[#0B0B10] px-3 py-1.5 text-left text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <span>{q}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-colors group-hover:text-zinc-200" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function VisionView({ settings, onSpeakText }: VisionViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const initialSession = useRef(safeLoadVisionSession()).current;

  const [visionLang, setVisionLang] = useState<VisionLanguage>(
    initialSession?.language ?? settings.language
  );
  const [selectedMode, setSelectedMode] = useState<PresetMode>(
    initialSession?.selectedMode ?? 'scene'
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [dragging, setDragging] = useState(false);

  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [restoredLabels, setRestoredLabels] = useState<string[]>(
    initialSession && initialSession.turns.length > 0 ? initialSession.imageLabels : []
  );

  const [prompt, setPrompt] = useState(
    MODE_PRESETS.find((p) => p.id === (initialSession?.selectedMode ?? 'scene'))?.prompts[
      initialSession?.language ?? settings.language
    ] ?? MODE_PRESETS[0].prompts.Hinglish
  );
  const [followUp, setFollowUp] = useState('');
  const [turns, setTurns] = useState<VisionTurn[]>(initialSession?.turns ?? []);
  const [lastAnalysis, setLastAnalysis] = useState<VisionAnalysis | null>(
    initialSession?.lastAnalysis ?? null
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (turns.length === 0 && !lastAnalysis) return;
    safeSaveVisionSession({
      language: visionLang,
      selectedMode,
      imageLabels: images.length > 0 ? images.map((i) => i.label) : restoredLabels,
      turns,
      lastAnalysis,
    });
  }, [visionLang, selectedMode, images, restoredLabels, turns, lastAnalysis]);

  useEffect(() => {
    if (turns.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turns.length, loading]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const clearConversation = () => {
    setTurns([]);
    setLastAnalysis(null);
    setFollowUp('');
    setRestoredLabels([]);
    setError(null);
    clearVisionSession();
  };

  const resetAll = () => {
    stopCamera();
    setImages([]);
    setActiveImageId(null);
    clearConversation();
  };

  const startCamera = async (mode: 'environment' | 'user' = facingMode) => {
    setError(null);
    stopCamera();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is unavailable here. Use Upload Photo to analyze images.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setError('Could not open camera. Check permission or upload photos instead.');
    }
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const attachment: ImageAttachment = {
      id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `Capture ${images.length + 1} (${canvas.width}×${canvas.height})`,
      dataUrl,
      base64: dataUrl.split(',')[1] ?? '',
      mimeType: 'image/jpeg',
    };
    setImages((prev) => {
      const next = [...prev, attachment].slice(0, MAX_IMAGES);
      if (next.length >= 2) {
        setSelectedMode('compare');
        setPrompt(MODE_PRESETS.find((p) => p.id === 'compare')!.prompts[visionLang]);
      }
      return next;
    });
    setActiveImageId(attachment.id);
    setRestoredLabels([]);
    stopCamera();
  };

  const ingestFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setError(null);
    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setError(`Maximum ${MAX_IMAGES} images can be attached at once.`);
      return;
    }
    const valid = arr
      .filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type))
      .slice(0, remainingSlots);
    if (valid.length === 0) {
      setError('Please pick JPEG, PNG, or WebP images.');
      return;
    }

    try {
      const loaded: ImageAttachment[] = [];
      for (const file of valid) {
        const optimized = await readFileAsOptimizedImage(file);
        loaded.push({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: file.name || `Image ${images.length + loaded.length + 1}`,
          dataUrl: optimized.dataUrl,
          base64: optimized.base64,
          mimeType: optimized.mimeType,
        });
      }
      stopCamera();
      setImages((prev) => {
        const next = [...prev, ...loaded].slice(0, MAX_IMAGES);
        if (next.length >= 2) {
          setSelectedMode('compare');
          setPrompt(MODE_PRESETS.find((p) => p.id === 'compare')!.prompts[visionLang]);
        }
        return next;
      });
      if (loaded.length > 0) {
        setActiveImageId(loaded[loaded.length - 1].id);
      }
      setRestoredLabels([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image(s).');
    }
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (activeImageId === id) {
        setActiveImageId(next[next.length - 1]?.id ?? null);
      }
      if (next.length < 2 && selectedMode === 'compare') {
        setSelectedMode('scene');
        setPrompt(MODE_PRESETS.find((p) => p.id === 'scene')!.prompts[visionLang]);
      }
      return next;
    });
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void ingestFiles(files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length > 0) {
      void ingestFiles(e.dataTransfer.files);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      void ingestFiles(files);
    }
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      void startCamera(next);
    }
  };

  const handleSelectMode = (modeId: PresetMode) => {
    setSelectedMode(modeId);
    const preset = MODE_PRESETS.find((p) => p.id === modeId);
    if (preset) {
      setPrompt(preset.prompts[visionLang]);
    }
  };

  const handleSelectLanguage = (lang: VisionLanguage) => {
    setVisionLang(lang);
    const preset = MODE_PRESETS.find((p) => p.id === selectedMode);
    if (preset && turns.length === 0) {
      setPrompt(preset.prompts[lang]);
    }
  };

  const runVisionRequest = async (question: string, mode: VisionMode, isFollowUp: boolean) => {
    if (loading) return;
    if (images.length === 0) {
      setError('Upload or capture at least one image first.');
      return;
    }
    if (mode === 'compare' && images.length < 2) {
      setError('Add a second image to use Compare mode.');
      return;
    }
    const trimmed = question.trim();
    if (!trimmed) return;

    const ocrRequested = detectOcrIntent(trimmed, mode) || detectDocumentIntent(trimmed, mode);
    const priorHistory = isFollowUp
      ? turns
          .filter((t) => !t.error)
          .slice(-10)
          .map((t) => ({ role: t.role, text: t.text }))
      : [];

    const userTurn: VisionTurn = {
      id: `v_u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      language: visionLang,
      mode,
      timestamp: Date.now(),
      imageLabels: images.map((i) => i.label),
    };

    setTurns((prev) => (isFollowUp ? [...prev, userTurn] : [userTurn]));
    setLoading(true);
    setError(null);
    if (isFollowUp) setFollowUp('');

    try {
      const res = await fetch('/api/ultron/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          images: images.map((img, idx) => ({
            imageBase64: img.base64,
            mimeType: img.mimeType,
            label: img.label || `Image ${idx + 1}`,
          })),
          prompt: trimmed,
          language: visionLang,
          mode,
          ocrRequested,
          history: priorHistory,
          previousAnalysis: isFollowUp ? lastAnalysis : null,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        analysis?: VisionAnalysis;
        modelUsed?: string;
        latencyMs?: number;
        imageCount?: number;
        error?: string;
      };

      if (!res.ok) {
        const msg =
          data.error ||
          (res.status === 413
            ? 'Images are too large. Please try smaller or fewer photos.'
            : `Vision analysis failed (HTTP ${res.status}).`);
        setError(msg);
        setTurns((prev) => [
          ...prev,
          {
            id: `v_e_${Date.now()}`,
            role: 'assistant',
            text: msg,
            language: visionLang,
            timestamp: Date.now(),
            error: true,
          },
        ]);
        return;
      }

      const analysis: VisionAnalysis = data.analysis ?? {
        summary: data.reply || 'No response received.',
        entities: [],
        relationships: [],
        happening: '',
        confirmedObservations: [],
        uncertainGuesses: [],
        ocrText: '',
        clarifyingQuestion: '',
        suggestedQuestions: [],
        reply: data.reply || 'No response received.',
        mode,
        modelUsed: data.modelUsed,
        latencyMs: data.latencyMs,
        imageCount: data.imageCount ?? images.length,
      };

      setLastAnalysis(analysis);
      setTurns((prev) => [
        ...prev,
        {
          id: `v_a_${Date.now()}`,
          role: 'assistant',
          text: analysis.reply || analysis.summary,
          language: visionLang,
          mode,
          analysis,
          timestamp: Date.now(),
        },
      ]);

      if (settings.autoSpeak) {
        onSpeakText(buildVisionSpeakText(analysis));
      }
    } catch {
      const msg = 'Network error while analyzing image(s). Check your connection and retry.';
      setError(msg);
      setTurns((prev) => [
        ...prev,
        {
          id: `v_e_${Date.now()}`,
          role: 'assistant',
          text: msg,
          language: visionLang,
          timestamp: Date.now(),
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleFollowUpKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (followUp.trim() && images.length > 0 && !loading) {
        void runVisionRequest(followUp, 'followup', true);
      }
    }
  };

  const activePreviewIndex = activeImageId
    ? images.findIndex((item) => item.id === activeImageId)
    : images.length - 1;
  const resolvedIndex = activePreviewIndex >= 0 ? activePreviewIndex : images.length - 1;
  const activePreview = resolvedIndex >= 0 ? images[resolvedIndex] ?? null : null;

  const accentColor = ACCENTS[settings.accent]?.c ?? '#ff2a1f';
  const accentInk = getAccentInk(accentColor);
  const turnCount = Math.ceil(turns.length / 2);
  const activeModeMeta = MODE_PRESETS.find((p) => p.id === selectedMode) ?? MODE_PRESETS[0];

  return (
    <div
      className="m3-screen mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 lg:py-7"
      onPaste={handlePaste}
    >
      {/* Ambient Obsidian Hero Stage */}
      <header
        className="relative overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#101016] px-5 py-5 sm:px-7 sm:py-6"
        style={{
          backgroundImage: `radial-gradient(circle at 12% 0%, ${accentColor}22 0%, transparent 48%), radial-gradient(circle at 92% 100%, rgba(56,189,248,0.12) 0%, transparent 44%)`,
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 220 220"
          className="pointer-events-none absolute -right-10 -top-12 hidden h-56 w-56 opacity-[0.14] sm:block"
        >
          <circle cx="110" cy="110" r="96" fill="none" stroke="white" strokeWidth="0.8" strokeDasharray="3 7" />
          <circle cx="110" cy="110" r="68" fill="none" stroke={accentColor} strokeWidth="0.9" />
          <circle cx="110" cy="110" r="40" fill="none" stroke="white" strokeWidth="0.8" />
          <line x1="110" y1="6" x2="110" y2="30" stroke="white" strokeWidth="0.8" />
          <line x1="110" y1="190" x2="110" y2="214" stroke="white" strokeWidth="0.8" />
          <line x1="6" y1="110" x2="30" y2="110" stroke="white" strokeWidth="0.8" />
          <line x1="190" y1="110" x2="214" y2="110" stroke="white" strokeWidth="0.8" />
        </svg>

        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Vision
            </h1>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
              Deep scene inspection, side-by-side comparison, OCR documents, and follow-up Q&A.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-400 tabular-nums">
              <span>
                Frames <strong className="font-semibold text-zinc-100">{images.length}/{MAX_IMAGES}</strong>
              </span>
              <span className="h-3 w-px bg-white/10" aria-hidden="true" />
              <span>
                Mode <strong className="font-semibold text-zinc-100">{activeModeMeta.label}</strong>
              </span>
              <span className="h-3 w-px bg-white/10" aria-hidden="true" />
              <span>
                Turns <strong className="font-semibold text-zinc-100">{turnCount}</strong>
              </span>
            </div>
          </div>

          {/* Minimal underline language tabs */}
          <nav
            aria-label="Vision response language"
            className="flex shrink-0 items-center gap-5 border-b border-white/[0.08] sm:pb-0"
          >
            {LANGUAGES.map((lang) => {
              const active = visionLang === lang;
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => handleSelectLanguage(lang)}
                  className={`relative min-h-[40px] shrink-0 whitespace-nowrap pb-2 text-xs font-semibold transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {lang}
                  {active && (
                    <span
                      className="absolute bottom-[-1px] left-0 right-0 h-[2px] rounded-full"
                      style={{ backgroundColor: accentColor }}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileUpload}
          className="hidden"
          aria-label="Upload one or more images for analysis"
        />
      </header>

      {/* Main Optical Workbench Grid */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left column: Viewfinder Stage + 4-Slot Contact Strip + Mode Workbench */}
        <section className="space-y-4 lg:col-span-5">
          {/* Optical Viewfinder Bezel */}
          <div className="rounded-[28px] border border-white/[0.08] bg-[#111117] p-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[20px] border transition-colors bg-[#0B0B10]"
              style={{
                borderColor: dragging ? accentColor : 'rgba(255,255,255,0.08)',
              }}
            >
              <ViewfinderBrackets color={accentColor} active={dragging || cameraActive} />

              {/* Subtle center reticle when empty or live lens */}
              {(cameraActive || !activePreview) && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 64 64"
                  className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 opacity-[0.14]"
                >
                  <line x1="32" y1="12" x2="32" y2="24" stroke="white" strokeWidth="1" />
                  <line x1="32" y1="40" x2="32" y2="52" stroke="white" strokeWidth="1" />
                  <line x1="12" y1="32" x2="24" y2="32" stroke="white" strokeWidth="1" />
                  <line x1="40" y1="32" x2="52" y2="32" stroke="white" strokeWidth="1" />
                </svg>
              )}

              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />

              {activePreview && !cameraActive && (
                <img
                  src={activePreview.dataUrl}
                  alt={activePreview.label}
                  className="h-full w-full bg-[#060609] object-contain"
                />
              )}

              {activePreview && !cameraActive && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-3 pt-8 text-[11px] text-zinc-200">
                  <span className="truncate font-medium">{activePreview.label}</span>
                  <span className="shrink-0 font-mono tabular-nums text-zinc-300">
                    {String(resolvedIndex + 1).padStart(2, '0')} / {String(images.length).padStart(2, '0')}
                  </span>
                </div>
              )}

              {cameraActive && (
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-5 pt-4 text-[11px] text-zinc-200">
                  <span className="font-medium">
                    {facingMode === 'environment' ? 'Rear lens' : 'Front lens'}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    Frame {String(images.length + 1).padStart(2, '0')}
                  </span>
                </div>
              )}

              {!cameraActive && !activePreview && (
                <div className="relative z-20 flex flex-col items-center px-6 text-center">
                  <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/[0.1] bg-[#13131A]">
                    <div
                      className="absolute inset-1.5 rounded-full border opacity-45"
                      style={{ borderColor: accentColor }}
                    />
                    <ScanEye className="h-7 w-7" style={{ color: accentColor }} />
                  </div>
                  <p className="mt-4 text-sm font-semibold text-white">
                    {dragging ? 'Drop images to attach' : 'Attach up to 4 frames'}
                  </p>
                  <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-zinc-400">
                    Drop, paste, upload, or capture live with your camera for instant analysis.
                  </p>
                  <div className="mt-5 grid w-full max-w-[260px] grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-3.5 text-xs font-semibold transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
                      style={{ backgroundColor: accentColor, color: accentInk }}
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                      <span>Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#17171F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#20202B] cursor-pointer whitespace-nowrap"
                    >
                      <ImagePlus className="h-4 w-4 shrink-0" />
                      <span>Upload</span>
                    </button>
                  </div>
                </div>
              )}

              {cameraActive && (
                <div className="absolute bottom-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    aria-label="Switch camera"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/85 cursor-pointer"
                  >
                    <SwitchCamera className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={captureFrame}
                    aria-label="Capture frame"
                    className="group flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/90 bg-black/35 backdrop-blur-sm transition-transform active:scale-95 cursor-pointer"
                  >
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-full transition-transform group-hover:scale-95"
                      style={{ backgroundColor: accentColor, color: accentInk }}
                    >
                      <Camera className="h-4 w-4" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={stopCamera}
                    aria-label="Close camera"
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/85 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {/* 4-Slot Contact Filmstrip */}
            {images.length > 0 && (
              <div className="mt-3 space-y-2.5">
                <div className="grid grid-cols-4 gap-2">
                  {Array.from({ length: MAX_IMAGES }).map((_, idx) => {
                    const img = images[idx];
                    if (img) {
                      const isActive = idx === resolvedIndex;
                      return (
                        <div
                          key={img.id}
                          className="group relative aspect-square overflow-hidden rounded-xl bg-[#0B0B10] transition-all"
                          style={{
                            boxShadow: isActive
                              ? `0 0 0 2px ${accentColor}`
                              : 'inset 0 0 0 1px rgba(255,255,255,0.1)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              stopCamera();
                              setActiveImageId(img.id);
                            }}
                            aria-label={`Preview frame ${idx + 1}: ${img.label}`}
                            className="h-full w-full cursor-pointer"
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.label}
                              className="h-full w-full object-cover"
                            />
                          </button>
                          <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeImage(img.id)}
                            aria-label={`Remove ${img.label}`}
                            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white transition-colors hover:bg-rose-600 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={`empty_${idx}`}
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        aria-label={`Add image to slot ${idx + 1}`}
                        className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/[0.14] bg-[#0B0B10] text-zinc-500 transition-colors hover:border-white/30 hover:text-zinc-200 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span className="font-mono text-[10px] tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0B10] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>Add ({images.length}/{MAX_IMAGES})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void startCamera(facingMode)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B0B10] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Capture</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Clear all</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Inspection Mode Gallery & Prompt Workbench */}
          <div className="rounded-[28px] border border-white/[0.08] bg-[#111117] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-white">Inspection mode</h2>
              <span className="text-[11px] text-zinc-400">{activeModeMeta.hint}</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {MODE_PRESETS.map((preset, idx) => {
                const active = selectedMode === preset.id;
                const Icon = preset.icon;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectMode(preset.id)}
                    className={`flex min-h-[60px] flex-col items-start justify-center rounded-2xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      idx === MODE_PRESETS.length - 1 ? 'col-span-2 sm:col-span-1' : ''
                    } ${
                      active
                        ? 'text-white'
                        : 'border-white/[0.06] bg-[#0B0B10] text-zinc-300 hover:border-white/[0.16] hover:text-white'
                    }`}
                    style={
                      active
                        ? {
                            borderColor: `${accentColor}88`,
                            backgroundColor: `${accentColor}1A`,
                          }
                        : undefined
                    }
                  >
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={{ color: active ? accentColor : '#A1A1AA' }}
                    />
                    <span className="mt-1.5 text-xs font-semibold leading-tight">{preset.label}</span>
                    <span className="mt-0.5 text-[11px] leading-tight text-zinc-400">
                      {preset.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedMode === 'compare' && images.length < 2 && (
              <p className="mt-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
                Add at least 2 images to run a side-by-side comparison.
              </p>
            )}

            <label htmlFor="vision-prompt" className="mt-4 block text-xs font-medium text-zinc-400">
              Question for {images.length > 1 ? `these ${images.length} frames` : 'this frame'}
            </label>
            <textarea
              id="vision-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="mt-1.5 w-full rounded-2xl border border-white/[0.08] bg-[#0B0B10] p-3.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
            />

            <button
              type="button"
              disabled={
                images.length === 0 || loading || (selectedMode === 'compare' && images.length < 2)
              }
              onClick={() => void runVisionRequest(prompt, selectedMode, false)}
              className="mt-3.5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanEye className="h-4 w-4" />}
              <span>
                {loading
                  ? 'Analyzing…'
                  : selectedMode === 'compare'
                  ? `Compare ${images.length} images`
                  : images.length > 1
                  ? `Analyze ${images.length} images`
                  : 'Analyze image'}
              </span>
            </button>

            {error && (
              <p className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {error}
              </p>
            )}
          </div>
        </section>

        {/* Right column: Visual Dossier & Follow-up Conversation */}
        <section className="flex min-h-[540px] flex-col rounded-[28px] border border-white/[0.08] bg-[#111117] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-white">Visual dossier</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                {images.length > 0
                  ? `${images.length} active frame${images.length > 1 ? 's' : ''} ready for pixel-grounded follow-ups`
                  : restoredLabels.length > 0
                  ? 'Previous session restored · re-attach frame(s) to continue'
                  : 'Upload or capture frames to generate an inspection report'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              {turns.length > 0 && (
                <>
                  <span className="font-mono text-xs tabular-nums text-zinc-400">
                    {turnCount} {turnCount === 1 ? 'turn' : 'turns'}
                  </span>
                  <button
                    type="button"
                    onClick={clearConversation}
                    aria-label="Clear saved conversation"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0B10] text-zinc-400 transition-colors hover:border-white/20 hover:text-white cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {images.length === 0 && restoredLabels.length > 0 && turns.length > 0 && (
            <div className="mx-4 mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-xs text-amber-100 sm:mx-5">
              <span>
                Saved context from <strong className="font-semibold">{restoredLabels.join(', ')}</strong>. Re-attach frames to ask new pixel-based questions.
              </span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-[34px] shrink-0 rounded-xl bg-amber-500/20 px-3 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-500/30 cursor-pointer"
              >
                Re-attach
              </button>
            </div>
          )}

          <div className="ultron-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5 max-h-[68dvh]">
            {turns.length === 0 && !loading && (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 120 120"
                  className="h-24 w-24 text-zinc-700"
                >
                  <rect
                    x="14"
                    y="22"
                    width="92"
                    height="76"
                    rx="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeDasharray="4 4"
                  />
                  <circle cx="60" cy="60" r="22" fill="none" stroke={accentColor} strokeOpacity="0.6" strokeWidth="1.4" />
                  <circle cx="60" cy="60" r="8" fill="none" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M24 38V30H32M88 30H96V38M96 82V90H88M32 90H24V82" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                <p className="mt-4 font-display text-base font-semibold text-white">
                  Ready to inspect
                </p>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400">
                  Capture or upload up to 4 frames to inspect scenes, compare differences, extract OCR documents, and continue chatting in English, Hinglish, or Hindi.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-500">
                  <span>Depth & entities</span>
                  <span>·</span>
                  <span>Frame diff</span>
                  <span>·</span>
                  <span>Structured OCR</span>
                </div>
              </div>
            )}

            {turns.map((turn) => (
              <div key={turn.id} className={turn.role === 'user' ? 'flex justify-end' : 'block'}>
                {turn.role === 'user' ? (
                  <div
                    className="max-w-[88%] rounded-[22px] rounded-br-md px-4 py-2.5 text-sm font-medium leading-relaxed"
                    style={{ backgroundColor: accentColor, color: accentInk }}
                  >
                    <p className="whitespace-pre-wrap">{turn.text}</p>
                  </div>
                ) : turn.error ? (
                  <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                    {turn.text}
                  </div>
                ) : turn.analysis ? (
                  <AnalysisCard
                    analysis={turn.analysis}
                    accentColor={accentColor}
                    onSpeakText={onSpeakText}
                    onAskSuggestion={(q) => void runVisionRequest(q, 'followup', true)}
                    disabled={loading || images.length === 0}
                  />
                ) : (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#16161E] p-4 text-sm text-white whitespace-pre-wrap">
                    {turn.text}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#0B0B10] px-4 py-3.5 text-xs text-zinc-200">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: accentColor }} />
                <span>
                  {images.length > 1
                    ? `Comparing ${images.length} frames with visible evidence…`
                    : 'Inspecting scene, activities, relationships & evidence…'}
                </span>
              </div>
            )}
            <div ref={threadEndRef} />
          </div>

          {/* Follow-up Composer */}
          <div className="border-t border-white/[0.07] p-4">
            {images.length > 0 && turns.length > 0 && (
              <div className="ultron-scroll mb-2.5 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                {QUICK_FOLLOWUPS[visionLang].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      void runVisionRequest(
                        q,
                        q.toLowerCase().includes('text') || q.includes('पाठ')
                          ? 'document'
                          : 'followup',
                        true
                      )
                    }
                    className="min-h-[34px] shrink-0 whitespace-nowrap rounded-xl border border-white/[0.08] bg-[#0B0B10] px-3 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                rows={1}
                value={followUp}
                disabled={images.length === 0 || loading}
                onChange={(e) => setFollowUp(e.target.value)}
                onKeyDown={handleFollowUpKeyDown}
                placeholder={
                  images.length > 0
                    ? visionLang === 'Hindi'
                      ? 'इसी इमेज के बारे में अगला सवाल पूछें…'
                      : visionLang === 'Hinglish'
                      ? 'Isi image(s) ke baare mein follow-up sawaal poochho…'
                      : 'Ask a follow-up question about these image(s)…'
                    : 'Upload or capture image(s) first…'
                }
                className="min-h-[46px] max-h-28 flex-1 resize-none rounded-2xl border border-white/[0.1] bg-[#0B0B10] px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none disabled:opacity-45"
              />
              <button
                type="button"
                disabled={images.length === 0 || !followUp.trim() || loading}
                onClick={() => void runVisionRequest(followUp, 'followup', true)}
                aria-label="Send follow-up question"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                style={{ backgroundColor: accentColor, color: accentInk }}
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
