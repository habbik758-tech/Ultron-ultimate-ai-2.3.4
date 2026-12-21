/**
 * Letta (MemGPT) Stateful Agent OS engine for OpenUltron Mobile.
 * Pure TypeScript implementation of:
 * - Tiered memory hierarchy: Core Memory (in-context blocks), Recall Memory, Archival Memory
 * - Self-editing core memory tools (append/replace with read-only & char limit enforcement)
 * - Hybrid archival retrieval (cosine similarity on embeddings + lexical overlap fallback)
 * - Context window utilization metering
 * - Sleep-time consolidation state tracking
 * - Portable Agent File (.af) export & validated import
 */

export interface MemoryBlock {
  id: string;
  label: string;
  description: string;
  value: string;
  limitChars: number;
  readOnly: boolean;
  updatedAt: number;
}

export interface ArchivalPassage {
  id: string;
  text: string;
  tags: string[];
  createdAt: number;
  source?: 'agent' | 'user' | 'sleep';
  embedding?: number[];
}

export interface LettaToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: string;
  ok: boolean;
  heartbeat: boolean;
  stepIndex: number;
}

export interface RecallMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  innerMonologue?: string;
  toolTraces?: LettaToolTrace[];
  modelUsed?: string;
  timestamp: number;
}

export interface LettaToolDef {
  id: string;
  name: string;
  description: string;
  parametersHint: string;
  builtIn: boolean;
  enabled: boolean;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'sse' | 'http';
  endpoint: string;
  enabled: boolean;
}

export interface SleepTimeState {
  enabled: boolean;
  runsCount: number;
  autoEveryTurns: number;
  lastRunAt?: number;
  lastSummary?: string;
}

export interface LettaAgent {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  model: 'gemini-helium' | 'gemini-3.5-flash-lite';
  contextWindowChars: number;
  coreMemory: MemoryBlock[];
  archivalMemory: ArchivalPassage[];
  recallMessages: RecallMessage[];
  tools: LettaToolDef[];
  mcpServers: McpServerConfig[];
  sleepTime: SleepTimeState;
  turnsSinceSleep: number;
  lastHeartbeatAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface LettaWorkspaceState {
  activeAgentId: string;
  agents: LettaAgent[];
}

export interface AgentFileFormat {
  letta_af_version: '1.0';
  exported_at: string;
  agent: {
    name: string;
    description: string;
    system_prompt: string;
    model: 'gemini-helium' | 'gemini-3.5-flash-lite';
    context_window_chars: number;
    memory_blocks: MemoryBlock[];
    archival_passages: Array<Omit<ArchivalPassage, 'embedding'>>;
    messages: RecallMessage[];
    tools: LettaToolDef[];
    mcp_servers: McpServerConfig[];
    sleep_time: SleepTimeState;
  };
}

export const BUILT_IN_LETTA_TOOLS: LettaToolDef[] = [
  {
    id: 'tool_core_append',
    name: 'core_memory_append',
    description: 'Append text to an editable in-context Core Memory block (e.g., human or persona).',
    parametersHint: '{ label, content, request_heartbeat? }',
    builtIn: true,
    enabled: true,
  },
  {
    id: 'tool_core_replace',
    name: 'core_memory_replace',
    description: 'Replace an exact substring inside an editable Core Memory block.',
    parametersHint: '{ label, old_content, new_content, request_heartbeat? }',
    builtIn: true,
    enabled: true,
  },
  {
    id: 'tool_archival_insert',
    name: 'archival_memory_insert',
    description: 'Save a durable fact or document passage into long-term Archival Memory.',
    parametersHint: '{ content, tags?, request_heartbeat? }',
    builtIn: true,
    enabled: true,
  },
  {
    id: 'tool_archival_search',
    name: 'archival_memory_search',
    description: 'Search long-term Archival Memory for relevant passages.',
    parametersHint: '{ query, top_k?, request_heartbeat? }',
    builtIn: true,
    enabled: true,
  },
  {
    id: 'tool_recall_search',
    name: 'conversation_search',
    description: 'Search past Recall Memory messages by keyword.',
    parametersHint: '{ query, request_heartbeat? }',
    builtIn: true,
    enabled: true,
  },
  {
    id: 'tool_send_message',
    name: 'send_message',
    description: 'Deliver the final reply to the user and end the heartbeat loop.',
    parametersHint: '{ message }',
    builtIn: true,
    enabled: true,
  },
];

export function cloneBuiltInTools(): LettaToolDef[] {
  return BUILT_IN_LETTA_TOOLS.map((t) => ({ ...t }));
}

export function normalizeBlockLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

export function coreMemoryAppend(
  blocks: MemoryBlock[],
  label: string,
  content: string
): { blocks: MemoryBlock[]; ok: boolean; message: string } {
  const targetLabel = normalizeBlockLabel(label);
  const text = content.trim();
  if (!targetLabel || !text) {
    return { blocks, ok: false, message: 'Both label and content are required.' };
  }

  const idx = blocks.findIndex((b) => normalizeBlockLabel(b.label) === targetLabel);
  if (idx === -1) {
    return { blocks, ok: false, message: `Memory block "${targetLabel}" does not exist.` };
  }

  const block = blocks[idx];
  if (block.readOnly) {
    return { blocks, ok: false, message: `Memory block "${block.label}" is read-only.` };
  }

  const nextValue = block.value.trim() ? `${block.value.trim()}\n${text}` : text;
  if (nextValue.length > block.limitChars) {
    return {
      blocks,
      ok: false,
      message: `Exceeds "${block.label}" limit (${nextValue.length}/${block.limitChars} chars). Use core_memory_replace to condense it first.`,
    };
  }

  const updated = blocks.map((b, i) =>
    i === idx ? { ...b, value: nextValue, updatedAt: Date.now() } : b
  );
  return {
    blocks: updated,
    ok: true,
    message: `Appended to "${block.label}" (${nextValue.length}/${block.limitChars} chars).`,
  };
}

export function coreMemoryReplace(
  blocks: MemoryBlock[],
  label: string,
  oldContent: string,
  newContent: string
): { blocks: MemoryBlock[]; ok: boolean; message: string } {
  const targetLabel = normalizeBlockLabel(label);
  const idx = blocks.findIndex((b) => normalizeBlockLabel(b.label) === targetLabel);
  if (idx === -1) {
    return { blocks, ok: false, message: `Memory block "${targetLabel}" does not exist.` };
  }

  const block = blocks[idx];
  if (block.readOnly) {
    return { blocks, ok: false, message: `Memory block "${block.label}" is read-only.` };
  }
  if (!oldContent) {
    return { blocks, ok: false, message: 'old_content cannot be empty.' };
  }
  if (!block.value.includes(oldContent)) {
    return {
      blocks,
      ok: false,
      message: `Could not find "${oldContent.slice(0, 60)}" in "${block.label}".`,
    };
  }

  const nextValue = block.value.replace(oldContent, newContent);
  if (nextValue.length > block.limitChars) {
    return {
      blocks,
      ok: false,
      message: `Replacement exceeds "${block.label}" limit (${nextValue.length}/${block.limitChars} chars).`,
    };
  }

  const updated = blocks.map((b, i) =>
    i === idx ? { ...b, value: nextValue, updatedAt: Date.now() } : b
  );
  return {
    blocks: updated,
    ok: true,
    message: `Updated "${block.label}" (${nextValue.length}/${block.limitChars} chars).`,
  };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface ScoredArchivalPassage {
  passage: ArchivalPassage;
  score: number;
  mode: 'hybrid' | 'lexical';
}

export function searchArchivalMemory(
  passages: ArchivalPassage[],
  query: string,
  options?: { topK?: number; queryEmbedding?: number[] | null }
): ScoredArchivalPassage[] {
  const topK = options?.topK ?? 5;
  const q = query.trim();
  if (!q) {
    return passages
      .slice(0, topK)
      .map((passage) => ({ passage, score: 1, mode: 'lexical' as const }));
  }

  const qLower = q.toLowerCase();
  const qTokens = tokenize(q);
  const qSet = new Set(qTokens);
  const qEmb = options?.queryEmbedding;

  const scored: ScoredArchivalPassage[] = passages.map((passage) => {
    const haystack = `${passage.text} ${passage.tags.join(' ')}`.toLowerCase();
    const docTokens = tokenize(haystack);
    let matches = 0;
    for (const token of qSet) {
      if (docTokens.some((d) => d.includes(token) || token.includes(d))) {
        matches += 1;
      }
    }
    const lexicalScore =
      qSet.size > 0 ? matches / qSet.size + (haystack.includes(qLower) ? 0.35 : 0) : 0;

    if (qEmb && qEmb.length > 0 && passage.embedding && passage.embedding.length === qEmb.length) {
      const cos = Math.max(0, cosineSimilarity(qEmb, passage.embedding));
      return {
        passage,
        score: Number((cos * 0.72 + Math.min(1, lexicalScore) * 0.28).toFixed(3)),
        mode: 'hybrid' as const,
      };
    }

    return {
      passage,
      score: Number(Math.min(1, lexicalScore).toFixed(3)),
      mode: 'lexical' as const,
    };
  });

  return scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.passage.createdAt - a.passage.createdAt)
    .slice(0, topK);
}

export function searchRecallMessages(
  messages: RecallMessage[],
  query: string,
  topK = 8
): RecallMessage[] {
  const q = query.trim().toLowerCase();
  if (!q) return messages.slice(-topK).reverse();
  const qTokens = tokenize(q);

  return messages
    .filter((m) => {
      const hay = `${m.text} ${m.innerMonologue ?? ''}`.toLowerCase();
      if (hay.includes(q)) return true;
      if (qTokens.length === 0) return false;
      const hits = qTokens.filter((t) => hay.includes(t)).length;
      return hits >= Math.min(2, qTokens.length);
    })
    .slice(-topK)
    .reverse();
}

export interface ContextUsageBreakdown {
  systemChars: number;
  coreChars: number;
  recallChars: number;
  totalChars: number;
  limitChars: number;
  usedPct: number;
  approxTokens: number;
}

export function estimateContextUsage(agent: LettaAgent): ContextUsageBreakdown {
  const systemChars = agent.systemPrompt.length;
  const coreChars = agent.coreMemory.reduce(
    (sum, b) => sum + b.label.length + b.value.length + 24,
    0
  );
  const activeRecall = agent.recallMessages.slice(-14);
  const recallChars = activeRecall.reduce((sum, m) => sum + m.text.length, 0);
  const totalChars = systemChars + coreChars + recallChars;
  const limitChars = Math.max(1000, agent.contextWindowChars);
  const usedPct = Math.min(100, Math.round((totalChars / limitChars) * 100));
  return {
    systemChars,
    coreChars,
    recallChars,
    totalChars,
    limitChars,
    usedPct,
    approxTokens: Math.round(totalChars / 4),
  };
}

export function formatCoreMemoryForPrompt(blocks: MemoryBlock[]): string {
  if (blocks.length === 0) return '(No core memory blocks configured.)';
  return blocks
    .map((b) => {
      const ro = b.readOnly ? ' [READ-ONLY]' : ' [EDITABLE]';
      return `<memory_block label="${b.label}" chars="${b.value.length}/${b.limitChars}"${ro}>\nDescription: ${b.description}\n${b.value || '(empty)'}\n</memory_block>`;
    })
    .join('\n\n');
}

export function exportAgentFile(agent: LettaAgent): string {
  const payload: AgentFileFormat = {
    letta_af_version: '1.0',
    exported_at: new Date().toISOString(),
    agent: {
      name: agent.name,
      description: agent.description,
      system_prompt: agent.systemPrompt,
      model: agent.model,
      context_window_chars: agent.contextWindowChars,
      memory_blocks: agent.coreMemory.map((b) => ({ ...b })),
      archival_passages: agent.archivalMemory.map(({ embedding: _emb, ...rest }) => rest),
      messages: agent.recallMessages.slice(-120),
      tools: agent.tools.map((t) => ({ ...t })),
      mcp_servers: agent.mcpServers.map((s) => ({ ...s })),
      sleep_time: { ...agent.sleepTime },
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndImportAgentFile(
  rawJson: string
): { agent?: LettaAgent; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { error: 'Invalid JSON inside .af agent file.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { error: 'Agent file root must be an object.' };
  }

  const root = parsed as Record<string, unknown>;
  const data = (root.agent && typeof root.agent === 'object'
    ? root.agent
    : root) as Record<string, unknown>;

  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 60) : '';
  if (!name) {
    return { error: 'Missing required agent "name" field in .af file.' };
  }

  const now = Date.now();
  const rawBlocks = Array.isArray(data.memory_blocks)
    ? data.memory_blocks
    : Array.isArray(data.coreMemory)
    ? data.coreMemory
    : [];

  const coreMemory: MemoryBlock[] = rawBlocks
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
    .slice(0, 12)
    .map((b, idx) => ({
      id: typeof b.id === 'string' && b.id ? b.id : `blk_${now}_${idx}`,
      label: normalizeBlockLabel(String(b.label || `block_${idx}`)) || `block_${idx}`,
      description: String(b.description || 'Imported memory block.').slice(0, 200),
      value: String(b.value || '').slice(0, 4000),
      limitChars: Math.max(200, Math.min(4000, Number(b.limitChars) || 1200)),
      readOnly: Boolean(b.readOnly),
      updatedAt: Number(b.updatedAt) || now,
    }));

  if (coreMemory.length === 0) {
    coreMemory.push(
      {
        id: `blk_${now}_persona`,
        label: 'persona',
        description: 'Agent identity, behavior guidelines, and tone.',
        value: `I am ${name}, a stateful Letta agent with persistent memory.`,
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      },
      {
        id: `blk_${now}_human`,
        label: 'human',
        description: 'Facts and preferences learned about the user.',
        value: '',
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      }
    );
  }

  const rawArchival = Array.isArray(data.archival_passages)
    ? data.archival_passages
    : Array.isArray(data.archivalMemory)
    ? data.archivalMemory
    : [];

  const archivalMemory: ArchivalPassage[] = rawArchival
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .slice(0, 200)
    .map((p, idx): ArchivalPassage => ({
      id: typeof p.id === 'string' && p.id ? p.id : `arc_${now}_${idx}`,
      text: String(p.text || '').trim().slice(0, 2000),
      tags: Array.isArray(p.tags)
        ? p.tags.map((t) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 6)
        : [],
      createdAt: Number(p.createdAt) || now,
      source: p.source === 'agent' || p.source === 'sleep' ? p.source : 'user',
    }))
    .filter((p) => Boolean(p.text));

  const rawMessages = Array.isArray(data.messages)
    ? data.messages
    : Array.isArray(data.recallMessages)
    ? data.recallMessages
    : [];

  const recallMessages: RecallMessage[] = rawMessages
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .slice(-120)
    .map((m, idx): RecallMessage => ({
      id: typeof m.id === 'string' && m.id ? m.id : `rec_${now}_${idx}`,
      role: m.role === 'user' || m.role === 'assistant' ? m.role : 'system',
      text: String(m.text || '').slice(0, 4000),
      innerMonologue: typeof m.innerMonologue === 'string' ? m.innerMonologue : undefined,
      toolTraces: Array.isArray(m.toolTraces) ? (m.toolTraces as LettaToolTrace[]) : undefined,
      timestamp: Number(m.timestamp) || now,
    }))
    .filter((m) => Boolean(m.text));

  const rawTools = Array.isArray(data.tools) ? data.tools : [];
  const tools: LettaToolDef[] =
    rawTools.length > 0
      ? rawTools
          .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && t.name))
          .slice(0, 20)
          .map((t, idx) => ({
            id: typeof t.id === 'string' && t.id ? t.id : `tool_${now}_${idx}`,
            name: normalizeBlockLabel(String(t.name)) || `tool_${idx}`,
            description: String(t.description || 'Custom agent tool.').slice(0, 220),
            parametersHint: String(t.parametersHint || '{ input }').slice(0, 140),
            builtIn: Boolean(t.builtIn),
            enabled: t.enabled !== false,
          }))
      : cloneBuiltInTools();

  const rawMcp = Array.isArray(data.mcp_servers)
    ? data.mcp_servers
    : Array.isArray(data.mcpServers)
    ? data.mcpServers
    : [];

  const mcpServers: McpServerConfig[] = rawMcp
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && s.name))
    .slice(0, 12)
    .map((s, idx) => ({
      id: typeof s.id === 'string' && s.id ? s.id : `mcp_${now}_${idx}`,
      name: String(s.name).trim().slice(0, 60),
      transport: s.transport === 'stdio' || s.transport === 'http' ? s.transport : 'sse',
      endpoint: String(s.endpoint || '').trim().slice(0, 200),
      enabled: s.enabled !== false,
    }));

  const rawSleep = (data.sleep_time && typeof data.sleep_time === 'object'
    ? data.sleep_time
    : {}) as Record<string, unknown>;

  const agent: LettaAgent = {
    id: `letta_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    description:
      typeof data.description === 'string' && data.description.trim()
        ? data.description.trim().slice(0, 200)
        : 'Imported from Letta .af file.',
    systemPrompt:
      typeof data.system_prompt === 'string' && data.system_prompt.trim()
        ? data.system_prompt.trim().slice(0, 3000)
        : typeof data.systemPrompt === 'string' && data.systemPrompt.trim()
        ? data.systemPrompt.trim().slice(0, 3000)
        : 'You are a stateful Letta agent. Maintain accurate Core Memory blocks and search Archival Memory when answering questions.',
    model: data.model === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash-lite' : 'gemini-helium',
    contextWindowChars: Math.max(3000, Math.min(24000, Number(data.context_window_chars) || 8000)),
    coreMemory,
    archivalMemory,
    recallMessages,
    tools,
    mcpServers,
    sleepTime: {
      enabled: rawSleep.enabled !== false,
      runsCount: Math.max(0, Number(rawSleep.runsCount) || 0),
      autoEveryTurns: Math.max(2, Math.min(12, Number(rawSleep.autoEveryTurns) || 4)),
      lastRunAt: typeof rawSleep.lastRunAt === 'number' ? rawSleep.lastRunAt : undefined,
      lastSummary: typeof rawSleep.lastSummary === 'string' ? rawSleep.lastSummary : undefined,
    },
    turnsSinceSleep: 0,
    createdAt: now,
    updatedAt: now,
  };

  return { agent };
}

export function createNewLettaAgent(params: {
  name: string;
  description: string;
  personaText: string;
  humanText?: string;
}): LettaAgent {
  const now = Date.now();
  const id = `letta_${now}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: params.name.trim(),
    description: params.description.trim() || 'Stateful agent with self-editing memory.',
    systemPrompt:
      'You are a stateful Letta (MemGPT) OS agent. Your Core Memory blocks are always visible inside your context window. Proactively update them using core_memory_append or core_memory_replace when you learn durable facts, use archival_memory_insert/search for long-term knowledge, and use conversation_search for older dialogue. Set request_heartbeat=true when you need another reasoning step after a tool call.',
    model: 'gemini-helium',
    contextWindowChars: 8000,
    coreMemory: [
      {
        id: `${id}_persona`,
        label: 'persona',
        description: 'Agent identity, voice, and behavioral rules.',
        value: params.personaText.trim() || `I am ${params.name.trim()}, a stateful assistant with persistent memory.`,
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      },
      {
        id: `${id}_human`,
        label: 'human',
        description: 'Important facts, preferences, and goals about the user.',
        value: (params.humanText ?? '').trim(),
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      },
    ],
    archivalMemory: [],
    recallMessages: [
      {
        id: `${id}_welcome`,
        role: 'assistant',
        text: `${params.name.trim()} online. My Core Memory blocks, Recall history, and Archival database are active.`,
        innerMonologue: 'Initialized fresh stateful agent process with persistent tiered memory.',
        timestamp: now,
      },
    ],
    tools: cloneBuiltInTools(),
    mcpServers: [],
    sleepTime: {
      enabled: true,
      runsCount: 0,
      autoEveryTurns: 4,
    },
    turnsSinceSleep: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function createInitialLettaWorkspace(): LettaWorkspaceState {
  const now = Date.now();

  const ultronAgent: LettaAgent = {
    id: 'letta_ultron_core',
    name: 'Ultron Core (MemGPT)',
    description: 'Stateful LLM-OS agent with self-editing Core Memory, Recall & Archival tiers.',
    systemPrompt:
      'You are OpenUltron running on the Letta (MemGPT) Stateful Agent OS architecture. Think of your context window as RAM (Core Memory blocks + recent Recall messages) and Archival Memory as long-term disk storage. Whenever the user shares a personal detail, preference, goal, or fact, call core_memory_append or core_memory_replace right away. Store large notes or project specs in archival_memory_insert. Search archival/recall when asked about past facts. Chain tool calls with request_heartbeat=true before calling send_message or replying.',
    model: 'gemini-helium',
    contextWindowChars: 8000,
    coreMemory: [
      {
        id: 'blk_ultron_persona',
        label: 'persona',
        description: 'My identity, communication style, and memory habits.',
        value:
          'I am Ultron, a stateful personal agent powered by the Letta memory hierarchy. I speak concisely and naturally (matching Hinglish or English), always keep my Core Memory updated, and never fabricate facts.',
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      },
      {
        id: 'blk_ultron_human',
        label: 'human',
        description: 'Persistent facts, preferences, and context about the user.',
        value:
          'Prefers natural Hinglish or crisp English replies.\nUses OpenUltron Mobile with local-first memory persistence.',
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      },
      {
        id: 'blk_ultron_focus',
        label: 'current_focus',
        description: 'Active tasks, projects, and working state.',
        value: 'Exploring Letta stateful agent architecture, memory blocks, sleep-time compute, and .af exports.',
        limitChars: 900,
        readOnly: false,
        updatedAt: now,
      },
    ],
    archivalMemory: [
      {
        id: 'arc_seed_1',
        text: 'Letta (formerly MemGPT) separates LLM memory into three tiers: Core Memory (always in-context blocks like persona and human), Recall Memory (searchable conversation history), and Archival Memory (semantic long-term passage database).',
        tags: ['letta', 'architecture', 'memory'],
        createdAt: now - 3600_000,
        source: 'user',
      },
      {
        id: 'arc_seed_2',
        text: 'Agent File (.af) is Letta’s portable JSON format bundling system prompt, model settings, memory blocks, archival passages, message logs, tools, and MCP server configs into one shareable file.',
        tags: ['agent-file', 'export', 'letta'],
        createdAt: now - 2400_000,
        source: 'user',
      },
      {
        id: 'arc_seed_3',
        text: 'Sleep-time compute runs asynchronous background consolidation between active chats to refine Core Memory, deduplicate insights, and move stale facts into Archival Memory.',
        tags: ['sleep-time', 'consolidation'],
        createdAt: now - 1200_000,
        source: 'sleep',
      },
    ],
    recallMessages: [
      {
        id: 'rec_seed_1',
        role: 'assistant',
        text: 'Stateful Ultron Core ready. Mere Core Memory blocks (persona, human, current_focus), Recall history, aur Archival DB live hain. Mujhe kuch bhi batayein — main khud apni memory update karunga.',
        innerMonologue: 'Booted Letta OS runtime. Core memory blocks loaded into context window; archival index seeded with 3 passages.',
        timestamp: now - 60_000,
      },
    ],
    tools: cloneBuiltInTools(),
    mcpServers: [
      {
        id: 'mcp_local_fs',
        name: 'local-notes-mcp',
        transport: 'stdio',
        endpoint: 'npx @modelcontextprotocol/server-filesystem ./notes',
        enabled: false,
      },
    ],
    sleepTime: {
      enabled: true,
      runsCount: 0,
      autoEveryTurns: 4,
    },
    turnsSinceSleep: 0,
    createdAt: now,
    updatedAt: now,
  };

  const librarianAgent: LettaAgent = {
    id: 'letta_librarian',
    name: 'Research Archivist',
    description: 'High-discipline archival agent for saving, tagging, and recalling knowledge.',
    systemPrompt:
      'You are a careful Research Archivist running on Letta. Treat Archival Memory as your primary knowledge vault. Insert structured notes with clear tags, always check archival_memory_search before answering questions, and keep Core Memory brief and factual.',
    model: 'gemini-helium',
    contextWindowChars: 8000,
    coreMemory: [
      {
        id: 'blk_lib_persona',
        label: 'persona',
        description: 'Archivist rules and read-only policy.',
        value: 'I organize knowledge into concise, well-tagged archival passages and cite what I find.',
        limitChars: 900,
        readOnly: true,
        updatedAt: now,
      },
      {
        id: 'blk_lib_human',
        label: 'human',
        description: 'User research interests and reading preferences.',
        value: 'Interested in AI agent architectures, persistent memory systems, and mobile-first software.',
        limitChars: 1200,
        readOnly: false,
        updatedAt: now,
      },
    ],
    archivalMemory: [
      {
        id: 'arc_lib_1',
        text: 'Generative Agents (Smallville) pairs a memory stream (recency, importance, relevance) with periodic reflections and hierarchical daily planning.',
        tags: ['smallville', 'paper', 'memory'],
        createdAt: now - 5400_000,
        source: 'user',
      },
    ],
    recallMessages: [
      {
        id: 'rec_lib_1',
        role: 'assistant',
        text: 'Research Archivist active. Notice my persona block is marked Read-only while my human block is editable. Give me notes to archive or ask me to search.',
        innerMonologue: 'Loaded read-only persona policy and seeded research archive.',
        timestamp: now - 30_000,
      },
    ],
    tools: cloneBuiltInTools(),
    mcpServers: [],
    sleepTime: {
      enabled: true,
      runsCount: 0,
      autoEveryTurns: 4,
    },
    turnsSinceSleep: 0,
    createdAt: now,
    updatedAt: now,
  };

  return {
    activeAgentId: ultronAgent.id,
    agents: [ultronAgent, librarianAgent],
  };
}
