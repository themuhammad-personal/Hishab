import { describe, expect, it } from "vitest";
import { derive } from "../accounting";
import { makeTokenizer } from "../big-tokenizer";
import { converse } from "../dialogue";
import { ensembleGuess, needsSecondOpinion, SECOND_OPINION_THRESHOLD } from "../hybrid";
import { classifyIntent, INTENT_LABELS, type IntentGuess } from "../intent-model";
import { ledger } from "./helpers";
import vocab from "../../../public/model/vocab.json";

const TODAY = "2025-03-10";

describe("hybrid decision rule", () => {
  it("ensemble weights the small model 0.8 and can flip an unsure intent", () => {
    const small: IntentGuess = {
      intent: "add_expense", confidence: 0.4,
      second: { intent: "add_due", confidence: 0.35 },
      probs: INTENT_LABELS.map((l) => (l === "add_expense" ? 0.4 : l === "add_due" ? 0.35 : 0.25 / 30)),
    };
    const big = INTENT_LABELS.map((l) => (l === "add_due" ? 0.9 : 0.1 / 31));
    const g = ensembleGuess(small, big);
    expect(g.intent).toBe("add_due");
    expect(g.smallConfidence).toBe(0.4);
    expect(g.probs).toHaveLength(32);
    expect(g.probs!.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });

  it("confident small-model turns never invoke the big model", () => {
    const l = ledger();
    const turn = converse("আজ বাজারে ৫০০ টাকা খরচ", l, derive(l), {}, TODAY);
    expect(turn.reply.confidence).toBeGreaterThanOrEqual(SECOND_OPINION_THRESHOLD);
    expect(needsSecondOpinion(turn)).toBe(false);
  });

  it("unsure turns invoke; agent-handled turns do not", () => {
    const l = ledger();
    const unsure = converse("ওই টাকাটা পরে দেব বলেছিলাম", l, derive(l), {}, TODAY);
    if ((unsure.reply.confidence ?? 1) < SECOND_OPINION_THRESHOLD) {
      expect(needsSecondOpinion(unsure)).toBe(true);
    }
    const agent = converse("ব্যাকআপ ডাউনলোড করো", l, derive(l), {}, TODAY);
    expect(needsSecondOpinion(agent)).toBe(false);
  });

  it("small model still exposes a full probability vector", () => {
    const g = classifyIntent("রহিমকে ২০০০ টাকা ধার দিলাম");
    expect(g.probs).toHaveLength(INTENT_LABELS.length);
    expect(g.probs!.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});

describe("big tokenizer (ported, verified pipeline)", () => {
  const tok = makeTokenizer(vocab as string[]);
  it("encodes Bengali with CLS/SEP and truncates to 64", () => {
    const ids = tok.encode("আজ বাজারে ৫০০ টাকা খরচ করেছি");
    expect(ids[0]).toBe((vocab as string[]).indexOf("[CLS]"));
    expect(ids[ids.length - 1]).toBe((vocab as string[]).indexOf("[SEP]"));
    expect(ids.length).toBeLessThanOrEqual(64);
    const long = tok.encode("টাকা ".repeat(200));
    expect(long).toHaveLength(64);
  });
  it("normalizes য়/ড় decomposed forms like training", () => {
    expect(tok.normalize("করেছি")).toContain("করেছি");
    expect(tok.encode("ধার দিয়েছি")).toEqual(tok.encode("ধার দিয়েছি"));
  });
});
