export interface AnswerVoteCount {
  answerId: string;
  votesReceived: number;
}

export interface AnswerScore extends AnswerVoteCount {
  pointsAwarded: number;
}

/**
 * points = round(votesReceived / eligibleVoters * pointPool).
 *
 * `eligibleVoters` must be the structural eligible-voter count (pairSlotEligibleVoters /
 * groupAnswerEligibleVoters), not however many people actually voted — otherwise low
 * turnout would inflate scores. Proportional scoring also means ties are handled
 * automatically: two answers with equal votes get equal points with no extra logic.
 * Per-answer rounding may leave a slot's total off by +/-1 from the pool; that's fine.
 */
export function computeSlotScores(
  answers: AnswerVoteCount[],
  eligibleVoters: number,
  pointPool: number,
): AnswerScore[] {
  if (eligibleVoters <= 0) {
    return answers.map((a) => ({ ...a, pointsAwarded: 0 }));
  }
  return answers.map((a) => ({
    ...a,
    pointsAwarded: Math.round((a.votesReceived / eligibleVoters) * pointPool),
  }));
}
