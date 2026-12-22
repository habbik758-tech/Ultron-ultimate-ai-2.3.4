import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCaringPromptInstruction,
  buildVoiceToneSnapshot,
  classifyVoiceTone,
  detectTextMoodCue,
  estimatePitchHz,
  evaluateProactiveCheckIn,
  pickCaringLine,
  sanitizeCaringContext,
  updateVoiceBaseline,
} from './caringEngine.ts';

test('estimatePitchHz detects clean sine wave frequency and ignores silence', () => {
  const sampleRate = 16000;
  const freq = 140;
  const wave = new Float32Array(1024);
  for (let i = 0; i < wave.length; i++) {
    wave[i] = 0.25 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
  }
  const detected = estimatePitchHz(wave, sampleRate);
  assert.ok(detected !== null);
  assert.ok(Math.abs((detected ?? 0) - freq) < 8, `Expected ~${freq}Hz, got ${detected}`);
  assert.equal(estimatePitchHz(new Float32Array(1024), sampleRate), null);
});

test('classifyVoiceTone detects heavy/hoarse, happy/bright, and tired/low voices against baseline', () => {
  const baseline = { pitchHz: 150, rms: 0.08, brightness: 0.4, samples: 6, updatedAt: 1000 };

  assert.equal(
    classifyVoiceTone({ pitchHz: 118, rms: 0.08, brightness: 0.34 }, baseline).tone,
    'heavy_voice'
  );
  assert.equal(
    classifyVoiceTone({ pitchHz: 170, rms: 0.12, brightness: 0.48 }, baseline).tone,
    'happy_bright'
  );
  assert.equal(
    classifyVoiceTone({ pitchHz: 148, rms: 0.04, brightness: 0.32 }, baseline).tone,
    'tired_low'
  );
  assert.equal(
    classifyVoiceTone({ pitchHz: 148, rms: 0.08, brightness: 0.41 }, baseline).tone,
    'normal'
  );
});

test('updateVoiceBaseline preserves baseline when a calibrated user sounds hoarse', () => {
  const baseline = { pitchHz: 150, rms: 0.08, brightness: 0.4, samples: 8, updatedAt: 1000 };
  const hoarse = buildVoiceToneSnapshot(
    { pitchHz: 112, rms: 0.075, brightness: 0.31, frames: 12, durationMs: 1400 },
    baseline,
    2000
  );
  assert.equal(hoarse.tone, 'heavy_voice');
  const next = updateVoiceBaseline(baseline, hoarse);
  assert.equal(next.pitchHz, baseline.pitchHz);
  assert.equal(next.samples, baseline.samples);
});

test('detectTextMoodCue detects Hinglish sick, tired, sad, stressed, and happy cues', () => {
  assert.equal(detectTextMoodCue('aaj gala kharab aur zukham hai'), 'sick');
  assert.equal(detectTextMoodCue('bahut thak gaya hoon, neend aa rahi hai'), 'tired');
  assert.equal(detectTextMoodCue('mood off hai, udaas lag raha hoon'), 'sad');
  assert.equal(detectTextMoodCue('bohot stress aur tension hai'), 'stressed');
  assert.equal(detectTextMoodCue('aaj main bahut khush hoon!'), 'happy');
  assert.equal(detectTextMoodCue('open vision'), 'none');
});

test('evaluateProactiveCheckIn prioritizes voice mood, late night, meals, and respects cooldowns', () => {
  const now = 1_700_000_000_000;
  const heavy = evaluateProactiveCheckIn({
    state: { lastCheckIns: {}, baseline: null, lastActivityAt: now },
    now,
    localHour: 14,
    language: 'Hinglish',
    callMe: 'Boss',
    enableCheckIns: true,
    enableVoiceMood: true,
    recentVoiceTone: 'heavy_voice',
  });
  assert.equal(heavy?.kind, 'heavy_voice');
  assert.match(heavy?.text ?? '', /Boss/);
  assert.match(heavy?.text ?? '', /moti|bhari/i);

  const late = evaluateProactiveCheckIn({
    state: { lastCheckIns: {}, baseline: null, lastActivityAt: now },
    now,
    localHour: 23,
    language: 'Hinglish',
    callMe: 'Boss',
    enableCheckIns: true,
    enableVoiceMood: true,
  });
  assert.equal(late?.kind, 'late_night');
  assert.match(late?.text ?? '', /jaag/i);

  const cooled = evaluateProactiveCheckIn({
    state: { lastCheckIns: { late_night: now - 10_000 }, baseline: null, lastActivityAt: now },
    now,
    localHour: 23,
    language: 'Hinglish',
    callMe: 'Boss',
    enableCheckIns: true,
    enableVoiceMood: true,
  });
  assert.equal(cooled, null);
});

test('sanitizeCaringContext and buildCaringPromptInstruction sanitize untrusted fields', () => {
  const safe = sanitizeCaringContext({
    enabled: true,
    voiceTone: 'heavy_voice',
    pitchRatio: 0.01,
    textMood: 'unknown_hack',
    localHour: 99,
    idleMinutes: -5,
    mealWindow: 'dinner',
    lateNight: false,
  });
  assert.ok(safe);
  assert.equal(safe?.pitchRatio, 0.3);
  assert.equal(safe?.textMood, 'none');
  assert.equal(safe?.localHour, 23);
  assert.equal(safe?.idleMinutes, 0);

  const prompt = buildCaringPromptInstruction(safe, 'Boss');
  assert.match(prompt, /Boss/);
  assert.match(prompt, /moti\/bhari/i);
  assert.match(prompt, /dinner/i);
  assert.ok(pickCaringLine('idle_checkin', 'Hinglish', 'Boss', 0).includes('Boss'));
});
