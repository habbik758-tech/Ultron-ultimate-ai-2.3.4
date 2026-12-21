import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEntityGraph,
  createInitialHindsightWorkspace,
  describeDisposition,
  exportHindsightBankJson,
  parseAndImportHindsightBank,
  parseTemporalWindow,
  recallTemprRrf,
} from './hindsightEngine.ts';

describe('hindsightEngine', () => {
  it('runs 4-way TEMPR retrieval with RRF fusion across BM25, semantic, graph, and temporal channels', () => {
    const facts = [
      {
        id: 'f1',
        network: 'world' as const,
        text: 'Rahul prefers concise Hinglish replies during voice chat.',
        entities: ['rahul', 'voice chat'],
        tags: ['pref'],
        confidence: 1,
        occurredAt: Date.now() - 86_400_000 * 20,
        createdAt: Date.now(),
        embedding: [0.1, 0.9, 0],
      },
      {
        id: 'f2',
        network: 'experience' as const,
        text: 'I adjusted audio buffering for the microphone listener.',
        entities: ['voice chat', 'microphone'],
        tags: ['fix'],
        confidence: 1,
        occurredAt: Date.now() - 3600_000,
        createdAt: Date.now(),
        embedding: [0.95, 0.05, 0],
      },
      {
        id: 'f3',
        network: 'opinion' as const,
        text: 'Morning coffee tastes best before coding.',
        entities: ['coffee'],
        tags: ['habit'],
        confidence: 0.7,
        occurredAt: Date.now() - 86_400_000 * 40,
        createdAt: Date.now(),
        embedding: [0, 0, 1],
      },
    ];

    const hits = recallTemprRrf(facts, 'Rahul voice chat today', {
      queryEmbedding: [0.05, 0.95, 0],
      topK: 3,
    });

    assert.equal(hits.length, 3);
    assert.equal(hits[0].fact.id, 'f1');
    assert.ok(hits[0].channels.semanticRank === 1);
    assert.ok(hits[0].channels.bm25Rank === 1);
    assert.ok(hits[0].channels.graphRank !== undefined);
    // f2 should receive a temporal boost for "today" AND a graph link via "voice chat"
    const f2 = hits.find((h) => h.fact.id === 'f2')!;
    assert.ok(f2.channels.temporalRank === 1);
    assert.ok(f2.channels.graphScore > 0);
  });

  it('builds entity co-occurrence graph and parses temporal windows', () => {
    const ws = createInitialHindsightWorkspace();
    const graph = buildEntityGraph(ws.banks[0].facts);
    assert.ok(graph.nodes.some((n) => n.id === 'quota'));
    assert.ok(graph.edges.length > 0);

    const win = parseTemporalWindow('what happened yesterday');
    assert.equal(win.label, 'yesterday');
    assert.ok(win.fromMs && win.toMs);

    const disp = describeDisposition({ skepticism: 5, literalism: 5, empathy: 1 });
    assert.match(disp, /High skepticism/);
    assert.match(disp, /High literalism/);
    assert.match(disp, /Low empathy/);
  });

  it('round-trips Hindsight bank JSON export and import', () => {
    const ws = createInitialHindsightWorkspace();
    const raw = exportHindsightBankJson(ws.banks[0]);
    const imported = parseAndImportHindsightBank(raw);
    assert.equal(imported.error, undefined);
    assert.equal(imported.bank?.name, ws.banks[0].name);
    assert.equal(imported.bank?.facts.length, ws.banks[0].facts.length);

    const bad = parseAndImportHindsightBank('{}');
    assert.ok(bad.error);
  });
});
