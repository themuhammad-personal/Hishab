/**
 * Tiny on-device intent classifier for the assistant.
 *
 * A char n-gram (3–5, word-boundary) TF-IDF + logistic regression model,
 * trained only on Hishab command phrasings (Bengali / Banglish / English)
 * and exported to intent-model.json with int8-quantized weights.
 * No network, no runtime dependency: inference is a sparse dot product.
 */
import modelJson from "./intent-model.json";

export type Intent =
  | "add_expense" | "add_income" | "add_due" | "pay_due" | "edit_tx" | "delete_tx"
  | "transfer" | "set_budget" | "query_balance" | "query_expense" | "query_due"
  | "add_shopping" | "shopping_done" | "wallet_manage" | "category_manage"
  | "settings_nav" | "help_other"
  | "chat_greet" | "chat_joke" | "chat_smalltalk" | "chat_factoid" | "chat_maths"
  | "chat_datetime" | "chat_oos" | "chat_thanks" | "chat_bye" | "chat_mood"
  | "chat_praise" | "chat_complaint" | "finance_query" | "finance_advice" | "app_chat";

interface Model {
  labels: string[];
  vocab: string[];
  idf: number[];
  coefScale: number[];
  coefQ: string;
  intercept: number[];
}

const model = modelJson as Model;
const vocabIndex = new Map(model.vocab.map((v, i) => [v, i]));

let coefCache: Int8Array | null = null;
function coef(): Int8Array {
  if (coefCache) return coefCache;
  const bin = atob(model.coefQ);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  coefCache = new Int8Array(bytes.buffer);
  return coefCache;
}

/** Same analyzer as sklearn's char_wb: pad each whitespace token, take 3–5 grams. */
export function charNgrams(text: string): string[] {
  const grams: string[] = [];
  for (const word of text.toLowerCase().split(/\s+/)) {
    if (!word) continue;
    const padded = ` ${word} `;
    for (let n = 3; n <= 5; n++) {
      for (let i = 0; i + n <= padded.length; i++) grams.push(padded.slice(i, i + n));
    }
  }
  return grams;
}

export interface IntentGuess {
  intent: Intent;
  confidence: number;
  /** Runner-up, for clarification prompts. */
  second: { intent: Intent; confidence: number };
  /** Full probability vector aligned with INTENT_LABELS (for the hybrid ensemble). */
  probs?: number[];
  /** Hybrid only: the small model's own confidence, kept for the mutating-action
   *  clarification bar so the ensemble cannot talk its way past it. */
  smallConfidence?: number;
}

/** Label order shared by the small model and the big BanglaBERT model. */
export const INTENT_LABELS = model.labels as Intent[];

export function classifyIntent(text: string): IntentGuess {
  const counts = new Map<number, number>();
  for (const g of charNgrams(text)) {
    const idx = vocabIndex.get(g);
    if (idx !== undefined) counts.set(idx, (counts.get(idx) ?? 0) + 1);
  }
  // sublinear tf * idf, L2-normalized (sklearn TfidfVectorizer defaults)
  const feats: [number, number][] = [];
  let norm = 0;
  for (const [idx, c] of counts) {
    const v = (1 + Math.log(c)) * model.idf[idx];
    feats.push([idx, v]);
    norm += v * v;
  }
  norm = Math.sqrt(norm) || 1;
  const weights = coef();
  const nFeat = model.vocab.length;
  const scores = model.labels.map((_, ci) => {
    let s = model.intercept[ci];
    const base = ci * nFeat;
    const scale = model.coefScale[ci];
    for (const [idx, v] of feats) s += (v / norm) * weights[base + idx] * scale;
    return s;
  });
  const max = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a]);
  return {
    intent: model.labels[order[0]] as Intent,
    confidence: exps[order[0]] / sum,
    second: { intent: model.labels[order[1]] as Intent, confidence: exps[order[1]] / sum },
    probs: exps.map((e) => e / sum),
  };
}

// ---------------------------------------------------------------------------
// On-device learning: every confirmed draft teaches the model the user's own
// phrasing. Stored only in this browser; a near-identical future sentence
// reuses the confirmed intent. This is how accuracy keeps climbing toward
// the user's personal way of speaking without any server.
// ---------------------------------------------------------------------------

const LEARN_KEY = "hishab:assistant-learned";
interface Learned { text: string; intent: Intent; at: number }

function loadLearned(): Learned[] {
  try {
    if (typeof localStorage === "undefined") return [];
    return JSON.parse(localStorage.getItem(LEARN_KEY) ?? "[]") as Learned[];
  } catch { return []; }
}

export function learnExample(text: string, intent: Intent): void {
  try {
    if (typeof localStorage === "undefined") return;
    const clean = text.trim().toLowerCase();
    if (clean.length < 3) return;
    const all = loadLearned().filter((x) => x.text !== clean);
    all.push({ text: clean, intent, at: Date.now() });
    localStorage.setItem(LEARN_KEY, JSON.stringify(all.slice(-400)));
  } catch { /* storage full/blocked: learning is best-effort */ }
}

function gramSet(text: string): Set<string> {
  return new Set(charNgrams(text));
}

export function learnedIntent(text: string): { intent: Intent; similarity: number } | null {
  const clean = text.trim().toLowerCase();
  const mine = gramSet(clean);
  if (!mine.size) return null;
  let best: { intent: Intent; similarity: number } | null = null;
  for (const ex of loadLearned()) {
    if (ex.text === clean) return { intent: ex.intent, similarity: 1 };
    const theirs = gramSet(ex.text);
    let inter = 0;
    for (const g of mine) if (theirs.has(g)) inter++;
    const sim = inter / Math.sqrt(mine.size * theirs.size);
    if (!best || sim > best.similarity) best = { intent: ex.intent, similarity: sim };
  }
  return best && best.similarity >= 0.82 ? best : null;
}
