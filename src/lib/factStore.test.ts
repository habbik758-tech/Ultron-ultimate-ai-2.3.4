import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFactRecord,
  exportFactsJsonl,
  normalizeMemoryItem,
  parseFactsJsonl,
  promoteReviewedFacts,
  retrieveRelevantFacts,
  setFactTrust,
  upsertFact,
} from './factStore.ts';

test('createFactRecord populates OpenUltron LocalFactStore fields', () => {
  const rec = createFactRecord('  Prefers Hinglish   replies ', {
    category: 'preference',
    source: 'auto',
    nowMs: 1_700_000_000_000,
  });
  assert.ok(rec);
  assert.equal(rec.text, 'Prefers Hinglish replies');
  assert.equal(rec.note, 'Prefers Hinglish replies');
  assert.equal(rec.source, 'auto');
  assert.equal(rec.trust, 'auto');
  assert.equal(rec.created_at, 1_700_000_000);
});

test('upsertFact deduplicates case-insensitively and upgrades trust tier', () => {
  const autoFact = createFactRecord('Lives in Mumbai', { source: 'auto', trust: 'auto', nowMs: 1000 })!;
  const step1 = upsertFact([], autoFact);
  assert.equal(step1.added, true);
  assert.equal(step1.facts.length, 1);

  const dupAuto = createFactRecord('lives in mumbai', { source: 'auto', trust: 'auto', nowMs: 2000 })!;
  const step2 = upsertFact(step1.facts, dupAuto);
  assert.equal(step2.added, false);
  assert.equal(step2.upgraded, false);

  const manualTrusted = createFactRecord('Lives in Mumbai', { source: 'manual', trust: 'trusted', nowMs: 3000 })!;
  const step3 = upsertFact(step2.facts, manualTrusted);
  assert.equal(step3.added, false);
  assert.equal(step3.upgraded, true);
  assert.equal(step3.facts[0].trust, 'trusted');
});

test('setFactTrust and promoteReviewedFacts manage trust lifecycle', () => {
  const f1 = createFactRecord('Uses Samsung A05', { source: 'auto', trust: 'auto', nowMs: 1000 })!;
  const f2 = createFactRecord('Drinks chai at 5 PM', { source: 'auto', trust: 'reviewed', nowMs: 2000 })!;
  const updated = setFactTrust([f1, f2], f1.id, 'reviewed');
  const promoted = promoteReviewedFacts(updated);
  assert.equal(promoted.promotedCount, 2);
  assert.equal(promoted.facts.every((f) => f.trust === 'trusted'), true);
});

test('retrieveRelevantFacts boosts matching query terms and trusted facts', () => {
  const nowSec = 1_700_000_000;
  const chai = createFactRecord('Loves masala chai in the morning', {
    category: 'preference',
    trust: 'trusted',
    nowMs: nowSec * 1000,
  })!;
  const bike = createFactRecord('Rides a blue bicycle to work', {
    category: 'personal',
    trust: 'auto',
    nowMs: (nowSec - 86400 * 10) * 1000,
  })!;
  const ranked = retrieveRelevantFacts([bike, chai], 'morning chai recommendation', 2, nowSec);
  assert.equal(ranked[0].text, chai.text);
});

test('exportFactsJsonl and parseFactsJsonl round-trip memory_facts.jsonl format', () => {
  const f1 = createFactRecord('Name is Kabir', { source: 'manual', trust: 'trusted', nowMs: 1_700_000_000_000 })!;
  const f2 = createFactRecord('Works on Android apps', { source: 'auto', trust: 'auto', nowMs: 1_700_000_010_000 })!;
  const jsonl = exportFactsJsonl([f2, f1]);
  const lines = jsonl.split('\n');
  assert.equal(lines.length, 2);
  assert.deepEqual(JSON.parse(lines[0]), {
    text: 'Name is Kabir',
    source: 'manual',
    created_at: 1_700_000_000,
    trust: 'trusted',
    category: 'fact',
  });
  const parsed = parseFactsJsonl(jsonl);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].text, 'Name is Kabir');
  assert.equal(parsed[1].trust, 'auto');
});

test('normalizeMemoryItem upgrades legacy Mobile Memory Vault entries', () => {
  const upgraded = normalizeMemoryItem({
    id: 'legacy_1',
    note: 'Prefers dark mode',
    category: 'preference',
    createdAt: 1_700_000_000_000,
  });
  assert.ok(upgraded);
  assert.equal(upgraded.text, 'Prefers dark mode');
  assert.equal(upgraded.source, 'manual');
  assert.equal(upgraded.trust, 'trusted');
  assert.equal(upgraded.created_at, 1_700_000_000);
});
