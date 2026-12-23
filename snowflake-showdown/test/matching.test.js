import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, matchAnswer, clusterAnswers, pointsFor } from '../matching.js';
import { QUESTIONS } from '../questions.js';

const q = (p) => buildIndex(QUESTIONS.find((x) => x.prompt.includes(p)).answers);

test('matches exact, aliases, typos, plurals, articles', () => {
  const r = q('Christmas character');
  assert.equal(matchAnswer(r, 'rudolf'), 'Rudolph');
  assert.equal(matchAnswer(r, 'Blitzen!'), 'Blitzen');
  assert.equal(matchAnswer(r, 'Donder'), 'Donner');
  assert.equal(matchAnswer(r, 'prancr'), 'Prancer');
  assert.equal(matchAnswer(r, 'Darth Vader'), null);
  const m = q('Christmas movie');
  assert.equal(matchAnswer(m, 'the grinch'), 'How the Grinch Stole Christmas');
  assert.equal(matchAnswer(m, 'Nightmare before xmas'), null);
  assert.equal(matchAnswer(m, 'its a wonderful life'), "It's a Wonderful Life");
  assert.equal(matchAnswer(m, 'polar expres'), 'The Polar Express');
  const t = q('hang on');
  assert.equal(matchAnswer(t, 'candy cane'), 'Candy canes');
  assert.equal(matchAnswer(t, 'baubles'), 'Ornaments|ornament|baubles|bauble|balls|glass balls'.split('|')[0]);
  const s = q('Santa is called');
  assert.equal(matchAnswer(s, 'pere noel'), 'Père Noël');
});

test('clusters and scoring', () => {
  const cl = clusterAnswers([
    { pid: 'a', raw: 'Rudolph', canonical: 'Rudolph' },
    { pid: 'b', raw: 'rudolf', canonical: 'Rudolph' },
    { pid: 'c', raw: 'socks', canonical: null },
    { pid: 'd', raw: 'Sock', canonical: null },
    { pid: 'e', raw: 'coal', canonical: null },
  ]);
  assert.equal(cl.length, 3);
  assert.deepEqual(cl.map((c) => c.pids.length), [2, 2, 1]);
  assert.equal(pointsFor(1), 1000);
  assert.equal(pointsFor(2), 500);
  assert.equal(pointsFor(3), 330);
});

test('look-alike wrong answers are not accepted as typos', () => {
  const index = (p) => { const x = QUESTIONS.find((y) => y.prompt.includes(p)); return buildIndex(x.answers, x.not, x.closed); };
  assert.equal(matchAnswer(index('falls in summer'), 'Gambia'), null);
  assert.equal(matchAnswer(index('falls in summer'), 'Zambia'), 'Zambia');
  assert.equal(matchAnswer(index('falls in summer'), 'Austria'), null);
  assert.equal(matchAnswer(index('falls in summer'), 'Austrailia'), 'Australia');
  assert.equal(matchAnswer(index('public holiday'), 'North Korea'), null);
  assert.equal(matchAnswer(index('public holiday'), 'Gambia'), 'Gambia');
  assert.equal(matchAnswer(index('evergreen'), 'Larch'), null);
  assert.equal(matchAnswer(index('Hallmark'), 'A Christmas Carol'), null);
  assert.equal(matchAnswer(index('Hallmark'), 'Single All the Way'), null);
  assert.equal(matchAnswer(index('Hallmark'), 'Deck the Halls'), null);
  assert.equal(matchAnswer(index('Hallmark'), 'The Knight Before Christmas'), null);
  assert.equal(matchAnswer(index('Hallmark'), 'Christmas in Tulsa'), null);
  assert.equal(matchAnswer(index('Hallmark'), 'Mingle All the Way'), 'Mingle All the Way');
  assert.equal(matchAnswer(index('Name a Christmas album'), 'The Twelve Days of Christmas'), null);
  assert.equal(matchAnswer(index('Name a Christmas album'), 'Holly Jolly Christmas'), 'Have a Holly Jolly Christmas');
});
