export type TabId =
  | 'ultron'
  | 'chat'
  | 'vision'
  | 'studio'
  | 'quickactions'
  | 'pilot'
  | 'workflows'
  | 'agents'
  | 'town'
  | 'letta'
  | 'hindsight'
  | 'mnemos'
  | 'synq'
  | 'dashboard'
  | 'sources'
  | 'logs'
  | 'started'
  | 'account'
  | 'connections'
  | 'more'
  | 'settings';

export type StudioMode = 'write' | 'website';

export type SourcesSubTab = 'reminders' | 'memory' | 'brief' | 'docs' | 'connectors';

export type Language = 'Hinglish' | 'English' | 'Hindi';

export type AssistantMode = 'balanced' | 'fast' | 'concise';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export type Look = 'orb' | 'humanoid';

export type OrbStyle = 'neural' | 'classic';

export type PersonaMode = 'classic' | 'tactical' | 'witty';

export type OrbStatus = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export type PriorityLevel = 'low' | 'normal' | 'high';

export type MemoryCategory = 'preference' | 'fact' | 'work' | 'personal';

/** Matches OpenUltron / OpenJarvis LocalFactStore provenance tiers */
export type MemoryTrust = 'auto' | 'reviewed' | 'trusted';

export type MemorySource = 'auto' | 'manual' | 'voice' | 'tool' | 'import' | 'seed';

export const ACCENTS = {
  ultron: { label: 'Ultron red', c: '#ff2a1f' },
  gold: { label: 'Amber gold', c: '#FFB938' },
  violet: { label: 'Soft violet', c: '#A78BFA' },
  neon: { label: 'Neon blue', c: '#2f9bff' },
  arc: { label: 'Arc cyan', c: '#3ee6ff' },
  crimson: { label: 'Crimson', c: '#ff4d5e' },
  emerald: { label: 'Emerald', c: '#3dffa8' },
} as const;

export type AccentKey = keyof typeof ACCENTS;

export interface Reminder {
  id: string;
  title: string;
  dueLabel: string;
  priority: PriorityLevel;
  done: boolean;
  createdAt: number;
}

export interface MemoryItem {
  id: string;
  note: string;
  /** Canonical OpenUltron `memory_facts.jsonl` text field */
  text: string;
  /** Origin tag matching LocalFactStore (`auto`, `manual`, `voice`, `tool`, `import`, `seed`) */
  source: MemorySource;
  /** Trust tier matching LocalFactStore (`auto`, `reviewed`, `trusted`) */
  trust: MemoryTrust;
  category: MemoryCategory;
  /** JS timestamp in milliseconds */
  createdAt: number;
  /** POSIX timestamp in seconds matching Python `LocalFactStore` */
  created_at: number;
  /** Optional update timestamp in POSIX seconds */
  updated_at?: number;
}

export interface UploadedDoc {
  id: string;
  name: string;
  size: number;
  text: string;
  uploadedAt: number;
}

export interface PendingAction {
  id: string;
  tool: 'create_reminder' | 'save_memory' | 'start_timer' | 'open_quick_tool';
  title: string;
  summary: string;
  args: Record<string, string | number>;
  status?: 'pending' | 'approved' | 'rejected';
}

export interface SourceCitation {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  pendingActions?: PendingAction[];
  sources?: SourceCitation[];
  error?: boolean;
  latencyMs?: number;
  instant?: boolean;
}

export interface MorningBriefData {
  brief: string;
  sources: SourceCitation[];
  generatedAt: string;
  city: string;
  liveSearchUsed?: boolean;
}

export interface AgentItem {
  id: string;
  name: string;
  description: string;
  schedule: string;
  prompt: string;
  enabled: boolean;
  lastRunAt?: number;
  lastOutput?: string;
  runCount: number;
}

export interface LogEntry {
  id: string;
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  category: 'voice' | 'instant' | 'ai' | 'tool' | 'pilot' | 'workflow' | 'agent' | 'system';
  message: string;
  latencyMs?: number;
}

export interface PilotStep {
  id: string;
  title: string;
  detail: string;
  kind: 'reminder' | 'memory' | 'timer' | 'brief' | 'note';
  status: 'pending' | 'approved' | 'skipped' | 'stopped';
  payload?: Record<string, string | number>;
}

export interface PilotSession {
  id: string;
  goal: string;
  createdAt: number;
  active: boolean;
  steps: PilotStep[];
}

export interface VoiceIdProfile {
  enrolled: boolean;
  samples: number;
  avgEnergy: number;
  threshold: number;
  enrolledAt: number;
}

export type VoiceEngine = 'ultron';

export type AIProviderPreference = 'auto' | 'gemini' | 'groq';

export type GroqModelId =
  | 'llama-3.3-70b-versatile'
  | 'llama-3.1-8b-instant'
  | 'openai/gpt-oss-120b'
  | 'openai/gpt-oss-20b';

export type VoiceProviderPreference = 'auto' | 'elevenlabs' | 'gemini';

export type ElevenLabsModelId =
  | 'eleven_multilingual_v2'
  | 'eleven_flash_v2_5'
  | 'eleven_turbo_v2_5';

export type UltronVoiceName = 'Charon';

export interface UltronSettings {
  userName: string;
  callMe: string;
  city: string;
  wakeWord: string;
  language: Language;
  mode: AssistantMode;
  thinkingLevel: ThinkingLevel;
  accent: AccentKey;
  look: Look;
  orbStyle: OrbStyle;
  voiceEngine: VoiceEngine;
  aiProvider?: AIProviderPreference;
  groqModel?: GroqModelId;
  voiceProvider?: VoiceProviderPreference;
  elevenLabsVoiceId?: string;
  elevenLabsModel?: ElevenLabsModelId;
  ultronVoice: UltronVoiceName;
  ultronFx: number; // 0 = clean natural, 1 = subtle cinematic, 2 = heavy metal
  voiceNaturalV1?: boolean;
  fastModeV1?: boolean;
  ultronRedDefaultV1?: boolean;
  personaMode: PersonaMode;
  humanCaring?: boolean;
  caringVoiceMood?: boolean;
  caringCheckIns?: boolean;
  ultronLikes: string[];
  ultronDislikes: string[];
  rate: number;
  autoSpeak: boolean;
  autoExtractMemory: boolean;
  webSearch: boolean;
  handsFreeWake: boolean;
  bargeIn: boolean;
  sensitivity: number; // 1..5
  pauseMs: number;
}

export interface ActiveTimer {
  label: string;
  remainingSeconds: number;
  totalSeconds: number;
  running: boolean;
}
