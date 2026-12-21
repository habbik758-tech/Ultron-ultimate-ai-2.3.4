export type SynqIntent =
  | 'comparison'
  | 'quantitative'
  | 'troubleshooting'
  | 'recommendation'
  | 'exploratory'
  | 'factual';

export type SynqAgentName =
  | 'research_agent'
  | 'knowledge_agent'
  | 'github_agent'
  | 'graphrag_agent'
  | 'arxiv_agent'
  | 'websearch_agent'
  | 'math_agent';

export type SynqReasoningMode = 'direct' | 'tot_debate';

export const AGENT_EXPECTED_TOOL: Record<SynqAgentName, string> = {
  research_agent: 'vector_search',
  knowledge_agent: 'documentation_search',
  github_agent: 'github_search',
  graphrag_agent: 'graph_search',
  arxiv_agent: 'arxiv_search',
  websearch_agent: 'web_search',
  math_agent: 'calculator',
};

export const SYNQ_AGENT_META: Record<SynqAgentName, { label: string; desc: string }> = {
  research_agent: { label: 'Research', desc: 'Curated local AI & RAG corpus' },
  knowledge_agent: { label: 'Knowledge', desc: 'Uploaded docs & local notes' },
  github_agent: { label: 'GitHub', desc: 'Live GitHub repository search' },
  graphrag_agent: { label: 'GraphRAG', desc: 'Multi-hop local knowledge graph' },
  arxiv_agent: { label: 'arXiv', desc: 'Live academic paper search' },
  websearch_agent: { label: 'Web', desc: 'Grounded web search (when available)' },
  math_agent: { label: 'Math', desc: 'Safe deterministic calculator' },
};

export interface SynqEvidence {
  id: string;
  agent: SynqAgentName;
  tool: string;
  sourceTitle: string;
  sourceUrl?: string;
  claim: string;
  confidence: number;
  relevanceScore: number;
}

export interface SynqCluster {
  label: string;
  keywords: string[];
  evidence: SynqEvidence[];
  sources: string[];
  crossSourceAgreement: boolean;
  contradiction: boolean;
}

export interface SynqFusedKnowledge {
  topic: string;
  clusters: SynqCluster[];
  totalEvidence: number;
  uniqueSources: number;
  contradictionCount: number;
}

export interface SynqContextSelectionStats {
  totalAvailable: number;
  selectedCount: number;
  dedupedRemoved: number;
  rawChars: number;
  selectedChars: number;
  estimatedTokensSaved: number;
  maxCharsBudget: number;
}

export interface SynqSubTask {
  id: string;
  agent: string;
  purpose: string;
  dependsOn: string[];
}

export interface SynqIntentResult {
  intent: SynqIntent;
  keywords: string[];
  needsMath: boolean;
  needsDebate: boolean;
  isRecommendation: boolean;
  mathExpression?: string;
}

export interface SynqResearchPlan {
  query: string;
  intent: SynqIntentResult;
  selectedAgents: SynqAgentName[];
  skippedAgents: Array<{ agent: SynqAgentName; reason: string }>;
  reasoningMode: SynqReasoningMode;
  subTasks: SynqSubTask[];
  clarifyQuestions: string[];
}

export interface SynqToolCallRecord {
  id: string;
  agent: SynqAgentName;
  tool: string;
  argsRedacted: string;
  status: 'ok' | 'empty' | 'error' | 'skipped';
  latencyMs: number;
  resultCount: number;
  error?: string;
}

export interface SynqLlmCallRecord {
  stage: 'reasoning' | 'tot_branch' | 'debate' | 'verification' | 'web_search';
  model: string;
  inputTokensEst: number;
  outputTokensEst: number;
  latencyMs: number;
  realInference: boolean;
}

export interface SynqClaimCheck {
  claim: string;
  status: 'supported' | 'partial' | 'unsupported';
  overlapScore: number;
  supportingSourceIds: string[];
  note?: string;
}

export interface SynqReasoningOutput {
  mode: SynqReasoningMode;
  summary: string;
  recommendation: string;
  comparisonPoints: Array<{ subject: string; strengths: string; tradeoffs: string; bestFor: string }>;
  claims: string[];
  debateNotes?: { pro: string; con: string; synthesis: string };
  modelUsed: string;
  realInference: boolean;
}

export interface SynqVerificationResult {
  passed: boolean;
  retryCount: number;
  method: 'llm_entailment' | 'heuristic_overlap';
  checks: SynqClaimCheck[];
  unsupportedCount: number;
}

export interface SynqReflectionResult {
  confidence: number;
  signals: string[];
  gaps: string[];
}

export interface SynqEvalScores {
  faithfulness: number | null;
  hallucinationRate: number | null;
  citationAccuracy: number | null;
  retrievalQuality: number;
  planningEfficiency: number;
  toolUsageQuality: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  costUsd: number;
  latencyMs: number;
}

export interface SynqEvalBreakdown {
  faithfulnessNote: string;
  citationBreakdown: { supported: number; partial: number; unsupported: number };
  retrievalNote: string;
  planningNote: string;
  toolUsageNote: string;
}

export interface SynqSemanticMemory {
  id: string;
  runId: string;
  topic: string;
  takeaway: string;
  confidence: number;
  createdAt: number;
}

export interface SynqRunRecord {
  id: string;
  query: string;
  createdAt: number;
  status: 'completed' | 'failed';
  plan: SynqResearchPlan;
  fusedKnowledge: SynqFusedKnowledge;
  contextStats: SynqContextSelectionStats;
  reasoning: SynqReasoningOutput;
  verification: SynqVerificationResult;
  reflection: SynqReflectionResult;
  evalScores: SynqEvalScores;
  evalBreakdown: SynqEvalBreakdown;
  toolCalls: SynqToolCallRecord[];
  llmCalls: SynqLlmCallRecord[];
  nodeTimingsMs: Record<string, number>;
  markdownReport: string;
  error?: string;
}

export interface SynqWorkspaceState {
  runs: SynqRunRecord[];
  memories: SynqSemanticMemory[];
  activeRunId: string | null;
}

export interface SynqStats {
  totalRuns: number;
  completionRate: number;
  verificationPassRate: number;
  realInferenceRate: number;
  avgFaithfulness: number | null;
  avgLatencyMs: number;
  totalCostUsd: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'our', 'their', 'into',
  'about', 'just', 'very', 'more', 'also', 'when', 'what', 'which', 'will',
  'can', 'should', 'would', 'could', 'how', 'why', 'best', 'use', 'using',
  'used', 'between', 'versus', 'compare', 'comparison', 'difference', 'hai',
  'aur', 'mein', 'kya', 'kaun', 'sa', 'se', 'ke', 'ki', 'ka', 'karo', 'batao',
]);

export const POSITIVE_MARKERS = new Set([
  'fast', 'faster', 'scalable', 'reliable', 'strong', 'accurate', 'efficient',
  'hybrid', 'verified', 'proven', 'production', 'lightweight', 'flexible',
  'local', 'offline', 'simple', 'native', 'supports', 'improves', 'reduces',
  'better', 'recommended', 'optimal', 'secure', 'deterministic',
]);

export const NEGATIVE_MARKERS = new Set([
  'slow', 'slower', 'complex', 'expensive', 'limited', 'fails', 'fail', 'error',
  'overhead', 'stale', 'hallucination', 'risk', 'heavy', 'fragile', 'latency',
  'memory', 'costly', 'missing', 'without', 'tradeoff', 'bottleneck', 'weak',
  'harder', 'difficult', 'deprecated', 'blocked',
]);

export function extractSynqKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\-+\s]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return Array.from(new Set(words));
}

export function redactSecrets(input: string): string {
  return input
    .replace(/(Bearer\s+)[A-Za-z0-9._\-+/=]+/gi, '$1[REDACTED]')
    .replace(/\b(AIza[0-9A-Za-z\-_]{20,})\b/g, '[REDACTED_GEMINI_KEY]')
    .replace(/\b(sk-[A-Za-z0-9_\-]{16,})\b/g, '[REDACTED_API_KEY]')
    .replace(/\b(gh[pousr]_[A-Za-z0-9_]{20,})\b/g, '[REDACTED_GH_TOKEN]');
}

/** Safe recursive-descent math expression evaluator (no eval / Function). */
export function safeEvaluateMath(expr: string): { ok: boolean; value?: number; error?: string } {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '').trim();
  if (!cleaned || cleaned.length > 120) {
    return { ok: false, error: 'Expression empty or too long.' };
  }
  if (!/^[0-9+\-*/^().\s]+$/.test(cleaned)) {
    return { ok: false, error: 'Unsupported characters in expression.' };
  }

  let pos = 0;
  const skipWs = () => {
    while (pos < cleaned.length && cleaned[pos] === ' ') pos += 1;
  };

  const parsePrimary = (): number => {
    skipWs();
    if (cleaned[pos] === '(') {
      pos += 1;
      const val = parseExpr();
      skipWs();
      if (cleaned[pos] !== ')') throw new Error('Unmatched parenthesis.');
      pos += 1;
      return val;
    }
    if (cleaned[pos] === '+' || cleaned[pos] === '-') {
      const sign = cleaned[pos] === '-' ? -1 : 1;
      pos += 1;
      return sign * parsePrimary();
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) pos += 1;
    if (start === pos) throw new Error('Expected number.');
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number.');
    return num;
  };

  const parsePower = (): number => {
    let base = parsePrimary();
    skipWs();
    if (cleaned[pos] === '^') {
      pos += 1;
      const exp = parsePower();
      base = Math.pow(base, Math.min(100, Math.max(-100, exp)));
    }
    return base;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      const op = cleaned[pos];
      if (op !== '*' && op !== '/') break;
      pos += 1;
      const right = parsePower();
      if (op === '/') {
        if (right === 0) throw new Error('Division by zero.');
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const op = cleaned[pos];
      if (op !== '+' && op !== '-') break;
      pos += 1;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  try {
    const value = parseExpr();
    skipWs();
    if (pos !== cleaned.length || !Number.isFinite(value)) {
      return { ok: false, error: 'Malformed math expression.' };
    }
    return { ok: true, value: Number(value.toFixed(6)) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Calculation failed.' };
  }
}

export function extractMathExpression(query: string): string | undefined {
  const match = query.match(/(-?\d+(?:\.\d+)?\s*[+\-*/^]\s*\d+(?:\.\d+)?(?:\s*[+\-*/^]\s*\d+(?:\.\d+)?)*)/);
  return match ? match[1].trim() : undefined;
}

export function classifyIntent(query: string): SynqIntentResult {
  const lower = query.toLowerCase();
  const keywords = extractSynqKeywords(query);
  const mathExpr = extractMathExpression(query);
  const needsMath = Boolean(
    mathExpr ||
      /\b(calculate|compute|cost|budget|latency|throughput|estimate|ratio|percentage|percent|tokens per)\b/.test(lower)
  );
  const isComparison = /\b(vs\.?|versus|compare|comparison|better than|trade[- ]?offs?|difference between|or)\b/.test(lower);
  const isRecommendation = /\b(recommend|should i|which .* best|pick|choose|suggest|kya use|best option|architecture for)\b/.test(lower);
  const isTroubleshooting = /\b(fix|debug|error|timeout|429|500|502|504|crash|bug|fail|failing|slow|stall|root cause)\b/.test(lower);

  let intent: SynqIntent = 'exploratory';
  if (isComparison) intent = 'comparison';
  else if (isTroubleshooting) intent = 'troubleshooting';
  else if (isRecommendation) intent = 'recommendation';
  else if (mathExpr) intent = 'quantitative';
  else if (/^(what|who|when|where|define)\b/.test(lower) && keywords.length <= 5) intent = 'factual';

  const needsDebate = isComparison || isRecommendation || keywords.length >= 6;
  return {
    intent,
    keywords,
    needsMath,
    needsDebate,
    isRecommendation,
    mathExpression: mathExpr,
  };
}

export function buildResearchPlan(
  query: string,
  options?: {
    overrideAgents?: SynqAgentName[];
    reasoningMode?: SynqReasoningMode;
    hasDocs?: boolean;
  }
): SynqResearchPlan {
  const intent = classifyIntent(query);
  const allAgents: SynqAgentName[] = [
    'research_agent',
    'knowledge_agent',
    'github_agent',
    'graphrag_agent',
    'arxiv_agent',
    'websearch_agent',
    'math_agent',
  ];

  let selected: SynqAgentName[];
  const skipped: Array<{ agent: SynqAgentName; reason: string }> = [];

  if (options?.overrideAgents && options.overrideAgents.length > 0) {
    selected = allAgents.filter((a) => options.overrideAgents!.includes(a));
    for (const a of allAgents) {
      if (!selected.includes(a)) skipped.push({ agent: a, reason: 'Excluded in plan mode' });
    }
  } else {
    selected = ['research_agent', 'github_agent', 'graphrag_agent', 'arxiv_agent', 'websearch_agent'];
    if (options?.hasDocs !== false) {
      selected.splice(1, 0, 'knowledge_agent');
    } else {
      skipped.push({ agent: 'knowledge_agent', reason: 'No uploaded documents in Sources' });
    }
    if (intent.needsMath) {
      selected.push('math_agent');
    } else {
      skipped.push({ agent: 'math_agent', reason: 'Non-quantitative query' });
    }
  }

  const reasoningMode: SynqReasoningMode =
    options?.reasoningMode ?? (intent.needsDebate ? 'tot_debate' : 'direct');

  const subTasks: SynqSubTask[] = selected.map((agent, idx) => ({
    id: `st_${idx + 1}`,
    agent,
    purpose: SYNQ_AGENT_META[agent].desc,
    dependsOn: [],
  }));
  const researchIds = subTasks.map((s) => s.id);
  subTasks.push(
    { id: 'st_fuse', agent: 'fusion_engine', purpose: 'Relevance filter & content-derived clustering', dependsOn: researchIds },
    { id: 'st_reason', agent: 'reasoning_engine', purpose: reasoningMode === 'tot_debate' ? 'Tree-of-Thoughts + Debate synthesis' : 'Direct evidence-grounded reasoning', dependsOn: ['st_fuse'] },
    { id: 'st_verify', agent: 'verification_agent', purpose: 'Claim-to-evidence verification & retry check', dependsOn: ['st_reason'] },
    { id: 'st_reflect', agent: 'reflection_agent', purpose: 'Confidence scoring & gap detection', dependsOn: ['st_verify'] }
  );

  const clarifyQuestions: string[] = [];
  if (intent.isRecommendation || intent.intent === 'comparison') {
    clarifyQuestions.push('Is latency, cost, or local offline privacy your top constraint?');
    clarifyQuestions.push('Target scale: single-user mobile PWA or multi-tenant server?');
  } else if (intent.intent === 'exploratory') {
    clarifyQuestions.push('Should we prioritize recent arXiv papers or production GitHub implementations?');
  }

  return {
    query: query.trim(),
    intent,
    selectedAgents: selected,
    skippedAgents: skipped,
    reasoningMode,
    subTasks,
    clarifyQuestions,
  };
}

export const SYNQ_SEED_CORPUS: Array<{ id: string; title: string; text: string; tags: string[] }> = [
  {
    id: 'corp_1',
    title: 'Hybrid RAG Retrieval (BM25 + Dense)',
    text: 'Combining BM25 sparse lexical search with dense vector embeddings via Reciprocal Rank Fusion (RRF, k=60) reliably improves recall on exact identifiers and paraphrased concepts, though it adds index complexity and latency overhead.',
    tags: ['rag', 'hybrid', 'bm25', 'vector', 'rrf'],
  },
  {
    id: 'corp_2',
    title: 'GraphRAG Multi-Hop Reasoning',
    text: 'GraphRAG links entities and relations across documents enabling multi-hop traversal and cross-source attribution. Stronger on relational questions than flat vectors, but entity extraction is expensive and fragile without strict schemas.',
    tags: ['graphrag', 'graph', 'neo4j', 'networkx', 'multihop'],
  },
  {
    id: 'corp_3',
    title: 'Agentic Memory Tiers (MemGPT / Letta)',
    text: 'Tiered memory separates small always-in-context core blocks from searchable recall and archival stores. Deterministic paging reduces context bloat and cost while preserving cross-session continuity.',
    tags: ['memory', 'letta', 'memgpt', 'agent', 'context'],
  },
  {
    id: 'corp_4',
    title: 'TEMPR & Epistemic Memory Banks (Hindsight)',
    text: 'Separating world facts, agent experiences, observations, and confidence-tracked opinions across isolated banks improves epistemic calibration. Four-way TEMPR fusion balances semantic, lexical, graph, and temporal signals.',
    tags: ['hindsight', 'tempr', 'memory', 'temporal', 'epistemic'],
  },
  {
    id: 'corp_5',
    title: 'Biomimetic Continuity & Forget Suppression (Mnemos)',
    text: 'Local-first scoped memory with expected-version correction and tombstone forget suppression prevents stale facts from resurrecting during replays or imports. Optional surprisal gating and affective routing reduce clutter.',
    tags: ['mnemos', 'local', 'sqlite', 'tombstone', 'surprisal'],
  },
  {
    id: 'corp_6',
    title: 'Deterministic Context Selection',
    text: 'Budget-capped, deduplicated evidence subsets cut input token cost significantly in Tree-of-Thoughts and Debate branches without mutating the full evidence pool used for verification, reflection, and evaluation.',
    tags: ['context', 'tokens', 'latency', 'tot', 'cost', 'synq'],
  },
  {
    id: 'corp_7',
    title: 'LLM Fallback & Rate-Limit Resilience',
    text: 'Pairing an aggressive attempt timeout (8s) with retry-after cooldown maps and a secondary Flash-Lite fallback model prevents 60s+ stalls during HTTP 429 rate-limit bursts.',
    tags: ['429', 'timeout', 'latency', 'fallback', 'tts', 'reliability'],
  },
  {
    id: 'corp_8',
    title: 'Claim-to-Evidence Verification Loops',
    text: 'Grounding every reasoning claim against the full retrieved evidence pool reduces hallucination rate. Honest verification labels heuristic overlap separately from real LLM entailment checks.',
    tags: ['verification', 'faithfulness', 'hallucination', 'citation', 'evaluation'],
  },
];

export const SYNQ_KNOWLEDGE_GRAPH: Array<{ from: string; rel: string; to: string; weight: number; note: string }> = [
  { from: 'rag', rel: 'combines', to: 'bm25', weight: 0.9, note: 'BM25 anchors exact keywords inside hybrid RAG.' },
  { from: 'rag', rel: 'combines', to: 'vector', weight: 0.9, note: 'Dense vectors capture paraphrased semantics.' },
  { from: 'rag', rel: 'fuses_via', to: 'rrf', weight: 0.88, note: 'Reciprocal Rank Fusion (k=60) merges ranked channels cleanly.' },
  { from: 'rag', rel: 'extended_by', to: 'graphrag', weight: 0.85, note: 'GraphRAG adds multi-hop entity traversal over flat chunks.' },
  { from: 'graphrag', rel: 'trades_off', to: 'latency', weight: 0.72, note: 'Extraction and multi-hop queries increase indexing overhead.' },
  { from: 'memory', rel: 'implemented_by', to: 'letta', weight: 0.88, note: 'Letta uses core/recall/archival OS paging.' },
  { from: 'memory', rel: 'implemented_by', to: 'hindsight', weight: 0.88, note: 'Hindsight separates 4 epistemic networks with TEMPR.' },
  { from: 'memory', rel: 'implemented_by', to: 'mnemos', weight: 0.88, note: 'Mnemos adds scoped tombstones and opt-in biomimetic toggles.' },
  { from: 'agents', rel: 'uses', to: 'memory', weight: 0.9, note: 'Persistent memory enables cross-session continuity.' },
  { from: 'agents', rel: 'evaluated_by', to: 'verification', weight: 0.92, note: 'Claim-level verification keeps multi-agent reports grounded.' },
  { from: 'verification', rel: 'tracks', to: 'faithfulness', weight: 0.9, note: 'Faithfulness measures fraction of claims backed by evidence.' },
  { from: 'context', rel: 'reduces', to: 'cost', weight: 0.86, note: 'Deterministic subset selection shrinks branch token budgets.' },
  { from: 'fallback', rel: 'mitigates', to: '429', weight: 0.95, note: 'Cooldown routing + fast fallback prevents 429 retry stalls.' },
];

export function scoreEvidenceOverlap(queryKeywords: string[], text: string): number {
  if (queryKeywords.length === 0) return 0.5;
  const evSet = new Set(extractSynqKeywords(text));
  let matched = 0;
  for (const kw of queryKeywords) {
    if (evSet.has(kw)) matched += 1;
  }
  return Number((matched / queryKeywords.length).toFixed(3));
}

function hasMarkerSet(text: string, markers: Set<string>): boolean {
  const words = extractSynqKeywords(text);
  return words.some((w) => markers.has(w));
}

/** Content-derived clustering & fusion (no hardcoded taxonomy). */
export function fuseEvidence(query: string, rawEvidence: SynqEvidence[]): SynqFusedKnowledge {
  const queryKws = new Set(extractSynqKeywords(query));
  const seenClaims = new Set<string>();
  const deduped: SynqEvidence[] = [];
  for (const item of rawEvidence) {
    const key = item.claim.trim().toLowerCase().slice(0, 140);
    if (!key || seenClaims.has(key)) continue;
    seenClaims.add(key);
    deduped.push(item);
  }

  // Group by most distinctive non-query keyword shared or top keyword of claim
  const freq = new Map<string, number>();
  for (const ev of deduped) {
    for (const kw of extractSynqKeywords(ev.claim)) {
      if (queryKws.has(kw)) continue;
      freq.set(kw, (freq.get(kw) ?? 0) + 1);
    }
  }

  const bucketMap = new Map<string, SynqEvidence[]>();
  for (const ev of deduped) {
    const kws = extractSynqKeywords(ev.claim).filter((k) => !queryKws.has(k));
    kws.sort((a, b) => (freq.get(b) ?? 0) - (freq.get(a) ?? 0));
    const anchor = kws[0] || ev.agent.replace('_agent', '');
    const list = bucketMap.get(anchor) ?? [];
    list.push(ev);
    bucketMap.set(anchor, list);
  }

  // Cap clusters to at most 6 by merging tiny singletons into strongest neighbor or keeping top groups
  const rawClusters = Array.from(bucketMap.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6);

  const clusters: SynqCluster[] = rawClusters.map(([anchor, items]) => {
    const kwCounts = new Map<string, number>();
    for (const ev of items) {
      for (const kw of extractSynqKeywords(ev.claim)) {
        kwCounts.set(kw, (kwCounts.get(kw) ?? 0) + 1);
      }
    }
    const topKws = Array.from(kwCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k]) => k.charAt(0).toUpperCase() + k.slice(1));
    const label = topKws.length > 0 ? topKws.join(' / ') : anchor.charAt(0).toUpperCase() + anchor.slice(1);
    const sources = Array.from(new Set(items.map((i) => i.agent)));
    const hasPos = items.some((i) => hasMarkerSet(i.claim, POSITIVE_MARKERS));
    const hasNeg = items.some((i) => hasMarkerSet(i.claim, NEGATIVE_MARKERS));
    return {
      label,
      keywords: Array.from(kwCounts.keys()).slice(0, 8),
      evidence: items.sort((a, b) => b.relevanceScore * 0.6 + b.confidence * 0.4 - (a.relevanceScore * 0.6 + a.confidence * 0.4)),
      sources,
      crossSourceAgreement: sources.length >= 2,
      contradiction: hasPos && hasNeg && items.length >= 2,
    };
  });

  const allSources = new Set(deduped.map((e) => e.agent));
  return {
    topic: query,
    clusters,
    totalEvidence: deduped.length,
    uniqueSources: allSources.size,
    contradictionCount: clusters.filter((c) => c.contradiction).length,
  };
}

/**
 * Deterministic evidence selector matching SYNQ context_selection.py.
 * Picks a relevant, deduplicated, budget-capped subset for reasoning prompts
 * WITHOUT mutating `fusedKnowledge`.
 */
export function selectContextEvidence(
  fused: SynqFusedKnowledge,
  options?: { maxItems?: number; maxChars?: number; focusClusterLabel?: string }
): { selected: Array<{ clusterLabel: string; evidence: SynqEvidence }>; stats: SynqContextSelectionStats } {
  const maxItems = options?.maxItems ?? 6;
  const maxChars = options?.maxChars ?? 2800;
  const queryKws = new Set(extractSynqKeywords(fused.topic));
  const focusCluster = options?.focusClusterLabel
    ? fused.clusters.find((c) => c.label === options.focusClusterLabel)
    : fused.clusters[0];
  const focusKws = new Set(focusCluster?.keywords ?? []);

  const seen = new Set<string>();
  const flat: Array<{ clusterLabel: string; evidence: SynqEvidence }> = [];
  let dedupedRemoved = 0;
  let rawChars = 0;

  for (const c of fused.clusters) {
    for (const ev of c.evidence) {
      rawChars += ev.claim.length + ev.sourceTitle.length + 24;
      const key = ev.claim.trim().toLowerCase();
      if (seen.has(key)) {
        dedupedRemoved += 1;
        continue;
      }
      seen.add(key);
      flat.push({ clusterLabel: c.label, evidence: ev });
    }
  }

  const scored = flat
    .map((entry) => {
      const evKws = new Set(extractSynqKeywords(entry.evidence.claim));
      let qHit = 0;
      evKws.forEach((k) => { if (queryKws.has(k)) qHit += 1; });
      let fHit = 0;
      evKws.forEach((k) => { if (focusKws.has(k)) fHit += 1; });
      const qOverlap = qHit / Math.max(1, queryKws.size);
      const fOverlap = focusKws.size > 0 ? fHit / focusKws.size : 0;
      const stanceBonus =
        hasMarkerSet(entry.evidence.claim, POSITIVE_MARKERS) ||
        hasMarkerSet(entry.evidence.claim, NEGATIVE_MARKERS)
          ? 1
          : 0;
      const isFocus = focusCluster && entry.clusterLabel === focusCluster.label ? 1 : 0;
      const score =
        0.4 * qOverlap +
        0.25 * fOverlap +
        0.15 * isFocus +
        0.1 * entry.evidence.confidence +
        0.1 * stanceBonus;
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score);

  const selected: Array<{ clusterLabel: string; evidence: SynqEvidence }> = [];
  let selectedChars = 0;
  for (const item of scored) {
    if (selected.length >= maxItems) break;
    const est = item.entry.evidence.claim.length + item.entry.evidence.sourceTitle.length + 24;
    if (selected.length > 0 && selectedChars + est > maxChars) continue;
    selected.push(item.entry);
    selectedChars += est;
  }

  const estimatedTokensSaved = Math.max(0, Math.round((rawChars - selectedChars) / 4));
  return {
    selected,
    stats: {
      totalAvailable: flat.length,
      selectedCount: selected.length,
      dedupedRemoved,
      rawChars,
      selectedChars,
      estimatedTokensSaved,
      maxCharsBudget: maxChars,
    },
  };
}

export function verifyClaimsHeuristic(
  claims: string[],
  fused: SynqFusedKnowledge
): SynqVerificationResult {
  const pool = fused.clusters.flatMap((c) => c.evidence);
  const checks: SynqClaimCheck[] = claims.map((claim) => {
    const claimKws = extractSynqKeywords(claim);
    if (claimKws.length === 0 || pool.length === 0) {
      return { claim, status: 'unsupported', overlapScore: 0, supportingSourceIds: [], note: 'No matching evidence tokens' };
    }
    let bestScore = 0;
    const supporting: string[] = [];
    for (const ev of pool) {
      const evSet = new Set(extractSynqKeywords(`${ev.sourceTitle} ${ev.claim}`));
      let overlap = 0;
      for (const kw of claimKws) if (evSet.has(kw)) overlap += 1;
      const ratio = overlap / claimKws.length;
      if (ratio >= 0.2) supporting.push(ev.id);
      if (ratio > bestScore) bestScore = ratio;
    }
    const status: SynqClaimCheck['status'] =
      bestScore >= 0.5 ? 'supported' : bestScore >= 0.2 ? 'partial' : 'unsupported';
    return {
      claim,
      status,
      overlapScore: Number(bestScore.toFixed(2)),
      supportingSourceIds: supporting.slice(0, 4),
    };
  });

  const unsupportedCount = checks.filter((c) => c.status === 'unsupported').length;
  return {
    passed: checks.length > 0 ? unsupportedCount === 0 : pool.length > 0,
    retryCount: 0,
    method: 'heuristic_overlap',
    checks,
    unsupportedCount,
  };
}

export function buildReflection(
  fused: SynqFusedKnowledge,
  verification: SynqVerificationResult,
  toolCalls: SynqToolCallRecord[]
): SynqReflectionResult {
  const agreementClusters = fused.clusters.filter((c) => c.crossSourceAgreement).length;
  const signals: string[] = [];
  const gaps: string[] = [];

  let confidence = 0.35;
  if (fused.totalEvidence >= 6) {
    confidence += 0.2;
    signals.push(`Strong evidence volume (${fused.totalEvidence} items)`);
  } else if (fused.totalEvidence >= 3) {
    confidence += 0.1;
    signals.push(`Moderate evidence volume (${fused.totalEvidence} items)`);
  } else {
    gaps.push('Low evidence volume (<3 retrieved items)');
  }

  if (agreementClusters > 0) {
    confidence += Math.min(0.2, agreementClusters * 0.1);
    signals.push(`Cross-source agreement in ${agreementClusters} cluster(s)`);
  } else {
    gaps.push('No cross-source cluster agreement detected yet');
  }

  if (verification.passed) {
    confidence += 0.15;
    signals.push(`Verification passed (${verification.method})`);
  } else {
    confidence -= 0.1;
    gaps.push(`${verification.unsupportedCount} claim(s) lacked strong evidence overlap`);
  }

  if (fused.contradictionCount > 0) {
    signals.push(`Flagged ${fused.contradictionCount} cluster(s) with trade-off/contradiction markers`);
  }

  const failedTools = toolCalls.filter((t) => t.status === 'error');
  if (failedTools.length > 0) {
    gaps.push(`${failedTools.length} tool call(s) failed (${failedTools.map((t) => t.tool).join(', ')})`);
  }

  return {
    confidence: Number(Math.max(0.15, Math.min(0.95, confidence)).toFixed(2)),
    signals,
    gaps,
  };
}

export function evaluateSynqRun(params: {
  plan: SynqResearchPlan;
  fused: SynqFusedKnowledge;
  verification: SynqVerificationResult;
  toolCalls: SynqToolCallRecord[];
  llmCalls: SynqLlmCallRecord[];
  latencyMs: number;
}): { scores: SynqEvalScores; breakdown: SynqEvalBreakdown } {
  const { plan, fused, verification, toolCalls, llmCalls, latencyMs } = params;
  const checks = verification.checks;

  const supported = checks.filter((c) => c.status === 'supported').length;
  const partial = checks.filter((c) => c.status === 'partial').length;
  const unsupported = checks.filter((c) => c.status === 'unsupported').length;

  const faithfulness =
    checks.length > 0
      ? Number(((supported + 0.5 * partial) / checks.length).toFixed(2))
      : null;
  const hallucinationRate = faithfulness !== null ? Number((1 - faithfulness).toFixed(2)) : null;
  const citationAccuracy =
    checks.length > 0
      ? Number((checks.filter((c) => c.supportingSourceIds.length > 0).length / checks.length).toFixed(2))
      : null;

  // Explicitly-labeled heuristic retrieval quality (no ground-truth relevance labels)
  const volumeScore = Math.min(1, fused.totalEvidence / 8);
  const diversityScore = Math.min(1, fused.uniqueSources / Math.max(1, Math.min(4, plan.selectedAgents.length)));
  const agreementScore = fused.clusters.length > 0
    ? fused.clusters.filter((c) => c.crossSourceAgreement).length / fused.clusters.length
    : 0;
  const retrievalQuality = Number((0.45 * volumeScore + 0.35 * diversityScore + 0.2 * agreementScore).toFixed(2));

  // Planning efficiency: fraction of selected agents that ran their expected tool and didn't error
  const okTools = toolCalls.filter((t) => t.status === 'ok' || t.status === 'empty');
  const planningEfficiency =
    plan.selectedAgents.length > 0
      ? Number((okTools.length / plan.selectedAgents.length).toFixed(2))
      : 1;

  // Tool usage quality: documented tool match & success rate
  const matchedToolCalls = toolCalls.filter((t) => AGENT_EXPECTED_TOOL[t.agent] === t.tool);
  const toolSuccess = toolCalls.filter((t) => t.status === 'ok').length;
  const toolUsageQuality =
    toolCalls.length > 0
      ? Number((0.5 * (matchedToolCalls.length / toolCalls.length) + 0.5 * (toolSuccess / toolCalls.length)).toFixed(2))
      : 0;

  const totalInputTokens = llmCalls.reduce((s, c) => s + c.inputTokensEst, 0);
  const totalOutputTokens = llmCalls.reduce((s, c) => s + c.outputTokensEst, 0);
  // Conservative Flash/Lite blended estimate ($0.10 / $0.40 per 1M tokens)
  const costUsd = Number(((totalInputTokens * 0.1 + totalOutputTokens * 0.4) / 1_000_000).toFixed(5));

  return {
    scores: {
      faithfulness,
      hallucinationRate,
      citationAccuracy,
      retrievalQuality,
      planningEfficiency,
      toolUsageQuality,
      totalInputTokens,
      totalOutputTokens,
      costUsd,
      latencyMs,
    },
    breakdown: {
      faithfulnessNote:
        faithfulness !== null
          ? `${supported} supported, ${partial} partial, ${unsupported} unsupported claims (${verification.method})`
          : 'No claims to verify',
      citationBreakdown: { supported, partial, unsupported },
      retrievalNote: `Heuristic: ${fused.totalEvidence} items, ${fused.uniqueSources} unique sources`,
      planningNote: `${okTools.length}/${plan.selectedAgents.length} selected agents completed cleanly`,
      toolUsageNote: `${toolSuccess}/${toolCalls.length} tool calls returned evidence (${matchedToolCalls.length} matched expected registry tool)`,
    },
  };
}

export function renderSynqMarkdownReport(run: Omit<SynqRunRecord, 'markdownReport'>): string {
  const lines: string[] = [
    `# SYNQ Research Report: ${run.query}`,
    ``,
    `- **Intent:** ${run.plan.intent.intent} · **Reasoning mode:** ${run.plan.reasoningMode}`,
    `- **Model:** ${run.reasoning.modelUsed} (${run.reasoning.realInference ? 'real inference' : 'deterministic fallback'})`,
    `- **Confidence:** ${(run.reflection.confidence * 100).toFixed(0)}% · **Verification:** ${run.verification.passed ? 'PASSED' : 'NEEDS REVIEW'} (${run.verification.method})`,
    ``,
    `## Executive Summary`,
    run.reasoning.summary,
    ``,
    `## Recommendation`,
    run.reasoning.recommendation,
  ];

  if (run.reasoning.comparisonPoints.length > 0) {
    lines.push(
      ``,
      `## Comparison`,
      `| Subject | Strengths | Tradeoffs | Best For |`,
      `| --- | --- | --- | --- |`,
      ...run.reasoning.comparisonPoints.map(
        (p) => `| ${p.subject} | ${p.strengths} | ${p.tradeoffs} | ${p.bestFor} |`
      )
    );
  }

  lines.push(``, `## Evidence Clusters (${run.fusedKnowledge.totalEvidence} items across ${run.fusedKnowledge.uniqueSources} sources)`);
  for (const c of run.fusedKnowledge.clusters) {
    lines.push(
      `### ${c.label}${c.crossSourceAgreement ? ' (cross-source agreement)' : ''}${c.contradiction ? ' [tradeoff]' : ''}`,
      ...c.evidence.map((e) => `- [${e.agent}] **${e.sourceTitle}**: ${e.claim}${e.sourceUrl ? ` (${e.sourceUrl})` : ''}`),
      ``
    );
  }

  lines.push(
    `## Reflection & Evaluation`,
    `- **Faithfulness:** ${run.evalScores.faithfulness ?? 'n/a'} · **Hallucination:** ${run.evalScores.hallucinationRate ?? 'n/a'} · **Citation Acc:** ${run.evalScores.citationAccuracy ?? 'n/a'}`,
    `- **Retrieval (heuristic):** ${run.evalScores.retrievalQuality} · **Planning:** ${run.evalScores.planningEfficiency} · **Tool Usage:** ${run.evalScores.toolUsageQuality}`,
    `- **Latency:** ${run.evalScores.latencyMs}ms · **Context Saved:** ~${run.contextStats.estimatedTokensSaved} tokens`,
    ...run.reflection.gaps.map((g) => `- Gap: ${g}`)
  );

  return lines.join('\n');
}

export function computeSynqStats(runs: SynqRunRecord[]): SynqStats {
  if (runs.length === 0) {
    return {
      totalRuns: 0,
      completionRate: 0,
      verificationPassRate: 0,
      realInferenceRate: 0,
      avgFaithfulness: null,
      avgLatencyMs: 0,
      totalCostUsd: 0,
    };
  }
  const completed = runs.filter((r) => r.status === 'completed');
  const passed = runs.filter((r) => r.verification.passed);
  const real = runs.filter((r) => r.reasoning.realInference);
  const faithVals = runs.map((r) => r.evalScores.faithfulness).filter((v): v is number => v !== null);
  return {
    totalRuns: runs.length,
    completionRate: Number((completed.length / runs.length).toFixed(2)),
    verificationPassRate: Number((passed.length / runs.length).toFixed(2)),
    realInferenceRate: Number((real.length / runs.length).toFixed(2)),
    avgFaithfulness: faithVals.length > 0 ? Number((faithVals.reduce((a, b) => a + b, 0) / faithVals.length).toFixed(2)) : null,
    avgLatencyMs: Math.round(runs.reduce((a, r) => a + r.evalScores.latencyMs, 0) / runs.length),
    totalCostUsd: Number(runs.reduce((a, r) => a + r.evalScores.costUsd, 0).toFixed(5)),
  };
}

/** Deleting a run cascades and removes any semantic memories created by it (SYNQ #14). */
export function deleteSynqRunCascade(workspace: SynqWorkspaceState, runId: string): SynqWorkspaceState {
  const runs = workspace.runs.filter((r) => r.id !== runId);
  const memories = workspace.memories.filter((m) => m.runId !== runId);
  return {
    runs,
    memories,
    activeRunId: workspace.activeRunId === runId ? (runs[0]?.id ?? null) : workspace.activeRunId,
  };
}

export function createInitialSynqWorkspace(): SynqWorkspaceState {
  return {
    runs: [],
    memories: [],
    activeRunId: null,
  };
}
