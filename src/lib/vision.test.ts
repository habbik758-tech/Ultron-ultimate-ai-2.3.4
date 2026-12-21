import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisionContextSummary,
  buildVisionSpeakText,
  detectDocumentIntent,
  detectOcrIntent,
  parseVisionAnalysis,
} from './vision.ts';

test('parseVisionAnalysis parses full structured JSON with activities, reasoning, documentInfo, comparison, and confidence', () => {
  const raw = JSON.stringify({
    summary: 'Two screenshots compared showing layout changes.',
    sceneContext: 'Digital UI comparison on dark background',
    overallConfidence: 'high',
    happening: 'The second version replaced the red standby ring with an active waveform.',
    entities: [
      { label: 'Person', category: 'person', details: 'Seated, hands on keyboard', confidence: 'confirmed' },
      { label: 'Laptop', category: 'object', details: 'Open on desk', confidence: 'confirmed' },
      { label: 'Dark liquid in mug', category: 'object', details: 'Likely coffee or tea', confidence: 'uncertain' },
    ],
    relationships: [
      {
        subject: 'Person',
        relation: 'typing on',
        object: 'Laptop',
        evidence: 'Both hands rest on the open laptop keyboard',
      },
    ],
    activities: [
      { actor: 'Person', action: 'typing', evidence: 'Fingers positioned on keys', confidence: 'confirmed' },
    ],
    reasoningSteps: [
      { step: 'User is likely working indoors', evidence: 'Artificial desk lamp lighting and wall visible' },
    ],
    confirmedObservations: [
      { claim: 'Laptop is open and turned on', evidence: 'Screen glow is visible on hands' },
    ],
    uncertainGuesses: [
      { guess: 'Mug may contain coffee', reason: 'Dark liquid partially shadowed' },
    ],
    ocrText: 'TOTAL: Rs 450\nDATE: 20/12/2026',
    documentInfo: {
      docType: 'Receipt',
      title: 'Cafe Bill',
      language: 'English',
      keyFields: [{ key: 'Total', value: 'Rs 450', confidence: 'confirmed' }],
      summary: 'Simple printed cafe receipt.',
    },
    comparison: {
      overview: 'Image 2 activates the waveform display compared to Image 1.',
      similarities: ['Same dark window frame'],
      differences: [
        { aspect: 'Center orb', imageA: 'Static red ring', imageB: 'Animated waveform', evidence: 'Visible center graphic' },
      ],
      changes: ['CPU label increased from 12% to 97%'],
    },
    clarifyingQuestion: 'Should I check the smaller footer label too?',
    suggestedQuestions: ['What changed most?', 'Read the date again'],
    reply: 'Image 2 switches from standby to active waveform mode.',
  });

  const parsed = parseVisionAnalysis(raw, {
    mode: 'compare',
    modelUsed: 'gemini-helium',
    latencyMs: 1420,
    imageCount: 2,
  });
  assert.equal(parsed.overallConfidence, 'high');
  assert.equal(parsed.sceneContext, 'Digital UI comparison on dark background');
  assert.equal(parsed.activities?.length, 1);
  assert.equal(parsed.activities?.[0].action, 'typing');
  assert.equal(parsed.reasoningSteps?.length, 1);
  assert.equal(parsed.documentInfo?.docType, 'Receipt');
  assert.equal(parsed.documentInfo?.keyFields[0].value, 'Rs 450');
  assert.equal(parsed.comparison?.differences.length, 1);
  assert.equal(parsed.comparison?.changes[0], 'CPU label increased from 12% to 97%');
  assert.equal(parsed.imageCount, 2);
});

test('parseVisionAnalysis strips markdown code fences and sanitizes unknown categories and confidence', () => {
  const raw =
    '```json\n{"summary":"A dog outside near a gate.","overallConfidence":"maybe","entities":[{"label":"Dog","category":"animal","details":"Brown fur","confidence":"confirmed"},{"label":"Shadow","category":"invalid_cat","details":"","confidence":"guess"}]}\n```';
  const parsed = parseVisionAnalysis(raw);
  assert.equal(parsed.summary, 'A dog outside near a gate.');
  assert.equal(parsed.overallConfidence, undefined);
  assert.equal(parsed.entities[0].category, 'animal');
  assert.equal(parsed.entities[1].category, 'object');
  assert.equal(parsed.entities[1].confidence, 'confirmed');
});

test('parseVisionAnalysis falls back cleanly for plain text without inventing fake entities', () => {
  const parsed = parseVisionAnalysis('This photo shows a street sign in daylight.');
  assert.equal(parsed.summary, 'This photo shows a street sign in daylight.');
  assert.equal(parsed.entities.length, 0);
  assert.equal(parsed.relationships.length, 0);
  assert.equal(parsed.activities?.length, 0);
  assert.equal(parsed.reasoningSteps?.length, 0);
  assert.equal(parsed.documentInfo, null);
  assert.equal(parsed.comparison, null);
});

test('detectOcrIntent and detectDocumentIntent match English, Hinglish, and Hindi prompts', () => {
  assert.equal(detectOcrIntent('Please read the text on this board'), true);
  assert.equal(detectOcrIntent('Is photo me kya likha hai padho'), true);
  assert.equal(detectOcrIntent('इस फोटो में क्या लिखा है'), true);
  assert.equal(detectOcrIntent('How many dogs are playing?', 'scene'), false);
  assert.equal(detectDocumentIntent('Check this receipt total'), true);
  assert.equal(detectDocumentIntent('इस रसीद को पढ़ो'), true);
  assert.equal(detectDocumentIntent('Anything', 'document'), true);
  assert.equal(detectDocumentIntent('Nice sunset'), false);
});

test('buildVisionContextSummary includes scene context, activities, document, comparison, and OCR', () => {
  const summary = buildVisionContextSummary({
    summary: 'Two people standing outside a shop.',
    sceneContext: 'Outdoor storefront in daylight',
    happening: 'One person points toward the menu board.',
    entities: [{ label: 'Menu board', category: 'object', details: '', confidence: 'confirmed' }],
    activities: [{ actor: 'Person A', action: 'pointing', evidence: 'Raised arm', confidence: 'confirmed' }],
    relationships: [{ subject: 'Person A', relation: 'pointing at', object: 'Menu board', evidence: 'Extended arm' }],
    uncertainGuesses: [{ guess: 'Time of day may be late afternoon', reason: 'Warm light' }],
    documentInfo: { docType: 'Menu', title: 'Chai Stall', language: 'English', keyFields: [], summary: '' },
    comparison: { overview: 'Second frame has more customers.', similarities: [], differences: [], changes: [] },
    ocrText: 'CHAI Rs 20',
  });
  assert.match(summary, /Outdoor storefront in daylight/);
  assert.match(summary, /Person A: pointing/);
  assert.match(summary, /Prior document: Menu Chai Stall/);
  assert.match(summary, /Prior comparison: Second frame has more customers/);
  assert.match(summary, /CHAI Rs 20/);
});

test('buildVisionSpeakText appends clarifying question and OCR text without duplication', () => {
  const text = buildVisionSpeakText({
    summary: 'A bottle label.',
    entities: [],
    relationships: [],
    happening: '',
    confirmedObservations: [],
    uncertainGuesses: [],
    ocrText: 'EXP 12/2027',
    clarifyingQuestion: 'Should I focus on the ingredients side?',
    suggestedQuestions: [],
    reply: 'I see a bottle label.',
  });
  assert.match(text, /I see a bottle label\./);
  assert.match(text, /EXP 12\/2027/);
  assert.match(text, /Should I focus on the ingredients side\?/);
});
