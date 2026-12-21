/**
 * Pure TypeScript implementation of Stanford's Generative Agents architecture
 * (joonspk-research/generative_agents — Park et al., 2023 "Smallville").
 *
 * Implements the three core cognitive pillars:
 *  1. Memory Stream with 3-factor retrieval: recency + importance + relevance
 *  2. Reflection synthesis triggered by cumulative importance threshold
 *  3. Hierarchical Daily Planning & reactive location transitions
 */

export type TownMemoryKind = 'observation' | 'reflection' | 'plan' | 'dialogue';

export interface TownLocation {
  id: string;
  name: string;
  shortLabel: string;
  kind: 'cafe' | 'home' | 'park' | 'library' | 'market' | 'studio';
  x: number; // percentage 0..100 on town map
  y: number;
  w: number;
  h: number;
  description: string;
}

export interface TownMemory {
  id: string;
  agentId: string;
  kind: TownMemoryKind;
  description: string;
  createdAtMin: number; // simulated clock minutes since Day 1 00:00
  lastAccessedAtMin: number;
  importance: number; // 1..10
  keywords: string[];
  locationId: string;
  evidenceIds?: string[]; // source memories cited by a reflection
}

export interface ScoredTownMemory {
  memory: TownMemory;
  recency: number; // normalized 0..1
  importance: number; // normalized 0..1
  relevance: number; // normalized 0..1
  total: number;
}

export interface TownPlanBlock {
  id: string;
  startMin: number; // minutes since 00:00 (0..1439)
  durationMin: number;
  locationId: string;
  activity: string;
}

export interface TownAgent {
  id: string;
  name: string;
  role: string;
  age: number;
  traits: string;
  bio: string;
  color: string;
  homeLocationId: string;
  currentLocationId: string;
  currentAction: string;
  plan: TownPlanBlock[];
  memories: TownMemory[];
  pendingImportance: number;
  reflectionThreshold: number;
}

export interface TownDialogueEntry {
  id: string;
  timeMin: number;
  speakerId: string; // agentId or 'user'
  speakerName: string;
  listenerId: string;
  listenerName: string;
  locationId: string;
  text: string;
  recalledIds?: string[];
}

export interface TownWorldState {
  simTimeMin: number; // starts at Day 1 08:00 (480)
  tickCount: number;
  agents: TownAgent[];
  dialogue: TownDialogueEntry[];
  events: Array<{ id: string; timeMin: number; locationId: string; text: string }>;
}

export const SMALLVILLE_LOCATIONS: TownLocation[] = [
  {
    id: 'hobbs_cafe',
    name: 'Hobbs Cafe',
    shortLabel: 'Hobbs Cafe',
    kind: 'cafe',
    x: 8,
    y: 12,
    w: 26,
    h: 24,
    description: 'Warm neighborhood coffee shop run by Isabella Rodriguez.',
  },
  {
    id: 'town_library',
    name: 'Town Library',
    shortLabel: 'Library',
    kind: 'library',
    x: 40,
    y: 10,
    w: 24,
    h: 24,
    description: 'Quiet reading hall and research archive.',
  },
  {
    id: 'studio',
    name: 'Co-working Studio',
    shortLabel: 'Studio',
    kind: 'studio',
    x: 70,
    y: 12,
    w: 22,
    h: 24,
    description: 'Creative workspace for builders, writers, and designers.',
  },
  {
    id: 'oak_park',
    name: 'Oak Hill Park',
    shortLabel: 'Oak Park',
    kind: 'park',
    x: 36,
    y: 44,
    w: 28,
    h: 22,
    description: 'Central plaza with trees, benches, and a small pond.',
  },
  {
    id: 'isabella_home',
    name: "Isabella's Apartment",
    shortLabel: 'Isabella Apt',
    kind: 'home',
    x: 8,
    y: 62,
    w: 22,
    h: 26,
    description: 'Sunny upstairs apartment near Hobbs Cafe.',
  },
  {
    id: 'lin_home',
    name: 'Lin Residence',
    shortLabel: 'Lin Home',
    kind: 'home',
    x: 39,
    y: 72,
    w: 22,
    h: 20,
    description: 'Family home shared by John and Mei Lin.',
  },
  {
    id: 'johnson_market',
    name: 'Johnson Market',
    shortLabel: 'Market',
    kind: 'market',
    x: 68,
    y: 60,
    w: 24,
    h: 28,
    description: 'Neighborhood pharmacy and grocery counter.',
  },
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'its',
  'may', 'new', 'now', 'old', 'see', 'two', 'who', 'did', 'let', 'put', 'say',
  'she', 'too', 'use', 'with', 'from', 'into', 'that', 'this', 'have', 'will',
  'about', 'they', 'them', 'their', 'what', 'when', 'where', 'your', 'just',
  'hai', 'hain', 'kya', 'aur', 'mein', 'ko', 'ka', 'ki', 'ke', 'se', 'par',
]);

export function extractKeywords(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    if (w.length < 3 || STOP_WORDS.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= 16) break;
  }
  return out;
}

export function formatSimTime(simTimeMin: number): string {
  const safe = Math.max(0, Math.floor(simTimeMin));
  const day = Math.floor(safe / 1440) + 1;
  const minuteOfDay = safe % 1440;
  const h24 = Math.floor(minuteOfDay / 60);
  const mins = minuteOfDay % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `Day ${day} · ${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function formatClockShort(minuteOfDay: number): string {
  const safe = ((Math.floor(minuteOfDay) % 1440) + 1440) % 1440;
  const h24 = Math.floor(safe / 60);
  const mins = safe % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function getActivePlanBlock(agent: TownAgent, simTimeMin: number): TownPlanBlock | null {
  const mod = ((Math.floor(simTimeMin) % 1440) + 1440) % 1440;
  for (const block of agent.plan) {
    if (mod >= block.startMin && mod < block.startMin + block.durationMin) {
      return block;
    }
  }
  return null;
}

export function createTownMemory(params: {
  agentId: string;
  kind: TownMemoryKind;
  description: string;
  simTimeMin: number;
  importance: number;
  locationId: string;
  evidenceIds?: string[];
  id?: string;
}): TownMemory {
  const cleanDesc = params.description.trim().slice(0, 360);
  const imp = Math.max(1, Math.min(10, Math.round(params.importance)));
  return {
    id: params.id || `tm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    agentId: params.agentId,
    kind: params.kind,
    description: cleanDesc,
    createdAtMin: params.simTimeMin,
    lastAccessedAtMin: params.simTimeMin,
    importance: imp,
    keywords: extractKeywords(cleanDesc),
    locationId: params.locationId,
    evidenceIds: params.evidenceIds,
  };
}

/**
 * Min-max normalize an array of numbers into [0, 1].
 * Returns 1 for equal non-zero entries or 0 when all values are 0.
 */
function minMaxNormalize(values: number[]): number[] {
  if (values.length === 0) return [];
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const range = max - min;
  if (range < 1e-9) {
    return values.map((v) => (v > 0 ? 1 : 0));
  }
  return values.map((v) => (v - min) / range);
}

/**
 * Compute lightweight cosine-like lexical similarity between a query string and a memory.
 */
function computeLexicalRelevance(queryTokens: string[], memory: TownMemory): number {
  if (queryTokens.length === 0) return 0;
  const memTokens = new Set([
    ...memory.keywords,
    ...extractKeywords(memory.description),
  ]);
  if (memTokens.size === 0) return 0;
  let overlap = 0;
  for (const qt of queryTokens) {
    if (memTokens.has(qt)) {
      overlap += 1;
    } else {
      for (const mt of memTokens) {
        if (qt.length >= 4 && mt.length >= 4 && (mt.startsWith(qt.slice(0, 4)) || qt.startsWith(mt.slice(0, 4)))) {
          overlap += 0.55;
          break;
        }
      }
    }
  }
  return overlap / Math.sqrt(queryTokens.length * Math.max(1, memTokens.size));
}

/**
 * Stanford Generative Agents retrieval function:
 *   score = alphaRecency * recency + alphaImportance * importance + alphaRelevance * relevance
 * where recency = 0.995 ^ hoursSinceLastAccess and all components are min-max normalized.
 */
export function retrieveTownMemories(
  memories: TownMemory[],
  query: string,
  simTimeMin: number,
  options?: {
    topK?: number;
    decay?: number;
    alphaRecency?: number;
    alphaImportance?: number;
    alphaRelevance?: number;
  }
): ScoredTownMemory[] {
  if (memories.length === 0) return [];
  const topK = options?.topK ?? 8;
  const decay = options?.decay ?? 0.995;
  const alphaRecency = options?.alphaRecency ?? 1.0;
  const alphaImportance = options?.alphaImportance ?? 1.0;
  const alphaRelevance = options?.alphaRelevance ?? 1.0;

  const queryTokens = extractKeywords(query);

  const rawRecency = memories.map((m) => {
    const hours = Math.max(0, (simTimeMin - m.lastAccessedAtMin) / 60);
    return Math.pow(decay, hours);
  });
  const rawImportance = memories.map((m) => (Math.max(1, Math.min(10, m.importance)) - 1) / 9);
  const rawRelevance = memories.map((m) => computeLexicalRelevance(queryTokens, m));

  const normRec = minMaxNormalize(rawRecency);
  const normImp = minMaxNormalize(rawImportance);
  const normRel = minMaxNormalize(rawRelevance);

  const scored: ScoredTownMemory[] = memories.map((memory, idx) => {
    const recency = normRec[idx];
    const importance = normImp[idx];
    const relevance = queryTokens.length > 0 ? normRel[idx] : 0;
    const total =
      alphaRecency * recency +
      alphaImportance * importance +
      (queryTokens.length > 0 ? alphaRelevance * relevance : 0);
    return { memory, recency, importance, relevance, total };
  });

  scored.sort((a, b) => b.total - a.total);
  return scored.slice(0, topK);
}

export function shouldReflect(agent: TownAgent): boolean {
  return agent.pendingImportance >= agent.reflectionThreshold && agent.memories.length >= 3;
}

export function touchAccessedMemories(
  agent: TownAgent,
  memoryIds: string[],
  simTimeMin: number
): TownAgent {
  if (memoryIds.length === 0) return agent;
  const set = new Set(memoryIds);
  return {
    ...agent,
    memories: agent.memories.map((m) =>
      set.has(m.id) ? { ...m, lastAccessedAtMin: simTimeMin } : m
    ),
  };
}

export function createInitialTownState(): TownWorldState {
  const startMin = 8 * 60; // Day 1 · 8:00 AM
  const agents: TownAgent[] = [
    {
      id: 'isabella',
      name: 'Isabella Rodriguez',
      role: 'Cafe Owner',
      age: 34,
      traits: 'friendly, organized, hospitable, ambitious',
      bio: 'Runs Hobbs Cafe and loves bringing neighbors together through seasonal events.',
      color: '#ff5d47',
      homeLocationId: 'isabella_home',
      currentLocationId: 'hobbs_cafe',
      currentAction: 'Opening Hobbs Cafe and arranging fresh pastries on the counter',
      pendingImportance: 14,
      reflectionThreshold: 25,
      plan: [
        { id: 'p_isa_1', startMin: 480, durationMin: 180, locationId: 'hobbs_cafe', activity: 'Open Hobbs Cafe and brew morning espresso for regulars' },
        { id: 'p_isa_2', startMin: 660, durationMin: 120, locationId: 'johnson_market', activity: 'Pick up fresh milk, cinnamon, and party decorations' },
        { id: 'p_isa_3', startMin: 780, durationMin: 180, locationId: 'hobbs_cafe', activity: 'Host afternoon cafe rush and invite neighbors to the gathering' },
        { id: 'p_isa_4', startMin: 960, durationMin: 90, locationId: 'oak_park', activity: 'Take a short walk in Oak Hill Park and review guest list' },
        { id: 'p_isa_5', startMin: 1050, durationMin: 150, locationId: 'isabella_home', activity: 'Prepare notes and relax at home' },
      ],
      memories: [
        createTownMemory({
          id: 'tm_isa_1',
          agentId: 'isabella',
          kind: 'observation',
          description: 'Wants to host a cozy neighborhood community gathering at Hobbs Cafe this evening at 5 PM.',
          simTimeMin: startMin - 40,
          importance: 8,
          locationId: 'isabella_home',
        }),
        createTownMemory({
          id: 'tm_isa_2',
          agentId: 'isabella',
          kind: 'observation',
          description: 'Noticed coffee bean supplies are running low and needs a trip to Johnson Market.',
          simTimeMin: startMin - 15,
          importance: 6,
          locationId: 'hobbs_cafe',
        }),
      ],
    },
    {
      id: 'john',
      name: 'John Lin',
      role: 'Pharmacist',
      age: 45,
      traits: 'analytical, caring, reliable, thoughtful',
      bio: 'Manages the pharmacy counter at Johnson Market and enjoys quiet chats with neighbors.',
      color: '#38bdf8',
      homeLocationId: 'lin_home',
      currentLocationId: 'johnson_market',
      currentAction: 'Sorting morning prescriptions and greeting early customers',
      pendingImportance: 13,
      reflectionThreshold: 25,
      plan: [
        { id: 'p_john_1', startMin: 480, durationMin: 210, locationId: 'johnson_market', activity: 'Open pharmacy counter and organize morning inventory' },
        { id: 'p_john_2', startMin: 690, durationMin: 90, locationId: 'hobbs_cafe', activity: 'Grab a quick coffee break and talk with Isabella' },
        { id: 'p_john_3', startMin: 780, durationMin: 180, locationId: 'johnson_market', activity: 'Assist afternoon pharmacy visitors' },
        { id: 'p_john_4', startMin: 960, durationMin: 90, locationId: 'oak_park', activity: 'Walk through Oak Hill Park after closing shift' },
        { id: 'p_john_5', startMin: 1050, durationMin: 150, locationId: 'lin_home', activity: 'Have dinner and discuss research notes with Mei' },
      ],
      memories: [
        createTownMemory({
          id: 'tm_john_1',
          agentId: 'john',
          kind: 'observation',
          description: 'Plans to check in on Mei later today about her upcoming lecture at the Town Library.',
          simTimeMin: startMin - 30,
          importance: 7,
          locationId: 'lin_home',
        }),
        createTownMemory({
          id: 'tm_john_2',
          agentId: 'john',
          kind: 'observation',
          description: 'Heard rumors that Hobbs Cafe might host a neighborhood social event soon.',
          simTimeMin: startMin - 10,
          importance: 6,
          locationId: 'johnson_market',
        }),
      ],
    },
    {
      id: 'mei',
      name: 'Mei Lin',
      role: 'Professor & Researcher',
      age: 41,
      traits: 'curious, calm, observant, articulate',
      bio: 'Teaches local systems design and writes essays at the Town Library.',
      color: '#a78bfa',
      homeLocationId: 'lin_home',
      currentLocationId: 'town_library',
      currentAction: 'Reading papers and outlining notes for an upcoming seminar',
      pendingImportance: 14,
      reflectionThreshold: 25,
      plan: [
        { id: 'p_mei_1', startMin: 480, durationMin: 180, locationId: 'town_library', activity: 'Research articles and draft seminar outline' },
        { id: 'p_mei_2', startMin: 660, durationMin: 120, locationId: 'studio', activity: 'Collaborate on diagrams and notes at the studio' },
        { id: 'p_mei_3', startMin: 780, durationMin: 90, locationId: 'hobbs_cafe', activity: 'Order tea and read community updates at Hobbs Cafe' },
        { id: 'p_mei_4', startMin: 870, durationMin: 150, locationId: 'town_library', activity: 'Review feedback and finalize slides' },
        { id: 'p_mei_5', startMin: 1020, durationMin: 180, locationId: 'lin_home', activity: 'Return home to discuss the day with John' },
      ],
      memories: [
        createTownMemory({
          id: 'tm_mei_1',
          agentId: 'mei',
          kind: 'observation',
          description: 'Preparing a lecture on how human memory shapes daily decisions and community trust.',
          simTimeMin: startMin - 45,
          importance: 8,
          locationId: 'town_library',
        }),
        createTownMemory({
          id: 'tm_mei_2',
          agentId: 'mei',
          kind: 'observation',
          description: 'Prefers afternoon herbal tea at Hobbs Cafe when drafting new essays.',
          simTimeMin: startMin - 20,
          importance: 6,
          locationId: 'lin_home',
        }),
      ],
    },
  ];

  return {
    simTimeMin: startMin,
    tickCount: 0,
    agents,
    dialogue: [
      {
        id: 'td_seed_1',
        timeMin: startMin - 25,
        speakerId: 'john',
        speakerName: 'John Lin',
        listenerId: 'mei',
        listenerName: 'Mei Lin',
        locationId: 'lin_home',
        text: 'Good luck with the lecture outline today. Want me to pick up anything from the market?',
      },
      {
        id: 'td_seed_2',
        timeMin: startMin - 24,
        speakerId: 'mei',
        speakerName: 'Mei Lin',
        listenerId: 'john',
        listenerName: 'John Lin',
        locationId: 'lin_home',
        text: 'Thanks John! Maybe some fresh tea leaves. I will stop by Hobbs Cafe later too.',
      },
    ],
    events: [
      {
        id: 'ev_seed_1',
        timeMin: startMin - 15,
        locationId: 'hobbs_cafe',
        text: 'Morning sunlight fills Smallville as shops open for Day 1.',
      },
    ],
  };
}

export function findNearbyAgents(world: TownWorldState, agentId: string): TownAgent[] {
  const target = world.agents.find((a) => a.id === agentId);
  if (!target) return [];
  return world.agents.filter((a) => a.id !== agentId && a.currentLocationId === target.currentLocationId);
}

export function getLocationName(locationId: string): string {
  return SMALLVILLE_LOCATIONS.find((l) => l.id === locationId)?.name ?? locationId;
}

export function exportTownSnapshot(world: TownWorldState): string {
  return JSON.stringify(world, null, 2);
}

/**
 * Compute deterministic fallback/local step when running offline or without server call.
 */
export function advanceAgentLocally(agent: TownAgent, nextTimeMin: number): TownAgent {
  const block = getActivePlanBlock(agent, nextTimeMin);
  if (!block) return agent;
  const changed = block.locationId !== agent.currentLocationId || block.activity !== agent.currentAction;
  const nextMemories = changed
    ? [
        createTownMemory({
          agentId: agent.id,
          kind: 'plan',
          description: `Moved to ${getLocationName(block.locationId)} to ${block.activity.toLowerCase()}.`,
          simTimeMin: nextTimeMin,
          importance: 4,
          locationId: block.locationId,
        }),
        ...agent.memories,
      ].slice(0, 60)
    : agent.memories;

  return {
    ...agent,
    currentLocationId: block.locationId,
    currentAction: block.activity,
    memories: nextMemories,
    pendingImportance: changed ? agent.pendingImportance + 4 : agent.pendingImportance,
  };
}
