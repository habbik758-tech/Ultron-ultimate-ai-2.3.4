import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceAgentLocally,
  createInitialTownState,
  createTownMemory,
  formatSimTime,
  retrieveTownMemories,
  shouldReflect,
  touchAccessedMemories,
} from './generativeAgents.ts';

test('retrieveTownMemories ranks by recency, importance, and relevance', () => {
  const now = 600;
  const mOldLow = createTownMemory({
    id: 'm1',
    agentId: 'isabella',
    kind: 'observation',
    description: 'Swept the floor quietly.',
    simTimeMin: 60,
    importance: 2,
    locationId: 'hobbs_cafe',
  });
  const mRecentHighRelevant = createTownMemory({
    id: 'm2',
    agentId: 'isabella',
    kind: 'observation',
    description: 'Planning the Valentine party at Hobbs Cafe with neighbors.',
    simTimeMin: 590,
    importance: 9,
    locationId: 'hobbs_cafe',
  });
  const mMidUnrelated = createTownMemory({
    id: 'm3',
    agentId: 'isabella',
    kind: 'observation',
    description: 'Bought fresh oranges from the shelf.',
    simTimeMin: 400,
    importance: 4,
    locationId: 'johnson_market',
  });

  const ranked = retrieveTownMemories(
    [mOldLow, mMidUnrelated, mRecentHighRelevant],
    'Valentine party Hobbs Cafe',
    now,
    { topK: 3 }
  );

  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].memory.id, 'm2');
  assert.ok(ranked[0].importance === 1);
  assert.ok(ranked[0].relevance === 1);
  assert.ok(ranked[0].recency === 1);
  assert.ok(ranked[0].total > ranked[1].total);
});

test('shouldReflect triggers at threshold and touchAccessedMemories updates timestamps', () => {
  const state = createInitialTownState();
  const isabella = state.agents[0];
  assert.equal(shouldReflect(isabella), false);

  const high = {
    ...isabella,
    pendingImportance: 26,
    memories: [
      ...isabella.memories,
      createTownMemory({
        id: 'm_extra',
        agentId: 'isabella',
        kind: 'observation',
        description: 'Invited John Lin to the cafe gathering.',
        simTimeMin: 500,
        importance: 8,
        locationId: 'hobbs_cafe',
      }),
    ],
  };
  assert.equal(shouldReflect(high), true);

  const touched = touchAccessedMemories(high, ['m_extra'], 720);
  const found = touched.memories.find((m) => m.id === 'm_extra');
  assert.equal(found?.lastAccessedAtMin, 720);
});

test('advanceAgentLocally moves agent according to daily plan and formats sim time', () => {
  const state = createInitialTownState();
  const isabella = state.agents[0];
  assert.equal(isabella.currentLocationId, 'hobbs_cafe');

  const moved = advanceAgentLocally(isabella, 680); // 11:20 AM -> johnson_market
  assert.equal(moved.currentLocationId, 'johnson_market');
  assert.equal(formatSimTime(680), 'Day 1 · 11:20 AM');
  assert.ok(moved.memories.length > isabella.memories.length);
});
