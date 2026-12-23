// Rates how common each built-in answer is among American players (tier 1-5)
// and saves the result to tiers.json, so list answers get a depth bonus with no
// API call during the game. Run after editing questions.js:  npm run rate
// Only questions or answers missing from tiers.json are rated (pass --all to redo everything).
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { QUESTIONS } from '../questions.js';
import { RATING_GUIDE } from '../judge.js';

const OUT = fileURLToPath(new URL('../tiers.json', import.meta.url));
const all = process.argv.includes('--all');
const tiers = !all && existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};

const Ratings = z.object({
  ratings: z.array(z.object({ answer: z.string(), tier: z.number().int().min(1).max(5) })),
});
const client = new Anthropic({ timeout: 120_000, maxRetries: 2 });

const BATCH = 90; // answers per request

async function rate(q) {
  const labels = [...new Set(q.answers.map((a) => a.split('|')[0]))];
  const known = tiers[q.prompt] || {};
  const todo = labels.filter((l) => !known[l]);
  if (!todo.length) return;
  tiers[q.prompt] = known;
  const batches = [];
  for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
  await Promise.all(batches.map((b) => rateBatch(q, b, known)));
  console.log(`${q.prompt}: rated ${todo.length}`);
}

async function rateBatch(q, todo, known) {
  const res = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'medium', format: betaZodOutputFormat(Ratings) },
    system: RATING_GUIDE + '\nRate every answer given, copying "answer" exactly.',
    messages: [{ role: 'user', content: `Prompt: ${q.prompt}\nAnswers:\n${todo.map((a, i) => `${i + 1}. ${a}`).join('\n')}` }],
  });
  const got = res.parsed_output?.ratings || [];
  for (const [i, label] of todo.entries()) {
    const r = got.find((x) => x.answer === label) || got[i];
    if (r) known[label] = r.tier;
  }
}

await Promise.all(QUESTIONS.map(rate));
// Keep only current questions and answers.
const clean = {};
for (const q of QUESTIONS) {
  const labels = new Set(q.answers.map((a) => a.split('|')[0]));
  clean[q.prompt] = Object.fromEntries(Object.entries(tiers[q.prompt] || {}).filter(([l]) => labels.has(l)));
}
writeFileSync(OUT, JSON.stringify(clean, null, 1) + '\n');
const missing = QUESTIONS.flatMap((q) => q.answers.map((a) => a.split('|')[0]).filter((l) => !clean[q.prompt][l]));
console.log(missing.length ? `Still missing ${missing.length}: ${missing.join(', ')}` : 'All answers rated.');
