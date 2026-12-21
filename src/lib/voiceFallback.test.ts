import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearFallbackCooldown,
  computeBackoffMs,
  createInitialFallbackState,
  describeVoiceProvider,
  formatCooldownLabel,
  isAndroidUserAgent,
  recordNeuralFailure,
  recordNeuralSuccess,
  shouldAttemptNeural,
  TTS_FALLBACK_MODEL,
  TTS_PRIMARY_MODEL,
} from './voiceFallback.ts';

test('computeBackoffMs applies exponential backoff and caps at maxMs', () => {
  assert.equal(computeBackoffMs(1, { baseMs: 15_000, maxMs: 1_800_000 }), 15_000);
  assert.equal(computeBackoffMs(2, { baseMs: 15_000, maxMs: 1_800_000 }), 30_000);
  assert.equal(computeBackoffMs(3, { baseMs: 15_000, maxMs: 1_800_000 }), 60_000);
  assert.equal(computeBackoffMs(10, { baseMs: 15_000, maxMs: 1_800_000 }), 1_800_000);
  assert.equal(computeBackoffMs(1, { baseMs: 15_000, maxMs: 1_800_000, retryAfterSec: 180 }), 180_000);
  assert.equal(computeBackoffMs(1, { baseMs: 15_000, maxMs: 1_800_000, retryAfterSec: 99_999 }), 1_800_000);
});

test('Ultron-only voice state machine never switches to browser/backup voices', () => {
  const t0 = 1_000_000;
  let state = createInitialFallbackState();
  assert.equal(shouldAttemptNeural(state, t0, true), true);
  assert.equal(shouldAttemptNeural(state, t0, false), false);

  state = recordNeuralFailure(state, { status: 429, code: 'TTS_RATE_LIMIT' }, t0);
  assert.equal(state.activeProvider, 'unavailable');
  assert.equal(state.activeModel, 'none');
  assert.equal(state.consecutiveFailures, 1);
  assert.equal(shouldAttemptNeural(state, t0 + 10_000, true), false);
  assert.equal(state.nextRetryAt, t0 + 30_000);
  assert.equal(describeVoiceProvider(state.activeProvider), 'Text only (Ultron voice unavailable)');

  assert.equal(shouldAttemptNeural(state, t0 + 30_000, true), true);

  state = recordNeuralSuccess(state, TTS_FALLBACK_MODEL, t0 + 30_000);
  assert.equal(state.activeProvider, 'neural_fallback');
  assert.equal(state.consecutiveFailures, 0);
  assert.equal(state.nextRetryAt, 0);
  assert.match(describeVoiceProvider(state.activeProvider), /Ultron Voice \(Charon/);

  state = recordNeuralSuccess(state, TTS_PRIMARY_MODEL, t0 + 35_000);
  assert.equal(state.activeProvider, 'neural_primary');
  assert.match(describeVoiceProvider(state.activeProvider), /Ultron Voice \(Charon/);

  state = recordNeuralFailure(state, { status: 503, code: 'MISSING_KEY' }, t0 + 40_000);
  assert.equal(shouldAttemptNeural(state, t0 + 41_000, true), false);
  state = clearFallbackCooldown(state);
  assert.equal(shouldAttemptNeural(state, t0 + 41_000, true), true);
});

test('helpers format cooldown and detect Android user agents', () => {
  assert.equal(formatCooldownLabel(10_000, 10_000), 'Ready to retry');
  assert.equal(formatCooldownLabel(45_000, 10_000), 'Retry in 35s');
  assert.equal(formatCooldownLabel(130_000, 10_000), 'Retry in 2m');
  assert.equal(isAndroidUserAgent('Mozilla/5.0 (Linux; Android 14)'), true);
  assert.equal(isAndroidUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)'), false);
});
