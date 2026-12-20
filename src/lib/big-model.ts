/**
 * বড় মডেল (BanglaBERT-small, int8 ONNX) — মুনশির দ্বিতীয় মত।
 *
 * Lazy by design: nothing here loads on app start or panel open. The first
 * time the small model is unsure, the runtime + model + vocab download once
 * (~28 MB raw, ~19 MB on the wire) with progress, then live in a dedicated
 * Cache Storage bucket so later uses work fully offline. Any failure
 * (offline first use, timeout, WASM error) resolves to null and the caller
 * silently keeps the small model's answer — a draft is never blocked.
 */
import { makeTokenizer, type BigTokenizer } from "./big-tokenizer";
import type { Intent } from "./intent-model";
import { BIG_MODEL_READY_KEY, bigModelDownloaded } from "./big-model-status";

export { bigModelDownloaded };
/** Big-model output order — identical to the small model's label order. */
const INTENT_LABELS: Intent[] = [
  "add_due", "add_expense", "add_income", "add_shopping", "app_chat", "category_manage",
  "chat_bye", "chat_complaint", "chat_datetime", "chat_factoid", "chat_greet", "chat_joke",
  "chat_maths", "chat_mood", "chat_oos", "chat_praise", "chat_smalltalk", "chat_thanks",
  "delete_tx", "edit_tx", "finance_advice", "finance_query", "help_other", "pay_due",
  "query_balance", "query_due", "query_expense", "set_budget", "settings_nav", "shopping_done",
  "transfer", "wallet_manage",
];

export type BigModelStatus =
  | { phase: "downloading"; pct: number }
  | { phase: "preparing" }
  | { phase: "ready" }
  | { phase: "failed" };

const MODEL_DIR = "model/";
const MODEL_FILE = "model_int8.onnx";
const VOCAB_FILE = "vocab.json";
/** Cache bucket for model/runtime; survives app updates (see offline-worker). */
export const MODEL_CACHE = "hishab-model-v1";

const base = (): string => new URL(MODEL_DIR, document.baseURI).href;

interface OrtSession {
  run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>>;
}
interface OrtModule {
  env: { wasm: { wasmPaths: string; numThreads: number } };
  Tensor: new (type: string, data: BigInt64Array, dims: number[]) => unknown;
  InferenceSession: {
    create(buffer: ArrayBuffer, opts: Record<string, unknown>): Promise<OrtSession>;
  };
}

let sessionPromise: Promise<{ ort: OrtModule; session: OrtSession; tokenizer: BigTokenizer } | null> | null = null;
let failedAt = 0;

async function fetchWithProgress(
  url: string, onPct: (pct: number) => void, timeoutMs: number,
): Promise<ArrayBuffer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    if (!resp.ok) throw new Error(`download ${resp.status}`);
    const total = Number(resp.headers.get("content-length")) || 0;
    if (!resp.body) return await resp.arrayBuffer();
    const reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      if (total) onPct(Math.min(99, Math.round((got / total) * 100)));
    }
    const buf = new Uint8Array(got);
    let off = 0;
    for (const c of chunks) { buf.set(c, off); off += c.length; }
    return buf.buffer;
  } finally {
    clearTimeout(timer);
  }
}

/** Store a downloaded asset in the model cache so the worker serves it offline. */
async function stash(url: string, buffer: ArrayBuffer, type: string): Promise<void> {
  try {
    const cache = await caches.open(MODEL_CACHE);
    await cache.put(url, new Response(buffer.slice(0), { headers: { "content-type": type } }));
  } catch { /* cache is best-effort; the session still works this visit */ }
}

async function load(onStatus?: (s: BigModelStatus) => void) {
  const ort = (await import("onnxruntime-web/wasm")) as unknown as OrtModule;
  ort.env.wasm.wasmPaths = `${base()}ort/`;
  ort.env.wasm.numThreads = 1;

  const firstTime = !bigModelDownloaded();
  if (firstTime) onStatus?.({ phase: "downloading", pct: 0 });

  const vocabUrl = `${base()}${VOCAB_FILE}`;
  const vocabBuf = await fetchWithProgress(vocabUrl, () => {}, 60_000);
  const tokenizer = makeTokenizer(JSON.parse(new TextDecoder().decode(vocabBuf)) as string[]);
  void stash(vocabUrl, vocabBuf, "application/json");

  const modelUrl = `${base()}${MODEL_FILE}`;
  const modelBuf = await fetchWithProgress(
    modelUrl, (pct) => onStatus?.({ phase: "downloading", pct }), 180_000,
  );
  void stash(modelUrl, modelBuf, "application/octet-stream");

  onStatus?.({ phase: "preparing" });
  const session = await ort.InferenceSession.create(modelBuf, {
    executionProviders: ["wasm"], graphOptimizationLevel: "all",
  });
  try { localStorage.setItem(BIG_MODEL_READY_KEY, "1"); } catch { /* ignore */ }
  onStatus?.({ phase: "ready" });
  return { ort, session, tokenizer };
}

function ensureLoaded(onStatus?: (s: BigModelStatus) => void) {
  if (!sessionPromise) {
    // After a failure, don't retry on every message — wait a minute.
    if (Date.now() - failedAt < 60_000) return Promise.resolve(null);
    sessionPromise = load(onStatus).catch(() => {
      sessionPromise = null;
      failedAt = Date.now();
      onStatus?.({ phase: "failed" });
      return null;
    });
  }
  return sessionPromise;
}

export interface BigGuess {
  intent: Intent;
  confidence: number;
  /** Probability vector aligned with INTENT_LABELS. */
  probs: number[];
  ms: number;
}

/**
 * Second opinion for one sentence. Resolves null on any failure/timeout so
 * the caller falls back to the small model without the user noticing.
 */
export async function bigModelGuess(
  text: string, onStatus?: (s: BigModelStatus) => void, timeoutMs = 20_000,
): Promise<BigGuess | null> {
  try {
    const loaded = await ensureLoaded(onStatus);
    if (!loaded) return null;
    const { ort, session, tokenizer } = loaded;
    const ids = tokenizer.encode(text);
    const input = new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
    const mask = new ort.Tensor("int64", BigInt64Array.from(ids.map(() => 1n)), [1, ids.length]);
    const t0 = performance.now();
    const out = await Promise.race([
      session.run({ input_ids: input, attention_mask: mask }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
    ]);
    const ms = performance.now() - t0;
    const logits = Array.from(out.logits.data);
    const max = Math.max(...logits);
    const exps = logits.map((v) => Math.exp(v - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    const probs = exps.map((e) => e / sum);
    const best = probs.indexOf(Math.max(...probs));
    return { intent: INTENT_LABELS[best], confidence: probs[best], probs, ms };
  } catch {
    return null;
  }
}
