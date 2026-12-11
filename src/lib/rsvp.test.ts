import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_WPM,
  MAX_WPM,
  DEFAULT_WPM,
  clampWpm,
  getOrpIndex,
  splitWordByOrp,
  getDynamicWordFontSize,
  calculateWordDelayMs,
  calculateRampedWpm,
  estimateRemainingSeconds,
  formatTimeRemaining,
  calculateProgressPercent,
} from './rsvp';

test('clampWpm enforces 120 to 500 hard cap', () => {
  assert.equal(clampWpm(50), MIN_WPM);
  assert.equal(clampWpm(120), 120);
  assert.equal(clampWpm(250), DEFAULT_WPM);
  assert.equal(clampWpm(500), MAX_WPM);
  assert.equal(clampWpm(900), MAX_WPM);
  assert.equal(clampWpm(Number.NaN), DEFAULT_WPM);
});

test('getOrpIndex and splitWordByOrp anchor optimal letter ignoring punctuation and trailing hyphens', () => {
  assert.equal(getOrpIndex('I'), 0);
  assert.equal(getOrpIndex('read'), 1); // r[e]ad
  assert.equal(getOrpIndex('word-'), 1); // w[o]rd-
  assert.equal(getOrpIndex('reading'), 2); // re[a]ding
  assert.equal(getOrpIndex('comprehension'), 3); // com[p]rehension
  assert.equal(getOrpIndex('extraordinarily'), 4); // extr[a]ordinarily

  const quoted = splitWordByOrp('“focus”');
  assert.equal(quoted.before, '“f');
  assert.equal(quoted.orp, 'o');
  assert.equal(quoted.after, 'cus”');
});

test('getDynamicWordFontSize preserves normal words and gently scales down 13+ char words', () => {
  assert.equal(getDynamicWordFontSize('reading', 52), 52);
  assert.equal(getDynamicWordFontSize('twelveletter', 52), 52);
  const len13 = getDynamicWordFontSize('comprehension', 52);
  const len18 = getDynamicWordFontSize('neurophysiological', 52);
  assert.ok(len13 < 52 && len13 >= 44, `13-char word should scale down subtly, got ${len13}`);
  assert.ok(len18 < len13 && len18 >= 22, `18-char word should scale down further, got ${len18}`);
});

test('calculateWordDelayMs scales proportionally for 8+ char words (+15% to +35%) when Smart Pauses is on', () => {
  const plain = calculateWordDelayMs('word', 250, true); // 240ms
  assert.equal(plain, 240);

  const eightChar = calculateWordDelayMs('remember', 250, true); // +15% -> ~276ms
  const elevenChar = calculateWordDelayMs('information', 250, true); // +25% -> ~300ms
  const fifteenChar = calculateWordDelayMs('extraordinarily', 250, true); // +35% -> ~324ms
  const comma = calculateWordDelayMs('word,', 250, true);
  const period = calculateWordDelayMs('word.', 250, true);
  const noSmart = calculateWordDelayMs('comprehension.', 250, false);

  assert.equal(eightChar, 276);
  assert.ok(elevenChar > eightChar, '11-char word should dwell longer than 8-char word');
  assert.equal(fifteenChar, 324);
  assert.ok(comma > plain, 'comma delay should exceed plain word delay');
  assert.ok(period > comma, 'period delay should exceed comma delay');
  assert.equal(noSmart, 240, 'smartPauses=false should use uniform base delay');
});

test('calculateRampedWpm steps smoothly up to target WPM capped at 500', () => {
  assert.equal(calculateRampedWpm(0, 180, 360, 100), 180);
  assert.equal(calculateRampedWpm(50, 180, 360, 100), 270);
  assert.equal(calculateRampedWpm(100, 180, 360, 100), 360);
  assert.equal(calculateRampedWpm(200, 180, 900, 100), 500);
});

test('estimateRemainingSeconds and progress percentage calculations', () => {
  assert.equal(estimateRemainingSeconds(0, 250, true), 0);
  assert.equal(estimateRemainingSeconds(250, 250, false), 60);
  assert.ok(estimateRemainingSeconds(250, 250, true) > 60);
  assert.equal(formatTimeRemaining(0), 'Done');
  assert.equal(formatTimeRemaining(45), '< 1 min left');
  assert.equal(formatTimeRemaining(180), '3 min left');
  assert.equal(formatTimeRemaining(3900), '1h 5m left');

  assert.equal(calculateProgressPercent(0, 100), 0);
  assert.equal(calculateProgressPercent(99, 100), 100);
  assert.equal(calculateProgressPercent(50, 101), 50);
});
