import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrast, hexToRgb, measure, paletteFor, type Weather } from "../environment";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageScene, walletKind } from "@/components/material";

const at = (h: number, min = 0) => new Date(2026, 11, 16, h, min).getTime();
const WEATHERS: Weather[] = ["clear", "fair", "cloudy", "rain", "mist"];
const SCENES = ["transactions", "dues", "wallets", "shopping", "budget", "reports", "categories", "settings"];
const read = (file: string) => fs.readFileSync(path.resolve(__dirname, "../../components/material", file), "utf8");

describe("materials and scenes", () => {
  it("every page title keeps 4.5:1 on the paper of every hour, weather and theme", () => {
    for (const mode of ["time", "light", "dark", "system"] as const) {
      for (const weather of WEATHERS) {
        for (let min = 0; min < 24 * 60; min += 11) {
          const { vars } = paletteFor(measure(at(0, min), weather).light, mode, false);
          for (const s of SCENES) {
            expect(contrast(hexToRgb(vars[`t-${s}`]), hexToRgb(vars.paper)), `${s} ${mode} ${weather} ${min}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it("the light tokens stay in range and follow the theme: day in Light, night in Dark, the real hour in Time", () => {
    const noon = measure(at(12), "clear").light, night = measure(at(23), "clear").light;
    const v = (l: typeof noon, mode: "time" | "light" | "dark") => paletteFor(l, mode, false).vars;
    expect(+v(noon, "time").daylight).toBeGreaterThan(0.95);
    expect(+v(night, "time").daylight).toBeLessThan(0.05);
    expect(+v(night, "time").lamp).toBeGreaterThan(0.9);
    expect(+v(night, "light").daylight).toBe(1);
    expect(+v(night, "light").lamp).toBe(0);
    expect(+v(noon, "dark").daylight).toBe(0);
    expect(+v(noon, "dark").lamp).toBe(1);
    expect(v(noon, "dark")["sky-top"]).not.toBe(v(noon, "light")["sky-top"]);
    // the light crosses from one side to the other between morning and evening
    expect(+v(measure(at(8), "clear").light, "time")["light-x"]).toBeLessThan(0);
    expect(+v(measure(at(16), "clear").light, "time")["light-x"]).toBeGreaterThan(0);
    for (let h = 0; h < 24; h++) {
      const x = v(measure(at(h), "rain").light, "time");
      for (const k of ["daylight", "lamp", "light-warmth"]) { expect(+x[k]).toBeGreaterThanOrEqual(0); expect(+x[k]).toBeLessThanOrEqual(1); }
      expect(Math.abs(+x["light-x"])).toBeLessThanOrEqual(1);
    }
  });

  it("cash is kept in leather, mobile money on a plain phone, bank money in a passbook", () => {
    expect(walletKind("cash")).toBe("cash");
    expect(walletKind("custom")).toBe("cash");
    expect(["bkash", "nagad", "rocket"].map((t) => walletKind(t as "bkash"))).toEqual(["mobile", "mobile", "mobile"]);
    expect(walletKind("bank")).toBe("bank");
  });

  it("the sprite defines every id once, under one prefix, and every <use> points at a symbol that exists", () => {
    const sprite = read("Sprite.tsx");
    const ids = [...sprite.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(40);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith("hm-"), id).toBe(true);
    const defined = new Set(ids);
    const used = [...(sprite + read("scenes.tsx") + read("index.tsx")).matchAll(/(?:href="#|url\(#)(hm-[a-z-]+)|id="(?!hm-)([a-z-]+)" (?:x|box)=/g)].map((m) => m[1] ?? `hm-${m[2]}`);
    expect(used.length).toBeGreaterThan(80);
    // ids ending in "-" are completed per scene (the lamplight mask), and are checked on the rendered scenes below
    for (const id of used) if (!id.endsWith("-")) expect(defined.has(id), id).toBe(true);
    expect(sprite).not.toMatch(/display:\s*"none"/); // a hidden sprite would break the gradients others point at
  });

  it("no scene, and no material, carries a brand name or a real amount", () => {
    const all = read("Sprite.tsx") + read("scenes.tsx") + read("material.css");
    expect(all).not.toMatch(/<text\b/); // nothing is written in a scene, so nothing can be misspelt or priced
    expect(all.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")).not.toMatch(/bkash|nagad|rocket|বিকাশ|রকেট/i);
    // each scene is 4–7 layers and well under 30 KB
    for (const name of SCENES) {
      const html = renderToStaticMarkup(createElement(PageScene, { name: name as "dues" }));
      const layers = (html.match(/class="sc-l /g) ?? []).length;
      expect(layers, name).toBeGreaterThanOrEqual(4);
      expect(layers, name).toBeLessThanOrEqual(7);
      expect(Buffer.byteLength(html), name).toBeLessThan(30000);
      // one real light in every scene: a lamp among the things, and the lit copy centred on its flame
      expect(html, name).toContain("#hm-hurricane");
      expect(html, name).toContain(`id="hm-lm-${name}"`);
    }
  });
});
