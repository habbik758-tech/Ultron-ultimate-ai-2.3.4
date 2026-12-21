import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryRecord,
  createReminderRecord,
  extractWakeWordCommand,
  filterReminders,
  formatCountdown,
  isSafeExternalUrl,
  normalizeWakeWord,
  parseQuickMath,
} from './ultronLogic';

test('formatCountdown formats minutes, seconds, and hours cleanly', () => {
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(65), '01:05');
  assert.equal(formatCountdown(3661), '01:01:01');
  assert.equal(formatCountdown(-12), '00:00');
});

test('filterReminders filters by active, done, and all', () => {
  const items = [
    { id: '1', title: 'Milk', dueLabel: 'Today', priority: 'normal' as const, done: false, createdAt: 1 },
    { id: '2', title: 'Gym', dueLabel: '7 AM', priority: 'high' as const, done: true, createdAt: 2 },
  ];
  assert.equal(filterReminders(items, 'all').length, 2);
  assert.equal(filterReminders(items, 'active').length, 1);
  assert.equal(filterReminders(items, 'active')[0].id, '1');
  assert.equal(filterReminders(items, 'done').length, 1);
  assert.equal(filterReminders(items, 'done')[0].id, '2');
});

test('createReminderRecord trims input and rejects empty titles', () => {
  assert.equal(createReminderRecord('   '), null);
  const rec = createReminderRecord('  Buy coffee  ', 'Tomorrow 9 AM', 'high', 1000);
  assert.ok(rec);
  assert.equal(rec.title, 'Buy coffee');
  assert.equal(rec.dueLabel, 'Tomorrow 9 AM');
  assert.equal(rec.priority, 'high');
  assert.equal(rec.done, false);
});

test('createMemoryRecord validates note and category', () => {
  assert.equal(createMemoryRecord(''), null);
  const mem = createMemoryRecord('Prefers dark UI', 'preference', 2000);
  assert.ok(mem);
  assert.equal(mem.note, 'Prefers dark UI');
  assert.equal(mem.category, 'preference');
});

test('extractWakeWordCommand detects Ultron wake phrases in English/Hinglish/Hindi', () => {
  assert.deepEqual(extractWakeWordCommand('Hey Ultron, set a timer for 5 minutes'), {
    matched: true,
    command: 'set a timer for 5 minutes',
  });
  assert.deepEqual(extractWakeWordCommand('ultron kal subah ka brief batao'), {
    matched: true,
    command: 'kal subah ka brief batao',
  });
  assert.deepEqual(extractWakeWordCommand('Hey Ultron!'), {
    matched: true,
    command: '',
  });
  assert.deepEqual(extractWakeWordCommand('अरे अल्ट्रॉन, टाइम क्या हुआ'), {
    matched: true,
    command: 'टाइम क्या हुआ',
  });
  assert.deepEqual(extractWakeWordCommand('अल्ट्रॉन'), {
    matched: true,
    command: '',
  });
  assert.deepEqual(extractWakeWordCommand('ok altron weather batao'), {
    matched: true,
    command: 'weather batao',
  });
  assert.deepEqual(extractWakeWordCommand('ultrasonic waves'), {
    matched: false,
    command: '',
  });
  assert.deepEqual(extractWakeWordCommand('just talking normally'), {
    matched: false,
    command: '',
  });
  assert.deepEqual(extractWakeWordCommand('Hey Nova, open chat', 'Nova'), {
    matched: true,
    command: 'open chat',
  });
  assert.deepEqual(extractWakeWordCommand('अरे जार्विस, टाइम बताओ', 'जार्विस'), {
    matched: true,
    command: 'टाइम बताओ',
  });
  assert.equal(normalizeWakeWord('  "  Jarvis  Pro! " '), 'Jarvis Pro');
  assert.equal(normalizeWakeWord('   '), 'Ultron');
});

test('parseQuickMath evaluates safely without eval and rejects invalid input', () => {
  assert.equal(parseQuickMath('12 + 8 * 2'), '28');
  assert.equal(parseQuickMath('(100 - 25) / 5'), '15');
  assert.equal(parseQuickMath('10 ÷ 0'), null);
  assert.equal(parseQuickMath('alert(1)'), null);
  assert.equal(parseQuickMath(''), null);
});

test('isSafeExternalUrl permits only http and https', () => {
  assert.equal(isSafeExternalUrl('https://github.com/codeWithNitish01/OpenUltron'), true);
  assert.equal(isSafeExternalUrl('http://example.com'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,hi'), false);
});
