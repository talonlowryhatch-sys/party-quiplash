import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS } from '../questions.js';
import { pickQuestions, markPlayed, cleanPlayed } from '../picker.js';

test('back-to-back games share no questions until the list runs out', () => {
  for (let trial = 0; trial < 200; trial++) {
    let played = [];
    const games = Math.floor(QUESTIONS.length / 7);
    for (let g = 0; g < games; g++) {
      const picks = pickQuestions(QUESTIONS, played, 7).map((q) => q.prompt);
      assert.equal(new Set(picks).size, 7);
      assert.ok(picks.every((p) => !played.includes(p)));
      for (const p of picks) played = markPlayed(played, p);
    }
  }
});

test('when new questions run out, the ones played longest ago come back first', () => {
  const qs = ['a', 'b', 'c', 'd'].map((prompt) => ({ prompt }));
  assert.deepEqual(pickQuestions(qs, ['b', 'c', 'a'], 3).map((q) => q.prompt), ['d', 'b', 'c']);
  assert.deepEqual(markPlayed(['b', 'c', 'a'], 'b'), ['c', 'a', 'b']);
});

test('a played list from the browser is cleaned', () => {
  const qs = [{ prompt: 'a' }, { prompt: 'b' }];
  assert.deepEqual(cleanPlayed(qs, ['a', 'a', 'gone', 5]), ['a']);
  assert.deepEqual(cleanPlayed(qs, 'nope'), []);
});
