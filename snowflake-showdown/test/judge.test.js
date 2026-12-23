import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeAnswers, _setClient } from '../judge.js';

const q = { prompt: 'Name a Christmas movie', answers: ['Elf', 'Home Alone'] };

function fakeClient(reply, calls = []) {
  return { beta: { messages: { parse: async (params) => { calls.push(params); return reply(params); } } } };
}

test('sends one batched request and maps verdicts', async () => {
  const calls = [];
  _setClient(fakeClient(() => ({
    stop_reason: 'end_turn',
    parsed_output: { verdicts: [
      { answer: 'Jingle Jangle', valid: true, canonical: 'Jingle Jangle: A Christmas Journey', reason: '2020 Netflix Christmas musical' },
      { answer: 'Toy Story', valid: false, canonical: 'Toy Story', reason: 'Not a Christmas movie' },
    ] },
  }), calls));
  const out = await judgeAnswers(q, ['Jingle Jangle', 'Toy Story', 'toy story!'], { force: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, 'claude-opus-5-5');
  assert.match(calls[0].messages[0].content, /1\. Jingle Jangle\n2\. Toy Story$/);
  assert.equal(out.get('jinglejangle').valid, true);
  assert.equal(out.get('jinglejangle').canonical, 'Jingle Jangle: A Christmas Journey');
  assert.equal(out.get('toystory').valid, false);

  // Cached: same answers again make no new request.
  await judgeAnswers(q, ['jingle jangle'], { force: true });
  assert.equal(calls.length, 1);
});

test('refusal or errors leave answers unchecked instead of throwing', async () => {
  _setClient(fakeClient(() => ({ stop_reason: 'refusal', stop_details: { category: null }, parsed_output: null })));
  assert.equal((await judgeAnswers(q, ['Krampus'], { force: true })).size, 0);
  _setClient(fakeClient(() => { throw new Error('network down'); }));
  assert.equal((await judgeAnswers(q, ['Krampus'], { force: true })).size, 0);
});

test('a closed question rejects anything not on its list, even if Claude approves it', async () => {
  const closed = { prompt: 'Name a Hallmark Christmas movie', closed: true, answers: ['Crown for Christmas', 'Snow Bride'] };
  _setClient(fakeClient(() => ({ stop_reason: 'end_turn', parsed_output: { verdicts: [
    { answer: 'Crown Xmas', valid: true, canonical: 'crown for christmas', reason: '2015 movie', tier: 3 },
    { answer: 'Mistletoe Mayor', valid: true, canonical: 'The Mistletoe Mayor', reason: 'Sounds right', tier: 5 },
  ] } })));
  const out = await judgeAnswers(closed, ['Crown Xmas', 'Mistletoe Mayor'], { force: true });
  assert.equal(out.get('crownxma').canonical, 'Crown for Christmas');
  assert.equal(out.get('mistletoemayor').valid, false);
});
