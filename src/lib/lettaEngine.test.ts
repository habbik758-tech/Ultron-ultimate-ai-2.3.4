import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  coreMemoryAppend,
  coreMemoryReplace,
  cosineSimilarity,
  createInitialLettaWorkspace,
  estimateContextUsage,
  exportAgentFile,
  parseAndImportAgentFile,
  searchArchivalMemory,
  searchRecallMessages,
} from './lettaEngine.ts';

describe('lettaEngine', () => {
  it('enforces read-only protection and character limits on core memory edits', () => {
    const ws = createInitialLettaWorkspace();
    const librarian = ws.agents.find((a) => a.id === 'letta_librarian')!;

    // Read-only block must reject edits
    const roRes = coreMemoryAppend(librarian.coreMemory, 'persona', 'Override rule');
    assert.equal(roRes.ok, false);
    assert.match(roRes.message, /read-only/i);

    // Editable block accepts append
    const okRes = coreMemoryAppend(librarian.coreMemory, 'human', 'Prefers concise summaries.');
    assert.equal(okRes.ok, true);
    assert.match(okRes.blocks.find((b) => b.label === 'human')!.value, /concise summaries/);

    // Replace works cleanly
    const repRes = coreMemoryReplace(okRes.blocks, 'human', 'concise summaries', 'bullet summaries');
    assert.equal(repRes.ok, true);
    assert.match(repRes.blocks.find((b) => b.label === 'human')!.value, /bullet summaries/);

    // Overflow beyond limit fails
    const bigRes = coreMemoryAppend(okRes.blocks, 'human', 'x'.repeat(2000));
    assert.equal(bigRes.ok, false);
    assert.match(bigRes.message, /limit/i);
  });

  it('supports hybrid vector and lexical archival search plus recall search', () => {
    const passages = [
      { id: '1', text: 'Letta uses core memory blocks in context.', tags: ['memory'], createdAt: 100, embedding: [1, 0, 0] },
      { id: '2', text: 'Mumbai street food guide with vada pav.', tags: ['travel'], createdAt: 200, embedding: [0, 1, 0] },
    ];

    const lexHits = searchArchivalMemory(passages, 'core memory');
    assert.equal(lexHits[0].passage.id, '1');
    assert.equal(lexHits[0].mode, 'lexical');

    const hybHits = searchArchivalMemory(passages, 'food snack', { queryEmbedding: [0.05, 0.99, 0] });
    assert.equal(hybHits[0].passage.id, '2');
    assert.equal(hybHits[0].mode, 'hybrid');
    assert.ok(cosineSimilarity([1, 0], [1, 0]) > 0.99);

    const recallHits = searchRecallMessages(
      [
        { id: 'm1', role: 'user', text: 'Set my city to Delhi', timestamp: 1 },
        { id: 'm2', role: 'assistant', text: 'Updated your human block with Delhi', timestamp: 2 },
      ],
      'Delhi'
    );
    assert.equal(recallHits.length, 2);
  });

  it('round-trips Agent File (.af) export and import and estimates context usage', () => {
    const ws = createInitialLettaWorkspace();
    const agent = ws.agents[0];
    const usage = estimateContextUsage(agent);
    assert.ok(usage.totalChars > 0);
    assert.ok(usage.usedPct >= 1 && usage.usedPct <= 100);

    const afRaw = exportAgentFile(agent);
    const imported = parseAndImportAgentFile(afRaw);
    assert.equal(imported.error, undefined);
    assert.equal(imported.agent?.name, agent.name);
    assert.equal(imported.agent?.coreMemory.length, agent.coreMemory.length);
    assert.equal(imported.agent?.archivalMemory.length, agent.archivalMemory.length);

    const bad = parseAndImportAgentFile('not json');
    assert.ok(bad.error);
  });
});
