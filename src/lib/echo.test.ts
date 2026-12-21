import test from 'node:test';
import assert from 'node:assert/strict';
import { isBargeIn, isPastEcho, tooShortToJudge } from './echo.ts';

test('isPastEcho flags Ultron own repeated speech coming back through mic', () => {
  const said = ['Hello sir, your electricity bill reminder is saved for Friday evening.'];
  assert.equal(isPastEcho('your electricity bill reminder is saved', said), true);
  assert.equal(isPastEcho('set a reminder for Monday morning meeting', said), false);
  assert.equal(isPastEcho('yes sir', said), false);
});

test('isBargeIn detects user interrupting with new words', () => {
  const speaking = 'Today your schedule has three meetings starting at nine oclock';
  assert.equal(isBargeIn('actually cancel everything please right now', speaking), true);
  assert.equal(isBargeIn('schedule three meetings', speaking), false);
});

test('tooShortToJudge flags 1-2 word replies', () => {
  assert.equal(tooShortToJudge('yes'), true);
  assert.equal(tooShortToJudge('stop it'), true);
  assert.equal(tooShortToJudge('start a timer now'), false);
});
