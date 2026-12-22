import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  Bot,
  Brain,
  Camera,
  Compass,
  Crosshair,
  Database,
  GitBranch,
  Layers,
  Menu,
  MessageSquare,
  Network,
  Paintbrush,
  PlugZap,
  Radio,
  ScrollText,
  SearchCheck,
  Settings as SettingsIcon,
  UserRound,
  Users,
  Zap,
} from 'lucide-react';
import {
  ACCENTS,
  type ActiveTimer,
  type AgentItem,
  type ChatMessage,
  type LogEntry,
  type MemoryCategory,
  type MemoryItem,
  type MemorySource,
  type MemoryTrust,
  type MorningBriefData,
  type PendingAction,
  type PilotSession,
  type PilotStep,
  type PriorityLevel,
  type Reminder,
  type SourceCitation,
  type SourcesSubTab,
  type StudioMode,
  type TabId,
  type UltronSettings,
  type UploadedDoc,
  type VoiceIdProfile,
} from './types';
import {
  clearAllLocalData,
  DEFAULT_AGENTS,
  DEFAULT_MEMORIES,
  DEFAULT_REMINDERS,
  DEFAULT_SETTINGS,
  loadAgents,
  loadBrief,
  loadDocs,
  loadHindsightWorkspace,
  loadLettaWorkspace,
  loadLogs,
  loadMemories,
  loadMessages,
  loadCaringState,
  loadMnemosWorkspace,
  loadReminders,
  loadSettings,
  loadSynqWorkspace,
  loadTownState,
  loadVoiceId,
  loadWorkflowRuns,
  loadWorkflows,
  saveAgents,
  saveBrief,
  saveCaringState,
  saveDocs,
  saveHindsightWorkspace,
  saveLettaWorkspace,
  saveLogs,
  saveMemories,
  saveMessages,
  saveMnemosWorkspace,
  saveReminders,
  saveSettings,
  saveSynqWorkspace,
  saveTownState,
  saveVoiceId,
  saveWorkflowRuns,
  saveWorkflows,
} from './utils/storage';
import {
  createReminderRecord,
  isGoodbyePhrase,
  normalizeWakeWord,
  sanitizeActionTitle,
} from './utils/ultronLogic';
import {
  isApproveAllCommand,
  isApproveCommand,
  isRejectCommand,
  isTimeOrDateQuery,
  matchInstantCommand,
} from './utils/instantCommands';
import {
  getClientTimeZone,
  getExactNow,
  isClockFresh,
  startLiveClockSync,
  syncLiveClock,
} from './lib/liveClock';
import {
  resolveOrbState,
  type Effort,
  type HudPhase,
  type OrbState,
} from './lib/orbStates';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';
import {
  detectTextMoodCue,
  evaluateProactiveCheckIn,
  getMealWindow,
  isLateNightHour,
  pickCaringLine,
  updateVoiceBaseline,
  type CaringPromptContext,
  type CaringRuntimeState,
  type CaringTriggerKind,
} from './lib/caringEngine';
import { UltronHudView } from './components/UltronHudView';
import { ChatView } from './components/ChatView';
import { VisionView } from './components/VisionView';
import { PilotView } from './components/PilotView';
import { AgentsView } from './components/AgentsView';
import { DashboardView } from './components/DashboardView';
import { DataSourcesView } from './components/DataSourcesView';
import { LogsView } from './components/LogsView';
import { SettingsView } from './components/SettingsView';
import { isBargeIn, isPastEcho } from './lib/echo';
import { SystemPulse } from './components/SystemPulse';
import { UltronTour } from './components/UltronTour';
import { GetStartedView } from './components/GetStartedView';
import { WorkflowsView } from './components/WorkflowsView';
import {
  DEFAULT_WORKFLOWS,
  type WorkflowDefinition,
  type WorkflowRunResult,
} from './lib/workflowEngine';
import { TownView } from './components/TownView';
import {
  advanceAgentLocally,
  createInitialTownState,
  createTownMemory,
  findNearbyAgents,
  formatSimTime,
  getActivePlanBlock,
  getLocationName,
  retrieveTownMemories,
  shouldReflect,
  touchAccessedMemories,
  type TownAgent,
  type TownPlanBlock,
  type TownWorldState,
} from './lib/generativeAgents';
import { LettaView } from './components/LettaView';
import {
  createInitialLettaWorkspace,
  createNewLettaAgent,
  parseAndImportAgentFile,
  type ArchivalPassage,
  type LettaToolDef,
  type LettaToolTrace,
  type LettaWorkspaceState,
  type McpServerConfig,
  type MemoryBlock,
} from './lib/lettaEngine';
import { HindsightView } from './components/HindsightView';
import {
  createInitialHindsightWorkspace,
  createNewHindsightBank,
  parseAndImportHindsightBank,
  recallTemprRrf,
  type HindsightFact,
  type HindsightNetwork,
  type HindsightWorkspaceState,
} from './lib/hindsightEngine';
import { MnemosView, type ReconsolidationEvaluation } from './components/MnemosView';
import {
  AFFECTIVE_PRESETS,
  applyRecallPlasticity,
  applySleepDecayAndBoost,
  computeSurprisal,
  correctEngramWithVersion,
  createInitialMnemosWorkspace,
  forgetEngram,
  inferAffectForText,
  isSuppressedByTombstone,
  parseAndImportMnemos,
  type AffectivePresetKey,
  type MnemosEngram,
  type MnemosFlags,
  type MnemosKind,
  type MnemosScope,
  type MnemosWorkspaceState,
} from './lib/mnemosEngine';
import { SynqView } from './components/SynqView';
import {
  createInitialSynqWorkspace,
  deleteSynqRunCascade,
  type SynqAgentName,
  type SynqReasoningMode,
  type SynqRunRecord,
  type SynqSemanticMemory,
  type SynqWorkspaceState,
} from './lib/synqEngine';
import {
  createFactRecord,
  parseFactsJsonl,
  promoteReviewedFacts,
  retrieveRelevantFacts,
  setFactTrust,
  upsertFact,
} from './lib/factStore';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MoreView } from './components/MoreView';
import { getAccentInk, UltronWordmark } from './components/M3UI';
import { SplashScreen } from './components/SplashScreen';
import { SetupWizard } from './components/SetupWizard';
import { OrbShowcaseModal } from './components/OrbShowcaseModal';
import { OpenAppsDialog } from './components/OpenAppsDialog';
import { QuickActionsView } from './components/QuickActionsView';
import { StudioView } from './components/StudioView';
import { AccountView } from './components/AccountView';
import { ConnectionsView } from './components/ConnectionsView';

const ALL_NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Radio }> = [
  { id: 'ultron', label: 'Ultron', icon: Radio },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'vision', label: 'Vision', icon: Camera },
  { id: 'studio', label: 'Create Studio', icon: Paintbrush },
  { id: 'quickactions', label: 'Quick actions', icon: Zap },
  { id: 'pilot', label: 'Pilot', icon: Crosshair },
  { id: 'workflows', label: 'Workflows', icon: GitBranch },
  { id: 'agents', label: 'Agents', icon: Bot },
  { id: 'letta', label: 'Letta OS', icon: Brain },
  { id: 'hindsight', label: 'Hindsight', icon: Layers },
  { id: 'mnemos', label: 'Mnemos', icon: Network },
  { id: 'synq', label: 'SYNQ', icon: SearchCheck },
  { id: 'town', label: 'Smallville', icon: Users },
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'sources', label: 'Sources', icon: Database },
  { id: 'logs', label: 'Logs', icon: ScrollText },
  { id: 'started', label: 'Get started', icon: Compass },
  { id: 'account', label: 'Account', icon: UserRound },
  { id: 'connections', label: 'Connections', icon: PlugZap },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

const MOBILE_PRIMARY_TABS: Array<{ id: TabId; label: string; icon: typeof Radio }> = [
  { id: 'ultron', label: 'Ultron', icon: Radio },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'vision', label: 'Vision', icon: Camera },
  { id: 'agents', label: 'Agents', icon: Bot },
];

const MORE_SUB_TABS: Record<string, string> = {
  quickactions: 'Quick actions',
  studio: 'Create Studio',
  account: 'Account',
  connections: 'Connections',
  synq: 'SYNQ research',
  mnemos: 'Mnemos vault',
  hindsight: 'Hindsight banks',
  letta: 'Letta OS',
  town: 'Smallville town',
  pilot: 'Pilot mode',
  workflows: 'Workflows',
  dashboard: 'Dashboard',
  sources: 'Data sources',
  logs: 'Activity logs',
  started: 'Get started',
  settings: 'Settings',
};

function mapThinkingToEffort(level: UltronSettings['thinkingLevel']): Effort {
  if (level === 'high') return 'hard';
  if (level === 'medium') return 'normal';
  return 'easy';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('ultron');
  const [sourcesSubTab, setSourcesSubTab] = useState<SourcesSubTab>('reminders');
  const [tourOpen, setTourOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [showSetup, setShowSetup] = useState(() => {
    try {
      return localStorage.getItem('ultron_setup_wizard_done_v1') !== '1';
    } catch {
      return false;
    }
  });
  const [showOpenAppsDialog, setShowOpenAppsDialog] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioMode>('write');
  const [studioStarterPrompt, setStudioStarterPrompt] = useState('');
  const lastSpokenRef = useRef<string[]>([]);
  const mainRef = useRef<HTMLElement | null>(null);
  const moreScrollTopRef = useRef<number>(0);
  const prevTabRef = useRef<TabId>(activeTab);
  const returnTabMapRef = useRef<Partial<Record<TabId, TabId>>>({});

  useLayoutEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    if (activeTab === 'more') {
      const targetTop = moreScrollTopRef.current;
      el.scrollTop = targetTop;
      const raf = window.requestAnimationFrame(() => {
        if (mainRef.current) mainRef.current.scrollTop = targetTop;
        prevTabRef.current = 'more';
      });
      return () => window.cancelAnimationFrame(raf);
    }
    el.scrollTo({ top: 0, behavior: 'auto' });
    prevTabRef.current = activeTab;
  }, [activeTab]);

  const handleOpenStudio = useCallback((mode: StudioMode, starterPrompt?: string) => {
    const origin = prevTabRef.current;
    if (origin === 'more' && mainRef.current) {
      moreScrollTopRef.current = mainRef.current.scrollTop;
    }
    if (origin !== 'studio') {
      returnTabMapRef.current.studio = origin;
    }
    setStudioMode(mode);
    setStudioStarterPrompt(starterPrompt ?? '');
    setActiveTab('studio');
  }, []);

  const handleFinishSetup = useCallback(() => {
    try {
      localStorage.setItem('ultron_setup_wizard_done_v1', '1');
    } catch {
      // ignore storage errors
    }
    setShowSetup(false);
  }, []);

  const [settings, setSettings] = useState<UltronSettings>(() => loadSettings());
  const [reminders, setReminders] = useState<Reminder[]>(() => loadReminders());
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadMessages());
  const [brief, setBrief] = useState<MorningBriefData | null>(() => loadBrief());
  const [agents, setAgents] = useState<AgentItem[]>(() => loadAgents());
  const [logs, setLogs] = useState<LogEntry[]>(() => loadLogs());
  const [docs, setDocs] = useState<UploadedDoc[]>(() => loadDocs());
  const [voiceId, setVoiceId] = useState<VoiceIdProfile | null>(() => loadVoiceId());
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>(() => loadWorkflows());
  const [workflowRuns, setWorkflowRuns] = useState<WorkflowRunResult[]>(() => loadWorkflowRuns());
  const [workflowRunning, setWorkflowRunning] = useState(false);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [townWorld, setTownWorld] = useState<TownWorldState>(() => loadTownState());
  const [townStepping, setTownStepping] = useState(false);
  const [townReflecting, setTownReflecting] = useState(false);
  const [townPlanning, setTownPlanning] = useState(false);
  const [townInterviewing, setTownInterviewing] = useState(false);
  const [townAutoRun, setTownAutoRun] = useState(false);
  const [townError, setTownError] = useState<string | null>(null);
  const townWorldRef = useRef(townWorld);
  townWorldRef.current = townWorld;

  const [lettaWorkspace, setLettaWorkspace] = useState<LettaWorkspaceState>(() => loadLettaWorkspace());
  const [lettaSending, setLettaSending] = useState(false);
  const [lettaSleeping, setLettaSleeping] = useState(false);
  const [lettaEmbeddingId, setLettaEmbeddingId] = useState<string | null>(null);
  const [lettaError, setLettaError] = useState<string | null>(null);
  const lettaRef = useRef(lettaWorkspace);
  lettaRef.current = lettaWorkspace;

  const [hindsightWorkspace, setHindsightWorkspace] = useState<HindsightWorkspaceState>(() =>
    loadHindsightWorkspace()
  );
  const [hsRetaining, setHsRetaining] = useState(false);
  const [hsReflecting, setHsReflecting] = useState(false);
  const [hsRecalling, setHsRecalling] = useState(false);
  const [hsEmbeddingId, setHsEmbeddingId] = useState<string | null>(null);
  const [hsQueryEmbedding, setHsQueryEmbedding] = useState<number[] | null>(null);
  const [hsError, setHsError] = useState<string | null>(null);
  const hsRef = useRef(hindsightWorkspace);
  hsRef.current = hindsightWorkspace;

  const [mnemosWorkspace, setMnemosWorkspace] = useState<MnemosWorkspaceState>(() =>
    loadMnemosWorkspace()
  );
  const [mnReconsolidating, setMnReconsolidating] = useState(false);
  const [mnSleeping, setMnSleeping] = useState(false);
  const [mnHandoffLoading, setMnHandoffLoading] = useState(false);
  const [mnEmbeddingId, setMnEmbeddingId] = useState<string | null>(null);
  const [mnQueryEmbedding, setMnQueryEmbedding] = useState<number[] | null>(null);
  const [mnError, setMnError] = useState<string | null>(null);
  const mnRef = useRef(mnemosWorkspace);
  mnRef.current = mnemosWorkspace;

  const [synqWorkspace, setSynqWorkspace] = useState<SynqWorkspaceState>(() =>
    loadSynqWorkspace()
  );
  const [synqRunning, setSynqRunning] = useState(false);
  const [synqError, setSynqError] = useState<string | null>(null);
  const [caringState, setCaringState] = useState<CaringRuntimeState>(() => loadCaringState());
  const caringStateRef = useRef(caringState);
  caringStateRef.current = caringState;
  const testCheckInIdxRef = useRef(0);

  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [runningAgentId, setRunningAgentId] = useState<string | null>(null);
  const [pilotSession, setPilotSession] = useState<PilotSession | null>(null);
  const [pilotLoading, setPilotLoading] = useState(false);
  const [pilotError, setPilotError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeTimer, setActiveTimer] = useState<ActiveTimer | null>(null);
  const [voiceChatActive, setVoiceChatActive] = useState(false);

  // 10-state Orb engine timestamps & interactive Neural Core Lab
  const [demoActive, setDemoActive] = useState(false);
  const [orbLabOpen, setOrbLabOpen] = useState(() =>
    typeof window !== 'undefined' ? window.location.search.includes('orbdemo') : false
  );
  const [demoStateLabel, setDemoStateLabel] = useState<OrbState>('idle');
  const [orbNow, setOrbNow] = useState(() => performance.now());
  const [activeToolsCount, setActiveToolsCount] = useState(0);
  const wakeAtRef = useRef(-Infinity);
  const doneAtRef = useRef(-Infinity);
  const errorAtRef = useRef(-Infinity);
  const lastEscRef = useRef(0);
  const voiceChatRef = useRef(false);
  const relistenTimerRef = useRef<number | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const messagesRef = useRef(messages);
  const remindersRef = useRef(reminders);
  const memoriesRef = useRef(memories);
  const docsRef = useRef(docs);
  const settingsRef = useRef(settings);
  const pilotSessionRef = useRef<PilotSession | null>(pilotSession);
  const handleApproveActionRef = useRef<(action: PendingAction) => void>(() => {});
  const handleRejectActionRef = useRef<(actionId: string) => void>(() => {});
  const handleApprovePilotStepRef = useRef<(step: PilotStep) => void>(() => {});
  const handleSkipPilotStepRef = useRef<(stepId: string) => void>(() => {});

  messagesRef.current = messages;
  remindersRef.current = reminders;
  memoriesRef.current = memories;
  docsRef.current = docs;
  settingsRef.current = settings;
  pilotSessionRef.current = pilotSession;
  voiceChatRef.current = voiceChatActive;

  const accentColor = ACCENTS[settings.accent]?.c ?? '#ff2a1f';
  const accentInk = getAccentInk(accentColor);

  // Silent server-synchronized exact clock (zero UI added)
  useEffect(() => startLiveClockSync(), []);

  // Sync dynamic CSS accent & contrast ink variables
  useEffect(() => {
    document.documentElement.style.setProperty('--acc', accentColor);
    document.documentElement.style.setProperty('--acc-ink', accentInk);
  }, [accentColor, accentInk]);

  // Persist local state
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveReminders(reminders), [reminders]);
  useEffect(() => saveMemories(memories), [memories]);
  useEffect(() => saveMessages(messages), [messages]);
  useEffect(() => saveBrief(brief), [brief]);
  useEffect(() => saveAgents(agents), [agents]);
  useEffect(() => saveLogs(logs), [logs]);
  useEffect(() => saveDocs(docs), [docs]);
  useEffect(() => saveVoiceId(voiceId), [voiceId]);
  useEffect(() => saveWorkflows(workflows), [workflows]);
  useEffect(() => saveWorkflowRuns(workflowRuns), [workflowRuns]);
  useEffect(() => saveTownState(townWorld), [townWorld]);
  useEffect(() => saveLettaWorkspace(lettaWorkspace), [lettaWorkspace]);
  useEffect(() => saveHindsightWorkspace(hindsightWorkspace), [hindsightWorkspace]);
  useEffect(() => saveMnemosWorkspace(mnemosWorkspace), [mnemosWorkspace]);
  useEffect(() => saveSynqWorkspace(synqWorkspace), [synqWorkspace]);
  useEffect(() => saveCaringState(caringState), [caringState]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const appendLog = useCallback(
    (
      level: LogEntry['level'],
      category: LogEntry['category'],
      message: string,
      latencyMs?: number
    ) => {
      const entry: LogEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        level,
        category,
        message,
        latencyMs,
      };
      setLogs((prev) => [...prev.slice(-149), entry]);
    },
    []
  );

  const pulseOrbBeat = useCallback((kind: 'wake' | 'done' | 'error') => {
    const now = performance.now();
    if (kind === 'wake') wakeAtRef.current = now;
    else if (kind === 'done') doneAtRef.current = now;
    else errorAtRef.current = now;
    setOrbNow(now);
    window.setTimeout(() => setOrbNow(performance.now()), kind === 'wake' ? 760 : kind === 'done' ? 1860 : 2660);
  }, []);

  // Countdown timer loop
  useEffect(() => {
    if (!activeTimer?.running) return;
    const id = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          showToast(`${prev.label} finished`);
          appendLog('info', 'tool', `${prev.label} completed.`);
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTimer?.running, appendLog, showToast]);

  // Double-tap Escape to halt active Pilot session (parity with OpenUltron safety stop)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      const now = Date.now();
      if (now - lastEscRef.current < 650) {
        setPilotSession((prev) => {
          if (!prev?.active) return prev;
          showToast('Pilot halted (Esc × 2)');
          appendLog('warn', 'pilot', 'Pilot halted via double Escape.');
          return {
            ...prev,
            active: false,
            steps: prev.steps.map((s) => (s.status === 'pending' ? { ...s, status: 'stopped' } : s)),
          };
        });
      }
      lastEscRef.current = now;
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendLog, showToast]);

  const sendMessageRef = useRef<(text: string, opts?: { fromVoice?: boolean }) => Promise<void>>(async () => {});
  const voiceRef = useRef<ReturnType<typeof useVoiceAssistant> | null>(null);

  const scheduleRelisten = useCallback((delayMs = 380) => {
    if (relistenTimerRef.current !== null) {
      window.clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!voiceChatRef.current && !settingsRef.current.handsFreeWake) return;
    relistenTimerRef.current = window.setTimeout(() => {
      relistenTimerRef.current = null;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (voiceChatRef.current) {
        voiceRef.current?.startListening(false, true);
      } else if (settingsRef.current.handsFreeWake) {
        voiceRef.current?.startListening(true, false);
      }
    }, delayMs);
  }, []);

  const voice = useVoiceAssistant({
    language: settings.language,
    wakeWord: settings.wakeWord,
    voiceEngine: settings.voiceEngine,
    voiceProvider: settings.voiceProvider ?? 'auto',
    elevenLabsVoiceId: settings.elevenLabsVoiceId ?? '',
    elevenLabsModel: settings.elevenLabsModel ?? 'eleven_multilingual_v2',
    ultronVoice: settings.ultronVoice,
    ultronFx: settings.ultronFx,
    rate: settings.rate,
    voiceBaseline: caringState.baseline,
    onWakeDetected: () => {
      voiceRef.current?.unlockAudio();
      pulseOrbBeat('wake');
      showToast(`“${settingsRef.current.wakeWord || 'Ultron'}” heard — speak your command`);
      appendLog('info', 'voice', `Wake word “${settingsRef.current.wakeWord || 'Ultron'}” detected.`);
    },
    onFinalTranscript: (transcript) => {
      // Exact OpenUltron echo & barge-in check (ported from lib/echo.ts)
      const recent = lastSpokenRef.current;
      if (recent.length > 0 && isPastEcho(transcript, recent)) {
        scheduleRelisten(380);
        return;
      }
      if (settingsRef.current.bargeIn && recent.length > 0 && isBargeIn(transcript, recent[recent.length - 1])) {
        voice.stopSpeaking();
      }
      // Allow natural English/Hinglish/Hindi goodbye phrases to turn off BOTH live voice chat and wake mode
      if (
        (voiceChatRef.current || settingsRef.current.handsFreeWake) &&
        (isGoodbyePhrase(transcript, settingsRef.current.wakeWord) ||
          /^(stop|stop voice|bye|goodbye|ruk jao|band karo|chup|quiet|exit voice)$/i.test(transcript.trim()))
      ) {
        const shouldDisableWake = isGoodbyePhrase(transcript, settingsRef.current.wakeWord);
        if (shouldDisableWake || !settingsRef.current.handsFreeWake) {
          setVoiceChatActive(false);
          voiceChatRef.current = false;
          if (relistenTimerRef.current !== null) {
            window.clearTimeout(relistenTimerRef.current);
            relistenTimerRef.current = null;
          }
          if (shouldDisableWake && settingsRef.current.handsFreeWake) {
            settingsRef.current = { ...settingsRef.current, handsFreeWake: false };
            setSettings((prev) => ({ ...prev, handsFreeWake: false }));
          }
          voice.stopSpeaking();
          voice.stopListening();
          showToast(shouldDisableWake ? 'Goodbye — wake mode off' : 'Voice chat ended');
          appendLog(
            'info',
            'voice',
            shouldDisableWake ? 'Goodbye heard — wake mode turned off.' : 'Voice-to-voice session ended by user.'
          );
          return;
        }
        // In hands-free wake mode, "stop"/"chup"/"ruk jao" only interrupts speech — mic stays ON until "goodbye ultron".
        voice.stopSpeaking();
        showToast('Paused speech — say "goodbye ultron" to turn off mic');
        scheduleRelisten(380);
        return;
      }
      pulseOrbBeat('wake');
      void sendMessageRef.current(transcript, { fromVoice: true });
    },
    onSpeakEnd: () => {
      if (voiceChatRef.current) {
        scheduleRelisten(380);
      } else if (settingsRef.current.handsFreeWake) {
        scheduleRelisten(460);
      }
    },
  });
  voiceRef.current = voice;

  // Cleanup pending relisten timer on unmount
  useEffect(() => {
    return () => {
      if (relistenTimerRef.current !== null) window.clearTimeout(relistenTimerRef.current);
    };
  }, []);

  // Surface neural voice errors via toast on non-HUD tabs so users know why audio skipped
  useEffect(() => {
    if (voice.voiceError && activeTab !== 'ultron') {
      showToast(voice.voiceError);
    }
  }, [activeTab, showToast, voice.voiceError]);

  const emitCaringMessage = useCallback(
    (kind: CaringTriggerKind, line: string, forceSpeak = false) => {
      const msg: ChatMessage = {
        id: `msg_care_${Date.now()}`,
        role: 'assistant',
        text: line,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, msg]);
      showToast(line.length > 70 ? `${line.slice(0, 67)}…` : line);
      appendLog('info', 'ai', `Caring check-in (${kind})`);
      setCaringState((prev) => ({
        ...prev,
        lastCheckIns: { ...prev.lastCheckIns, [kind]: Date.now() },
      }));
      if (forceSpeak || settingsRef.current.autoSpeak) {
        lastSpokenRef.current = [...lastSpokenRef.current.slice(-2), line];
        voiceRef.current?.unlockAudio();
        voiceRef.current?.speak(line);
      }
    },
    [appendLog, showToast]
  );

  const handleTestCaringCheckIn = useCallback(() => {
    const sampleKinds: CaringTriggerKind[] = [
      'heavy_voice',
      'late_night',
      'meal_lunch',
      'happy_voice',
      'idle_checkin',
    ];
    const kind = sampleKinds[testCheckInIdxRef.current % sampleKinds.length];
    testCheckInIdxRef.current += 1;
    const callMe = settingsRef.current.callMe || 'Boss';
    const line = pickCaringLine(kind, settingsRef.current.language, callMe, Date.now());
    emitCaringMessage(kind, line, true);
  }, [emitCaringMessage]);

  const handleResetVoiceBaseline = useCallback(() => {
    setCaringState((prev) => ({ ...prev, baseline: null }));
    showToast('Voice baseline reset — re-learning your normal voice');
  }, [showToast]);

  // Autonomous human-like caring check-ins (runs gently while visible & idle)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const curSettings = settingsRef.current;
      if (curSettings.humanCaring === false || curSettings.caringCheckIns === false) return;
      if (isSending || voiceRef.current?.isListening || voiceRef.current?.isSpeaking || voiceRef.current?.isSynthLoading) {
        return;
      }
      if (voiceChatRef.current) return;
      const now = Date.now();
      const localHour = getExactNow().getHours();
      const res = evaluateProactiveCheckIn({
        state: caringStateRef.current,
        now,
        localHour,
        language: curSettings.language,
        callMe: curSettings.callMe || 'Boss',
        enableCheckIns: true,
        enableVoiceMood: curSettings.caringVoiceMood !== false,
      });
      if (res) {
        emitCaringMessage(res.kind, res.text, false);
      }
    }, 45_000);
    return () => window.clearInterval(id);
  }, [emitCaringMessage, isSending]);

  // Start/stop hands-free wake word mode when toggled in settings or when language changes
  useEffect(() => {
    if (voiceChatRef.current) return;
    if (settings.handsFreeWake) {
      if (!voice.isSpeaking && !voice.isSynthLoading) {
        voice.startListening(true, false);
      }
    } else if (voice.isListening) {
      voice.stopListening();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.handsFreeWake, settings.language]);

  const handleStartTimer = useCallback(
    (seconds: number, label: string) => {
      const safeSecs = Math.max(5, Math.min(36000, Math.round(seconds)));
      setActiveTimer({
        label: label || 'Timer',
        totalSeconds: safeSecs,
        remainingSeconds: safeSecs,
        running: true,
      });
      showToast(`Started ${label || 'timer'}`);
      appendLog('info', 'tool', `Started timer: ${label || 'Timer'} (${safeSecs}s)`);
    },
    [appendLog, showToast]
  );

  const handleAddReminder = useCallback(
    (title: string, dueLabel: string, priority: PriorityLevel) => {
      const record = createReminderRecord(title, dueLabel, priority);
      if (!record) return;
      setReminders((prev) => [record, ...prev]);
      showToast('Reminder saved');
      appendLog('info', 'tool', `Reminder added: ${record.title}`);
    },
    [appendLog, showToast]
  );

  const handleAddMemory = useCallback(
    (note: string, category: MemoryCategory, source: MemorySource = 'manual', trust?: MemoryTrust) => {
      const record = createFactRecord(note, {
        category,
        source,
        trust: trust ?? (source === 'auto' ? 'auto' : 'trusted'),
      });
      if (!record) return;
      let outcome = { added: false, upgraded: false };
      setMemories((prev) => {
        const res = upsertFact(prev, record);
        outcome = { added: res.added, upgraded: res.upgraded };
        return res.facts;
      });
      if (source !== 'auto') {
        showToast(outcome.upgraded ? 'Memory promoted to trusted' : 'Saved to LocalFactStore');
      }
      appendLog(
        'info',
        'tool',
        `Fact ${outcome.upgraded ? 'promoted' : outcome.added ? 'stored' : 'deduped'} (${category}, ${record.source}/${record.trust})`
      );
    },
    [appendLog, showToast]
  );

  const handleSetMemoryTrust = useCallback(
    (id: string, trust: MemoryTrust) => {
      setMemories((prev) => setFactTrust(prev, id, trust));
      showToast(`Trust set to ${trust}`);
      appendLog('info', 'tool', `Fact trust updated to ${trust}`);
    },
    [appendLog, showToast]
  );

  const handlePromoteReviewed = useCallback(() => {
    let count = 0;
    setMemories((prev) => {
      const res = promoteReviewedFacts(prev);
      count = res.promotedCount;
      return res.facts;
    });
    showToast(count > 0 ? `Promoted ${count} reviewed fact(s)` : 'No reviewed facts to promote');
  }, [showToast]);

  const handleImportMemories = useCallback(
    (rawContent: string) => {
      const imported = parseFactsJsonl(rawContent);
      if (imported.length === 0) {
        showToast('No valid facts found in file');
        return;
      }
      let addedCount = 0;
      setMemories((prev) => {
        let next = prev;
        for (const item of imported) {
          const res = upsertFact(next, item);
          next = res.facts;
          if (res.added) addedCount++;
        }
        return next;
      });
      showToast(`Imported ${addedCount} new fact(s) from JSONL`);
      appendLog('info', 'system', `Imported ${addedCount} fact(s) into LocalFactStore.`);
    },
    [appendLog, showToast]
  );

  const extractFactsInBackground = useCallback(
    async (userText: string, assistantText: string) => {
      if (!settingsRef.current.autoExtractMemory) return;
      try {
        const res = await fetch('/api/ultron/memory/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userText,
            assistantText,
            existingFacts: memoriesRef.current.slice(0, 30).map((m) => m.text || m.note),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          facts?: Array<{ text: string; category?: MemoryCategory }>;
        };
        const extracted = Array.isArray(data.facts) ? data.facts : [];
        if (extracted.length === 0) return;

        let newCount = 0;
        setMemories((prev) => {
          let next = prev;
          for (const item of extracted) {
            const rec = createFactRecord(item.text, {
              category: item.category ?? 'fact',
              source: 'auto',
              trust: 'auto',
            });
            if (!rec) continue;
            const up = upsertFact(next, rec);
            next = up.facts;
            if (up.added) newCount++;
          }
          return next;
        });
        if (newCount > 0) {
          showToast(`Learned ${newCount} new fact${newCount > 1 ? 's' : ''}`);
          appendLog('info', 'tool', `LocalFactStore auto-extracted ${newCount} fact(s).`);
        }
      } catch {
        // background extraction never interrupts voice/chat flow
      }
    },
    [appendLog, showToast]
  );

  const pushInstantReply = useCallback(
    (userText: string, reply: string) => {
      const now = Date.now();
      setMessages((prev) => [
        ...prev,
        { id: `msg_u_${now}`, role: 'user', text: userText, timestamp: now },
        {
          id: `msg_i_${now + 1}`,
          role: 'assistant',
          text: reply,
          timestamp: now + 1,
          instant: true,
          latencyMs: 0,
        },
      ]);
      appendLog('info', 'instant', `Instant command: ${userText} → ${reply}`, 0);
      pulseOrbBeat('done');
      if ((settingsRef.current.autoSpeak || voiceChatRef.current) && reply !== 'Stopped.') {
        lastSpokenRef.current = [...lastSpokenRef.current.slice(-2), reply];
        voice.speak(reply);
      } else if (voiceChatRef.current || settingsRef.current.handsFreeWake) {
        scheduleRelisten(400);
      }
    },
    [appendLog, pulseOrbBeat, scheduleRelisten, voice]
  );

  const sendMessage = useCallback(
    async (rawText: string, opts?: { fromVoice?: boolean }) => {
      const text = rawText.trim();
      if (!text) return;

      // Unlock reusable audio element during the user gesture so delayed neural TTS never triggers autoplay blocks
      voice.unlockAudio();

      // Ensure exact server-synced clock before replying to time/date queries
      if (isTimeOrDateQuery(text) && !isClockFresh(60_000)) {
        await syncLiveClock(2);
      }

      // 0) If Ultron is waiting for approval (action card or Pilot step), let voice/text "Approve kardo" execute it hands-free
      const pendingList: PendingAction[] = [];
      for (const msg of messagesRef.current) {
        for (const act of msg.pendingActions ?? []) {
          if ((act.status ?? 'pending') === 'pending') pendingList.push(act);
        }
      }
      const pendingPilotSteps = (pilotSessionRef.current?.steps ?? []).filter(
        (s) => s.status === 'pending'
      );

      if (pendingList.length > 0) {
        const lang = settingsRef.current.language;
        if (isApproveAllCommand(text)) {
          pendingList.forEach((act) => handleApproveActionRef.current(act));
          const reply =
            lang === 'Hindi'
              ? `सभी ${pendingList.length} पेंडिंग एक्शन अप्रूव कर दिए हैं।`
              : lang === 'English'
              ? `Approved all ${pendingList.length} pending actions.`
              : `Sabhi ${pendingList.length} pending actions approve kar diye.`;
          pushInstantReply(text, reply);
          return;
        }
        if (isApproveCommand(text)) {
          const target = pendingList[pendingList.length - 1];
          handleApproveActionRef.current(target);
          const reply =
            lang === 'Hindi'
              ? `अप्रूव कर दिया: ${target.title}`
              : lang === 'English'
              ? `Approved: ${target.title}`
              : `Approve kar diya: ${target.title}`;
          pushInstantReply(text, reply);
          return;
        }
        if (isRejectCommand(text)) {
          const target = pendingList[pendingList.length - 1];
          handleRejectActionRef.current(target.id);
          const reply =
            lang === 'Hindi'
              ? `रद्द कर दिया: ${target.title}`
              : lang === 'English'
              ? `Dismissed: ${target.title}`
              : `Cancel kar diya: ${target.title}`;
          pushInstantReply(text, reply);
          return;
        }
      } else if (pendingPilotSteps.length > 0) {
        const lang = settingsRef.current.language;
        if (isApproveAllCommand(text)) {
          pendingPilotSteps.forEach((step) => handleApprovePilotStepRef.current(step));
          const reply =
            lang === 'Hindi'
              ? `सभी ${pendingPilotSteps.length} पायलट स्टेप अप्रूव कर दिए हैं।`
              : lang === 'English'
              ? `Approved all ${pendingPilotSteps.length} Pilot steps.`
              : `Sabhi ${pendingPilotSteps.length} Pilot steps approve kar diye.`;
          pushInstantReply(text, reply);
          return;
        }
        if (isApproveCommand(text)) {
          const nextStep = pendingPilotSteps[0];
          handleApprovePilotStepRef.current(nextStep);
          const reply =
            lang === 'Hindi'
              ? `पायलट स्टेप अप्रूव कर दिया: ${nextStep.title}`
              : lang === 'English'
              ? `Approved Pilot step: ${nextStep.title}`
              : `Pilot step approve kar diya: ${nextStep.title}`;
          pushInstantReply(text, reply);
          return;
        }
        if (isRejectCommand(text)) {
          const nextStep = pendingPilotSteps[0];
          handleSkipPilotStepRef.current(nextStep.id);
          const reply =
            lang === 'Hindi'
              ? `स्किप कर दिया: ${nextStep.title}`
              : lang === 'English'
              ? `Skipped: ${nextStep.title}`
              : `Skip kar diya: ${nextStep.title}`;
          pushInstantReply(text, reply);
          return;
        }
      } else if (
        isApproveAllCommand(text) ||
        /^(?:ok|okay|ultron\s+)?(?:approve|अप्रूव)(?:\s+it|\s+this|\s+kar\s*do|\s+karo|\s+de|\s+कर\s*दो|\s+करो)?$/i.test(
          text.replace(/[.!,?।]+/g, '').trim()
        )
      ) {
        const lang = settingsRef.current.language;
        const reply =
          lang === 'Hindi'
            ? 'अभी कोई पेंडिंग अप्रूवल नहीं है।'
            : lang === 'English'
            ? 'There are no pending approvals right now.'
            : 'Abhi koi pending approval nahi hai.';
        pushInstantReply(text, reply);
        return;
      }

      // 1) Check 0ms Instant Commands first (parity with OpenUltron)
      const instant = matchInstantCommand(text, getExactNow(), {
        language: settingsRef.current.language,
        callMe: settingsRef.current.callMe,
        likes: settingsRef.current.ultronLikes,
        dislikes: settingsRef.current.ultronDislikes,
      });
      if (instant.handled) {
        if (instant.type === 'goodbye') {
          setVoiceChatActive(false);
          voiceChatRef.current = false;
          if (relistenTimerRef.current !== null) {
            window.clearTimeout(relistenTimerRef.current);
            relistenTimerRef.current = null;
          }
          if (settingsRef.current.handsFreeWake) {
            settingsRef.current = { ...settingsRef.current, handsFreeWake: false };
            setSettings((prev) => ({ ...prev, handsFreeWake: false }));
          }
          voice.stopSpeaking();
          voice.stopListening();
          showToast('Goodbye — wake mode off');
          appendLog('info', 'instant', 'Goodbye command — wake mode turned off.', 0);
          return;
        }
        if (instant.type === 'stop') {
          voice.stopSpeaking();
          if (settingsRef.current.handsFreeWake) {
            pushInstantReply(text, instant.reply);
            scheduleRelisten(420);
            return;
          }
          setVoiceChatActive(false);
          voiceChatRef.current = false;
          if (relistenTimerRef.current !== null) {
            window.clearTimeout(relistenTimerRef.current);
            relistenTimerRef.current = null;
          }
          voice.stopListening();
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'new_chat') {
          setMessages([]);
          showToast('Fresh conversation started');
          appendLog('info', 'instant', 'Started fresh conversation.', 0);
          pulseOrbBeat('done');
          if (voiceChatRef.current) scheduleRelisten(400);
          return;
        }
        if (instant.type === 'learn_voice') {
          setActiveTab('settings');
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'look') {
          setSettings((prev) => ({ ...prev, look: instant.look }));
          setActiveTab('ultron');
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'accent') {
          setSettings((prev) => ({ ...prev, accent: instant.accent }));
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'navigate') {
          setActiveTab(instant.tab);
          if (instant.subTab) setSourcesSubTab(instant.subTab);
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'timer') {
          handleStartTimer(instant.seconds, instant.label);
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'wake_word') {
          setSettings((prev) => ({ ...prev, wakeWord: instant.wakeWord }));
          showToast(`Wake word set to “${instant.wakeWord}”`);
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'wake_toggle') {
          if (instant.enabled) voice.unlockAudio();
          setSettings((prev) => ({ ...prev, handsFreeWake: instant.enabled }));
          showToast(instant.enabled ? `Listening for “${settingsRef.current.wakeWord}”` : 'Wake word mode paused');
          pushInstantReply(text, instant.reply);
          return;
        }
        if (instant.type === 'answer') {
          pushInstantReply(text, instant.reply);
          return;
        }
      }

      // 2) Full AI turn via server-side Gemini proxy with LocalFactStore retrieval
      const userMsg: ChatMessage = {
        id: `msg_u_${Date.now()}`,
        role: 'user',
        text,
        timestamp: Date.now(),
      };

      const historyPayload = messagesRef.current.slice(-10).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const relevantFacts = retrieveRelevantFacts(memoriesRef.current, text, 14);
      const isVoiceTurn = Boolean(opts?.fromVoice || voiceChatRef.current);
      const nowMs = Date.now();
      const prevActivityAt = caringStateRef.current.lastActivityAt;
      const idleMinutes = prevActivityAt > 0 ? Math.max(0, Math.floor((nowMs - prevActivityAt) / 60_000)) : 0;
      const voiceToneSnap = isVoiceTurn ? voiceRef.current?.consumeLastVoiceTone() ?? null : null;
      const humanCaringOn = settingsRef.current.humanCaring !== false;
      const voiceMoodOn = settingsRef.current.caringVoiceMood !== false;

      setCaringState((prev) => ({
        ...prev,
        lastActivityAt: nowMs,
        baseline:
          humanCaringOn && voiceMoodOn && voiceToneSnap
            ? updateVoiceBaseline(prev.baseline, voiceToneSnap)
            : prev.baseline,
      }));

      const localHour = getExactNow().getHours();
      const caringContext: CaringPromptContext | null = humanCaringOn
        ? {
            enabled: true,
            voiceTone: voiceMoodOn && voiceToneSnap ? voiceToneSnap.tone : 'normal',
            pitchRatio: voiceMoodOn && voiceToneSnap ? voiceToneSnap.pitchRatio : undefined,
            energyRatio: voiceMoodOn && voiceToneSnap ? voiceToneSnap.energyRatio : undefined,
            brightnessRatio: voiceMoodOn && voiceToneSnap ? voiceToneSnap.brightnessRatio : undefined,
            textMood: detectTextMoodCue(text),
            localHour,
            idleMinutes,
            mealWindow: getMealWindow(localHour),
            lateNight: isLateNightHour(localHour),
          }
        : null;

      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);
      setActiveToolsCount(0);
      voice.setVoiceError(null);
      const started = performance.now();

      try {
        const res = await fetch('/api/ultron/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: historyPayload,
            voiceChat: isVoiceTurn,
            timeZone: getClientTimeZone(),
            settings: settingsRef.current,
            caringContext,
            memories: relevantFacts.map((m) => ({
              text: m.text || m.note,
              trust: m.trust,
              source: m.source,
              category: m.category,
            })),
            reminders: remindersRef.current
              .filter((r) => !r.done)
              .map((r) => `${r.title} (${r.dueLabel})`),
            docs: docsRef.current.slice(0, 4).map((d) => ({ name: d.name, text: d.text })),
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          speechText?: string;
          pendingActions?: PendingAction[];
          sources?: SourceCitation[];
          latencyMs?: number;
          searchFallbackUsed?: boolean;
          modelUsed?: string;
          error?: string;
        };

        const elapsed =
          typeof data.latencyMs === 'number'
            ? data.latencyMs
            : Math.round(performance.now() - started);

        if (!res.ok) {
          const errText = data.error || 'Could not reach the assistant right now.';
          setMessages((prev) => [
            ...prev,
            {
              id: `msg_e_${Date.now()}`,
              role: 'assistant',
              text: errText,
              timestamp: Date.now(),
              error: true,
              latencyMs: elapsed,
            },
          ]);
          appendLog('error', 'ai', errText, elapsed);
          pulseOrbBeat('error');
          return;
        }

        const safeActions = (data.pendingActions ?? [])
          .map((a) => sanitizeActionTitle(a))
          .filter((a): a is PendingAction => Boolean(a));

        if (safeActions.length > 0) {
          setActiveToolsCount(safeActions.length);
        }

        const replyText = data.reply?.trim() || 'Done.';
        const assistantMsg: ChatMessage = {
          id: `msg_a_${Date.now()}`,
          role: 'assistant',
          text: replyText,
          timestamp: Date.now(),
          pendingActions: safeActions.length > 0 ? safeActions : undefined,
          sources: data.sources && data.sources.length > 0 ? data.sources : undefined,
          latencyMs: elapsed,
        };

        setMessages((prev) => [...prev, assistantMsg]);
        const modelTag = data.modelUsed ? ` [${data.modelUsed}]` : '';
        appendLog(
          data.searchFallbackUsed ? 'warn' : 'info',
          'ai',
          data.searchFallbackUsed
            ? `AI reply${modelTag} (search paused on key quota) · ${safeActions.length} approval(s)`
            : `AI reply${modelTag} · ${safeActions.length} approval(s)`,
          elapsed
        );
        pulseOrbBeat('done');

        if (settingsRef.current.autoSpeak || voiceChatRef.current || opts?.fromVoice) {
          lastSpokenRef.current = [...lastSpokenRef.current.slice(-2), replyText];
          voice.speak(replyText, data.speechText ? { speechText: data.speechText } : undefined);
        }

        // OpenUltron-style background fact extraction into LocalFactStore
        void extractFactsInBackground(text, replyText);
      } catch {
        const elapsed = Math.round(performance.now() - started);
        setMessages((prev) => [
          ...prev,
          {
            id: `msg_e_${Date.now()}`,
            role: 'assistant',
            text: 'Network error. Check your connection and try again.',
            timestamp: Date.now(),
            error: true,
            latencyMs: elapsed,
          },
        ]);
        appendLog('error', 'ai', 'Network error during chat request.', elapsed);
        pulseOrbBeat('error');
        if (voiceChatRef.current || settingsRef.current.handsFreeWake) {
          scheduleRelisten(1000);
        }
      } finally {
        setIsSending(false);
        setActiveToolsCount(0);
      }
    },
    [appendLog, extractFactsInBackground, handleStartTimer, pulseOrbBeat, pushInstantReply, scheduleRelisten, showToast, voice]
  );

  sendMessageRef.current = sendMessage;

  const handleRunSlashCommand = useCallback(
    (rawCmd: string) => {
      const cmd = rawCmd.trim().toLowerCase();
      if (cmd === '/vision') return void sendMessage('open vision');
      if (cmd === '/pilot') return void sendMessage('open pilot');
      if (cmd === '/humanoid') return void sendMessage('humanoid mode');
      if (cmd === '/orb') return void sendMessage('orb mode');
      if (cmd === '/agents') return void sendMessage('open agents');
      if (cmd === '/letta') {
        setActiveTab('letta');
        return;
      }
      if (cmd === '/hindsight') {
        setActiveTab('hindsight');
        return;
      }
      if (cmd === '/mnemos') {
        setActiveTab('mnemos');
        return;
      }
      if (cmd === '/synq') {
        setActiveTab('synq');
        return;
      }
      if (cmd === '/dashboard') return void sendMessage('open dashboard');
      if (cmd === '/logs') return void sendMessage('open logs');
      if (cmd === '/sources') return void sendMessage('open sources');
      if (cmd === '/voice') return void sendMessage('learn my voice');
      if (cmd === '/dialogue') return void sendMessage('dialogue sunao');
      if (cmd === '/new') return void sendMessage('new chat');
      if (cmd.startsWith('/accent ')) {
        const color = cmd.slice('/accent '.length).trim();
        return void sendMessage(`color ${color}`);
      }
      void sendMessage(rawCmd);
    },
    [sendMessage]
  );

  const handleToggleReminder = useCallback((id: string) => {
    setReminders((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    );
  }, []);

  const handleDeleteReminder = useCallback((id: string) => {
    setReminders((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleDeleteMemory = useCallback((id: string) => {
    setMemories((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleAddDoc = useCallback(
    (name: string, size: number, text: string) => {
      const doc: UploadedDoc = {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        size,
        text,
        uploadedAt: Date.now(),
      };
      setDocs((prev) => [doc, ...prev]);
      showToast(`Indexed ${name}`);
      appendLog('info', 'system', `Indexed local document: ${name}`);
    },
    [appendLog, showToast]
  );

  const handleDeleteDoc = useCallback((id: string) => {
    setDocs((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const handleToggleTimer = useCallback(() => {
    setActiveTimer((prev) => (prev ? { ...prev, running: !prev.running } : prev));
  }, []);

  const handleClearTimer = useCallback(() => {
    setActiveTimer(null);
  }, []);

  const updateActionStatus = useCallback(
    (actionId: string, nextStatus: 'approved' | 'rejected') => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.pendingActions?.some((a) => a.id === actionId)) return msg;
          return {
            ...msg,
            pendingActions: msg.pendingActions.map((a) =>
              a.id === actionId ? { ...a, status: nextStatus } : a
            ),
          };
        })
      );
    },
    []
  );

  const handleApproveAction = useCallback(
    (action: PendingAction) => {
      if (action.tool === 'create_reminder') {
        handleAddReminder(
          String(action.args.title || ''),
          String(action.args.dueLabel || 'Anytime'),
          (action.args.priority as PriorityLevel) || 'normal'
        );
      } else if (action.tool === 'save_memory') {
        handleAddMemory(
          String(action.args.note || ''),
          (action.args.category as MemoryCategory) || 'fact'
        );
      } else if (action.tool === 'start_timer') {
        handleStartTimer(
          Number(action.args.seconds) || 60,
          String(action.args.label || 'Voice timer')
        );
      } else if (action.tool === 'open_quick_tool') {
        const target = String(action.args.target || '');
        if (target === 'vision') setActiveTab('vision');
        else if (target === 'settings') setActiveTab('settings');
        else if (target === 'brief' || target === 'reminders' || target === 'memory') {
          setSourcesSubTab(target);
          setActiveTab('sources');
        }
      }
      updateActionStatus(action.id, 'approved');
      appendLog('info', 'tool', `Approved action: ${action.title}`);
    },
    [appendLog, handleAddMemory, handleAddReminder, handleStartTimer, updateActionStatus]
  );

  const handleRejectAction = useCallback(
    (actionId: string) => {
      updateActionStatus(actionId, 'rejected');
      appendLog('warn', 'tool', 'User dismissed a proposed action.');
      showToast('Action dismissed');
    },
    [appendLog, showToast, updateActionStatus]
  );

  handleApproveActionRef.current = handleApproveAction;
  handleRejectActionRef.current = handleRejectAction;

  const handleGenerateBrief = useCallback(
    async (city: string) => {
      setBriefLoading(true);
      setBriefError(null);
      const started = performance.now();
      try {
        const res = await fetch('/api/ultron/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            city,
            language: settingsRef.current.language,
            aiProvider: settingsRef.current.aiProvider ?? 'auto',
            groqModel: settingsRef.current.groqModel ?? 'llama-3.3-70b-versatile',
            timeZone: getClientTimeZone(),
            reminders: remindersRef.current
              .filter((r) => !r.done)
              .map((r) => `${r.title} (${r.dueLabel})`),
          }),
        });
        const data = (await res.json()) as {
          brief?: string;
          sources?: SourceCitation[];
          liveSearchUsed?: boolean;
          generatedAt?: string;
          error?: string;
        };
        const elapsed = Math.round(performance.now() - started);
        if (!res.ok) {
          setBriefError(data.error || 'Could not generate morning brief.');
          appendLog('error', 'ai', 'Morning brief failed.', elapsed);
          return;
        }
        setBrief({
          brief: data.brief || 'No briefing returned.',
          sources: data.sources ?? [],
          liveSearchUsed: data.liveSearchUsed,
          generatedAt: data.generatedAt || new Date().toISOString(),
          city,
        });
        appendLog('info', 'ai', `Generated morning brief for ${city}`, elapsed);
      } catch {
        setBriefError('Network error while generating your brief.');
        appendLog('error', 'ai', 'Network error during brief generation.');
      } finally {
        setBriefLoading(false);
      }
    },
    [appendLog]
  );

  // Pilot Mode Planner
  const handlePlanPilot = useCallback(
    async (goal: string) => {
      setPilotLoading(true);
      setPilotError(null);
      const started = performance.now();
      try {
        const res = await fetch('/api/ultron/pilot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            goal,
            language: settingsRef.current.language,
            reminders: remindersRef.current.filter((r) => !r.done).map((r) => r.title),
          }),
        });
        const data = (await res.json()) as { steps?: PilotStep[]; error?: string };
        const elapsed = Math.round(performance.now() - started);
        if (!res.ok || !Array.isArray(data.steps)) {
          setPilotError(data.error || 'Could not generate pilot plan.');
          appendLog('error', 'pilot', 'Pilot planning failed.', elapsed);
          return;
        }
        setPilotSession({
          id: `pilot_${Date.now()}`,
          goal,
          createdAt: Date.now(),
          active: true,
          steps: data.steps.map((s) => ({ ...s, status: 'pending' })),
        });
        appendLog('info', 'pilot', `Planned ${data.steps.length} pilot steps for: ${goal}`, elapsed);
      } catch {
        setPilotError('Network error while planning steps.');
        appendLog('error', 'pilot', 'Network error in Pilot mode.');
      } finally {
        setPilotLoading(false);
      }
    },
    [appendLog]
  );

  const handleApprovePilotStep = useCallback(
    (step: PilotStep) => {
      if (step.kind === 'reminder') {
        handleAddReminder(
          String(step.payload?.title || step.title),
          String(step.payload?.dueLabel || 'Today'),
          'normal'
        );
      } else if (step.kind === 'memory') {
        handleAddMemory(String(step.payload?.note || step.detail), 'work');
      } else if (step.kind === 'timer') {
        handleStartTimer(
          Number(step.payload?.seconds) || 600,
          String(step.payload?.label || step.title)
        );
      } else if (step.kind === 'brief') {
        void handleGenerateBrief(settingsRef.current.city);
      }
      setPilotSession((prev) => {
        if (!prev) return prev;
        const nextSteps = prev.steps.map((s) =>
          s.id === step.id ? { ...s, status: 'approved' as const } : s
        );
        return {
          ...prev,
          active: nextSteps.some((s) => s.status === 'pending'),
          steps: nextSteps,
        };
      });
      appendLog('info', 'pilot', `Approved pilot step: ${step.title}`);
    },
    [appendLog, handleAddMemory, handleAddReminder, handleGenerateBrief, handleStartTimer]
  );

  const handleSkipPilotStep = useCallback(
    (stepId: string) => {
      setPilotSession((prev) => {
        if (!prev) return prev;
        const nextSteps = prev.steps.map((s) =>
          s.id === stepId ? { ...s, status: 'skipped' as const } : s
        );
        return {
          ...prev,
          active: nextSteps.some((s) => s.status === 'pending'),
          steps: nextSteps,
        };
      });
      appendLog('warn', 'pilot', 'Skipped a pilot step.');
    },
    [appendLog]
  );

  handleApprovePilotStepRef.current = handleApprovePilotStep;
  handleSkipPilotStepRef.current = handleSkipPilotStep;

  const handleStopPilot = useCallback(() => {
    setPilotSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        active: false,
        steps: prev.steps.map((s) => (s.status === 'pending' ? { ...s, status: 'stopped' } : s)),
      };
    });
    appendLog('warn', 'pilot', 'Pilot session stopped by user.');
    showToast('Pilot stopped');
  }, [appendLog, showToast]);

  // DAG Workflow Runner (mirrors OpenUltron src/ultron/workflow/engine.py)
  const handleRunWorkflow = useCallback(
    async (wf: WorkflowDefinition, input: string) => {
      setWorkflowRunning(true);
      setWorkflowError(null);
      const started = performance.now();
      try {
        const res = await fetch('/api/ultron/workflow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workflow: wf,
            initialInput: input,
            language: settingsRef.current.language,
            timeZone: getClientTimeZone(),
            reminders: remindersRef.current
              .filter((r) => !r.done)
              .map((r) => `${r.title} (${r.dueLabel})`),
            memories: memoriesRef.current.map((m) => m.note),
            docs: docsRef.current.slice(0, 3).map((d) => ({ name: d.name, text: d.text })),
          }),
        });
        const data = (await res.json()) as {
          workflowName?: string;
          success?: boolean;
          stages?: string[][];
          steps?: WorkflowRunResult['steps'];
          finalOutput?: string;
          totalDurationMs?: number;
          modelUsed?: string;
          error?: string;
        };
        const elapsed =
          typeof data.totalDurationMs === 'number'
            ? data.totalDurationMs
            : Math.round(performance.now() - started);

        if (!res.ok || !Array.isArray(data.steps)) {
          const msg = data.error || 'Workflow execution failed.';
          setWorkflowError(msg);
          appendLog('error', 'workflow', `Workflow failed (${wf.name}): ${msg}`, elapsed);
          return;
        }

        const runRecord: WorkflowRunResult = {
          id: `run_${Date.now()}`,
          workflowId: wf.id,
          workflowName: data.workflowName || wf.name,
          input,
          success: Boolean(data.success),
          stages: data.stages ?? [],
          steps: data.steps,
          finalOutput: data.finalOutput || '',
          totalDurationMs: elapsed,
          modelUsed: data.modelUsed,
          ranAt: Date.now(),
        };
        setWorkflowRuns((prev) => [runRecord, ...prev.slice(0, 14)]);
        appendLog(
          runRecord.success ? 'info' : 'warn',
          'workflow',
          `Workflow "${wf.name}" finished (${runRecord.steps.length} nodes${data.modelUsed ? `, ${data.modelUsed}` : ''})`,
          elapsed
        );
        showToast(runRecord.success ? `${wf.name} completed` : `${wf.name} stopped on gate`);
      } catch {
        setWorkflowError('Network error while running workflow.');
        appendLog('error', 'workflow', `Network error running workflow: ${wf.name}`);
      } finally {
        setWorkflowRunning(false);
      }
    },
    [appendLog, showToast]
  );

  const handleAddWorkflow = useCallback(
    (wf: WorkflowDefinition) => {
      setWorkflows((prev) => [wf, ...prev]);
      appendLog('info', 'workflow', `Imported workflow: ${wf.name}`);
      showToast(`Added "${wf.name}"`);
    },
    [appendLog, showToast]
  );

  const handleDeleteWorkflow = useCallback(
    (id: string) => {
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
      showToast('Workflow removed');
    },
    [showToast]
  );

  // Agents Console
  const handleAddAgent = useCallback(
    (name: string, description: string, schedule: string, prompt: string) => {
      const next: AgentItem = {
        id: `agent_${Date.now()}`,
        name,
        description,
        schedule,
        prompt,
        enabled: true,
        runCount: 0,
      };
      setAgents((prev) => [next, ...prev]);
      appendLog('info', 'agent', `Created agent: ${name}`);
      showToast('Agent saved');
    },
    [appendLog, showToast]
  );

  const handleEditAgent = useCallback(
    (
      id: string,
      patch: { name: string; description: string; schedule: string; prompt: string }
    ) => {
      setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      appendLog('info', 'agent', `Updated agent: ${patch.name}`);
      showToast('Agent updated');
    },
    [appendLog, showToast]
  );

  const handleToggleAgent = useCallback((id: string) => {
    setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)));
  }, []);

  const handleDeleteAgent = useCallback((id: string) => {
    setAgents((prev) => prev.filter((a) => a.id !== id));
    showToast('Agent deleted');
  }, [showToast]);

  const handleRunAgent = useCallback(
    async (agent: AgentItem) => {
      setRunningAgentId(agent.id);
      const started = performance.now();
      try {
        const res = await fetch('/api/ultron/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: agent.prompt,
            history: [],
            timeZone: getClientTimeZone(),
            settings: settingsRef.current,
            memories: memoriesRef.current.map((m) => m.note),
            reminders: remindersRef.current
              .filter((r) => !r.done)
              .map((r) => `${r.title} (${r.dueLabel})`),
            docs: docsRef.current.slice(0, 3).map((d) => ({ name: d.name, text: d.text })),
          }),
        });
        const data = (await res.json()) as { reply?: string; error?: string };
        const elapsed = Math.round(performance.now() - started);
        const output = res.ok ? data.reply || 'Done.' : data.error || 'Agent run failed.';
        setAgents((prev) =>
          prev.map((a) =>
            a.id === agent.id
              ? { ...a, lastRunAt: Date.now(), lastOutput: output, runCount: a.runCount + 1 }
              : a
          )
        );
        appendLog(res.ok ? 'info' : 'error', 'agent', `Ran agent: ${agent.name}`, elapsed);
        showToast(res.ok ? `${agent.name} completed` : `${agent.name} failed`);
      } catch {
        appendLog('error', 'agent', `Network error running agent: ${agent.name}`);
        showToast('Network error');
      } finally {
        setRunningAgentId(null);
      }
    },
    [appendLog, showToast]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<UltronSettings>) => {
      const normalizedPatch: Partial<UltronSettings> = { ...patch };
      if (typeof patch.wakeWord === 'string') {
        normalizedPatch.wakeWord = normalizeWakeWord(patch.wakeWord);
      }
      if (patch.handsFreeWake === true) {
        voiceRef.current?.unlockAudio();
      }
      setSettings((prev) => ({ ...prev, ...normalizedPatch }));
      if (typeof normalizedPatch.wakeWord === 'string') {
        showToast(`Wake word set to “${normalizedPatch.wakeWord}”`);
        appendLog('info', 'voice', `Custom wake word set to “${normalizedPatch.wakeWord}”.`);
      }
    },
    [appendLog, showToast]
  );

  const handleClearAllData = useCallback(() => {
    clearAllLocalData();
    setSettings(DEFAULT_SETTINGS);
    setReminders(DEFAULT_REMINDERS);
    setMemories(DEFAULT_MEMORIES);
    setAgents(DEFAULT_AGENTS);
    setMessages([]);
    setBrief(null);
    setLogs([]);
    setDocs([]);
    setVoiceId(null);
    setWorkflows(DEFAULT_WORKFLOWS);
    setWorkflowRuns([]);
    setTownWorld(createInitialTownState());
    setTownAutoRun(false);
    setLettaWorkspace(createInitialLettaWorkspace());
    setHindsightWorkspace(createInitialHindsightWorkspace());
    setMnemosWorkspace(createInitialMnemosWorkspace());
    setSynqWorkspace(createInitialSynqWorkspace());
    setPilotSession(null);
    setActiveTimer(null);
    showToast('Local data cleared');
  }, [showToast]);

  // Stanford Generative Agents (Smallville) Handlers
  const handleTownReflect = useCallback(
    async (agentId: string) => {
      const world = townWorldRef.current;
      const agent = world.agents.find((a) => a.id === agentId);
      if (!agent || agent.memories.length < 2) return;
      setTownReflecting(true);
      setTownError(null);
      try {
        const recent = agent.memories.slice(0, 12).map((m) => ({ id: m.id, description: m.description }));
        const res = await fetch('/api/ultron/sim/reflect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentName: agent.name,
            traits: agent.traits,
            memories: recent,
          }),
        });
        const data = (await res.json()) as {
          reflections?: Array<{ insight: string; importance: number; evidenceIds?: string[] }>;
          error?: string;
        };
        if (!res.ok) {
          setTownError(data.error || 'Could not synthesize reflections.');
          return;
        }
        const items = Array.isArray(data.reflections) ? data.reflections : [];
        if (items.length === 0) return;

        setTownWorld((prev) => ({
          ...prev,
          agents: prev.agents.map((a) => {
            if (a.id !== agentId) return a;
            const added = items.map((r) =>
              createTownMemory({
                agentId,
                kind: 'reflection',
                description: r.insight,
                simTimeMin: prev.simTimeMin,
                importance: r.importance,
                locationId: a.currentLocationId,
                evidenceIds: r.evidenceIds,
              })
            );
            return {
              ...a,
              memories: [...added, ...a.memories].slice(0, 60),
              pendingImportance: 0,
            };
          }),
        }));
        appendLog('info', 'agent', `Smallville: ${agent.name} generated ${items.length} reflection(s).`);
        showToast(`${agent.name.split(' ')[0]} reflected (${items.length})`);
      } catch {
        setTownError('Network error while running reflection.');
      } finally {
        setTownReflecting(false);
      }
    },
    [appendLog, showToast]
  );

  const handleTownStep = useCallback(async () => {
    if (townStepping) return;
    const prevWorld = townWorldRef.current;
    const nextTimeMin = prevWorld.simTimeMin + 30;
    const latestEvent = prevWorld.events[0];
    const recentEvent = latestEvent && prevWorld.simTimeMin - latestEvent.timeMin <= 60 ? latestEvent : null;
    const simTimeLabel = formatSimTime(nextTimeMin);

    setTownStepping(true);
    setTownError(null);

    try {
      // Advance each resident sequentially so interactions stay coherent
      let workingWorld: TownWorldState = {
        ...prevWorld,
        simTimeMin: nextTimeMin,
        tickCount: prevWorld.tickCount + 1,
      };
      const updatedAgents: TownAgent[] = [];
      const newDialogues: TownWorldState['dialogue'] = [];
      const reflectQueue: string[] = [];

      for (const agent of prevWorld.agents) {
        const block = getActivePlanBlock(agent, nextTimeMin);
        const nearby = findNearbyAgents(workingWorld, agent.id)[0] ?? null;
        const recalled = retrieveTownMemories(
          agent.memories,
          `${block?.activity ?? ''} ${recentEvent?.text ?? ''} ${nearby?.name ?? ''}`,
          nextTimeMin,
          { topK: 6 }
        );
        const touched = touchAccessedMemories(
          agent,
          recalled.map((r) => r.memory.id),
          nextTimeMin
        );

        try {
          const res = await fetch('/api/ultron/sim/step', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              agent: {
                name: touched.name,
                role: touched.role,
                traits: touched.traits,
                currentLocationId: touched.currentLocationId,
                currentAction: touched.currentAction,
              },
              simTimeLabel,
              plannedLocationId: block?.locationId ?? touched.currentLocationId,
              plannedActivity: block?.activity ?? '',
              eventText: recentEvent ? `${recentEvent.text} (at ${getLocationName(recentEvent.locationId)})` : '',
              nearbyAgent: nearby
                ? { name: nearby.name, role: nearby.role, traits: nearby.traits }
                : null,
              memories: recalled.map((r) => r.memory.description),
            }),
          });

          if (!res.ok) {
            updatedAgents.push(advanceAgentLocally(touched, nextTimeMin));
            continue;
          }
          const data = (await res.json()) as {
            locationId?: string;
            action?: string;
            observation?: string;
            importance?: number;
            dialogueLine?: string;
            replyLine?: string;
          };
          const locId = data.locationId || block?.locationId || touched.currentLocationId;
          const action = data.action || block?.activity || touched.currentAction;
          const obsMem = createTownMemory({
            agentId: touched.id,
            kind: 'observation',
            description: data.observation || `${touched.name} is at ${getLocationName(locId)}: ${action}`,
            simTimeMin: nextTimeMin,
            importance: data.importance ?? 5,
            locationId: locId,
          });
          const extraMems = [obsMem];

          if (nearby && data.dialogueLine) {
            newDialogues.push({
              id: `td_${Date.now()}_${touched.id}_a`,
              timeMin: nextTimeMin,
              speakerId: touched.id,
              speakerName: touched.name,
              listenerId: nearby.id,
              listenerName: nearby.name,
              locationId: locId,
              text: data.dialogueLine,
            });
            extraMems.unshift(
              createTownMemory({
                agentId: touched.id,
                kind: 'dialogue',
                description: `Said to ${nearby.name}: "${data.dialogueLine}"`,
                simTimeMin: nextTimeMin,
                importance: 6,
                locationId: locId,
              })
            );
            if (data.replyLine) {
              newDialogues.push({
                id: `td_${Date.now()}_${nearby.id}_b`,
                timeMin: nextTimeMin + 1,
                speakerId: nearby.id,
                speakerName: nearby.name,
                listenerId: touched.id,
                listenerName: touched.name,
                locationId: locId,
                text: data.replyLine,
              });
            }
          }

          const nextAgent: TownAgent = {
            ...touched,
            currentLocationId: locId,
            currentAction: action,
            memories: [...extraMems, ...touched.memories].slice(0, 60),
            pendingImportance: touched.pendingImportance + (obsMem.importance ?? 5),
          };
          if (shouldReflect(nextAgent)) reflectQueue.push(nextAgent.id);
          updatedAgents.push(nextAgent);
        } catch {
          updatedAgents.push(advanceAgentLocally(touched, nextTimeMin));
        }

        workingWorld = { ...workingWorld, agents: [...updatedAgents, ...prevWorld.agents.slice(updatedAgents.length)] };
      }

      setTownWorld((prev) => ({
        ...prev,
        simTimeMin: nextTimeMin,
        tickCount: prev.tickCount + 1,
        agents: updatedAgents,
        dialogue: [...prev.dialogue, ...newDialogues].slice(-80),
      }));

      appendLog('info', 'agent', `Smallville stepped to ${simTimeLabel} (${newDialogues.length} exchanges).`);
      if (reflectQueue.length > 0) {
        void handleTownReflect(reflectQueue[0]);
      }
    } finally {
      setTownStepping(false);
    }
  }, [appendLog, handleTownReflect, townStepping]);

  useEffect(() => {
    if (!townAutoRun) return;
    const id = window.setInterval(() => {
      if (!townStepping) void handleTownStep();
    }, 9000);
    return () => window.clearInterval(id);
  }, [handleTownStep, townAutoRun, townStepping]);

  const handleTownInjectEvent = useCallback(
    (locationId: string, text: string) => {
      setTownWorld((prev) => {
        const event = {
          id: `ev_${Date.now()}`,
          timeMin: prev.simTimeMin,
          locationId,
          text,
        };
        const updatedAgents = prev.agents.map((a) => {
          const isLocal = a.currentLocationId === locationId;
          const mem = createTownMemory({
            agentId: a.id,
            kind: 'observation',
            description: `${isLocal ? 'Saw' : 'Heard'} at ${getLocationName(locationId)}: ${text}`,
            simTimeMin: prev.simTimeMin,
            importance: isLocal ? 9 : 7,
            locationId,
          });
          return {
            ...a,
            memories: [mem, ...a.memories].slice(0, 60),
            pendingImportance: a.pendingImportance + mem.importance,
          };
        });
        return {
          ...prev,
          events: [event, ...prev.events.slice(0, 14)],
          agents: updatedAgents,
        };
      });
      showToast('Event broadcast to Smallville');
      appendLog('info', 'agent', `Smallville event at ${getLocationName(locationId)}: ${text}`);
    },
    [appendLog, showToast]
  );

  const handleTownAddObservation = useCallback(
    (agentId: string, text: string, importance: number) => {
      setTownWorld((prev) => ({
        ...prev,
        agents: prev.agents.map((a) => {
          if (a.id !== agentId) return a;
          const mem = createTownMemory({
            agentId,
            kind: 'observation',
            description: text,
            simTimeMin: prev.simTimeMin,
            importance,
            locationId: a.currentLocationId,
          });
          return {
            ...a,
            memories: [mem, ...a.memories].slice(0, 60),
            pendingImportance: a.pendingImportance + mem.importance,
          };
        }),
      }));
      showToast('Observation added');
    },
    [showToast]
  );

  const handleTownGeneratePlan = useCallback(
    async (agentId: string) => {
      const world = townWorldRef.current;
      const agent = world.agents.find((a) => a.id === agentId);
      if (!agent) return;
      setTownPlanning(true);
      setTownError(null);
      try {
        const res = await fetch('/api/ultron/sim/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentName: agent.name,
            role: agent.role,
            traits: agent.traits,
            reflections: agent.memories
              .filter((m) => m.kind === 'reflection' || m.importance >= 7)
              .slice(0, 6)
              .map((m) => m.description),
          }),
        });
        const data = (await res.json()) as { plan?: TownPlanBlock[]; error?: string };
        if (!res.ok || !Array.isArray(data.plan) || data.plan.length === 0) {
          setTownError(data.error || 'Could not generate daily plan.');
          return;
        }
        setTownWorld((prev) => ({
          ...prev,
          agents: prev.agents.map((a) => {
            if (a.id !== agentId) return a;
            const mem = createTownMemory({
              agentId,
              kind: 'plan',
              description: `Updated daily schedule (${data.plan!.length} blocks) starting with ${data.plan![0].activity}.`,
              simTimeMin: prev.simTimeMin,
              importance: 6,
              locationId: a.currentLocationId,
            });
            return {
              ...a,
              plan: data.plan!,
              memories: [mem, ...a.memories].slice(0, 60),
            };
          }),
        }));
        showToast(`Replanned ${agent.name.split(' ')[0]}'s day`);
      } catch {
        setTownError('Network error while planning day.');
      } finally {
        setTownPlanning(false);
      }
    },
    [showToast]
  );

  const handleTownInterview = useCallback(
    async (agentId: string, question: string) => {
      const world = townWorldRef.current;
      const agent = world.agents.find((a) => a.id === agentId);
      if (!agent) return;
      setTownInterviewing(true);
      setTownError(null);
      voice.unlockAudio();
      try {
        const recalled = retrieveTownMemories(agent.memories, question, world.simTimeMin, { topK: 7 });
        const recalledIds = recalled.map((r) => r.memory.id);
        const res = await fetch('/api/ultron/sim/interview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agent: {
              name: agent.name,
              role: agent.role,
              traits: agent.traits,
              bio: agent.bio,
              currentLocation: getLocationName(agent.currentLocationId),
              currentAction: agent.currentAction,
            },
            simTimeLabel: formatSimTime(world.simTimeMin),
            language: settingsRef.current.language,
            question,
            memories: recalled.map((r) => r.memory.description),
          }),
        });
        const data = (await res.json()) as { reply?: string; error?: string };
        if (!res.ok) {
          setTownError(data.error || 'Could not reach resident.');
          return;
        }
        const reply = data.reply?.trim() || '...';
        setTownWorld((prev) => {
          const userEntry = {
            id: `td_u_${Date.now()}`,
            timeMin: prev.simTimeMin,
            speakerId: 'user',
            speakerName: settingsRef.current.userName || 'You',
            listenerId: agent.id,
            listenerName: agent.name,
            locationId: agent.currentLocationId,
            text: question,
          };
          const agentEntry = {
            id: `td_a_${Date.now() + 1}`,
            timeMin: prev.simTimeMin,
            speakerId: agent.id,
            speakerName: agent.name,
            listenerId: 'user',
            listenerName: settingsRef.current.userName || 'You',
            locationId: agent.currentLocationId,
            text: reply,
            recalledIds,
          };
          return {
            ...prev,
            dialogue: [...prev.dialogue, userEntry, agentEntry].slice(-80),
            agents: prev.agents.map((a) => {
              if (a.id !== agentId) return a;
              const touched = touchAccessedMemories(a, recalledIds, prev.simTimeMin);
              const obs = createTownMemory({
                agentId,
                kind: 'dialogue',
                description: `A visitor asked "${question}". Replied: "${reply}"`,
                simTimeMin: prev.simTimeMin,
                importance: 7,
                locationId: a.currentLocationId,
              });
              return {
                ...touched,
                memories: [obs, ...touched.memories].slice(0, 60),
                pendingImportance: touched.pendingImportance + obs.importance,
              };
            }),
          };
        });
      } catch {
        setTownError('Network error during interview.');
      } finally {
        setTownInterviewing(false);
      }
    },
    [voice]
  );

  const handleTownAddAgent = useCallback(
    (payload: {
      name: string;
      role: string;
      traits: string;
      bio: string;
      homeLocationId: string;
      initialMemory: string;
    }) => {
      const palette = ['#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#c084fc'];
      setTownWorld((prev) => {
        const id = `res_${Date.now().toString(36)}`;
        const color = palette[prev.agents.length % palette.length];
        const newAgent: TownAgent = {
          id,
          name: payload.name,
          role: payload.role,
          age: 29,
          traits: payload.traits,
          bio: payload.bio,
          color,
          homeLocationId: payload.homeLocationId,
          currentLocationId: payload.homeLocationId,
          currentAction: `Getting settled at ${getLocationName(payload.homeLocationId)}`,
          pendingImportance: 7,
          reflectionThreshold: 25,
          plan: [
            { id: `${id}_p1`, startMin: 480, durationMin: 180, locationId: payload.homeLocationId, activity: 'Start morning routine and settle in' },
            { id: `${id}_p2`, startMin: 660, durationMin: 120, locationId: 'hobbs_cafe', activity: 'Visit Hobbs Cafe and meet neighbors' },
            { id: `${id}_p3`, startMin: 780, durationMin: 180, locationId: 'studio', activity: `Focus on ${payload.role.toLowerCase()} work` },
            { id: `${id}_p4`, startMin: 960, durationMin: 120, locationId: 'oak_park', activity: 'Walk through Oak Hill Park' },
            { id: `${id}_p5`, startMin: 1080, durationMin: 180, locationId: payload.homeLocationId, activity: 'Wind down for the evening' },
          ],
          memories: [
            createTownMemory({
              agentId: id,
              kind: 'observation',
              description: payload.initialMemory,
              simTimeMin: prev.simTimeMin,
              importance: 7,
              locationId: payload.homeLocationId,
            }),
          ],
        };
        return { ...prev, agents: [...prev.agents, newAgent] };
      });
      showToast(`Added ${payload.name} to Smallville`);
    },
    [showToast]
  );

  const handleTownReset = useCallback(() => {
    setTownAutoRun(false);
    setTownWorld(createInitialTownState());
    setTownError(null);
    showToast('Smallville reset to Day 1 · 8:00 AM');
  }, [showToast]);

  // Letta (MemGPT) Stateful Agent OS Handlers
  const handleLettaRunSleep = useCallback(
    async (agentId: string) => {
      const target = lettaRef.current.agents.find((a) => a.id === agentId);
      if (!target || target.recallMessages.length === 0) return;
      setLettaSleeping(true);
      setLettaError(null);
      try {
        const res = await fetch('/api/ultron/letta/sleep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentName: target.name,
            coreMemory: target.coreMemory,
            recentMessages: target.recallMessages.slice(-20).map((m) => ({ role: m.role, text: m.text })),
            existingArchival: target.archivalMemory.slice(0, 15).map((p) => p.text),
          }),
        });
        const data = (await res.json()) as {
          summary?: string;
          blockUpdates?: Array<{ label: string; value: string }>;
          newArchivalPassages?: Array<{ text: string; tags?: string[] }>;
          error?: string;
        };
        if (!res.ok) {
          setLettaError(data.error || 'Sleep-time consolidation failed.');
          return;
        }
        const now = Date.now();
        const updatesMap = new Map((data.blockUpdates ?? []).map((u) => [u.label, u.value]));
        const newPassages: ArchivalPassage[] = (data.newArchivalPassages ?? []).map((p, idx) => ({
          id: `arc_sleep_${now}_${idx}`,
          text: p.text,
          tags: p.tags && p.tags.length > 0 ? p.tags : ['sleep-time'],
          createdAt: now,
          source: 'sleep',
        }));

        setLettaWorkspace((prev) => ({
          ...prev,
          agents: prev.agents.map((a) => {
            if (a.id !== agentId) return a;
            return {
              ...a,
              coreMemory: a.coreMemory.map((blk) => {
                if (blk.readOnly || !updatesMap.has(blk.label)) return blk;
                const nextVal = updatesMap.get(blk.label)!.slice(0, blk.limitChars);
                return { ...blk, value: nextVal, updatedAt: now };
              }),
              archivalMemory: [...newPassages, ...a.archivalMemory].slice(0, 200),
              turnsSinceSleep: 0,
              updatedAt: now,
              sleepTime: {
                ...a.sleepTime,
                runsCount: a.sleepTime.runsCount + 1,
                lastRunAt: now,
                lastSummary: data.summary || 'Consolidation completed.',
              },
            };
          }),
        }));
        appendLog('info', 'agent', `Letta sleep-time sync (${target.name}): ${data.summary || 'done'}`);
        showToast('Sleep-time consolidation done');
      } catch {
        setLettaError('Network error during sleep-time sync.');
      } finally {
        setLettaSleeping(false);
      }
    },
    [appendLog, showToast]
  );

  const handleLettaSendMessage = useCallback(
    async (agentId: string, rawText: string) => {
      const text = rawText.trim();
      if (!text) return;
      const target = lettaRef.current.agents.find((a) => a.id === agentId);
      if (!target) return;

      voice.unlockAudio();
      setLettaSending(true);
      setLettaError(null);

      const userMsgId = `rec_u_${Date.now()}`;
      setLettaWorkspace((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id !== agentId
            ? a
            : {
                ...a,
                recallMessages: [
                  ...a.recallMessages,
                  { id: userMsgId, role: 'user' as const, text, timestamp: Date.now() },
                ].slice(-120),
              }
        ),
      }));

      try {
        const res = await fetch('/api/ultron/letta/step', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            language: settingsRef.current.language,
            agent: {
              name: target.name,
              systemPrompt: target.systemPrompt,
              coreMemory: target.coreMemory,
              archivalMemory: target.archivalMemory.slice(0, 80).map(({ embedding: _e, ...rest }) => rest),
              recallMessages: target.recallMessages.slice(-24),
              tools: target.tools,
            },
          }),
        });
        const data = (await res.json()) as {
          reply?: string;
          innerMonologue?: string;
          toolTraces?: LettaToolTrace[];
          coreMemory?: MemoryBlock[];
          archivalAdditions?: ArchivalPassage[];
          modelUsed?: string;
          latencyMs?: number;
          error?: string;
        };
        if (!res.ok) {
          setLettaError(data.error || 'Agent loop failed.');
          return;
        }

        const now = Date.now();
        let shouldAutoSleep = false;
        setLettaWorkspace((prev) => ({
          ...prev,
          agents: prev.agents.map((a) => {
            if (a.id !== agentId) return a;
            const nextTurns = a.turnsSinceSleep + 1;
            if (a.sleepTime.enabled && nextTurns >= a.sleepTime.autoEveryTurns) {
              shouldAutoSleep = true;
            }
            return {
              ...a,
              coreMemory: Array.isArray(data.coreMemory) ? data.coreMemory : a.coreMemory,
              archivalMemory: [...(data.archivalAdditions ?? []), ...a.archivalMemory].slice(0, 200),
              recallMessages: [
                ...a.recallMessages,
                {
                  id: `rec_a_${now}`,
                  role: 'assistant' as const,
                  text: data.reply || 'Done.',
                  innerMonologue: data.innerMonologue,
                  toolTraces: data.toolTraces,
                  modelUsed: data.modelUsed,
                  timestamp: now,
                },
              ].slice(-120),
              turnsSinceSleep: nextTurns,
              lastHeartbeatAt: now,
              updatedAt: now,
            };
          }),
        }));
        appendLog(
          'info',
          'agent',
          `Letta loop (${target.name}): ${data.toolTraces?.length ?? 0} tool call(s)`,
          data.latencyMs
        );
        if (shouldAutoSleep) {
          window.setTimeout(() => void handleLettaRunSleep(agentId), 600);
        }
      } catch {
        setLettaError('Network error during Letta agent step.');
      } finally {
        setLettaSending(false);
      }
    },
    [appendLog, handleLettaRunSleep, voice]
  );

  const handleLettaEmbedArchival = useCallback(
    async (agentId: string, passage: ArchivalPassage) => {
      setLettaEmbeddingId(passage.id);
      setLettaError(null);
      try {
        const res = await fetch('/api/ultron/letta/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: passage.text }),
        });
        const data = (await res.json()) as { embedding?: number[] | null; fallback?: string };
        if (Array.isArray(data.embedding) && data.embedding.length > 0) {
          setLettaWorkspace((prev) => ({
            ...prev,
            agents: prev.agents.map((a) =>
              a.id !== agentId
                ? a
                : {
                    ...a,
                    archivalMemory: a.archivalMemory.map((p) =>
                      p.id === passage.id ? { ...p, embedding: data.embedding! } : p
                    ),
                  }
            ),
          }));
          showToast('Archival passage embedded');
        } else {
          showToast('Embedding unavailable — using lexical search');
        }
      } catch {
        showToast('Embedding failed — lexical search active');
      } finally {
        setLettaEmbeddingId(null);
      }
    },
    [showToast]
  );

  const handleLettaImportAf = useCallback(
    (rawJson: string) => {
      const parsed = parseAndImportAgentFile(rawJson);
      if (parsed.error || !parsed.agent) {
        setLettaError(parsed.error || 'Could not import .af file.');
        return;
      }
      setLettaWorkspace((prev) => ({
        activeAgentId: parsed.agent!.id,
        agents: [parsed.agent!, ...prev.agents],
      }));
      setLettaError(null);
      showToast(`Imported ${parsed.agent.name} (.af)`);
      appendLog('info', 'agent', `Imported Letta .af agent: ${parsed.agent.name}`);
    },
    [appendLog, showToast]
  );

  // Hindsight (hindsightai/hindsight) Handlers
  const handleHsRetain = useCallback(
    async (bankId: string, content: string, context: string) => {
      const bank = hsRef.current.banks.find((b) => b.id === bankId);
      if (!bank) return;
      setHsRetaining(true);
      setHsError(null);
      try {
        const res = await fetch('/api/ultron/hindsight/retain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content,
            context,
            bankName: bank.name,
            background: bank.background,
          }),
        });
        const data = (await res.json()) as { facts?: HindsightFact[]; error?: string };
        if (!res.ok) {
          setHsError(data.error || 'Could not extract facts.');
          return;
        }
        const extracted = Array.isArray(data.facts) ? data.facts : [];
        if (extracted.length === 0) {
          showToast('No durable facts extracted');
          return;
        }
        setHindsightWorkspace((prev) => ({
          ...prev,
          banks: prev.banks.map((b) =>
            b.id !== bankId
              ? b
              : {
                  ...b,
                  facts: [...extracted, ...b.facts].slice(0, 300),
                  updatedAt: Date.now(),
                }
          ),
        }));
        appendLog('info', 'agent', `Hindsight retained ${extracted.length} fact(s) in ${bank.name}`);
        showToast(`Retained ${extracted.length} structured fact(s)`);
      } catch {
        setHsError('Network error during Retain extraction.');
      } finally {
        setHsRetaining(false);
      }
    },
    [appendLog, showToast]
  );

  const handleHsEmbedFact = useCallback(
    async (bankId: string, fact: HindsightFact) => {
      setHsEmbeddingId(fact.id);
      setHsError(null);
      try {
        const res = await fetch('/api/ultron/hindsight/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: fact.text }),
        });
        const data = (await res.json()) as { embedding?: number[] | null };
        if (Array.isArray(data.embedding) && data.embedding.length > 0) {
          setHindsightWorkspace((prev) => ({
            ...prev,
            banks: prev.banks.map((b) =>
              b.id !== bankId
                ? b
                : {
                    ...b,
                    facts: b.facts.map((f) =>
                      f.id === fact.id ? { ...f, embedding: data.embedding! } : f
                    ),
                  }
            ),
          }));
          showToast('Fact embedded for semantic search');
        } else {
          showToast('Embedding unavailable — BM25/graph/temporal active');
        }
      } catch {
        showToast('Embedding error — fallback search active');
      } finally {
        setHsEmbeddingId(null);
      }
    },
    [showToast]
  );

  const handleHsQueryEmbed = useCallback(
    async (query: string) => {
      setHsRecalling(true);
      setHsError(null);
      try {
        const res = await fetch('/api/ultron/hindsight/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: query }),
        });
        const data = (await res.json()) as { embedding?: number[] | null };
        if (Array.isArray(data.embedding) && data.embedding.length > 0) {
          setHsQueryEmbedding(data.embedding);
          showToast('4-way TEMPR vector boost active');
        } else {
          setHsQueryEmbedding(null);
          showToast('Using BM25 + graph + temporal fusion');
        }
      } catch {
        setHsQueryEmbedding(null);
      } finally {
        setHsRecalling(false);
      }
    },
    [showToast]
  );

  const handleHsReflect = useCallback(
    async (bankId: string, query: string, networks: HindsightNetwork[]) => {
      const bank = hsRef.current.banks.find((b) => b.id === bankId);
      if (!bank) return;
      setHsReflecting(true);
      setHsError(null);
      try {
        const recalled = recallTemprRrf(bank.facts, query, {
          topK: 10,
          maxTokens: 1600,
          networks,
          queryEmbedding: hsQueryEmbedding,
        });
        const res = await fetch('/api/ultron/hindsight/reflect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bankName: bank.name,
            background: bank.background,
            disposition: bank.disposition,
            language: settingsRef.current.language,
            query,
            memories: recalled.map((r) => ({
              id: r.fact.id,
              network: r.fact.network,
              text: r.fact.text,
              confidence: r.fact.confidence,
            })),
          }),
        });
        const data = (await res.json()) as {
          answer?: string;
          citedIds?: string[];
          newOpinions?: Array<{ text: string; confidence: number; entities?: string[] }>;
          modelUsed?: string;
          error?: string;
        };
        if (!res.ok) {
          setHsError(data.error || 'Reflection failed.');
          return;
        }
        const now = Date.now();
        const addedOpinions: HindsightFact[] = (data.newOpinions ?? []).map((op, idx) => ({
          id: `hf_op_${now}_${idx}`,
          network: 'opinion',
          text: op.text,
          context: 'reflect synthesis',
          entities: op.entities ?? [],
          tags: ['opinion', 'reflect'],
          confidence: op.confidence,
          evidenceIds: data.citedIds ?? [],
          occurredAt: now,
          createdAt: now,
        }));
        setHindsightWorkspace((prev) => ({
          ...prev,
          banks: prev.banks.map((b) =>
            b.id !== bankId
              ? b
              : {
                  ...b,
                  facts: [...addedOpinions, ...b.facts].slice(0, 300),
                  reflections: [
                    {
                      id: `hr_${now}`,
                      query,
                      answer: data.answer || '',
                      citedIds: data.citedIds ?? [],
                      opinionsUpdated: addedOpinions.length,
                      disposition: { ...b.disposition },
                      modelUsed: data.modelUsed,
                      createdAt: now,
                    },
                    ...b.reflections,
                  ].slice(0, 25),
                  updatedAt: now,
                }
          ),
        }));
        appendLog('info', 'agent', `Hindsight reflect (${bank.name}): ${data.citedIds?.length ?? 0} cited`);
        showToast(addedOpinions.length > 0 ? `Reflected & updated ${addedOpinions.length} opinion(s)` : 'Reflection complete');
      } catch {
        setHsError('Network error during reflection.');
      } finally {
        setHsReflecting(false);
      }
    },
    [appendLog, hsQueryEmbedding, showToast]
  );

  const handleHsImportBank = useCallback(
    (rawJson: string) => {
      const res = parseAndImportHindsightBank(rawJson);
      if (res.error || !res.bank) {
        setHsError(res.error || 'Invalid Hindsight bank JSON.');
        return;
      }
      setHindsightWorkspace((prev) => ({
        activeBankId: res.bank!.id,
        banks: [res.bank!, ...prev.banks],
      }));
      setHsError(null);
      showToast(`Imported bank "${res.bank.name}"`);
    },
    [showToast]
  );

  // Mnemos (anthony-maio/mnemos) Handlers
  const handleMnStoreEngram = useCallback(
    (input: {
      scope: MnemosScope;
      kind: MnemosKind;
      content: string;
      source: string;
      tags: string[];
      surprisal?: number;
      valence?: number;
      arousal?: number;
      linkIds?: string[];
    }): { ok: boolean; reason?: string } => {
      const ws = mnRef.current;
      const tomb = isSuppressedByTombstone(ws.tombstones, input.content, input.scope);
      if (tomb) {
        return { ok: false, reason: `Blocked by forget-suppression tombstone (${tomb.reason}).` };
      }
      const surprisal =
        typeof input.surprisal === 'number'
          ? input.surprisal
          : computeSurprisal(input.content, ws.engrams, input.scope);
      if (ws.flags.surprisalGating && surprisal < ws.flags.surprisalThreshold) {
        const now = Date.now();
        setMnemosWorkspace((prev) => ({
          ...prev,
          journal: [
            {
              id: `mj_${now}`,
              timestamp: now,
              scope: input.scope,
              action: 'suppressed' as const,
              summary: `Surprisal gate skipped low-novelty note (${surprisal.toFixed(2)} < ${prev.flags.surprisalThreshold.toFixed(2)}).`,
            },
            ...prev.journal,
          ].slice(0, 80),
        }));
        return {
          ok: false,
          reason: `Filtered by surprisal gate (${surprisal.toFixed(2)} < ${ws.flags.surprisalThreshold.toFixed(2)}).`,
        };
      }
      const affect = inferAffectForText(input.content, input.kind);
      const now = Date.now();
      const created: MnemosEngram = {
        id: `mn_${now}`,
        scope: input.scope,
        kind: input.kind,
        content: input.content.trim(),
        source: input.source || 'manual-note',
        version: 1,
        createdAt: now,
        updatedAt: now,
        recallCount: 0,
        strength: 0.78,
        surprisal,
        valence: input.valence ?? affect.valence,
        arousal: input.arousal ?? affect.arousal,
        tags: input.tags,
        links: (input.linkIds ?? []).map((targetId) => ({ targetId, weight: 0.65 })),
      };
      setMnemosWorkspace((prev) => ({
        ...prev,
        engrams: [created, ...prev.engrams],
        journal: [
          {
            id: `mj_${now}`,
            timestamp: now,
            scope: input.scope,
            action: 'store' as const,
            summary: `Stored (${created.kind}, surprisal ${surprisal.toFixed(2)}): ${created.content.slice(0, 64)}`,
            engramId: created.id,
          },
          ...prev.journal,
        ].slice(0, 80),
      }));
      appendLog('info', 'agent', `Mnemos stored ${created.kind} in ${created.scope}`);
      return { ok: true };
    },
    [appendLog]
  );

  const handleMnEvaluateReconsolidation = useCallback(
    async (content: string, scope: MnemosScope): Promise<ReconsolidationEvaluation | null> => {
      setMnReconsolidating(true);
      setMnError(null);
      try {
        const ws = mnRef.current;
        const existing = ws.engrams
          .filter((e) => !e.suppressed && !e.supersededBy && (e.scope === scope || e.scope === 'global'))
          .slice(0, 10)
          .map((e) => ({ id: e.id, version: e.version, kind: e.kind, content: e.content }));
        const res = await fetch('/api/ultron/mnemos/reconsolidate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content, scope, existing }),
        });
        const data = (await res.json()) as Partial<ReconsolidationEvaluation> & { error?: string };
        if (!res.ok) throw new Error(data.error || 'Reconsolidation check failed.');
        return {
          verdict: (data.verdict || 'new') as ReconsolidationEvaluation['verdict'],
          targetId: data.targetId ?? null,
          kind: (data.kind || 'fact') as MnemosKind,
          surprisal: Number(data.surprisal) || 0.6,
          valence: Number(data.valence) || 0.2,
          arousal: Number(data.arousal) || 0.35,
          reasoning: data.reasoning || '',
          mergedContent: data.mergedContent || content,
          tags: Array.isArray(data.tags) ? data.tags : [],
          suggestedLinkIds: Array.isArray(data.suggestedLinkIds) ? data.suggestedLinkIds : [],
          originalContent: content,
        };
      } catch (err) {
        setMnError(err instanceof Error ? err.message : 'Reconsolidation failed.');
        return null;
      } finally {
        setMnReconsolidating(false);
      }
    },
    []
  );

  const handleMnApplyReconsolidation = useCallback(
    (ev: ReconsolidationEvaluation, scope: MnemosScope, source: string) => {
      if ((ev.verdict === 'supersede' || ev.verdict === 'merge') && ev.targetId) {
        const ws = mnRef.current;
        const target = ws.engrams.find((e) => e.id === ev.targetId);
        if (target) {
          const res = correctEngramWithVersion(ws, target.id, target.version, ev.mergedContent, {
            source,
            reason: `Reconsolidation (${ev.verdict})`,
          });
          if (res.ok) {
            setMnemosWorkspace(res.workspace);
            showToast(`Reconsolidated v${target.version} → v${target.version + 1}`);
            return;
          }
        }
      }
      handleMnStoreEngram({
        scope,
        kind: ev.kind,
        content: ev.mergedContent,
        source,
        tags: ev.tags,
        surprisal: ev.surprisal,
        valence: ev.valence,
        arousal: ev.arousal,
        linkIds: ev.suggestedLinkIds,
      });
      showToast(`Stored via reconsolidation (${ev.verdict})`);
    },
    [handleMnStoreEngram, showToast]
  );

  const handleMnEmbedEngram = useCallback(
    async (engram: MnemosEngram) => {
      setMnEmbeddingId(engram.id);
      setMnError(null);
      try {
        const res = await fetch('/api/ultron/mnemos/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: engram.content }),
        });
        const data = (await res.json()) as { embedding?: number[] | null };
        if (Array.isArray(data.embedding) && data.embedding.length > 0) {
          setMnemosWorkspace((prev) => ({
            ...prev,
            engrams: prev.engrams.map((e) =>
              e.id === engram.id ? { ...e, embedding: data.embedding! } : e
            ),
          }));
          showToast('Engram embedded (gemini-embedding-2)');
        } else {
          showToast('Using lexical recall fallback');
        }
      } catch {
        setMnError('Could not embed engram.');
      } finally {
        setMnEmbeddingId(null);
      }
    },
    [showToast]
  );

  const handleMnPrepareQueryEmbed = useCallback(
    async (query: string) => {
      if (!query.trim()) return;
      try {
        const res = await fetch('/api/ultron/mnemos/embed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: query.trim() }),
        });
        const data = (await res.json()) as { embedding?: number[] | null };
        if (Array.isArray(data.embedding) && data.embedding.length > 0) {
          setMnQueryEmbedding(data.embedding);
          showToast('Hybrid semantic recall active');
        } else {
          setMnQueryEmbedding(null);
        }
      } catch {
        setMnQueryEmbedding(null);
      }
    },
    [showToast]
  );

  const handleMnRunSleep = useCallback(
    async (scope: MnemosScope) => {
      setMnSleeping(true);
      setMnError(null);
      try {
        const ws = mnRef.current;
        const active = ws.engrams.filter((e) => !e.suppressed && !e.supersededBy && e.scope === scope);
        const res = await fetch('/api/ultron/mnemos/sleep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scope,
            engrams: active.slice(0, 18).map((e) => ({
              id: e.id,
              kind: e.kind,
              content: e.content,
              recallCount: e.recallCount,
              strength: e.strength,
            })),
            journal: ws.journal.slice(0, 8).map((j) => j.summary),
          }),
        });
        const data = (await res.json()) as {
          reflections?: string[];
          newLinks?: Array<{ fromId: string; toId: string; weight: number; reason: string }>;
          strengthenIds?: string[];
          softenIds?: string[];
          handoffSummary?: string;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Sleep upkeep failed.');
        const now = Date.now();
        setMnemosWorkspace((prev) => {
          let nextEngrams = applySleepDecayAndBoost(
            prev.engrams,
            data.strengthenIds ?? [],
            data.softenIds ?? [],
            now
          );
          for (const link of data.newLinks ?? []) {
            nextEngrams = nextEngrams.map((e) => {
              if (e.id !== link.fromId) return e;
              if (e.links.some((l) => l.targetId === link.toId)) return e;
              return {
                ...e,
                links: [...e.links, { targetId: link.toId, weight: link.weight, reason: link.reason }],
              };
            });
          }
          const reflEngrams: MnemosEngram[] = (data.reflections ?? []).map((text, idx) => ({
            id: `mn_sleep_${now}_${idx}`,
            scope,
            kind: 'reflection',
            content: text,
            source: 'sleep-consolidation',
            version: 1,
            createdAt: now,
            updatedAt: now,
            recallCount: 0,
            strength: 0.9,
            surprisal: 0.8,
            valence: 0.35,
            arousal: 0.25,
            tags: ['reflection', 'sleep'],
            links: [],
          }));
          const updatedHandoff = data.handoffSummary
            ? {
                ...prev.handoffs,
                [scope]: {
                  ...prev.handoffs[scope],
                  summary: data.handoffSummary,
                  updatedAt: now,
                },
              }
            : prev.handoffs;
          return {
            ...prev,
            engrams: [...reflEngrams, ...nextEngrams],
            handoffs: updatedHandoff,
            lastSleepAt: now,
            journal: [
              {
                id: `mj_${now}`,
                timestamp: now,
                scope,
                action: 'sleep' as const,
                summary: `Sleep pass: +${reflEngrams.length} reflection(s), +${(data.newLinks ?? []).length} link(s), strengthened ${(data.strengthenIds ?? []).length}.`,
              },
              ...prev.journal,
            ].slice(0, 80),
          };
        });
        appendLog('info', 'agent', `Mnemos sleep consolidation completed (${scope})`);
        showToast('Sleep consolidation complete');
      } catch (err) {
        setMnError(err instanceof Error ? err.message : 'Sleep upkeep failed.');
      } finally {
        setMnSleeping(false);
      }
    },
    [appendLog, showToast]
  );

  const handleMnGenerateHandoff = useCallback(
    async (scope: MnemosScope) => {
      setMnHandoffLoading(true);
      setMnError(null);
      try {
        const ws = mnRef.current;
        const active = ws.engrams.filter((e) => !e.suppressed && !e.supersededBy && e.scope === scope);
        const res = await fetch('/api/ultron/mnemos/handoff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scope,
            language: settings.language,
            engrams: active.slice(0, 14).map((e) => `[${e.kind}] ${e.content}`),
            journal: ws.journal.slice(0, 8).map((j) => j.summary),
          }),
        });
        const data = (await res.json()) as {
          summary?: string;
          activePriorities?: string[];
          openQuestions?: string[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not generate handoff.');
        const now = Date.now();
        setMnemosWorkspace((prev) => ({
          ...prev,
          handoffs: {
            ...prev.handoffs,
            [scope]: {
              scope,
              summary: data.summary || prev.handoffs[scope].summary,
              activePriorities: data.activePriorities ?? [],
              openQuestions: data.openQuestions ?? [],
              updatedAt: now,
            },
          },
          journal: [
            {
              id: `mj_${now}`,
              timestamp: now,
              scope,
              action: 'handoff' as const,
              summary: `Refreshed continuity handoff for ${scope}.`,
            },
            ...prev.journal,
          ].slice(0, 80),
        }));
        showToast('Handoff refreshed');
      } catch (err) {
        setMnError(err instanceof Error ? err.message : 'Handoff failed.');
      } finally {
        setMnHandoffLoading(false);
      }
    },
    [settings.language, showToast]
  );

  const handleMnImportJson = useCallback(
    (rawJson: string) => {
      const res = parseAndImportMnemos(rawJson, mnRef.current);
      if (res.error || !res.workspace) {
        setMnError(res.error || 'Invalid Mnemos JSON.');
        return;
      }
      setMnemosWorkspace(res.workspace);
      setMnError(null);
      showToast(
        `Imported ${res.importedCount} engram(s)${res.suppressedSkipped > 0 ? ` (${res.suppressedSkipped} suppressed)` : ''}`
      );
    },
    [showToast]
  );

  // SYNQ (shaileshpawar-dev/SYNQ) Multi-Agent Research Engine Handler
  const handleRunSynqResearch = useCallback(
    async (params: { query: string; agents?: SynqAgentName[]; reasoningMode?: SynqReasoningMode }) => {
      setSynqRunning(true);
      setSynqError(null);
      try {
        const res = await fetch('/api/ultron/synq/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: params.query,
            agents: params.agents,
            reasoningMode: params.reasoningMode,
            language: settings.language,
            docs: docs.slice(0, 8).map((d) => ({ name: d.name, text: d.text })),
          }),
        });
        const data = (await res.json()) as {
          run?: SynqRunRecord;
          memory?: SynqSemanticMemory;
          error?: string;
        };
        if (!res.ok || !data.run) {
          throw new Error(data.error || 'SYNQ research run failed.');
        }
        setSynqWorkspace((prev) => ({
          runs: [data.run!, ...prev.runs].slice(0, 20),
          memories: data.memory ? [data.memory, ...prev.memories].slice(0, 50) : prev.memories,
          activeRunId: data.run!.id,
        }));
        appendLog(
          'info',
          'agent',
          `SYNQ completed "${params.query.slice(0, 48)}" (${data.run.fusedKnowledge.totalEvidence} evidence, ${data.run.evalScores.latencyMs}ms)`
        );
        showToast('SYNQ research report ready');
      } catch (err) {
        setSynqError(err instanceof Error ? err.message : 'SYNQ research failed.');
      } finally {
        setSynqRunning(false);
      }
    },
    [appendLog, docs, settings.language, showToast]
  );

  const handleToggleVoiceChat = useCallback(() => {
    voice.unlockAudio();
    if (voiceChatRef.current) {
      setVoiceChatActive(false);
      voiceChatRef.current = false;
      if (relistenTimerRef.current !== null) {
        window.clearTimeout(relistenTimerRef.current);
        relistenTimerRef.current = null;
      }
      voice.stopSpeaking();
      voice.stopListening();
      showToast('Voice chat ended');
      appendLog('info', 'voice', 'Stopped live voice-to-voice session.');
      return;
    }
    setVoiceChatActive(true);
    voiceChatRef.current = true;
    voice.stopSpeaking();
    pulseOrbBeat('wake');
    voice.startListening(false, true);
    showToast('Voice chat live — speak anytime');
    appendLog('info', 'voice', 'Started live voice-to-voice session.');
  }, [appendLog, pulseOrbBeat, showToast, voice]);

  const handleCorePress = useCallback(() => {
    voice.unlockAudio();
    if (voice.isSpeaking) {
      voice.stopSpeaking();
      // In live voice chat, tapping the orb interrupts Ultron and listens immediately
      if (voiceChatRef.current) {
        pulseOrbBeat('wake');
        voice.startListening(false, true);
      }
      return;
    }
    if (voice.isListening) {
      voice.stopListening();
      if (voiceChatRef.current) {
        setVoiceChatActive(false);
        voiceChatRef.current = false;
      }
      return;
    }
    pulseOrbBeat('wake');
    voice.startListening(voiceChatRef.current ? false : settings.handsFreeWake, voiceChatRef.current);
  }, [pulseOrbBeat, settings.handsFreeWake, voice]);

  const handleNavigate = useCallback((tab: TabId, subTab?: SourcesSubTab) => {
    const origin = prevTabRef.current;
    if (origin === 'more' && tab !== 'more' && mainRef.current) {
      moreScrollTopRef.current = mainRef.current.scrollTop;
    }
    if (tab in MORE_SUB_TABS && origin !== tab) {
      returnTabMapRef.current[tab] = origin;
    }
    setActiveTab(tab);
    if (subTab) setSourcesSubTab(subTab);
  }, []);

  const lastAssistantMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return messages[i];
    }
    return null;
  }, [messages]);

  const pendingActions = useMemo(() => {
    const out: PendingAction[] = [];
    for (const msg of messages) {
      for (const act of msg.pendingActions ?? []) {
        if ((act.status ?? 'pending') === 'pending') out.push(act);
      }
    }
    return out.slice(-3);
  }, [messages]);

  const hudPhase: HudPhase = isSending
    ? 'thinking'
    : voice.isSpeaking
    ? 'speaking'
    : voice.isListening
    ? 'listening'
    : 'idle';

  const orbState: OrbState = resolveOrbState({
    phase: hudPhase,
    effort: mapThinkingToEffort(settings.thinkingLevel),
    tools: activeToolsCount,
    wakeAt: wakeAtRef.current,
    doneAt: doneAtRef.current,
    errorAt: errorAtRef.current,
    now: orbNow,
  });

  const isMoreTabActive = activeTab === 'more' || activeTab in MORE_SUB_TABS;
  const activeMoreTitle = MORE_SUB_TABS[activeTab] ?? null;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#09090B] text-white">
      <SystemPulse
        isThinking={isSending || workflowRunning}
        hasRunningAgent={runningAgentId !== null || workflowRunning}
        accentColor={accentColor}
      />
      <OfflineIndicator />

      {/* Desktop Side Rail (Expanded Viewports) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-white/[0.06] lg:bg-[#141419] lg:px-4 lg:py-6 lg:h-full">
        <a
          href="#ultron"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('ultron');
          }}
          className="flex items-center gap-2.5 px-2 text-lg font-display font-bold tracking-tight text-white whitespace-nowrap"
        >
          <img
            src="/openultron/ultron-logo.png"
            alt=""
            className="h-8 w-8 shrink-0 rounded-2xl bg-[#191920] p-1 object-contain"
          />
          <UltronWordmark size="sm" />
        </a>
        <p className="mt-1 px-2 text-xs text-[#A1A1AA]">
          {settings.look === 'humanoid' ? 'Sentinel HUD' : 'Neural Core'} · Android UI
        </p>

        <nav className="mt-6 flex-1 space-y-1 overflow-y-auto ultron-scroll" aria-label="Primary navigation">
          {ALL_NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'text-white' : 'text-[#A1A1AA] hover:bg-white/[0.05] hover:text-white'
                }`}
                style={active ? { backgroundColor: `${accentColor}22`, color: '#FFFFFF' } : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" style={active ? { color: accentColor } : undefined} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto pt-4 border-t border-white/[0.06] space-y-2">
          <button
            type="button"
            onClick={() => setTourOpen(true)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#191920] px-3 text-xs font-medium text-white hover:bg-[#22222B] transition-colors cursor-pointer"
          >
            <Compass className="h-4 w-4" style={{ color: accentColor }} />
            <span>Guided tour</span>
          </button>
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#09090B]">
        {/* Mobile Android Top App Bar (56px height + safe area) */}
        <header className="shrink-0 z-30 flex min-h-[56px] items-center justify-between gap-2 border-b border-white/[0.06] bg-[#09090B]/95 px-3 backdrop-blur-xl pt-safe lg:hidden">
          {activeMoreTitle ? (
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const backTarget = returnTabMapRef.current[activeTab] ?? 'more';
                  setActiveTab(backTarget);
                }}
                aria-label="Go back"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
              <span className="text-base font-display font-bold tracking-tight text-white truncate">
                {activeMoreTitle}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('ultron')}
              className="flex min-h-[44px] items-center gap-2.5 px-1 text-base font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <img
                src="/openultron/ultron-logo.png"
                alt=""
                className="h-7 w-7 shrink-0 rounded-xl bg-[#191920] p-0.5 object-contain"
              />
              <UltronWordmark size="sm" />
            </button>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {pendingActions.length > 0 && (
              <button
                type="button"
                aria-label={`${pendingActions.length} pending approvals`}
                onClick={() => setActiveTab('ultron')}
                className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-[#191920] text-white cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                <span
                  className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold"
                  style={{ backgroundColor: accentColor, color: accentInk }}
                >
                  {pendingActions.length}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Active View Content */}
        <main
          ref={mainRef}
          onScroll={(e) => {
            if (activeTab === 'more' && prevTabRef.current === 'more') {
              moreScrollTopRef.current = e.currentTarget.scrollTop;
            }
          }}
          className={`flex-1 min-h-0 ${
            activeTab === 'chat'
              ? 'flex flex-col overflow-hidden'
              : 'overflow-y-auto overflow-x-hidden ultron-scroll pb-6 lg:pb-8'
          }`}
        >
          {activeTab === 'ultron' && (
            <UltronHudView
              orbState={orbState}
              audioLevel={voice.audioLevel}
              interimText={voice.interimText}
              voiceError={voice.voiceError}
              demoActive={demoActive}
              demoStateLabel={demoStateLabel}
              lastAssistantMessage={lastAssistantMessage}
              pendingActions={pendingActions}
              reminders={reminders}
              memoryCount={memories.length}
              trustedMemoryCount={memories.filter((m) => m.trust === 'trusted').length}
              voiceChatActive={voiceChatActive}
              wakeListening={voice.isWakeListening}
              wakeArmed={voice.isWakeArmed}
              recentLogs={logs}
              brief={brief}
              settings={settings}
              activeTimer={activeTimer}
              isSending={isSending}
              onCorePress={handleCorePress}
              onToggleVoiceChat={handleToggleVoiceChat}
              onSendMessage={(t) => void sendMessage(t)}
              onApproveAction={handleApproveAction}
              onRejectAction={handleRejectAction}
              onSpeakText={voice.speak}
              onToggleLook={() =>
                setSettings((prev) => ({
                  ...prev,
                  look: prev.look === 'orb' ? 'humanoid' : 'orb',
                }))
              }
              onToggleWakeMode={() => {
                const next = !settings.handsFreeWake;
                handleUpdateSettings({ handsFreeWake: next });
                showToast(
                  next
                    ? `Wake word “${settings.wakeWord}” enabled`
                    : 'Wake word mode paused'
                );
              }}
              onToggleDemo={() => {
                setDemoActive(false);
                setOrbLabOpen(true);
              }}
              onDemoLabel={setDemoStateLabel}
              onToggleTimer={handleToggleTimer}
              onClearTimer={handleClearTimer}
              onNavigate={handleNavigate}
              onOpenStudio={handleOpenStudio}
            />
          )}

          {activeTab === 'chat' && (
            <ChatView
              messages={messages}
              settings={settings}
              accentColor={accentColor}
              isSending={isSending}
              isListening={voice.isListening}
              interimText={voice.interimText}
              onSendMessage={(t) => void sendMessage(t)}
              onRunSlashCommand={handleRunSlashCommand}
              onToggleListening={handleCorePress}
              onOpenVision={() => setActiveTab('vision')}
              onSpeakText={voice.speak}
              onApproveAction={handleApproveAction}
              onRejectAction={handleRejectAction}
              onClearChat={() => {
                setMessages([]);
                showToast('Conversation cleared');
              }}
            />
          )}

          {activeTab === 'vision' && (
            <VisionView settings={settings} onSpeakText={voice.speak} />
          )}

          {activeTab === 'pilot' && (
            <PilotView
              session={pilotSession}
              loading={pilotLoading}
              error={pilotError}
              accentColor={accentColor}
              onPlanGoal={(g) => void handlePlanPilot(g)}
              onApproveStep={handleApprovePilotStep}
              onSkipStep={handleSkipPilotStep}
              onStopSession={handleStopPilot}
            />
          )}

          {activeTab === 'workflows' && (
            <WorkflowsView
              workflows={workflows}
              runs={workflowRuns}
              running={workflowRunning}
              error={workflowError}
              accentColor={accentColor}
              onRunWorkflow={(wf, input) => void handleRunWorkflow(wf, input)}
              onAddWorkflow={handleAddWorkflow}
              onDeleteWorkflow={handleDeleteWorkflow}
              onSpeakText={voice.speak}
            />
          )}

          {activeTab === 'agents' && (
            <AgentsView
              agents={agents}
              runningAgentId={runningAgentId}
              accentColor={accentColor}
              onAddAgent={handleAddAgent}
              onEditAgent={handleEditAgent}
              onToggleAgent={handleToggleAgent}
              onRunAgent={(a) => void handleRunAgent(a)}
              onDeleteAgent={handleDeleteAgent}
              onOpenTown={() => setActiveTab('town')}
              onOpenLetta={() => setActiveTab('letta')}
              onOpenHindsight={() => setActiveTab('hindsight')}
              onOpenMnemos={() => setActiveTab('mnemos')}
              onOpenSynq={() => setActiveTab('synq')}
            />
          )}

          {activeTab === 'synq' && (
            <SynqView
              workspace={synqWorkspace}
              running={synqRunning}
              error={synqError}
              hasDocs={docs.length > 0}
              accentColor={accentColor}
              onRunResearch={(params) => void handleRunSynqResearch(params)}
              onSelectRun={(runId) =>
                setSynqWorkspace((prev) => ({ ...prev, activeRunId: runId }))
              }
              onDeleteRun={(runId) => {
                setSynqWorkspace((prev) => deleteSynqRunCascade(prev, runId));
                showToast('Run and linked memories deleted');
              }}
              onSpeakText={(text) => {
                voice.unlockAudio();
                voice.speak(text);
              }}
            />
          )}

          {activeTab === 'mnemos' && (
            <MnemosView
              workspace={mnemosWorkspace}
              reconsolidating={mnReconsolidating}
              sleeping={mnSleeping}
              handoffLoading={mnHandoffLoading}
              embeddingId={mnEmbeddingId}
              queryEmbedding={mnQueryEmbedding}
              error={mnError}
              accentColor={accentColor}
              onSelectScope={(scope) => {
                setMnQueryEmbedding(null);
                setMnemosWorkspace((prev) => ({ ...prev, activeScope: scope }));
              }}
              onUpdateFlags={(patch: Partial<MnemosFlags>) => {
                setMnemosWorkspace((prev) => ({
                  ...prev,
                  flags: { ...prev.flags, ...patch },
                }));
              }}
              onUpdateAffect={(preset: AffectivePresetKey) => {
                setMnemosWorkspace((prev) => ({
                  ...prev,
                  currentAffect: { ...AFFECTIVE_PRESETS[preset] },
                }));
              }}
              onStoreEngram={handleMnStoreEngram}
              onEvaluateReconsolidation={handleMnEvaluateReconsolidation}
              onApplyReconsolidation={handleMnApplyReconsolidation}
              onCorrectEngram={(id, expectedVersion, newContent, reason) => {
                const res = correctEngramWithVersion(mnRef.current, id, expectedVersion, newContent, {
                  reason,
                });
                if (res.ok) {
                  setMnemosWorkspace(res.workspace);
                  showToast(`Updated to v${res.created?.version ?? expectedVersion + 1}`);
                }
                return { ok: res.ok, error: res.error };
              }}
              onForgetEngram={(id, reason) => {
                setMnemosWorkspace((prev) => forgetEngram(prev, id, reason));
                showToast('Engram forgotten & suppressed');
              }}
              onRemoveTombstone={(tombstoneId) => {
                setMnemosWorkspace((prev) => ({
                  ...prev,
                  tombstones: prev.tombstones.filter((t) => t.id !== tombstoneId),
                }));
                showToast('Tombstone removed');
              }}
              onRecordRecallPlasticity={(hitIds) => {
                setMnemosWorkspace((prev) => ({
                  ...prev,
                  engrams: applyRecallPlasticity(prev.engrams, hitIds),
                }));
              }}
              onEmbedEngram={(e) => void handleMnEmbedEngram(e)}
              onPrepareQueryEmbed={(q) => void handleMnPrepareQueryEmbed(q)}
              onRunSleep={(scope) => void handleMnRunSleep(scope)}
              onGenerateHandoff={(scope) => void handleMnGenerateHandoff(scope)}
              onUpdateHandoffSummary={(scope, summary) => {
                const now = Date.now();
                setMnemosWorkspace((prev) => ({
                  ...prev,
                  handoffs: {
                    ...prev.handoffs,
                    [scope]: { ...prev.handoffs[scope], summary, updatedAt: now },
                  },
                }));
                showToast('Handoff saved');
              }}
              onImportJson={handleMnImportJson}
              onSpeakText={(text) => {
                voice.unlockAudio();
                voice.speak(text);
              }}
            />
          )}

          {activeTab === 'hindsight' && (
            <HindsightView
              workspace={hindsightWorkspace}
              retaining={hsRetaining}
              reflecting={hsReflecting}
              recalling={hsRecalling}
              embeddingId={hsEmbeddingId}
              queryEmbedding={hsQueryEmbedding}
              error={hsError}
              accentColor={accentColor}
              onSelectBank={(id) => {
                setHsQueryEmbedding(null);
                setHindsightWorkspace((prev) => ({ ...prev, activeBankId: id }));
              }}
              onCreateBank={(name, background) => {
                const next = createNewHindsightBank({ name, background });
                setHindsightWorkspace((prev) => ({
                  activeBankId: next.id,
                  banks: [next, ...prev.banks],
                }));
                showToast(`Created bank "${next.name}"`);
              }}
              onDeleteBank={(id) => {
                setHindsightWorkspace((prev) => {
                  if (prev.banks.length <= 1) return prev;
                  const rest = prev.banks.filter((b) => b.id !== id);
                  return {
                    activeBankId: prev.activeBankId === id ? rest[0].id : prev.activeBankId,
                    banks: rest,
                  };
                });
                showToast('Bank removed');
              }}
              onUpdateDisposition={(bankId, patch) => {
                setHindsightWorkspace((prev) => ({
                  ...prev,
                  banks: prev.banks.map((b) =>
                    b.id !== bankId ? b : { ...b, disposition: { ...b.disposition, ...patch } }
                  ),
                }));
              }}
              onRetain={(bankId, content, context) => void handleHsRetain(bankId, content, context)}
              onDeleteFact={(bankId, factId) => {
                setHindsightWorkspace((prev) => ({
                  ...prev,
                  banks: prev.banks.map((b) =>
                    b.id !== bankId ? b : { ...b, facts: b.facts.filter((f) => f.id !== factId) }
                  ),
                }));
              }}
              onEmbedFact={(bankId, fact) => void handleHsEmbedFact(bankId, fact)}
              onPrepareQueryEmbed={(q) => void handleHsQueryEmbed(q)}
              onReflect={(bankId, q, nets) => void handleHsReflect(bankId, q, nets)}
              onImportBank={handleHsImportBank}
              onSpeakText={(text) => {
                voice.unlockAudio();
                voice.speak(text);
              }}
            />
          )}

          {activeTab === 'letta' && (
            <LettaView
              workspace={lettaWorkspace}
              sending={lettaSending}
              sleeping={lettaSleeping}
              embeddingId={lettaEmbeddingId}
              error={lettaError}
              accentColor={accentColor}
              onSelectAgent={(id) => setLettaWorkspace((prev) => ({ ...prev, activeAgentId: id }))}
              onCreateAgent={(payload) => {
                const next = createNewLettaAgent(payload);
                setLettaWorkspace((prev) => ({
                  activeAgentId: next.id,
                  agents: [next, ...prev.agents],
                }));
                showToast(`Created ${next.name}`);
              }}
              onDeleteAgent={(id) => {
                setLettaWorkspace((prev) => {
                  if (prev.agents.length <= 1) return prev;
                  const rest = prev.agents.filter((a) => a.id !== id);
                  return {
                    activeAgentId: prev.activeAgentId === id ? rest[0].id : prev.activeAgentId,
                    agents: rest,
                  };
                });
                showToast('Agent removed');
              }}
              onSendMessage={(id, text) => void handleLettaSendMessage(id, text)}
              onRunSleepTime={(id) => void handleLettaRunSleep(id)}
              onUpdateBlock={(agentId, blockId, patch) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          coreMemory: a.coreMemory.map((b) =>
                            b.id === blockId ? { ...b, ...patch } : b
                          ),
                        }
                  ),
                }));
              }}
              onAddBlock={(agentId, label, description, value, limitChars) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) => {
                    if (a.id !== agentId) return a;
                    if (a.coreMemory.some((b) => b.label === label)) return a;
                    return {
                      ...a,
                      coreMemory: [
                        ...a.coreMemory,
                        {
                          id: `blk_${Date.now()}`,
                          label,
                          description,
                          value,
                          limitChars,
                          readOnly: false,
                          updatedAt: Date.now(),
                        },
                      ],
                    };
                  }),
                }));
                showToast(`Added "${label}" block`);
              }}
              onDeleteBlock={(agentId, blockId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId || a.coreMemory.length <= 1
                      ? a
                      : { ...a, coreMemory: a.coreMemory.filter((b) => b.id !== blockId) }
                  ),
                }));
              }}
              onAddArchival={(agentId, text, tags) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          archivalMemory: [
                            {
                              id: `arc_${Date.now()}`,
                              text,
                              tags,
                              createdAt: Date.now(),
                              source: 'user' as const,
                            },
                            ...a.archivalMemory,
                          ].slice(0, 200),
                        }
                  ),
                }));
                showToast('Saved to archival memory');
              }}
              onDeleteArchival={(agentId, passageId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : { ...a, archivalMemory: a.archivalMemory.filter((p) => p.id !== passageId) }
                  ),
                }));
              }}
              onEmbedArchival={(agentId, passage) => void handleLettaEmbedArchival(agentId, passage)}
              onToggleTool={(agentId, toolId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          tools: a.tools.map((t) =>
                            t.id === toolId ? { ...t, enabled: !t.enabled } : t
                          ),
                        }
                  ),
                }));
              }}
              onAddCustomTool={(agentId, tool) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          tools: [
                            ...a.tools,
                            {
                              id: `tool_${Date.now()}`,
                              ...tool,
                              builtIn: false,
                              enabled: true,
                            },
                          ],
                        }
                  ),
                }));
                showToast(`Added tool ${tool.name}`);
              }}
              onDeleteTool={(agentId, toolId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : { ...a, tools: a.tools.filter((t) => t.id !== toolId) }
                  ),
                }));
              }}
              onAddMcpServer={(agentId, server) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          mcpServers: [
                            ...a.mcpServers,
                            { id: `mcp_${Date.now()}`, ...server, enabled: true },
                          ],
                        }
                  ),
                }));
                showToast(`Saved MCP server ${server.name}`);
              }}
              onToggleMcpServer={(agentId, serverId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          mcpServers: a.mcpServers.map((s) =>
                            s.id === serverId ? { ...s, enabled: !s.enabled } : s
                          ),
                        }
                  ),
                }));
              }}
              onDeleteMcpServer={(agentId, serverId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : { ...a, mcpServers: a.mcpServers.filter((s) => s.id !== serverId) }
                  ),
                }));
              }}
              onImportAgentFile={handleLettaImportAf}
              onToggleSleepAuto={(agentId) => {
                setLettaWorkspace((prev) => ({
                  ...prev,
                  agents: prev.agents.map((a) =>
                    a.id !== agentId
                      ? a
                      : {
                          ...a,
                          sleepTime: { ...a.sleepTime, enabled: !a.sleepTime.enabled },
                        }
                  ),
                }));
              }}
              onSpeakText={(text) => {
                voice.unlockAudio();
                voice.speak(text);
              }}
            />
          )}

          {activeTab === 'town' && (
            <TownView
              world={townWorld}
              stepping={townStepping}
              reflecting={townReflecting}
              planning={townPlanning}
              interviewing={townInterviewing}
              autoRunning={townAutoRun}
              error={townError}
              accentColor={accentColor}
              onStep={() => void handleTownStep()}
              onToggleAutoRun={() => setTownAutoRun((v) => !v)}
              onReset={handleTownReset}
              onInjectEvent={handleTownInjectEvent}
              onTriggerReflect={(id) => void handleTownReflect(id)}
              onGeneratePlan={(id) => void handleTownGeneratePlan(id)}
              onAddObservation={handleTownAddObservation}
              onInterviewAgent={(id, q) => void handleTownInterview(id, q)}
              onAddAgent={handleTownAddAgent}
              onSpeakText={(text) => {
                voice.unlockAudio();
                voice.speak(text);
              }}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              messages={messages}
              reminders={reminders}
              memories={memories}
              agents={agents}
              docs={docs}
              logs={logs}
              accentColor={accentColor}
            />
          )}

          {activeTab === 'sources' && (
            <DataSourcesView
              subTab={sourcesSubTab}
              onSubTabChange={setSourcesSubTab}
              reminders={reminders}
              memories={memories}
              docs={docs}
              brief={brief}
              briefLoading={briefLoading}
              briefError={briefError}
              settings={settings}
              accentColor={accentColor}
              onAddReminder={handleAddReminder}
              onToggleReminder={handleToggleReminder}
              onDeleteReminder={handleDeleteReminder}
              onAddMemory={(note, category) => handleAddMemory(note, category, 'manual', 'trusted')}
              onDeleteMemory={handleDeleteMemory}
              onSetMemoryTrust={handleSetMemoryTrust}
              onPromoteReviewed={handlePromoteReviewed}
              onImportMemories={handleImportMemories}
              onAddDoc={handleAddDoc}
              onDeleteDoc={handleDeleteDoc}
              onGenerateBrief={(city) => void handleGenerateBrief(city)}
              onSpeakText={voice.speak}
            />
          )}

          {activeTab === 'logs' && (
            <LogsView
              logs={logs}
              onClearLogs={() => {
                setLogs([]);
                showToast('Logs cleared');
              }}
            />
          )}

          {activeTab === 'started' && (
            <GetStartedView
              accentColor={accentColor}
              onNavigate={handleNavigate}
              onOpenTour={() => setTourOpen(true)}
              onTestVoice={() =>
                voice.speak(
                  settings.language === 'Hinglish'
                    ? 'Main Ultron hoon. Bataiye sir, aaj kya madad karoon?'
                    : 'I am Ultron. How can I help, sir?'
                )
              }
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              voiceId={voiceId}
              demoActive={demoActive}
              isSpeaking={voice.isSpeaking}
              isSynthLoading={voice.isSynthLoading}
              voiceSupported={voice.supported}
              isWakeListening={voice.isWakeListening}
              isWakeArmed={voice.isWakeArmed}
              voiceError={voice.voiceError}
              voiceStatus={voice.voiceStatus}
              serverTtsStatus={voice.serverTtsStatus}
              onRefreshTtsStatus={() => {
                void voice.refreshServerTtsStatus();
              }}
              onRetryNeuralVoice={voice.retryNeuralVoice}
              onPreviewVoice={(text) => {
                voice.unlockAudio();
                voice.speak(text);
                appendLog(
                  'info',
                  'voice',
                  `Previewed Ultron voice (${settings.ultronVoice}, FX ${settings.ultronFx.toFixed(1)})`
                );
              }}
              onStopVoice={voice.stopSpeaking}
              onToggleDemo={() => {
                setDemoActive(false);
                setOrbLabOpen(true);
              }}
              onUpdateSettings={handleUpdateSettings}
              onSaveVoiceId={setVoiceId}
              voiceBaseline={caringState.baseline}
              onTestCaringCheckIn={handleTestCaringCheckIn}
              onResetVoiceBaseline={handleResetVoiceBaseline}
              onClearAllData={handleClearAllData}
            />
          )}
          {activeTab === 'quickactions' && (
            <QuickActionsView
              accentColor={accentColor}
              onOpenStudio={handleOpenStudio}
              onStartVoiceChat={() => {
                setActiveTab('ultron');
                handleToggleVoiceChat();
              }}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'studio' && (
            <StudioView
              initialMode={studioMode}
              starterPrompt={studioStarterPrompt}
              accentColor={accentColor}
              language={settings.language}
              aiProvider={settings.aiProvider}
              groqModel={settings.groqModel}
              onSpeakText={(text) => {
                voice.unlockAudio();
                voice.speak(text);
              }}
              onSaveDoc={(name, size, text) => {
                handleAddDoc(name, size, text);
              }}
            />
          )}

          {activeTab === 'account' && (
            <AccountView
              accentColor={accentColor}
              currentUserName={settings.userName}
              onSyncUserName={(name) => {
                handleUpdateSettings({ userName: name });
                showToast(`Welcome, ${name}`);
              }}
            />
          )}

          {activeTab === 'connections' && (
            <ConnectionsView accentColor={accentColor} />
          )}

          {activeTab === 'more' && (
            <MoreView
              activeTab={activeTab}
              accentColor={accentColor}
              settings={settings}
              memoryCount={memories.length}
              activeReminderCount={reminders.filter((r) => !r.done).length}
              logCount={logs.length}
              demoActive={demoActive}
              onNavigate={handleNavigate}
              onOpenTour={() => setTourOpen(true)}
              onOpenSetup={() => setShowSetup(true)}
              onOpenPermissionsDialog={() => setShowOpenAppsDialog(true)}
              onToggleDemo={() => {
                setDemoActive(false);
                setOrbLabOpen(true);
              }}
            />
          )}
        </main>

        {/* Single Fixed Material Design 3 Bottom Navigation Bar */}
        <nav
          aria-label="Mobile navigation"
          className="shrink-0 z-40 flex min-h-[68px] w-full items-center overflow-x-auto ultron-scroll border-t border-white/[0.06] bg-[#141419]/96 px-1 backdrop-blur-xl pb-safe lg:hidden"
        >
          {MOBILE_PRIMARY_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-[56px] min-w-[64px] flex-1 shrink-0 flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <span
                  className="flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200"
                  style={{
                    backgroundColor: active ? `${accentColor}26` : 'transparent',
                    color: active ? accentColor : '#A1A1AA',
                  }}
                >
                  <Icon className="h-[20px] w-[20px]" />
                </span>
                <span
                  className="leading-none whitespace-nowrap transition-colors"
                  style={{ color: active ? '#FFFFFF' : '#A1A1AA' }}
                >
                  {label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setActiveTab('more')}
            aria-current={isMoreTabActive ? 'page' : undefined}
            aria-label="More views"
            className="flex min-h-[56px] min-w-[64px] flex-1 shrink-0 flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-medium transition-colors cursor-pointer"
          >
            <span
              className="flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200"
              style={{
                backgroundColor: isMoreTabActive ? `${accentColor}26` : 'transparent',
                color: isMoreTabActive ? accentColor : '#A1A1AA',
              }}
            >
              <Menu className="h-[20px] w-[20px]" />
            </span>
            <span
              className="leading-none whitespace-nowrap transition-colors"
              style={{ color: isMoreTabActive ? '#FFFFFF' : '#A1A1AA' }}
            >
              More
            </span>
          </button>
        </nav>
      </div>

      {/* Splash Screen Intro */}
      {showSplash && (
        <SplashScreen
          accentColor={accentColor}
          onFinish={() => setShowSplash(false)}
        />
      )}

      {/* 4-Page First-Open Setup Flow with AI Neural Orb */}
      {!showSplash && showSetup && (
        <SetupWizard
          accentColor={accentColor}
          language={settings.language}
          autoSpeak={settings.autoSpeak}
          isSpeaking={voice.isSpeaking || voice.isSynthLoading}
          onChangeLanguage={(language) => handleUpdateSettings({ language })}
          onChangeAutoSpeak={(autoSpeak) => handleUpdateSettings({ autoSpeak })}
          onPreviewVoice={(text) => {
            voice.unlockAudio();
            voice.speak(text);
          }}
          onStopVoice={() => voice.stopSpeaking()}
          onOpenGuide={() => setTourOpen(true)}
          onComplete={handleFinishSetup}
        />
      )}

      {/* Interactive 10-State Neural Core Lab */}
      {orbLabOpen && (
        <OrbShowcaseModal
          accentColor={accentColor}
          initialLook={settings.look}
          orbStyle={settings.orbStyle}
          language={settings.language}
          onClose={() => setOrbLabOpen(false)}
          onSpeak={(text) => {
            voice.unlockAudio();
            voice.speak(text);
          }}
          onStopSpeak={() => voice.stopSpeaking()}
        />
      )}

      {/* Quick Actions Permission Dialog */}
      {showOpenAppsDialog && (
        <OpenAppsDialog
          accentColor={accentColor}
          onLater={() => {
            setShowOpenAppsDialog(false);
            showToast('You can enable this anytime in More');
          }}
          onAllow={() => {
            try {
              localStorage.setItem('ultron_quick_apps_allowed', '1');
            } catch {
              // ignore
            }
            setShowOpenAppsDialog(false);
            showToast('Quick actions enabled');
          }}
        />
      )}

      {/* Interactive 6-Step OpenUltron Tour Dialog */}
      {tourOpen && (
        <UltronTour
          accentColor={accentColor}
          onClose={() => setTourOpen(false)}
          onTestVoice={() =>
            voice.speak(
              settings.language === 'Hinglish'
                ? 'Main Ultron hoon. Bataiye sir, aaj kya madad karoon?'
                : 'I am Ultron. How can I help, sir?'
            )
          }
          onOpenSettings={() => setActiveTab('settings')}
        />
      )}

      {/* Transient Feedback Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] truncate rounded-2xl border border-white/[0.08] bg-[#191920] px-4 py-2.5 text-xs font-medium text-white shadow-2xl lg:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
