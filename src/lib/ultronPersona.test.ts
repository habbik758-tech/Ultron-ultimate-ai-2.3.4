import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ULTRON_DISLIKES,
  DEFAULT_ULTRON_LIKES,
  buildDislikesReply,
  buildIntroLine,
  buildLikesReply,
  buildStatusLine,
  buildThanksLine,
  pickSignatureDialogue,
} from './ultronPersona.ts';
import { matchInstantCommand } from '../utils/instantCommands.ts';

test('pickSignatureDialogue returns localized line deterministically when seeded', () => {
  const hiLine = pickSignatureDialogue('Hindi', 0);
  const enLine = pickSignatureDialogue('English', 0);
  const hgLine = pickSignatureDialogue('Hinglish', 0);
  assert.ok(hiLine.length > 10);
  assert.ok(enLine.length > 10);
  assert.ok(hgLine.length > 10);
  assert.notEqual(hiLine, enLine);
  assert.equal(pickSignatureDialogue('Hinglish', 2), pickSignatureDialogue('Hinglish', 2));
});

test('buildIntroLine, buildStatusLine, and buildThanksLine include callMe address', () => {
  assert.match(buildIntroLine('Hinglish', 'boss'), /boss/i);
  assert.match(buildStatusLine('English', 'captain'), /captain/i);
  assert.match(buildThanksLine('Hindi', 'सर'), /सर/);
});

test('buildLikesReply and buildDislikesReply fall back to defaults when lists are empty', () => {
  const likesReply = buildLikesReply([], 'English', 'sir');
  const dislikesReply = buildDislikesReply([], 'English', 'sir');
  assert.ok(likesReply.includes(DEFAULT_ULTRON_LIKES[0]));
  assert.ok(dislikesReply.includes(DEFAULT_ULTRON_DISLIKES[0]));
});

test('matchInstantCommand handles dislikes before likes accurately', () => {
  const persona = {
    language: 'Hinglish' as const,
    callMe: 'boss',
    likes: ['Fast local commands'],
    dislikes: ['Loud background TV'],
  };

  const dislikeRes = matchInstantCommand('tumhe kya pasand nahi hai?', new Date(), persona);
  assert.equal(dislikeRes.handled, true);
  if (dislikeRes.handled && dislikeRes.type === 'answer') {
    assert.ok(dislikeRes.reply.includes('Loud background TV'));
    assert.ok(!dislikeRes.reply.includes('Fast local commands'));
  } else {
    assert.fail('Expected dislike answer');
  }

  const likeRes = matchInstantCommand('tumhe kya pasand hai?', new Date(), persona);
  assert.equal(likeRes.handled, true);
  if (likeRes.handled && likeRes.type === 'answer') {
    assert.ok(likeRes.reply.includes('Fast local commands'));
    assert.ok(!likeRes.reply.includes('Loud background TV'));
  } else {
    assert.fail('Expected like answer');
  }
});

test('matchInstantCommand handles intro, dialogue, status, and thanks without stealing normal queries', () => {
  const persona = { language: 'Hinglish' as const, callMe: 'sir' };

  assert.equal(matchInstantCommand('tum kaun ho', new Date(), persona).handled, true);
  assert.equal(matchInstantCommand('dialogue sunao', new Date(), persona).handled, true);
  assert.equal(matchInstantCommand('kaise ho?', new Date(), persona).handled, true);
  assert.equal(matchInstantCommand('shukriya!', new Date(), persona).handled, true);

  // Regular questions must NOT be hijacked
  assert.equal(
    matchInstantCommand('who are you going to tell about the meeting tomorrow?', new Date(), persona).handled,
    false
  );
  assert.equal(
    matchInstantCommand('explain quantum computing in short', new Date(), persona).handled,
    false
  );
  assert.equal(
    matchInstantCommand('thanks for checking my email, now draft a reply to Rahul', new Date(), persona).handled,
    false
  );
});
