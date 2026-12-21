/**
 * Pure TypeScript port of codeWithNitish01/OpenUltron's `src/ultron/ultron_voice.py`.
 * Applies the signature Ultron metallic resonance, 21ms layered doubling, 260 Hz
 * Butterworth low-pass weight, and 46 Hz digital ring-modulation buzz to mono audio.
 *
 * Mobile clarity upgrades (prevents voice cutting, volume drops, and clicks):
 *  - Soft-knee tanh limiter so one sharp consonant spike never crushes the whole reply
 *  - Gentle 8ms fade-in and 24ms fade-out envelope (no start/end pop or hard cut)
 *  - High-stability comb feedback (0.38) so words stay intelligible on phone speakers
 *  - Raw PCM16 -> RIFF WAV wrapper helper in case TTS returns headerless PCM
 */

const HINGLISH_WORDS = new Set(
  (
    'hai hain tha thi nahi nahin kya kyun kyon haan aur toh bhi abhi kuch koi baat kar karo ' +
    'karna karenge karunga karte karti karta raha rahi rahe gaya gayi bolo batao theek thik accha acha ' +
    'aap tum mujhe aapka aapki aapko mera meri mere apna apni apne kaise kaisa kab kahan yahan wahan jahan ' +
    'yeh woh mein ka ki ke ko se ne lekin kyunki bahut zyada thoda thodi chahiye sakta sakte hoga hogi ' +
    'baad pehle aaj kal hoon hun ho hua hui kiya diya liya kaam madad samajh dekho chalo bhai yaar dono sab'
  ).split(' ')
);

/**
 * Detect Devanagari Hindi or mostly Hinglish text (mirrors `is_hindi()` in ultron_voice.py).
 */
export function isHindiText(text: string): boolean {
  if (/[\u0900-\u097f]/.test(text)) return true;
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.length === 0) return false;
  let hits = 0;
  for (const w of words) {
    if (HINGLISH_WORDS.has(w)) hits++;
  }
  return hits >= 2 && hits >= 0.25 * words.length;
}

/**
 * Clean markdown, URLs, emojis, and repeated punctuation so TTS never stutters or spells symbols.
 */
export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ') // drop code blocks
    .replace(/`([^`]+)`/g, '$1') // unwrap inline code
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // markdown link -> label (before raw URL strip)
    .replace(/https?:\/\/\S+/g, ' ') // drop bare URLs
    .replace(/[*_~#>|]+/g, ' ') // strip markdown symbols
    .replace(/^\s*[-•·]\s+/gm, '') // strip bullet prefixes
    .replace(/\s*[—–]\s*/g, ', ') // dashes -> natural breath pause
    .replace(/\.{2,}/g, '.') // collapse ellipses
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split long replies cleanly on sentence boundaries so audio never gets cut mid-word
 * and mobile browsers (especially Android Chrome SpeechSynthesis) never stall.
 */
export function splitSpeechChunks(raw: string, maxChars = 240): string[] {
  const cleaned = cleanTextForSpeech(raw);
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  // Split on sentence endings (English + Devanagari danda)
  const sentences = cleaned.split(/(?<=[.!?।])\s+/);
  let current = '';

  const pushPart = (part: string) => {
    const t = part.trim();
    if (!t) return;
    if (t.length <= maxChars) {
      chunks.push(t);
      return;
    }
    // Further split very long single sentence on commas / semicolons
    const clauses = t.split(/(?<=[,;:])\s+/);
    let sub = '';
    for (const clause of clauses) {
      if (!sub) {
        sub = clause;
      } else if (sub.length + 1 + clause.length <= maxChars) {
        sub += ' ' + clause;
      } else {
        chunks.push(sub.trim());
        sub = clause;
      }
    }
    if (sub.trim()) {
      // Last resort: split by word boundary
      let rest = sub.trim();
      while (rest.length > maxChars) {
        const cut = rest.lastIndexOf(' ', maxChars);
        const idx = cut > Math.floor(maxChars * 0.4) ? cut : maxChars;
        chunks.push(rest.slice(0, idx).trim());
        rest = rest.slice(idx).trim();
      }
      if (rest) chunks.push(rest);
    }
  };

  for (const sentence of sentences) {
    if (!sentence.trim()) continue;
    if (!current) {
      if (sentence.length > maxChars) {
        pushPart(sentence);
      } else {
        current = sentence;
      }
    } else if (current.length + 1 + sentence.length <= maxChars) {
      current += ' ' + sentence;
    } else {
      chunks.push(current.trim());
      if (sentence.length > maxChars) {
        pushPart(sentence);
        current = '';
      } else {
        current = sentence;
      }
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/**
 * Compute 2nd-order Butterworth low-pass biquad coefficients (matches scipy.signal.butter(2, fc/(sr/2))).
 */
function butterworthLowPass2(sampleRate: number, cutoffHz: number): {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
} {
  const wc = Math.tan((Math.PI * cutoffHz) / sampleRate);
  const wc2 = wc * wc;
  const k = Math.SQRT2 * wc;
  const norm = 1 / (1 + k + wc2);
  return {
    b0: wc2 * norm,
    b1: 2 * wc2 * norm,
    b2: wc2 * norm,
    a1: 2 * (wc2 - 1) * norm,
    a2: (1 - k + wc2) * norm,
  };
}

/**
 * Apply OpenUltron's metallic voice FX chain to mono Float32 PCM samples.
 * amount: 0 = clean, 1 = default Ultron, 2 = heavy metallic.
 */
export function applyUltronFx(
  input: Float32Array,
  sampleRate: number,
  amount = 1
): Float32Array {
  const k = Number.isFinite(amount) ? Math.max(0, Math.min(2.5, amount)) : 1;
  const len = input.length;
  if (len === 0 || k <= 0) {
    return Float32Array.from(input);
  }

  // 1) Subtle hollow resonance comb filter (~118 Hz, d = sr * 0.0085, fb = 0.24 to avoid tinny robotic buzz)
  const combDelay = Math.max(1, Math.floor(sampleRate * 0.0085));
  const comb = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const delayed = i >= combDelay ? comb[i - combDelay] : 0;
    comb[i] = input[i] + 0.24 * delayed;
  }

  // 2) Subtle room doubling echo (21 ms)
  const lateDelay = Math.max(1, Math.floor(sampleRate * 0.021));

  // 3) 260 Hz 2nd-order Butterworth low-pass warmth
  const lp = butterworthLowPass2(sampleRate, Math.min(260, sampleRate * 0.45));
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;

  // 4) Gentle harmonic warmth with minimal 46 Hz ring modulation (prevents harsh Dalek/robot buzz)
  const out = new Float32Array(len);
  const ringStep = (2 * Math.PI * 46) / sampleRate;
  let sumSq = 0;
  let peak = 0;

  for (let i = 0; i < len; i++) {
    const x0 = input[i];
    const low = lp.b0 * x0 + lp.b1 * x1 + lp.b2 * x2 - lp.a1 * y1 - lp.a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = low;

    const late = i >= lateDelay ? input[i - lateDelay] : 0;
    const ring = x0 * Math.sin(ringStep * i);
    const sample = x0 + k * (0.16 * comb[i] + 0.12 * late + 0.42 * low + 0.035 * ring);
    out[i] = sample;
    sumSq += sample * sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  // Normalize gently using RMS target so one loud syllable never makes the whole sentence go quiet,
  // then soft-clip peaks smoothly with tanh to avoid harsh distortion or hard clipping.
  const rms = Math.sqrt(sumSq / len);
  const targetRmsGain = rms > 1e-5 ? 0.24 / rms : 1;
  const maxPeakGain = peak > 1e-6 ? 1.35 / peak : 1;
  const gain = Math.min(targetRmsGain, maxPeakGain, 3.0);

  const fadeInSamples = Math.min(len, Math.floor(sampleRate * 0.008)); // 8ms
  const fadeOutSamples = Math.min(len, Math.floor(sampleRate * 0.024)); // 24ms

  for (let i = 0; i < len; i++) {
    let s = Math.tanh(out[i] * gain) * 0.9;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      s *= i / fadeInSamples;
    }
    if (fadeOutSamples > 0 && i >= len - fadeOutSamples) {
      s *= (len - 1 - i) / fadeOutSamples;
    }
    out[i] = s === 0 ? 0 : s;
  }
  return out;
}

/**
 * Wrap headerless PCM16 mono bytes in a standard RIFF WAVE container.
 */
export function wrapPcm16AsWav(pcmBytes: Uint8Array, sampleRate = 24000, channels = 1): Uint8Array {
  const byteLen = pcmBytes.byteLength - (pcmBytes.byteLength % 2);
  const outBuf = new ArrayBuffer(44 + byteLen);
  const outView = new DataView(outBuf);
  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) outView.setUint8(pos + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  outView.setUint32(4, 36 + byteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  outView.setUint32(16, 16, true);
  outView.setUint16(20, 1, true);
  outView.setUint16(22, channels, true);
  outView.setUint32(24, sampleRate, true);
  outView.setUint32(28, sampleRate * channels * 2, true);
  outView.setUint16(32, channels * 2, true);
  outView.setUint16(34, 16, true);
  writeStr(36, 'data');
  outView.setUint32(40, byteLen, true);

  new Uint8Array(outBuf, 44).set(pcmBytes.subarray(0, byteLen));
  return new Uint8Array(outBuf);
}

/**
 * Parse a standard PCM16 RIFF WAV (or wrap raw PCM16 if headerless), apply OpenUltron's
 * metallic FX, and rebuild a clean mono 16-bit PCM WAV.
 */
export function applyUltronFxToWav(wavBytes: Uint8Array, amount = 1): Uint8Array {
  if (wavBytes.byteLength < 44) return wavBytes;

  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));

  const sourceBytes = riff === 'RIFF' && wave === 'WAVE' ? wavBytes : wrapPcm16AsWav(wavBytes, 24000, 1);
  if (amount <= 0) return sourceBytes;

  const srcView = new DataView(sourceBytes.buffer, sourceBytes.byteOffset, sourceBytes.byteLength);
  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= sourceBytes.byteLength) {
    const chunkId = String.fromCharCode(
      srcView.getUint8(offset),
      srcView.getUint8(offset + 1),
      srcView.getUint8(offset + 2),
      srcView.getUint8(offset + 3)
    );
    const chunkSize = srcView.getUint32(offset + 4, true);
    const chunkStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkStart + 16 <= sourceBytes.byteLength) {
      audioFormat = srcView.getUint16(chunkStart, true);
      channels = srcView.getUint16(chunkStart + 2, true);
      sampleRate = srcView.getUint32(chunkStart + 4, true);
      bitsPerSample = srcView.getUint16(chunkStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = chunkStart;
      // Some streaming WAV encoders write chunkSize = 0xFFFFFFFF; clamp cleanly to actual length
      dataSize =
        chunkSize === 0xffffffff || chunkSize === 0
          ? sourceBytes.byteLength - chunkStart
          : Math.min(chunkSize, sourceBytes.byteLength - chunkStart);
      break;
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || dataOffset < 0 || dataSize < 2 || channels < 1) {
    return sourceBytes;
  }

  const frameCount = Math.floor(dataSize / (2 * channels));
  const mono = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    const base = dataOffset + i * 2 * channels;
    for (let c = 0; c < channels; c++) {
      sum += srcView.getInt16(base + c * 2, true) / 32768;
    }
    mono[i] = sum / channels;
  }

  const processed = applyUltronFx(mono, sampleRate, amount);

  // Build clean mono 16-bit PCM WAV header + payload
  const pcmByteLen = processed.length * 2;
  const outBuf = new ArrayBuffer(44 + pcmByteLen);
  const outView = new DataView(outBuf);
  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) outView.setUint8(pos + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  outView.setUint32(4, 36 + pcmByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  outView.setUint32(16, 16, true); // PCM fmt chunk size
  outView.setUint16(20, 1, true); // PCM format
  outView.setUint16(22, 1, true); // mono
  outView.setUint32(24, sampleRate, true);
  outView.setUint32(28, sampleRate * 2, true); // byte rate
  outView.setUint16(32, 2, true); // block align
  outView.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  outView.setUint32(40, pcmByteLen, true);

  for (let i = 0; i < processed.length; i++) {
    const clamped = Math.max(-1, Math.min(1, processed[i]));
    outView.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Uint8Array(outBuf);
}
