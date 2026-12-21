import test from 'node:test';
import assert from 'node:assert/strict';
import { matchInstantCommand } from './instantCommands';

test('stop words halt speech instantly', () => {
  const res = matchInstantCommand('ruko');
  assert.equal(res.handled, true);
  if (res.handled) assert.equal(res.type, 'stop');
});

test('look switchers toggle humanoid and orb modes', () => {
  const h = matchInstantCommand('humanoid mode');
  assert.equal(h.handled, true);
  if (h.handled && h.type === 'look') assert.equal(h.look, 'humanoid');

  const o = matchInstantCommand('orb mode');
  assert.equal(o.handled, true);
  if (o.handled && o.type === 'look') assert.equal(o.look, 'orb');
});

test('accent command switches theme palette', () => {
  const res = matchInstantCommand('arc cyan');
  assert.equal(res.handled, true);
  if (res.handled && res.type === 'accent') assert.equal(res.accent, 'arc');
});

test('Hinglish and English timers parse cleanly', () => {
  const hi = matchInstantCommand('5 minute ka timer lagao');
  assert.equal(hi.handled, true);
  if (hi.handled && hi.type === 'timer') assert.equal(hi.seconds, 300);

  const en = matchInstantCommand('set timer for 30s');
  assert.equal(en.handled, true);
  if (en.handled && en.type === 'timer') assert.equal(en.seconds, 30);
});

test('instant math evaluates safely without AI call', () => {
  const res = matchInstantCommand('12 + 30');
  assert.equal(res.handled, true);
  if (res.handled && res.type === 'answer') assert.equal(res.reply, '12 + 30 = 42');
});

test('regular questions fall through to AI', () => {
  const res = matchInstantCommand('Explain photosynthesis briefly');
  assert.equal(res.handled, false);
});

test('time-only, date-only, and combined queries stay strictly separated', () => {
  const sample = new Date('2026-12-21T10:13:05Z');

  const timeOnly = matchInstantCommand('time kya ho raha hai', sample, { language: 'Hinglish' });
  assert.equal(timeOnly.handled, true);
  if (timeOnly.handled && timeOnly.type === 'answer') {
    assert.match(timeOnly.reply, /\d{1,2}:\d{2}\s*(AM|PM)/);
    assert.doesNotMatch(timeOnly.reply, /\d{1,2}:\d{2}:\d{2}/);
    assert.doesNotMatch(timeOnly.reply, /2026|December|Monday/);
  }

  const dateOnly = matchInstantCommand('aaj ki date kya hai', sample, { language: 'Hinglish' });
  assert.equal(dateOnly.handled, true);
  if (dateOnly.handled && dateOnly.type === 'answer') {
    assert.match(dateOnly.reply, /2026/);
    assert.doesNotMatch(dateOnly.reply, /AM|PM/);
  }

  const both = matchInstantCommand('time aur date batao', sample, { language: 'Hinglish' });
  assert.equal(both.handled, true);
  if (both.handled && both.type === 'answer') {
    assert.match(both.reply, /\d{1,2}:\d{2}\s*(AM|PM)/);
    assert.doesNotMatch(both.reply, /\d{1,2}:\d{2}:\d{2}/);
    assert.match(both.reply, /2026/);
  }
});

test('only good bye ultron, bye ultron, alvida ultron, and ultron band karo trigger goodbye', () => {
  for (const phrase of [
    'good bye ultron',
    'goodbye ultron',
    'ultron good bye',
    'bye ultron',
    'ultron bye',
    'alvida ultron',
    'ultron alvida',
    'ultron band karo',
    'band karo ultron',
    'बाय अल्ट्रॉन',
  ]) {
    const res = matchInstantCommand(phrase);
    assert.equal(res.handled, true, `expected handled for "${phrase}"`);
    if (res.handled) assert.equal(res.type, 'goodbye', `expected goodbye for "${phrase}"`);
  }

  for (const safe of [
    'good bye',
    'bye',
    'catch you later ultron',
    'take care ultron',
    'sleep mode',
    'standby ultron',
    'mic off ultron',
    'mic band karo',
    'phir milte hain ultron',
    'kal milte hain',
    'aaram karo ultron',
    'power off',
    'namaste ultron',
    'khuda hafiz ultron',
    'shubh ratri',
    'I want to buy a new phone',
    'explain the goodbye song lyrics',
    'should I take a rest after gym',
  ]) {
    const res = matchInstantCommand(safe);
    assert.equal(res.handled, false, `expected fallthrough for "${safe}"`);
  }
});

test('approve, approve-all, and reject voice commands detect natural English/Hinglish/Hindi', async () => {
  const { isApproveAllCommand, isApproveCommand, isRejectCommand } = await import('./instantCommands.ts');

  for (const phrase of [
    'approve kardo',
    'Approve kar do',
    'approve karo',
    'approve',
    'approve it',
    'ultron approve kardo',
    'haan approve kar do',
    'yes approve',
    'confirm kar do',
    'kar do',
    'kardo',
    'go ahead',
    'अप्रूव कर दो',
    'मंजूर है',
  ]) {
    assert.equal(isApproveCommand(phrase), true, `expected approve for "${phrase}"`);
  }

  for (const phrase of ['approve all', 'sab approve kar do', 'sabko approve karo', 'सब अप्रूव कर दो']) {
    assert.equal(isApproveAllCommand(phrase), true, `expected approve-all for "${phrase}"`);
  }

  for (const phrase of ['reject', 'cancel', 'cancel kardo', 'mat karo', 'nahi', 'rehne do', 'skip', 'रद्द कर दो']) {
    assert.equal(isRejectCommand(phrase), true, `expected reject for "${phrase}"`);
  }

  for (const safe of [
    'how does approval work in this app',
    'can you approve my resume design',
    'explain what cancel culture means',
  ]) {
    assert.equal(isApproveCommand(safe), false, `did not expect approve for "${safe}"`);
    assert.equal(isRejectCommand(safe), false, `did not expect reject for "${safe}"`);
  }
});
