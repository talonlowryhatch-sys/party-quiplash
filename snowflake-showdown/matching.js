// Answer normalization, fuzzy matching against a question's answer list,
// and grouping of players' answers into clusters.

export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    // treat simple plurals as singular ("candy canes" == "candy cane")
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
}

export const compact = (s) => norm(s).replace(/ /g, '');

export function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// How many typos we forgive, by length of the shorter string.
export function tolerance(len) {
  if (len <= 4) return 0;
  if (len <= 7) return 1;
  if (len <= 12) return 2;
  return 3;
}

// answers: ["Label|alias|alias", ...]
// not: look-alikes that must never be treated as a typo of a listed answer
// (Gambia is not a misspelled Zambia). They go to Claude instead.
// closed: the list is complete, so only one typo is forgiven here and Claude settles the rest.
export function buildIndex(answers = [], not = [], closed = false) {
  const list = [];
  for (const entry of answers) {
    const parts = entry.split('|').map((x) => x.trim()).filter(Boolean);
    const label = parts[0];
    for (const p of parts) {
      const c = compact(p);
      if (c) list.push({ c, label });
    }
  }
  return {
    list,
    closed,
    not: new Set(not.map(compact)),
    exact: new Map(list.map((x) => [x.c, x.label])),
    labels: [...new Set(list.map((x) => x.label))],
  };
}

// Returns the canonical label the answer matches, or null.
export function matchAnswer(index, raw) {
  const c = compact(raw);
  if (!c || !index) return null;
  if (index.exact.has(c)) return index.exact.get(c);
  if (index.not.has(c)) return null;
  let best = null;
  let bestD = Infinity;
  for (const { c: ac, label } of index.list) {
    if (Math.abs(ac.length - c.length) > 3) continue;
    const d = lev(c, ac);
    const allowed = tolerance(Math.min(c.length, ac.length));
    if (d <= (index.closed ? Math.min(1, allowed) : allowed) && d < bestD) {
      bestD = d;
      best = label;
    }
  }
  return best;
}

// entries: [{ pid, raw, canonical }] -> clusters of matching answers
export function clusterAnswers(entries) {
  const clusters = [];
  for (const e of entries) {
    const c = compact(e.raw);
    let cl;
    if (e.canonical) {
      cl = clusters.find((k) => k.canonical === e.canonical);
    } else {
      cl = clusters.find(
        (k) => !k.canonical && (k.c === c || (c && k.c && lev(k.c, c) <= tolerance(Math.min(k.c.length, c.length))))
      );
    }
    if (!cl) {
      cl = {
        key: e.canonical ? 'c:' + e.canonical : 'r:' + (c || e.raw.trim().toLowerCase()),
        canonical: e.canonical || null,
        c,
        label: e.canonical || e.raw.trim(),
        source: e.source,
        reason: e.reason,
        tier: e.tier,
        pids: [],
        raws: [],
      };
      clusters.push(cl);
    }
    cl.pids.push(e.pid);
    cl.raws.push(e.raw.trim());
  }
  return clusters;
}

// Rarer = more points. Unique valid answer = 1000.
export function pointsFor(count) {
  return Math.round(1000 / count / 10) * 10;
}
