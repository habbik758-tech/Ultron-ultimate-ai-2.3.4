import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildResearchPlan,
  classifyIntent,
  deleteSynqRunCascade,
  evaluateSynqRun,
  fuseEvidence,
  redactSecrets,
  safeEvaluateMath,
  selectContextEvidence,
  verifyClaimsHeuristic,
  type SynqEvidence,
  type SynqRunRecord,
} from './synqEngine.ts';

test('adaptive planner skips math_agent on non-quantitative comparison and enables tot_debate', () => {
  const plan = buildResearchPlan('Compare GraphRAG vs hybrid BM25 vector RAG for a mobile app');
  assert.equal(plan.intent.intent, 'comparison');
  assert.equal(plan.reasoningMode, 'tot_debate');
  assert.ok(!plan.selectedAgents.includes('math_agent'));
  assert.ok(plan.skippedAgents.some((s) => s.agent === 'math_agent'));

  const quant = classifyIntent('Calculate 12000 * 0.0004 + 2.5 latency budget');
  assert.equal(quant.needsMath, true);
  assert.equal(safeEvaluateMath('12000 * 0.0004 + 2.5').value, 7.3);
  assert.equal(safeEvaluateMath('alert(1)').ok, false);
});

test('knowledge fusion clusters content and context selection respects budget without mutating pool', () => {
  const evidence: SynqEvidence[] = [
    {
      id: 'e1',
      agent: 'research_agent',
      tool: 'vector_search',
      sourceTitle: 'Hybrid RAG',
      claim: 'Hybrid BM25 and vector retrieval with RRF is fast and accurate for exact identifiers.',
      confidence: 0.9,
      relevanceScore: 0.85,
    },
    {
      id: 'e2',
      agent: 'arxiv_agent',
      tool: 'arxiv_search',
      sourceTitle: 'RRF Paper',
      claim: 'Dense vector indexing increases memory overhead and latency under large corpora.',
      confidence: 0.82,
      relevanceScore: 0.78,
    },
    {
      id: 'e3',
      agent: 'github_agent',
      tool: 'github_search',
      sourceTitle: 'repo/hybrid',
      claim: 'Hybrid BM25 and vector retrieval with RRF is fast and accurate for exact identifiers.',
      confidence: 0.8,
      relevanceScore: 0.75,
    },
  ];

  const fused = fuseEvidence('hybrid vector retrieval', evidence);
  assert.equal(fused.totalEvidence, 2); // duplicate claim deduped
  const before = fused.totalEvidence;

  const { selected, stats } = selectContextEvidence(fused, { maxItems: 1, maxChars: 200 });
  assert.equal(selected.length, 1);
  assert.equal(stats.totalAvailable, 2);
  assert.equal(fused.totalEvidence, before); // full pool untouched!
});

test('verification, 8 real evaluation metrics, secret redaction, and cascade delete work cleanly', () => {
  assert.equal(redactSecrets('Authorization: Bearer secret123456'), 'Authorization: Bearer [REDACTED]');
  const plan = buildResearchPlan('Compare hybrid RAG vs GraphRAG');
  const fused = fuseEvidence(plan.query, [
    {
      id: 'ev1',
      agent: 'research_agent',
      tool: 'vector_search',
      sourceTitle: 'RAG Guide',
      claim: 'Hybrid BM25 vector retrieval improves recall while GraphRAG adds multi-hop traversal overhead.',
      confidence: 0.9,
      relevanceScore: 0.9,
    },
  ]);

  const ver = verifyClaimsHeuristic(
    ['Hybrid BM25 vector retrieval improves recall', 'Completely unrelated mars colony rocket launch'],
    fused
  );
  assert.equal(ver.checks[0].status, 'supported');
  assert.equal(ver.checks[1].status, 'unsupported');
  assert.equal(ver.passed, false);

  const evalRes = evaluateSynqRun({
    plan,
    fused,
    verification: ver,
    toolCalls: [
      { id: 't1', agent: 'research_agent', tool: 'vector_search', argsRedacted: 'q=rag', status: 'ok', latencyMs: 12, resultCount: 1 },
    ],
    llmCalls: [
      { stage: 'reasoning', model: 'gemini-3.5-flash-lite', inputTokensEst: 400, outputTokensEst: 200, latencyMs: 900, realInference: true },
    ],
    latencyMs: 950,
  });
  assert.equal(evalRes.scores.faithfulness, 0.5);
  assert.equal(evalRes.scores.hallucinationRate, 0.5);
  assert.equal(evalRes.scores.toolUsageQuality, 1);

  const fakeRun = { id: 'run_1' } as SynqRunRecord;
  const ws = deleteSynqRunCascade(
    {
      runs: [fakeRun],
      memories: [
        { id: 'm1', runId: 'run_1', topic: 'rag', takeaway: 't1', confidence: 0.8, createdAt: 1 },
        { id: 'm2', runId: 'run_2', topic: 'other', takeaway: 't2', confidence: 0.8, createdAt: 2 },
      ],
      activeRunId: 'run_1',
    },
    'run_1'
  );
  assert.equal(ws.runs.length, 0);
  assert.equal(ws.memories.length, 1);
  assert.equal(ws.memories[0].id, 'm2');
});
