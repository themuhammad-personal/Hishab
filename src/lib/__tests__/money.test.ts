import { describe, expect, it } from "vitest";
import { formatMoney, groupIndian, lineTotal, parseQuantity, parseTaka, poishaToDecimal, poishaToInput, scaleToPoisha } from "../money";

describe("parseTaka", () => {
  it("parses ASCII and Bengali digits exactly", () => {
    expect(parseTaka("১,২৫০.৫০")).toBe(125050);
    expect(parseTaka("0.1")).toBe(10);
    expect(parseTaka("19.99")).toBe(1999);
    expect(parseTaka("৳ 500")).toBe(50000);
  });
  it("never goes through binary floats (classic 0.1+0.2 / 1.15*100 traps)", () => {
    expect(parseTaka("1.15")).toBe(115);
    expect(parseTaka("8.2")).toBe(820);
    expect(parseTaka("4.35")).toBe(435);
    expect(parseTaka("1.005")).toBeNull();
  });
  it("rejects garbage, negatives, empty and absurdly large amounts", () => {
    for (const bad of ["", "abc", "-5", "1e5", "1.234", "১২৩abc", "99999999999999999999"]) expect(parseTaka(bad)).toBeNull();
  });
});

describe("formatting", () => {
  it("uses Indian grouping and keeps whole-taka compact", () => {
    expect(groupIndian(1234567)).toBe("12,34,567");
    expect(formatMoney(125050, { symbol: false })).toBe("১,২৫০.৫০");
    expect(formatMoney(0)).toBe("৳০");
    expect(formatMoney(-50000)).toBe("−৳৫০০");
  });
  it("round-trips input text", () => {
    for (const p of [0, 5, 50, 100, 12345, 99999999]) expect(parseTaka(poishaToInput(p))).toBe(p === 0 ? 0 : p);
    expect(poishaToDecimal(125005)).toBe("1250.05");
  });
});

describe("quantity × price", () => {
  it("is exact and rounds half-up on integers", () => {
    expect(parseQuantity("2.5")).toBe(2500);
    expect(lineTotal(2500, 12000)).toBe(30000); // 2.5 kg × ৳120
    expect(lineTotal(333, 100)).toBe(33); // 0.333 × ৳1 = 33.3 poisha
    expect(lineTotal(1500, 1)).toBe(2); // 1.5 poisha rounds up
  });
  it("returns null instead of an unsafe number", () => {
    expect(lineTotal(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBeNull();
  });
});

describe("scaleToPoisha", () => {
  it("handles হাজার/লাখ decimals exactly", () => {
    expect(scaleToPoisha("1", "15", 1000)).toBe(115000 * 100 / 100);
    expect(scaleToPoisha("2", "", 100000)).toBe(20000000);
    expect(scaleToPoisha("1", "234", 1)).toBeNull(); // needs a fraction of a poisha
  });
});
