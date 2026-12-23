// Chooses questions for a game without repeating ones the group already played.

export const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// played: prompts already shown, oldest first. New questions always come first;
// only when they run out are the ones played longest ago used again.
export function pickQuestions(questions, played, n) {
  const fresh = shuffle(questions.filter((q) => !played.includes(q.prompt)));
  const oldest = played.map((p) => questions.find((q) => q.prompt === p)).filter(Boolean);
  return [...fresh, ...oldest].slice(0, n);
}

// Moves a prompt to the "most recently played" end.
export const markPlayed = (played, prompt) => [...played.filter((p) => p !== prompt), prompt];

// Cleans a list sent by a browser: known prompts only, no duplicates.
export function cleanPlayed(questions, list) {
  const known = new Set(questions.map((q) => q.prompt));
  return Array.isArray(list) ? [...new Set(list)].filter((p) => known.has(p)) : [];
}
