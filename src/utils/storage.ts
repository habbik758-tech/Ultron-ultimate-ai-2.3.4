import type {
  AgentItem,
  ChatMessage,
  LogEntry,
  MemoryItem,
  MorningBriefData,
  Reminder,
  UltronSettings,
  UploadedDoc,
  VoiceIdProfile,
} from '../types';
import {
  DEFAULT_WORKFLOWS,
  type WorkflowDefinition,
  type WorkflowRunResult,
} from '../lib/workflowEngine';
import { normalizeMemoryItem } from '../lib/factStore';
import {
  DEFAULT_ULTRON_DISLIKES,
  DEFAULT_ULTRON_LIKES,
} from '../lib/ultronPersona';
import {
  DEFAULT_CARING_STATE,
  type CaringRuntimeState,
} from '../lib/caringEngine';
import { normalizeWakeWord } from './ultronLogic';
import {
  createInitialTownState,
  type TownWorldState,
} from '../lib/generativeAgents';
import {
  createInitialLettaWorkspace,
  type LettaWorkspaceState,
} from '../lib/lettaEngine';
import {
  createInitialHindsightWorkspace,
  type HindsightWorkspaceState,
} from '../lib/hindsightEngine';
import {
  createInitialMnemosWorkspace,
  type MnemosWorkspaceState,
} from '../lib/mnemosEngine';
import {
  createInitialSynqWorkspace,
  type SynqWorkspaceState,
} from '../lib/synqEngine';

const KEYS = {
  settings: 'openultron_mobile_settings_v2',
  reminders: 'openultron_mobile_reminders_v1',
  memories: 'openultron_mobile_memories_v1',
  messages: 'openultron_mobile_messages_v1',
  brief: 'openultron_mobile_brief_v1',
  agents: 'openultron_mobile_agents_v1',
  logs: 'openultron_mobile_logs_v1',
  docs: 'openultron_mobile_docs_v1',
  voiceId: 'openultron_mobile_voiceid_v1',
  workflows: 'openultron_mobile_workflows_v1',
  workflowRuns: 'openultron_mobile_workflow_runs_v1',
  town: 'openultron_smallville_town_v1',
  letta: 'openultron_letta_os_v1',
  hindsight: 'openultron_hindsight_banks_v1',
  mnemos: 'openultron_mnemos_vault_v1',
  synq: 'openultron_synq_research_v1',
  caring: 'openultron_human_caring_v1',
};

export const DEFAULT_SETTINGS: UltronSettings = {
  userName: 'Friend',
  callMe: 'sir',
  city: 'New Delhi',
  wakeWord: 'Ultron',
  language: 'Hinglish',
  mode: 'fast',
  thinkingLevel: 'minimal',
  accent: 'ultron',
  look: 'orb',
  orbStyle: 'neural',
  voiceEngine: 'ultron',
  aiProvider: 'auto',
  groqModel: 'llama-3.3-70b-versatile',
  ultronVoice: 'Charon',
  ultronFx: 0,
  voiceNaturalV1: true,
  ultronRedDefaultV1: true,
  personaMode: 'classic',
  humanCaring: true,
  caringVoiceMood: true,
  caringCheckIns: true,
  ultronLikes: DEFAULT_ULTRON_LIKES,
  ultronDislikes: DEFAULT_ULTRON_DISLIKES,
  rate: 1.0,
  autoSpeak: true,
  autoExtractMemory: true,
  webSearch: false,
  handsFreeWake: false,
  bargeIn: true,
  sensitivity: 3,
  fastModeV1: true,
  pauseMs: 900,
};

export const DEFAULT_REMINDERS: Reminder[] = [
  {
    id: 'seed_rem_1',
    title: 'Review today’s priorities',
    dueLabel: 'Today · 9:00 AM',
    priority: 'normal',
    done: false,
    createdAt: Date.now() - 3600_000,
  },
  {
    id: 'seed_rem_2',
    title: 'Drink water & stretch break',
    dueLabel: 'Today · 4:00 PM',
    priority: 'low',
    done: false,
    createdAt: Date.now() - 1800_000,
  },
];

export const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    id: 'seed_mem_1',
    note: 'Prefers concise, mobile-friendly Hinglish replies.',
    text: 'Prefers concise, mobile-friendly Hinglish replies.',
    source: 'seed',
    trust: 'trusted',
    category: 'preference',
    createdAt: Date.now() - 7200_000,
    created_at: Math.round(((Date.now() - 7200_000) / 1000) * 1000) / 1000,
  },
];

export const DEFAULT_AGENTS: AgentItem[] = [
  {
    id: 'agent_morning',
    name: 'Morning Digest',
    description: 'Summarizes your pending reminders into a focused morning plan.',
    schedule: 'Daily · 8:00 AM',
    prompt: 'Create a short, energizing morning focus plan from my active reminders in 4 bullet points.',
    enabled: true,
    runCount: 0,
  },
  {
    id: 'agent_sweep',
    name: 'Reminder Sweep',
    description: 'Spots high-priority or overdue items and suggests next actions.',
    schedule: 'Every evening · 7:00 PM',
    prompt: 'Review my active reminders and suggest which 2 items I should finish first tonight.',
    enabled: true,
    runCount: 0,
  },
  {
    id: 'agent_research',
    name: 'Deep Research Brief',
    description: 'Synthesizes crisp executive takeaways on any topic you assign.',
    schedule: 'On demand',
    prompt: 'Give 3 actionable learning takeaways about building reliable local-first voice assistants.',
    enabled: false,
    runCount: 0,
  },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota issues
  }
}

export function loadSettings(): UltronSettings {
  const saved = readJson<Partial<UltronSettings>>(KEYS.settings, {});
  const migrated: UltronSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    wakeWord: normalizeWakeWord(typeof saved.wakeWord === 'string' ? saved.wakeWord : DEFAULT_SETTINGS.wakeWord),
    ultronLikes:
      Array.isArray(saved.ultronLikes) && saved.ultronLikes.length > 0
        ? saved.ultronLikes
        : DEFAULT_ULTRON_LIKES,
    ultronDislikes:
      Array.isArray(saved.ultronDislikes) && saved.ultronDislikes.length > 0
        ? saved.ultronDislikes
        : DEFAULT_ULTRON_DISLIKES,
  };
  // One-time upgrade away from legacy robotic FX (ultronFx: 1, rate: 1.05) to natural voice
  let changed = false;
  if (!saved.voiceNaturalV1) {
    migrated.ultronFx = 0;
    migrated.rate = 1.0;
    migrated.voiceNaturalV1 = true;
    changed = true;
  }
  // One-time upgrade to faster replies and minimal thinking
  if (!saved.fastModeV1) {
    migrated.thinkingLevel = 'minimal';
    migrated.mode = 'fast';
    if (!saved.pauseMs || saved.pauseMs >= 1400) {
      migrated.pauseMs = 900;
    }
    migrated.fastModeV1 = true;
    changed = true;
  }
  // One-time switch to Ultron red orb as the default accent (host can still customize in Settings)
  if (!saved.ultronRedDefaultV1) {
    migrated.accent = 'ultron';
    migrated.ultronRedDefaultV1 = true;
    changed = true;
  }
  // Force single Ultron neural voice (Charon) and remove any legacy backup voice setting
  if (migrated.voiceEngine !== 'ultron') {
    migrated.voiceEngine = 'ultron';
    changed = true;
  }
  if (migrated.ultronVoice !== 'Charon') {
    migrated.ultronVoice = 'Charon';
    changed = true;
  }
  if ('fallbackVoiceURI' in (migrated as unknown as Record<string, unknown>)) {
    delete (migrated as unknown as Record<string, unknown>).fallbackVoiceURI;
    changed = true;
  }
  if (changed) {
    writeJson(KEYS.settings, migrated);
  }
  return migrated;
}

export const saveSettings = (s: UltronSettings) => writeJson(KEYS.settings, s);
export const loadReminders = (): Reminder[] => {
  const d = readJson<Reminder[] | null>(KEYS.reminders, null);
  return Array.isArray(d) ? d : DEFAULT_REMINDERS;
};
export const saveReminders = (r: Reminder[]) => writeJson(KEYS.reminders, r);
export const loadMemories = (): MemoryItem[] => {
  const d = readJson<Array<Partial<MemoryItem>> | null>(KEYS.memories, null);
  if (!Array.isArray(d)) return DEFAULT_MEMORIES;
  return d
    .map((item) => normalizeMemoryItem(item))
    .filter((item): item is MemoryItem => Boolean(item));
};
export const saveMemories = (m: MemoryItem[]) => writeJson(KEYS.memories, m);
export const loadMessages = (): ChatMessage[] => {
  const d = readJson<ChatMessage[]>(KEYS.messages, []);
  return Array.isArray(d) ? d.slice(-80) : [];
};
export const saveMessages = (m: ChatMessage[]) => writeJson(KEYS.messages, m.slice(-80));
export const loadBrief = (): MorningBriefData | null => readJson<MorningBriefData | null>(KEYS.brief, null);
export const saveBrief = (b: MorningBriefData | null) => {
  if (!b) localStorage.removeItem(KEYS.brief);
  else writeJson(KEYS.brief, b);
};
export const loadAgents = (): AgentItem[] => {
  const d = readJson<AgentItem[] | null>(KEYS.agents, null);
  return Array.isArray(d) ? d : DEFAULT_AGENTS;
};
export const saveAgents = (a: AgentItem[]) => writeJson(KEYS.agents, a);
export const loadLogs = (): LogEntry[] => {
  const d = readJson<LogEntry[]>(KEYS.logs, []);
  return Array.isArray(d) ? d.slice(-150) : [];
};
export const saveLogs = (l: LogEntry[]) => writeJson(KEYS.logs, l.slice(-150));
export const loadDocs = (): UploadedDoc[] => {
  const d = readJson<UploadedDoc[]>(KEYS.docs, []);
  return Array.isArray(d) ? d : [];
};
export const saveDocs = (d: UploadedDoc[]) => writeJson(KEYS.docs, d);
export const loadVoiceId = (): VoiceIdProfile | null => readJson<VoiceIdProfile | null>(KEYS.voiceId, null);
export const saveVoiceId = (v: VoiceIdProfile | null) => {
  if (!v) localStorage.removeItem(KEYS.voiceId);
  else writeJson(KEYS.voiceId, v);
};
export const loadWorkflows = (): WorkflowDefinition[] => {
  const d = readJson<WorkflowDefinition[] | null>(KEYS.workflows, null);
  return Array.isArray(d) && d.length > 0 ? d : DEFAULT_WORKFLOWS;
};
export const saveWorkflows = (w: WorkflowDefinition[]) => writeJson(KEYS.workflows, w);
export const loadWorkflowRuns = (): WorkflowRunResult[] => {
  const d = readJson<WorkflowRunResult[]>(KEYS.workflowRuns, []);
  return Array.isArray(d) ? d.slice(0, 15) : [];
};
export const saveWorkflowRuns = (r: WorkflowRunResult[]) => writeJson(KEYS.workflowRuns, r.slice(0, 15));
export const loadTownState = (): TownWorldState => {
  const d = readJson<TownWorldState | null>(KEYS.town, null);
  if (d && Array.isArray(d.agents) && d.agents.length > 0 && typeof d.simTimeMin === 'number') {
    return d;
  }
  return createInitialTownState();
};
export const saveTownState = (t: TownWorldState) => writeJson(KEYS.town, t);
export const loadLettaWorkspace = (): LettaWorkspaceState => {
  const d = readJson<LettaWorkspaceState | null>(KEYS.letta, null);
  if (d && Array.isArray(d.agents) && d.agents.length > 0 && typeof d.activeAgentId === 'string') {
    return d;
  }
  return createInitialLettaWorkspace();
};
export const saveLettaWorkspace = (w: LettaWorkspaceState) => writeJson(KEYS.letta, w);
export const loadHindsightWorkspace = (): HindsightWorkspaceState => {
  const d = readJson<HindsightWorkspaceState | null>(KEYS.hindsight, null);
  if (d && Array.isArray(d.banks) && d.banks.length > 0 && typeof d.activeBankId === 'string') {
    return d;
  }
  return createInitialHindsightWorkspace();
};
export const saveHindsightWorkspace = (w: HindsightWorkspaceState) => writeJson(KEYS.hindsight, w);
export const loadMnemosWorkspace = (): MnemosWorkspaceState => {
  const d = readJson<MnemosWorkspaceState | null>(KEYS.mnemos, null);
  if (d && Array.isArray(d.engrams) && typeof d.activeScope === 'string' && d.flags) {
    return {
      ...createInitialMnemosWorkspace(),
      ...d,
      tombstones: Array.isArray(d.tombstones) ? d.tombstones : [],
      journal: Array.isArray(d.journal) ? d.journal : [],
    };
  }
  return createInitialMnemosWorkspace();
};
export const saveMnemosWorkspace = (w: MnemosWorkspaceState) => writeJson(KEYS.mnemos, w);
export const loadSynqWorkspace = (): SynqWorkspaceState => {
  const d = readJson<SynqWorkspaceState | null>(KEYS.synq, null);
  if (d && Array.isArray(d.runs) && Array.isArray(d.memories)) {
    return d;
  }
  return createInitialSynqWorkspace();
};
export const saveSynqWorkspace = (w: SynqWorkspaceState) => writeJson(KEYS.synq, w);
export const loadCaringState = (): CaringRuntimeState => {
  const d = readJson<Partial<CaringRuntimeState> | null>(KEYS.caring, null);
  if (!d || typeof d !== 'object') return { ...DEFAULT_CARING_STATE, lastCheckIns: {} };
  return {
    lastCheckIns:
      d.lastCheckIns && typeof d.lastCheckIns === 'object' ? { ...d.lastCheckIns } : {},
    baseline:
      d.baseline &&
      typeof d.baseline.pitchHz === 'number' &&
      typeof d.baseline.rms === 'number' &&
      typeof d.baseline.samples === 'number'
        ? { ...d.baseline }
        : null,
    lastActivityAt: typeof d.lastActivityAt === 'number' ? d.lastActivityAt : 0,
  };
};
export const saveCaringState = (c: CaringRuntimeState) => writeJson(KEYS.caring, c);

export function clearAllLocalData(): void {
  try {
    Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
