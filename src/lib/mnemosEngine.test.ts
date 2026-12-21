import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AFFECTIVE_PRESETS,
  computeSurprisal,
  correctEngramWithVersion,
  createInitialMnemosWorkspace,
  exportMnemosJson,
  forgetEngram,
  parseAndImportMnemos,
  recallMnemos,
} from './mnemosEngine.ts';

test('expected-version correction supersedes old engram and rejects stale versions', () => {
  const ws = createInitialMnemosWorkspace();
  const target = ws.engrams.find((e) => e.id === 'mn_seed_3')!;

  const stale = correctEngramWithVersion(ws, target.id, target.version + 5, 'Should fail');
  assert.equal(stale.ok, false);
  assert.match(stale.error || '', /Version conflict/i);

  const ok = correctEngramWithVersion(ws, target.id, target.version, 'Updated React 19 + Express + Mnemos PWA spec');
  assert.equal(ok.ok, true);
  assert.ok(ok.created);
  assert.equal(ok.created!.version, target.version + 1);
  assert.equal(ok.created!.supersedes, target.id);

  const oldAfter = ok.workspace.engrams.find((e) => e.id === target.id)!;
  assert.equal(oldAfter.supersededBy, ok.created!.id);

  // Recall must exclude superseded versions
  const res = recallMnemos(ok.workspace, 'React 19 Express', { scope: 'project' });
  assert.ok(!res.hits.some((h) => h.engram.id === target.id));
  assert.ok(res.hits.some((h) => h.engram.id === ok.created!.id));
});

test('forget suppression blocks forgotten engrams from recall and JSON replay imports', () => {
  const ws = createInitialMnemosWorkspace();
  const exportedBeforeForget = exportMnemosJson(ws);
  const target = ws.engrams.find((e) => e.id === 'mn_seed_2')!;

  const afterForget = forgetEngram(ws, target.id, 'Resolved old incident');
  assert.equal(afterForget.tombstones.length, 1);

  const recalled = recallMnemos(afterForget, 'Letta 69s timeout', { scope: 'project' });
  assert.ok(!recalled.hits.some((h) => h.engram.id === target.id));
  assert.ok(recalled.suppressedCount >= 1);

  // Re-importing the older JSON snapshot MUST skip the suppressed engram
  const stripped = {
    ...afterForget,
    engrams: afterForget.engrams.filter((e) => e.id !== target.id),
  };
  const imported = parseAndImportMnemos(exportedBeforeForget, stripped);
  assert.ok(imported.suppressedSkipped >= 1);
  assert.ok(!imported.workspace!.engrams.some((e) => e.id === target.id));
});

test('affective routing, spreading activation, and surprisal gating work when enabled', () => {
  const ws = createInitialMnemosWorkspace();
  const dupScore = computeSurprisal(ws.engrams[0].content, ws.engrams, 'project');
  const novelScore = computeSurprisal(
    'Root cause: websocket frame drop at 504ms fixed by backoff retry policy.',
    ws.engrams,
    'project'
  );
  assert.ok(novelScore > dupScore, `expected novel (${novelScore}) > dup (${dupScore})`);

  const affectiveWs = {
    ...ws,
    flags: { ...ws.flags, affectiveRouting: true, spreadingActivation: true },
    currentAffect: AFFECTIVE_PRESETS.incident,
  };
  const res = recallMnemos(affectiveWs, 'voice', { scope: 'project' });
  assert.ok(res.hits.length > 0);
  // Top incident memory should carry positive affect score
  const topIncident = res.hits.find((h) => h.engram.id === 'mn_seed_1');
  assert.ok(topIncident && topIncident.affect > 0.6);
  // Linked node mn_seed_2 should receive spreading activation boost
  const spreadHit = res.hits.find((h) => h.engram.id === 'mn_seed_2');
  assert.ok(spreadHit && spreadHit.spread > 0);
});
