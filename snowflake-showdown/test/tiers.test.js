import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { QUESTIONS } from '../questions.js';

test('every built-in answer has a commonness tier (run `npm run rate` after editing questions)', () => {
  const tiers = JSON.parse(readFileSync(new URL('../tiers.json', import.meta.url), 'utf8'));
  const missing = QUESTIONS.flatMap((q) =>
    q.answers.map((a) => a.split('|')[0]).filter((label) => ![1, 2, 3, 4, 5].includes(tiers[q.prompt]?.[label])).map((l) => `${q.prompt}: ${l}`)
  );
  assert.deepEqual(missing, []);
});
