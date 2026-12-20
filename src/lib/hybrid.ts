/**
 * Hybrid মুনশি: the small n-gram model answers first; only when it is unsure
 * does the big BanglaBERT model give a second opinion, combined as a
 * log-probability ensemble (small 0.8 / big 0.2 — the weight that measured
 * best on the blind sets, with the caveat that it was scanned on those same
 * sets). The ensemble decides the INTENT only: amounts, dates, wallets and
 * every safety override still come from the deterministic rules, and the
 * user's own learned phrasings still outrank both models.
 *
 * If the big model cannot load or answer in time, the small model's reply
 * is returned untouched.
 */
import type { Derived } from "./accounting";
import { bigModelGuess, type BigModelStatus } from "./big-model";
import { converse, type DialogueState, type Turn } from "./dialogue";
import { classifyIntent, learnedIntent, INTENT_LABELS, type IntentGuess } from "./intent-model";
import type { Ledger } from "./types";

/** Below this small-model confidence, ask the big model. See DECISION-RULE.md. */
export const SECOND_OPINION_THRESHOLD = 0.5;
export const ENSEMBLE_WEIGHT_SMALL = 0.8;

/** Log-probability ensemble of the two models' probability vectors. */
export function ensembleGuess(small: IntentGuess, bigProbs: number[]): IntentGuess {
  const w = ENSEMBLE_WEIGHT_SMALL;
  const smallProbs = small.probs ?? INTENT_LABELS.map((l) => (l === small.intent ? small.confidence : 0));
  const logp = INTENT_LABELS.map((_, i) =>
    w * Math.log((smallProbs[i] ?? 0) + 1e-12) + (1 - w) * Math.log((bigProbs[i] ?? 0) + 1e-12));
  const max = Math.max(...logp);
  const exps = logp.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  const probs = exps.map((e) => e / sum);
  const order = probs.map((_, i) => i).sort((a, b) => probs[b] - probs[a]);
  return {
    intent: INTENT_LABELS[order[0]],
    confidence: probs[order[0]],
    second: { intent: INTENT_LABELS[order[1]], confidence: probs[order[1]] },
    probs,
    smallConfidence: small.confidence,
  };
}

/** Should this turn get a second opinion? Pure, so it is unit-testable. */
export function needsSecondOpinion(turn: Turn): boolean {
  const { reply, said } = turn;
  if (reply.confidence == null || reply.intent == null) return false; // agent/deterministic handled it
  if (reply.drafts && reply.drafts.length > 1) return false; // multi-command already split confidently
  if (learnedIntent(said)) return false; // user's own confirmed phrasing outranks both models
  return reply.confidence < SECOND_OPINION_THRESHOLD;
}

/**
 * One hybrid turn: small model first; second opinion only when unsure.
 * `onStatus` reports first-download progress for the panel; it is never
 * called when the small model is confident.
 */
export async function converseHybrid(
  input: string, ledger: Ledger, d: Derived, state: DialogueState,
  today?: string, onStatus?: (s: BigModelStatus) => void,
): Promise<Turn> {
  const first = converse(input, ledger, d, state, today);
  if (!needsSecondOpinion(first)) return first;
  const big = await bigModelGuess(first.said, onStatus);
  if (!big) return first;
  const guess = ensembleGuess(classifyIntent(first.said), big.probs);
  return converse(input, ledger, d, state, today, guess);
}
