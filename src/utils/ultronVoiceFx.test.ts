import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyUltronFx,
  applyUltronFxToWav,
  cleanTextForSpeech,
  hasDevanagari,
  isHindiText,
  splitSpeechChunks,
  wrapPcm16AsWav,
} from './ultronVoiceFx.ts';

function makeSineWav(sr: number, hz: number, seconds: number): Uint8Array {
  const n = Math.floor(sr * seconds);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const write = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(pos + i, s.charCodeAt(i));
  };
  write(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  write(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const sample = Math.sin((2 * Math.PI * hz * i) / sr) * 0.5;
    v.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  return new Uint8Array(buf);
}

test('isHindiText matches Devanagari and Hinglish, rejects English', () => {
  assert.equal(isHindiText('Haan, sir, Vishal sir ne kiya hai. Koi aur baat?'), true);
  assert.equal(isHindiText('Aaj Delhi mein clear sky hai, aur mausam accha hai.'), true);
  assert.equal(isHindiText('Boss, aaj apki aawaj thoda mota aa raha hai, kya hua?'), true);
  assert.equal(isHindiText('Haan boss, bataiye!'), true);
  assert.equal(isHindiText('Namaste'), true);
  assert.equal(isHindiText('Main Ultron hoon. Bataiye sir, aaj kya madad karoon?'), true);
  assert.equal(isHindiText('नमस्ते सर'), true);
  assert.equal(hasDevanagari('नमस्ते सर'), true);
  assert.equal(hasDevanagari('Main Ultron hoon'), false);
  assert.equal(isHindiText("It's 12:26 AM. Your latest email is from GitHub."), false);
  assert.equal(isHindiText('Open my email and read the latest message to me.'), false);
  assert.equal(isHindiText('Your battery is at 80 percent.'), false);
});

test('applyUltronFx transforms signal, normalizes peak <= 0.91, tapers edges, and respects amount=0', () => {
  const sr = 24000;
  const tone = new Float32Array(sr);
  for (let i = 0; i < sr; i++) tone[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.5;

  const clean = applyUltronFx(tone, sr, 0);
  assert.deepEqual(clean, tone);

  const fx = applyUltronFx(tone, sr, 1);
  assert.equal(fx.length, tone.length);
  let maxAbs = 0;
  let diffSum = 0;
  for (let i = 0; i < fx.length; i++) {
    maxAbs = Math.max(maxAbs, Math.abs(fx[i]));
    diffSum += Math.abs(fx[i] - tone[i]);
  }
  assert.ok(maxAbs <= 0.91, `Expected peak <= 0.91, got ${maxAbs}`);
  assert.ok(diffSum > 100, 'Expected metallic FX to alter the tone significantly');
  assert.equal(fx[0], 0);
  assert.equal(fx[fx.length - 1], 0);
});

test('applyUltronFxToWav preserves valid RIFF WAVE header and modifies PCM payload', () => {
  const wav = makeSineWav(24000, 220, 0.25);
  const out = applyUltronFxToWav(wav, 1);
  assert.equal(out.byteLength, wav.byteLength);
  const header = String.fromCharCode(out[0], out[1], out[2], out[3]);
  const format = String.fromCharCode(out[8], out[9], out[10], out[11]);
  assert.equal(header, 'RIFF');
  assert.equal(format, 'WAVE');
  let changed = false;
  for (let i = 44; i < out.length; i++) {
    if (out[i] !== wav[i]) {
      changed = true;
      break;
    }
  }
  assert.equal(changed, true);
});

test('wrapPcm16AsWav wraps headerless PCM16 cleanly into RIFF WAVE', () => {
  const raw = new Uint8Array(2400);
  const wav = wrapPcm16AsWav(raw, 24000, 1);
  assert.equal(wav.byteLength, 44 + 2400);
  assert.equal(String.fromCharCode(wav[0], wav[1], wav[2], wav[3]), 'RIFF');
  assert.equal(String.fromCharCode(wav[8], wav[9], wav[10], wav[11]), 'WAVE');
});

test('cleanTextForSpeech strips markdown/URLs/emojis and splitSpeechChunks splits long replies cleanly', () => {
  const cleaned = cleanTextForSpeech('**Hello** check [this](https://example.com) and https://foo.bar `code`!');
  assert.equal(cleaned, 'Hello check this and code!');
  assert.equal(cleanTextForSpeech('Haan boss 😊👍 , sab theek hai !'), 'Haan boss, sab theek hai!');

  const long =
    'Pehla sentence bahut clear hai. Dusra sentence bhi kaafi lamba hai taaki chunking properly test ho sake. Teesra sentence bilkul end mein aata hai aur bilkul cut nahi hoga.';
  const chunks = splitSpeechChunks(long, 80);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length <= 80));
  assert.ok(chunks[chunks.length - 1].includes('cut nahi hoga.'));
});
