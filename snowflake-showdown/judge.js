// AI answer checking. Answers already on a question's built-in list are scored
// instantly; everything else is sent to Claude in one batch per round, which
// decides whether each one is a real, correct answer to the prompt.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { compact } from './matching.js';

const MODEL = 'claude-opus-5-5';

// How common an answer is among American players. Shared with scripts/rate-answers.mjs,
// which rates the built-in lists ahead of time, so both use the same scale.
export const RATING_GUIDE = `Rate how common each answer is in a party game played by American adults at a U.S. company.
Imagine surveying 100 typical American adults and asking each for one answer to the prompt, Family Feud style.
tier 1 = one of the top answers most people say first; 2 = common; 3 = moderately common; 4 = uncommon but known; 5 = rare, few Americans would think of it.
Judge from an American point of view: an answer that is common in another country but rarely known in the U.S. is rare here.`;

const Verdicts = z.object({
  verdicts: z.array(
    z.object({
      answer: z.string().describe('The player answer exactly as given'),
      valid: z.boolean().describe('True only if it is a real, factually correct answer to the prompt'),
      canonical: z.string().describe('Standard, properly spelled name of the thing; reuse an example label when it is the same thing'),
      reason: z.string().describe('At most 12 words, shown to players'),
      tier: z.number().int().min(1).max(5).describe('How common this answer is among Americans (only meaningful when valid)'),
    })
  ),
});

const SYSTEM = `You are the answer judge for a Christmas trivia party game played at a workplace.
Each round has a prompt such as "Name one of Santa's reindeer". Players type short answers, and an answer scores only if it is a real, correct answer to the prompt.

Judge each answer:
- valid: true only if the answer names something real that genuinely fits the prompt. Be lenient about spelling, capitalization, abbreviations, missing articles, and partial titles that clearly identify one thing (e.g. "polar express" for "The Polar Express").
- valid: false for jokes, made-up things, wrong facts, things that only loosely relate to Christmas, vague non-answers ("stuff", "a movie"), or answers that do not fit the category.
- canonical: the standard, correctly spelled name, so that two players who typed the same thing in different ways get grouped together. If the answer is the same thing as one of the example accepted answers, use that example's label exactly.
- reason: a short, friendly note players will see, such as "Released in 1983, set at Christmas" or "Not a reindeer, Grinch's dog".

- tier: for valid answers, how common the answer is:
${RATING_GUIDE}

Return one verdict per player answer, in the same order, with "answer" copied exactly.`;

let client = null;
let disabledReason = null;
const cache = new Map(); // `${prompt}|${compact(answer)}` -> verdict

// Best-effort check for credentials the SDK will pick up.
function credentialsLikely() {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true;
  return existsSync(path.join(homedir(), '.config', 'anthropic'));
}

export function aiStatus() {
  if (process.env.SNOWFLAKE_AI === 'off') return { enabled: false, reason: 'Turned off (SNOWFLAKE_AI=off)' };
  if (disabledReason) return { enabled: false, reason: disabledReason };
  if (!credentialsLikely()) return { enabled: false, reason: 'No Claude API credentials found' };
  return { enabled: true, reason: null };
}

function getClient() {
  if (!client) client = new Anthropic({ timeout: 25_000, maxRetries: 1 });
  return client;
}

// For tests: swap in a fake client.
export function _setClient(c) {
  client = c;
  disabledReason = null;
  cache.clear();
}

/**
 * question: { prompt, answers }  raws: string[] of answers not found on the list.
 * Returns Map<compactAnswer, { valid, canonical, reason }>. Never throws; on any
 * failure the returned map simply lacks entries and the host can decide by hand.
 */
export async function judgeAnswers(question, raws, { force = false, timeoutMs } = {}) {
  const out = new Map();
  const todo = [];
  for (const raw of raws) {
    const key = compact(raw);
    if (!key || out.has(key)) continue;
    const hit = cache.get(`${question.prompt}|${key}`);
    if (hit) out.set(key, hit);
    else if (!todo.some((r) => compact(r) === key)) todo.push(raw);
  }
  if (!todo.length || (!force && !aiStatus().enabled)) return out;

  const examples = (question.answers || []).map((a) => a.split('|')[0]).slice(0, 60);
  const user = [
    `Prompt: ${question.prompt}`,
    `Example accepted answers (not a complete list): ${examples.join('; ')}`,
    'Player answers to judge:',
    ...todo.map((r, i) => `${i + 1}. ${r}`),
  ].join('\n');

  try {
    const res = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Verdicts) },
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
    }, timeoutMs ? { timeout: timeoutMs, maxRetries: 0 } : undefined);
    if (res.stop_reason === 'refusal') {
      console.warn('[judge] request declined:', res.stop_details?.category);
      return out;
    }
    const verdicts = res.parsed_output?.verdicts || [];
    todo.forEach((raw, i) => {
      // Match by exact text first, fall back to position.
      const v = verdicts.find((x) => x.answer === raw) || verdicts[i];
      if (!v) return;
      const verdict = { valid: !!v.valid, canonical: (v.canonical || raw).trim(), reason: (v.reason || '').trim().slice(0, 90), tier: v.tier };
      const key = compact(raw);
      out.set(key, verdict);
      cache.set(`${question.prompt}|${key}`, verdict);
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      disabledReason = 'Claude API credentials were rejected';
    } else if (err instanceof Anthropic.RateLimitError) {
      console.warn('[judge] rate limited; host can decide this round');
    } else if (err instanceof Anthropic.BadRequestError && /credit balance/i.test(err.message)) {
      disabledReason = 'The Claude API account is out of credits (add some under Billing at platform.claude.com, then restart)';
    } else if (err instanceof Anthropic.APIError) {
      console.warn(`[judge] API error ${err.status}:`, err.message);
    } else {
      console.warn('[judge] failed:', err?.message || err);
    }
  }
  return out;
}

// One answer, checked the moment a player submits it. Identical answers submitted
// at the same time share one request. Resolves to the verdict, or undefined if
// Claude couldn't decide in time (the host decides those on the reveal screen).
const inflight = new Map();
export function judgeOne(question, raw, timeoutMs = 12_000) {
  const key = `${question.prompt}|${compact(raw)}`;
  if (!inflight.has(key)) {
    inflight.set(key, judgeAnswers(question, [raw], { timeoutMs }).finally(() => inflight.delete(key)));
  }
  return inflight.get(key).then((m) => m.get(compact(raw)));
}
