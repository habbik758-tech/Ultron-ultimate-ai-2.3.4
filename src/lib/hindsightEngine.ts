/**
 * Hindsight (hindsightai/hindsight) Agent Memory Engine for OpenUltron Mobile.
 * Pure TypeScript implementation of:
 * - Isolated Memory Banks with CARA disposition traits (skepticism, literalism, empathy)
 * - 4 epistemic knowledge networks: world, experience, observation, opinion (with confidence)
 * - Entity graph extraction & co-occurrence multi-hop traversal
 * - TEMPR 4-way parallel retrieval (Semantic + BM25 + Graph + Temporal)
 * - Reciprocal Rank Fusion (RRF, k = 60) with transparent per-channel ranks
 * - Token-budgeted recall & portable bank JSON export/import
 */

export type HindsightNetwork = 'world' | 'experience' | 'observation' | 'opinion';

export interface HindsightDisposition {
  skepticism: number; // 1 (trusting) .. 5 (demands strong evidence)
  literalism: number; // 1 (flexible/inferred) .. 5 (strictly literal)
  empathy: number; // 1 (detached) .. 5 (strongly weighs user sentiment)
}

export interface HindsightFact {
  id: string;
  network: HindsightNetwork;
  text: string;
  context?: string;
  entities: string[];
  tags: string[];
  confidence: number; // 0..1 (primarily meaningful for opinion / inferred facts)
  evidenceIds?: string[];
  occurredAt: number; // event timestamp ms
  createdAt: number; // ingestion timestamp ms
  embedding?: number[];
}

export interface HindsightReflectionLog {
  id: string;
  query: string;
  answer: string;
  citedIds: string[];
  opinionsUpdated: number;
  disposition: HindsightDisposition;
  modelUsed?: string;
  createdAt: number;
}

export interface HindsightBank {
  id: string;
  name: string;
  background: string;
  disposition: HindsightDisposition;
  facts: HindsightFact[];
  reflections: HindsightReflectionLog[];
  createdAt: number;
  updatedAt: number;
}

export interface HindsightWorkspaceState {
  activeBankId: string;
  banks: HindsightBank[];
}

export interface TemprChannelRanks {
  semanticRank?: number;
  bm25Rank?: number;
  graphRank?: number;
  temporalRank?: number;
  semanticScore: number;
  bm25Score: number;
  graphScore: number;
  temporalScore: number;
  rrfScore: number;
}

export interface TemprRecallHit {
  fact: HindsightFact;
  channels: TemprChannelRanks;
  approxTokens: number;
}

export interface EntityGraphEdge {
  source: string;
  target: string;
  weight: number;
}

export interface EntityGraphSummary {
  nodes: Array<{ id: string; count: number; networks: HindsightNetwork[] }>;
  edges: EntityGraphEdge[];
}

export const NETWORK_META: Record<
  HindsightNetwork,
  { label: string; short: string; description: string }
> = {
  world: {
    label: 'World facts',
    short: 'World',
    description: 'Objective external facts about people, systems, and context.',
  },
  experience: {
    label: 'Experiences',
    short: 'Experience',
    description: 'First-person actions, mistakes, corrections, and tool outcomes.',
  },
  observation: {
    label: 'Observations',
    short: 'Observation',
    description: 'Neutral entity and event summaries synthesized from raw facts.',
  },
  opinion: {
    label: 'Opinions & beliefs',
    short: 'Opinion',
    description: 'Hypotheses and beliefs paired with dynamic confidence scores.',
  },
};

export function normalizeEntity(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f_\-\s]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'been', 'will',
  'your', 'about', 'what', 'when', 'where', 'which', 'into', 'they', 'them',
  'were', 'does', 'didn', 'also', 'just', 'very', 'more', 'some', 'such',
  'hai', 'hain', 'tha', 'thi', 'aur', 'mein', 'kya', 'nahi', 'nahin', 'se',
  'ko', 'ka', 'ki', 'ke', 'par', 'pe', 'ek', 'ye', 'yeh', 'wo', 'woh', 'bhi',
]);

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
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

/** Light deterministic entity extractor used as fallback when retaining offline */
export function extractSimpleEntities(text: string): string[] {
  const candidates = new Set<string>();
  const caps = text.match(/\b[A-Z][a-zA-Z0-9_-]{2,24}\b/g) ?? [];
  for (const w of caps) {
    const norm = normalizeEntity(w);
    if (norm && !STOP_WORDS.has(norm) && !['the', 'this', 'that', 'when', 'user'].includes(norm)) {
      candidates.add(norm);
    }
  }
  return Array.from(candidates).slice(0, 6);
}

/** Builds an entity co-occurrence graph across a bank's facts */
export function buildEntityGraph(facts: HindsightFact[]): EntityGraphSummary {
  const nodeMap = new Map<string, { count: number; networks: Set<HindsightNetwork> }>();
  const edgeMap = new Map<string, number>();

  for (const fact of facts) {
    const uniq = Array.from(new Set(fact.entities.map(normalizeEntity).filter(Boolean)));
    for (const ent of uniq) {
      const existing = nodeMap.get(ent) ?? { count: 0, networks: new Set<HindsightNetwork>() };
      existing.count += 1;
      existing.networks.add(fact.network);
      nodeMap.set(ent, existing);
    }
    for (let i = 0; i < uniq.length; i++) {
      for (let j = i + 1; j < uniq.length; j++) {
        const [a, b] = uniq[i] < uniq[j] ? [uniq[i], uniq[j]] : [uniq[j], uniq[i]];
        const key = `${a}::${b}`;
        edgeMap.set(key, (edgeMap.get(key) ?? 0) + 1);
      }
    }
  }

  const nodes = Array.from(nodeMap.entries())
    .map(([id, info]) => ({ id, count: info.count, networks: Array.from(info.networks) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 18);

  const nodeSet = new Set(nodes.map((n) => n.id));
  const edges: EntityGraphEdge[] = Array.from(edgeMap.entries())
    .map(([key, weight]) => {
      const [source, target] = key.split('::');
      return { source, target, weight };
    })
    .filter((e) => nodeSet.has(e.source) && nodeSet.has(e.target))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 28);

  return { nodes, edges };
}

/** Detect simple temporal intent from query text */
export function parseTemporalWindow(
  query: string,
  nowMs = Date.now()
): { fromMs?: number; toMs?: number; label?: string } {
  const q = query.toLowerCase();
  const DAY = 86_400_000;
  if (/\b(today|aaj)\b/.test(q)) {
    return { fromMs: nowMs - DAY, toMs: nowMs + DAY, label: 'last 24h' };
  }
  if (/\b(yesterday|kal)\b/.test(q)) {
    return { fromMs: nowMs - 2 * DAY, toMs: nowMs, label: 'yesterday' };
  }
  if (/\b(this week|last week|pichle hafte|is hafte)\b/.test(q)) {
    return { fromMs: nowMs - 10 * DAY, toMs: nowMs + DAY, label: 'past week' };
  }
  if (/\b(this month|last month|pichle mahine)\b/.test(q)) {
    return { fromMs: nowMs - 40 * DAY, toMs: nowMs + DAY, label: 'past month' };
  }
  const yearMatch = q.match(/\b(202[0-9])\b/);
  if (yearMatch) {
    const yr = Number(yearMatch[1]);
    return {
      fromMs: Date.UTC(yr, 0, 1),
      toMs: Date.UTC(yr + 1, 0, 1),
      label: String(yr),
    };
  }
  return {};
}

/**
 * TEMPR 4-Way Parallel Retrieval + Reciprocal Rank Fusion (RRF, k = 60).
 * Channels:
 * 1. Semantic similarity (cosine on embeddings)
 * 2. BM25 keyword relevance
 * 3. Entity graph traversal (multi-hop via shared entities)
 * 4. Temporal proximity / time-window match
 */
export function recallTemprRrf(
  facts: HindsightFact[],
  query: string,
  options?: {
    topK?: number;
    maxTokens?: number;
    networks?: HindsightNetwork[];
    queryEmbedding?: number[] | null;
    nowMs?: number;
    rrfK?: number;
  }
): TemprRecallHit[] {
  const nowMs = options?.nowMs ?? Date.now();
  const rrfK = options?.rrfK ?? 60;
  const topK = options?.topK ?? 8;
  const maxTokens = options?.maxTokens ?? 1800;
  const allowedNets = options?.networks && options.networks.length > 0 ? new Set(options.networks) : null;

  const pool = allowedNets ? facts.filter((f) => allowedNets.has(f.network)) : facts;
  if (pool.length === 0) return [];

  const q = query.trim();
  if (!q) {
    return pool
      .slice()
      .sort((a, b) => b.occurredAt - a.occurredAt)
      .slice(0, topK)
      .map((fact) => ({
        fact,
        approxTokens: Math.max(8, Math.ceil(fact.text.length / 4)),
        channels: {
          semanticScore: 0,
          bm25Score: 0,
          graphScore: 0,
          temporalScore: 1,
          rrfScore: Number((1 / (rrfK + 1)).toFixed(4)),
        },
      }));
  }

  const qTokens = tokenizeText(q);
  const qSet = new Set(qTokens);
  const qEmb = options?.queryEmbedding;

  // --- Channel 1: Semantic (cosine similarity) ---
  const semanticScores = new Map<string, number>();
  if (qEmb && qEmb.length > 0) {
    for (const f of pool) {
      if (f.embedding && f.embedding.length === qEmb.length) {
        const sim = Math.max(0, cosineSimilarity(qEmb, f.embedding));
        if (sim > 0) semanticScores.set(f.id, sim);
      }
    }
  }

  // --- Channel 2: BM25 keyword ---
  const docs = pool.map((f) => {
    const tokens = tokenizeText(`${f.text} ${f.context ?? ''} ${f.entities.join(' ')} ${f.tags.join(' ')}`);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { fact: f, tokens, tf };
  });
  const avgLen = Math.max(1, docs.reduce((s, d) => s + d.tokens.length, 0) / docs.length);
  const df = new Map<string, number>();
  for (const term of qSet) {
    let count = 0;
    for (const d of docs) {
      if (d.tf.has(term) || d.tokens.some((tok) => tok.includes(term) || term.includes(tok))) {
        count += 1;
      }
    }
    df.set(term, count);
  }
  const k1 = 1.5;
  const b = 0.75;
  const bm25Scores = new Map<string, number>();
  for (const d of docs) {
    let score = 0;
    for (const term of qSet) {
      let freq = d.tf.get(term) ?? 0;
      if (freq === 0) {
        const fuzzy = d.tokens.filter((tok) => tok.includes(term) || term.includes(tok)).length;
        freq = fuzzy * 0.5;
      }
      if (freq === 0) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (docs.length - docFreq + 0.5) / (docFreq + 0.5));
      score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * d.tokens.length) / avgLen)));
    }
    if (score > 0) bm25Scores.set(d.fact.id, score);
  }

  // --- Channel 3: Graph Traversal (seed entities -> 1-hop & 2-hop neighbors) ---
  const seedEntities = new Set<string>();
  for (const f of pool) {
    const ents = f.entities.map(normalizeEntity).filter(Boolean);
    const matchedQueryEnt = ents.some((e) => q.toLowerCase().includes(e) || qTokens.some((t) => e.includes(t)));
    if (matchedQueryEnt || (bm25Scores.get(f.id) ?? 0) > 0 || (semanticScores.get(f.id) ?? 0) >= 0.45) {
      ents.forEach((e) => seedEntities.add(e));
    }
  }
  const neighborEntities = new Set<string>();
  const adjacency = new Map<string, Set<string>>();
  for (const f of pool) {
    const ents = f.entities.map(normalizeEntity).filter(Boolean);
    for (let i = 0; i < ents.length; i++) {
      for (let j = i + 1; j < ents.length; j++) {
        if (!adjacency.has(ents[i])) adjacency.set(ents[i], new Set());
        if (!adjacency.has(ents[j])) adjacency.set(ents[j], new Set());
        adjacency.get(ents[i])!.add(ents[j]);
        adjacency.get(ents[j])!.add(ents[i]);
      }
    }
  }
  for (const seed of seedEntities) {
    const hop1 = adjacency.get(seed);
    if (hop1) {
      for (const n of hop1) {
        if (!seedEntities.has(n)) neighborEntities.add(n);
      }
    }
  }
  const graphScores = new Map<string, number>();
  if (seedEntities.size > 0) {
    for (const f of pool) {
      const ents = f.entities.map(normalizeEntity).filter(Boolean);
      let g = 0;
      for (const e of ents) {
        if (seedEntities.has(e)) g += 1.0;
        else if (neighborEntities.has(e)) g += 0.55;
      }
      if (g > 0) graphScores.set(f.id, g);
    }
  }

  // --- Channel 4: Temporal ---
  const window = parseTemporalWindow(q, nowMs);
  const temporalScores = new Map<string, number>();
  for (const f of pool) {
    const ageDays = Math.max(0, (nowMs - f.occurredAt) / 86_400_000);
    let score = Math.pow(0.97, ageDays);
    if (window.fromMs !== undefined && window.toMs !== undefined) {
      if (f.occurredAt >= window.fromMs && f.occurredAt <= window.toMs) {
        score += 1.0;
      } else {
        score *= 0.2;
      }
    }
    if (score > 0.01) temporalScores.set(f.id, score);
  }

  // Build ranked lists per channel
  const toRankMap = (scores: Map<string, number>) => {
    const sorted = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
    const ranks = new Map<string, number>();
    sorted.forEach(([id], idx) => ranks.set(id, idx + 1));
    return ranks;
  };

  const semRanks = toRankMap(semanticScores);
  const bm25Ranks = toRankMap(bm25Scores);
  const graphRanks = toRankMap(graphScores);
  const tempRanks = toRankMap(temporalScores);

  const hits: TemprRecallHit[] = pool.map((fact) => {
    const sr = semRanks.get(fact.id);
    const br = bm25Ranks.get(fact.id);
    const gr = graphRanks.get(fact.id);
    const tr = tempRanks.get(fact.id);
    const rrf =
      (sr ? 1.15 / (rrfK + sr) : 0) +
      (br ? 1.1 / (rrfK + br) : 0) +
      (gr ? 0.9 / (rrfK + gr) : 0) +
      (tr ? (window.label ? 1.0 : 0.45) / (rrfK + tr) : 0);

    return {
      fact,
      approxTokens: Math.max(8, Math.ceil(fact.text.length / 4)),
      channels: {
        semanticRank: sr,
        bm25Rank: br,
        graphRank: gr,
        temporalRank: tr,
        semanticScore: Number((semanticScores.get(fact.id) ?? 0).toFixed(3)),
        bm25Score: Number((bm25Scores.get(fact.id) ?? 0).toFixed(3)),
        graphScore: Number((graphScores.get(fact.id) ?? 0).toFixed(3)),
        temporalScore: Number((temporalScores.get(fact.id) ?? 0).toFixed(3)),
        rrfScore: Number(rrf.toFixed(4)),
      },
    };
  });

  hits.sort((a, b) => b.channels.rrfScore - a.channels.rrfScore || b.fact.occurredAt - a.fact.occurredAt);

  // Enforce token budget
  const budgeted: TemprRecallHit[] = [];
  let usedTokens = 0;
  for (const h of hits) {
    if (budgeted.length >= topK) break;
    if (budgeted.length > 0 && usedTokens + h.approxTokens > maxTokens) continue;
    budgeted.push(h);
    usedTokens += h.approxTokens;
  }
  return budgeted;
}

export function describeDisposition(d: HindsightDisposition): string {
  const s =
    d.skepticism >= 4
      ? 'High skepticism: question assumptions, require strong evidence, and flag uncertainty.'
      : d.skepticism <= 2
      ? 'Low skepticism: take stated facts at face value unless contradicted.'
      : 'Balanced skepticism: cross-check contradictions calmly.';
  const l =
    d.literalism >= 4
      ? 'High literalism: stick strictly to what is explicitly recorded; avoid speculative leaps.'
      : d.literalism <= 2
      ? 'Low literalism: synthesize broader patterns and helpful inferences.'
      : 'Balanced literalism: stay grounded while connecting related memories.';
  const e =
    d.empathy >= 4
      ? 'High empathy: weigh user feelings, tone, and preferences heavily.'
      : d.empathy <= 2
      ? 'Low empathy: keep analysis objective, clinical, and direct.'
      : 'Balanced empathy: stay supportive and practical.';
  return `${s}\n${l}\n${e}`;
}

export function createNewHindsightBank(params: {
  name: string;
  background?: string;
  disposition?: Partial<HindsightDisposition>;
}): HindsightBank {
  const now = Date.now();
  return {
    id: `bank_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name: params.name.trim(),
    background:
      params.background?.trim() ||
      'Personal agent memory bank learning from facts, experiences, observations, and evolving opinions.',
    disposition: {
      skepticism: clampTrait(params.disposition?.skepticism ?? 3),
      literalism: clampTrait(params.disposition?.literalism ?? 3),
      empathy: clampTrait(params.disposition?.empathy ?? 3),
    },
    facts: [],
    reflections: [],
    createdAt: now,
    updatedAt: now,
  };
}

function clampTrait(v: number): number {
  if (!Number.isFinite(v)) return 3;
  return Math.max(1, Math.min(5, Math.round(v)));
}

export function exportHindsightBankJson(bank: HindsightBank): string {
  return JSON.stringify(
    {
      hindsight_bank_version: '1.0',
      exported_at: new Date().toISOString(),
      bank: {
        ...bank,
        facts: bank.facts.map(({ embedding: _e, ...rest }) => rest),
      },
    },
    null,
    2
  );
}

export function parseAndImportHindsightBank(
  rawJson: string
): { bank?: HindsightBank; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { error: 'Invalid JSON file for Hindsight memory bank.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { error: 'Bank file root must be an object.' };
  }
  const root = parsed as Record<string, unknown>;
  const data = (root.bank && typeof root.bank === 'object' ? root.bank : root) as Record<string, unknown>;
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 60) : '';
  if (!name) return { error: 'Missing required bank "name" field.' };

  const now = Date.now();
  const validNets = new Set<HindsightNetwork>(['world', 'experience', 'observation', 'opinion']);
  const rawFacts = Array.isArray(data.facts) ? data.facts : [];
  const facts: HindsightFact[] = rawFacts
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object' && f.text))
    .slice(0, 300)
    .map((f, idx): HindsightFact => ({
      id: typeof f.id === 'string' && f.id ? f.id : `hf_${now}_${idx}`,
      network: validNets.has(f.network as HindsightNetwork) ? (f.network as HindsightNetwork) : 'world',
      text: String(f.text).trim().slice(0, 600),
      context: typeof f.context === 'string' ? f.context.slice(0, 200) : undefined,
      entities: Array.isArray(f.entities)
        ? f.entities.map((e) => normalizeEntity(String(e))).filter(Boolean).slice(0, 8)
        : extractSimpleEntities(String(f.text)),
      tags: Array.isArray(f.tags)
        ? f.tags.map((t) => normalizeEntity(String(t))).filter(Boolean).slice(0, 6)
        : [],
      confidence: Math.max(0.1, Math.min(1, Number(f.confidence) || 0.8)),
      evidenceIds: Array.isArray(f.evidenceIds) ? f.evidenceIds.map(String).slice(0, 6) : undefined,
      occurredAt: Number(f.occurredAt) || now,
      createdAt: Number(f.createdAt) || now,
    }));

  const rawDisp = (data.disposition && typeof data.disposition === 'object'
    ? data.disposition
    : {}) as Record<string, unknown>;

  return {
    bank: {
      id: `bank_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      background: typeof data.background === 'string' ? data.background.slice(0, 400) : '',
      disposition: {
        skepticism: clampTrait(Number(rawDisp.skepticism ?? 3)),
        literalism: clampTrait(Number(rawDisp.literalism ?? 3)),
        empathy: clampTrait(Number(rawDisp.empathy ?? 3)),
      },
      facts,
      reflections: Array.isArray(data.reflections)
        ? (data.reflections as HindsightReflectionLog[]).slice(0, 30)
        : [],
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function createInitialHindsightWorkspace(): HindsightWorkspaceState {
  const now = Date.now();
  const day = 86_400_000;

  const ultronBank: HindsightBank = {
    id: 'bank_ultron_default',
    name: 'OpenUltron Bank',
    background:
      'Long-term agent memory learning from OpenUltron engineering choices, voice debugging lessons, and user preferences.',
    disposition: {
      skepticism: 3,
      literalism: 3,
      empathy: 4,
    },
    facts: [
      {
        id: 'hf_seed_1',
        network: 'world',
        text: 'Hindsight organizes memory into 4 networks: world facts, first-person experiences, neutral observations, and evolving opinions.',
        context: 'architecture',
        entities: ['hindsight', 'memory networks', 'opinions'],
        tags: ['architecture', 'hindsight'],
        confidence: 1,
        occurredAt: now - 3 * day,
        createdAt: now - 3 * day,
      },
      {
        id: 'hf_seed_2',
        network: 'world',
        text: 'TEMPR executes semantic vector, BM25 keyword, entity graph traversal, and temporal filtering in parallel, merging ranks with Reciprocal Rank Fusion (RRF).',
        context: 'retrieval',
        entities: ['tempr', 'bm25', 'rrf', 'entity graph'],
        tags: ['retrieval', 'rrf'],
        confidence: 1,
        occurredAt: now - 2 * day,
        createdAt: now - 2 * day,
      },
      {
        id: 'hf_seed_3',
        network: 'experience',
        text: 'I previously caused a robotic voice fallback when gemini-3.8-flash-lite-tts hit free-tier quota; I fixed it permanently by adding gemini-3.8-flash-tts failover and removing silent browser speech fallback.',
        context: 'voice bug fix',
        entities: ['ultron voice', 'tts', 'quota'],
        tags: ['mistake', 'lesson', 'voice'],
        confidence: 1,
        occurredAt: now - day,
        createdAt: now - day,
      },
      {
        id: 'hf_seed_4',
        network: 'experience',
        text: 'I reduced Letta multi-step latency from 69 seconds down to ~3 seconds by adding an 8-second attempt timeout and cooldown on primary model quota errors.',
        context: 'performance fix',
        entities: ['letta', 'latency', 'quota'],
        tags: ['lesson', 'performance'],
        confidence: 1,
        occurredAt: now - 3600_000 * 5,
        createdAt: now - 3600_000 * 5,
      },
      {
        id: 'hf_seed_5',
        network: 'observation',
        text: 'Quota exhaustion on free-tier primary models repeatedly caused both slow retries and unwanted fallbacks across voice and agent loops.',
        context: 'pattern synthesis',
        entities: ['quota', 'tts', 'letta'],
        tags: ['pattern'],
        confidence: 0.92,
        evidenceIds: ['hf_seed_3', 'hf_seed_4'],
        occurredAt: now - 3600_000 * 3,
        createdAt: now - 3600_000 * 3,
      },
      {
        id: 'hf_seed_6',
        network: 'opinion',
        text: 'Adding explicit per-model quota cooldowns and honest errors is much better for user trust than silently degrading to robotic browser speech.',
        context: 'engineering belief',
        entities: ['ultron voice', 'quota', 'user trust'],
        tags: ['opinion', 'voice'],
        confidence: 0.88,
        evidenceIds: ['hf_seed_3', 'hf_seed_5'],
        occurredAt: now - 3600_000 * 2,
        createdAt: now - 3600_000 * 2,
      },
    ],
    reflections: [],
    createdAt: now - 3 * day,
    updatedAt: now,
  };

  return {
    activeBankId: ultronBank.id,
    banks: [ultronBank],
  };
}
