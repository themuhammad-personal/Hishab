import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EXTRA_ICONS } from "@/components/icon-paths";

/** Walks an SVG path and returns every point the pen visits (end points of each segment). */
function visit(d: string): [number, number][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/g) ?? [];
  const args: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const out: [number, number][] = [];
  let x = 0, y = 0, sx = 0, sy = 0, i = 0, cmd = "";
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const lower = cmd.toLowerCase(), rel = cmd === lower, n = args[lower];
    if (n === undefined) throw new Error(`unknown command ${cmd}`);
    if (n === 0) { x = sx; y = sy; continue; }
    const a = tokens.slice(i, i + n).map(Number);
    if (a.length < n || a.some(Number.isNaN)) throw new Error(`bad arguments for ${cmd}`);
    i += n;
    if (lower === "h") x = rel ? x + a[0] : a[0];
    else if (lower === "v") y = rel ? y + a[0] : a[0];
    else { x = rel ? x + a[n - 2] : a[n - 2]; y = rel ? y + a[n - 1] : a[n - 1]; }
    if (lower === "m") { sx = x; sy = y; cmd = rel ? "l" : "L"; }
    out.push([x, y]);
  }
  return out;
}

describe("icons are drawn whole", () => {
  const src = fs.readFileSync(path.resolve(__dirname, "../../components/Icon.tsx"), "utf8");
  const block = src.slice(src.indexOf("const P: Record<string, string> = {"), src.indexOf("\n};", src.indexOf("const P: Record<string, string> = {")));
  const own = Object.fromEntries([...block.matchAll(/^\s*"?([a-z0-9-]+)"?: "([^"]+)",/gm)].map((m) => [m[1], m[2]]));
  const all = { ...own, ...EXTRA_ICONS };

  it("every stroke of every icon stays inside the 24 × 24 box", () => {
    expect(Object.keys(own).length).toBeGreaterThan(70);
    expect(Object.keys(EXTRA_ICONS).length).toBeGreaterThan(110);
    // a sub-path that begins with a relative move, or a move that swallows its line-tos, flies out of the box
    for (const [name, d] of Object.entries(all)) {
      for (const [x, y] of visit(d)) {
        expect(x, `${name} x`).toBeGreaterThanOrEqual(-0.6);
        expect(x, `${name} x`).toBeLessThanOrEqual(24.6);
        expect(y, `${name} y`).toBeGreaterThanOrEqual(-0.6);
        expect(y, `${name} y`).toBeLessThanOrEqual(24.6);
      }
    }
  });

  it("the dues book has its own mark", () => {
    expect(own.dues).toBeTruthy();
  });
});
