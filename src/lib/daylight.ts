/**
 * Centralized Live Environment & Dynamic Theme/Palette Engine for Hishab.
 * Adapted from Dinlipi's daylight.ts illuminate() + WCAG contrast solver:
 *  - Drives every CSS custom property across the entire app (paper, cards, inputs, borders,
 *    text, sidebar, dock, dialogs, shadows, sky/river atmosphere, and browser theme-color).
 *  - Preserves Hishab's banknote emerald, brass coin gold, debt crimson & transfer blue
 *    semantic identity while smoothly shifting mood across Dawn, Morning, Day, Golden Hour,
 *    Dusk, Night, and Clear/Cloudy/Rain/Mist weather.
 *  - Supports four ThemeModes: 'time' | 'light' | 'dark' | 'system'.
 *    Even in manual 'light' / 'dark' / 'system', the live sky scene still follows real time
 *    and weather while UI surfaces respect the user's chosen polarity.
 */
import {
  forecast, readEnvOverrides, solarTime, stageOf, wallClockDate,
  type DayStage, type EnvOverrides, type Weather,
} from "./clock";
import { clamp, lightFor, smooth, tones, type Light } from "@/scene/palette";
import type { ThemeMode } from "./types";

type RGB = [number, number, number];
const parseHex = (hex: string): RGB => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
];
const toHex = (a: RGB) => "#" + a.map((n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0")).join("");
const mix = (a: RGB, b: RGB, p: number): RGB => [
  a[0] + (b[0] - a[0]) * p,
  a[1] + (b[1] - a[1]) * p,
  a[2] + (b[2] - a[2]) * p,
];
const white: RGB = [255, 255, 255];
const black: RGB = [0, 0, 0];

function luma(a: RGB) {
  const [r, g, b] = a.map((v) => (v / 255 <= 0.04045 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

function contrastRatio(a: RGB, b: RGB) {
  const x = luma(a);
  const y = luma(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Perceptual contrast-safe surface solver (from Dinlipi's daylight.ts). */
function surface(basis: RGB) {
  const paper = parseHex(toHex(basis).slice(1));
  const dark = luma(paper) < 0.179;
  const deepest = dark ? white : black;
  const headroom = smooth(4.6, 10.5, contrastRatio(paper, deepest));
  const ground = (lightHex: string, nightHex: string, fraction: number) =>
    mix(paper, parseHex(dark ? nightHex : lightHex), fraction * headroom);
  const ink = (lightHex: string, nightHex: string, floor = 6.2) => {
    const preferred = parseHex(dark ? nightHex : lightHex);
    const target = Math.min(contrastRatio(paper, deepest), floor);
    if (contrastRatio(paper, preferred) >= target) return toHex(preferred);
    let low = 0;
    let high = 1;
    for (let i = 0; i < 10; i++) {
      const p = (low + high) / 2;
      if (contrastRatio(paper, mix(preferred, deepest, p)) < target) low = p;
      else high = p;
    }
    return toHex(mix(preferred, deepest, high));
  };
  return { paper, dark, headroom, ink, ground };
}

export interface EnvironmentMoment {
  wallDate: Date;
  skyHour: number;
  moonPhase: number;
  moonFraction: number;
  stage: DayStage;
  weather: Weather;
  light: Light;
  resolvedDark: boolean;
  overrides: EnvOverrides;
}

/** Applies the live environment & theme mode to document CSS variables and browser theme-color. */
export function illuminate(light: Light, theme: ThemeMode, systemDark: boolean): boolean {
  const manualDark = theme === "dark" || (theme === "system" && systemDark);
  const timed = theme === "time";

  const pigment = (...stops: [string, string, string, string, string]): RGB =>
    tones.reduce(
      (sum, tone, i) => {
        const stop = parseHex(stops[i]);
        return [sum[0] + stop[0] * light[tone], sum[1] + stop[1] * light[tone], sum[2] + stop[2] * light[tone]];
      },
      [0, 0, 0] as RGB,
    );

  const depth = light.night + 0.72 * light.dusk;
  const shade = timed ? depth : Number(manualDark);
  const cloud = light.cloud * 0.28 + light.fog * 0.16;

  // Five-stop Hishab paper palette:
  // night (deep cool emerald-indigo), dusk (twilight slate-emerald), dawn (cool pearl-mint),
  // day (crisp bright ivory-mint), gold (warm sunlit golden-ivory)
  const timedPaper = mix(
    pigment("091613", "28333a", "e8f0ec", "f1f4ec", "f6eee0"),
    mix(parseHex("dce5e2"), parseHex("0d1c1d"), depth),
    clamp(cloud, 0, 0.55),
  );
  const basePaper = timed ? timedPaper : parseHex(manualDark ? "091613" : "f2efe6");
  const { paper, dark, ink, ground, headroom } = surface(basePaper);

  const cardSurface = timed
    ? dark
      ? mix(paper, parseHex("162b26"), 0.52)
      : mix(paper, parseHex("ffffff"), 0.74)
    : parseHex(dark ? "11221c" : "fcfaf4");
  const surface2 = timed
    ? ground("dce5dc", "1b322b", dark ? 0.55 : 0.45)
    : parseHex(dark ? "192e26" : "e7e4d7");

  // Always drive sky/river atmospheric pigments from real live light (even in manual Light/Dark!)
  const liveAtmos = (night: string, dusk: string, dawn: string, day: string, gold: string) => {
    const dry = pigment(night, dusk, dawn, day, gold);
    return toHex(mix(dry, mix(parseHex("95aeb7"), parseHex("162839"), depth), clamp(light.cloud * 0.52 + light.fog * 0.3, 0, 0.78)));
  };

  // Semantic banknote emerald, coin brass gold, debt crimson & transfer blue stay unmistakably readable
  const primary = ink("0d5a42", "74d4a2", 5.2);
  const primary2 = ink("083d2c", "a5e8c3", 6.2);
  const primarySoft = toHex(mix(paper, parseHex(dark ? "194233" : "bfe3cd"), dark ? 0.65 : 0.55));
  const gold = ink("b57e16", "e4b858", 3.6);
  const goldInk = ink("6a4604", "f4dc98", 5.6);
  const goldSoft = toHex(mix(paper, parseHex(dark ? "443615" : "f5dfa5"), dark ? 0.62 : 0.58));
  const rose = ink("b83b2b", "f39584", 4.6);
  const roseSoft = toHex(mix(paper, parseHex(dark ? "4a231e" : "f7cbc1"), dark ? 0.65 : 0.52));
  const blue = ink("1b5d86", "9bc8e4", 4.8);
  const blueSoft = toHex(mix(paper, parseHex(dark ? "1d3645" : "cce3f0"), dark ? 0.65 : 0.55));

  const toneRgb = dark ? "164 214 188" : "18 58 42";
  const lineAlpha = (0.09 + headroom * 0.08).toFixed(3);
  const shadowColor = dark ? "0 8 12" : "12 42 30";
  const warmth = timed ? light.gold * 0.85 + light.dawn * 0.35 + light.dusk * 0.25 : 0.12 * (1 - shade);

  if (typeof document !== "undefined") {
    const root = document.documentElement;
    const vars: Record<string, string> = {
      paper: toHex(paper),
      surface: toHex(cardSurface),
      surface2: toHex(surface2),
      ink: ink("12261e", "eef4ec", 9.5),
      muted: ink("4d6258", "a3b8ac", 4.7),
      line: `rgb(${toneRgb} / ${lineAlpha})`,
      primary,
      primary2,
      onprimary: dark ? "#062118" : "#fffdf7",
      primarysoft: primarySoft,
      gold,
      goldsoft: goldSoft,
      goldink: goldInk,
      rose,
      rosesoft: roseSoft,
      blue,
      bluesoft: blueSoft,
      shadow: dark
        ? `0 1px 0 rgba(255,255,255,0.04) inset, 0 18px 30px -18px rgb(${shadowColor} / 0.85)`
        : `0 1px 2px rgb(${shadowColor} / 0.06), 0 14px 28px -18px rgb(${shadowColor} / 0.28)`,
      scrim: dark ? "rgba(0, 0, 0, 0.7)" : "rgba(8, 22, 16, 0.54)",
      "sky-top": liveAtmos("071526", "343855", "b2cde0", "72bee3", "d69c6d"),
      "sky-mid": liveAtmos("15304c", "6e5b7d", "edd0be", "addbe6", "f2bb77"),
      "sky-low": liveAtmos("26455d", "d9927c", "fae1bc", "edf3dc", "fbd494"),
      "water-top": liveAtmos("16344d", "6f5f75", "cbbab0", "98cfd4", "d59e6d"),
      "water-deep": liveAtmos("0a1e33", "2e3b52", "7d9fb0", "4b8f9c", "8a604b"),
      mist: liveAtmos("5b7899", "d9a896", "f5e6cf", "eef4ea", "f8dfae"),
      "backdrop-ink": primary,
      "backdrop-gold": gold,
      "backdrop-clay": ink("b85d34", "df8a5d", 3.5),
      "backdrop-opacity": dark ? "0.11" : "0.135",
      "scene-filter": `sepia(${(warmth * 0.08).toFixed(3)}) brightness(${(dark ? 0.68 : 1 - light.cloud * 0.06).toFixed(3)}) saturate(${(1.04 - light.fog * 0.14).toFixed(3)})`,
    };
    for (const [k, v] of Object.entries(vars)) {
      const prop = `--${k}`;
      if (root.style.getPropertyValue(prop) !== v) root.style.setProperty(prop, v);
    }
    const scheme = dark ? "dark" : "light";
    if (root.dataset.theme !== scheme) root.dataset.theme = scheme;
    if (root.dataset.themeMode !== theme) root.dataset.themeMode = theme;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = toHex(paper);
  }
  return dark;
}

/* ------------------------------------------------------------------ */
/* Singleton reactive live environment clock (zero extra polling)     */
/* ------------------------------------------------------------------ */
const bootMs = Date.now();
let activeTheme: ThemeMode = "time";
const listeners = new Set<() => void>();
let timerId = 0;

function getSystemDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function computeMoment(): EnvironmentMoment {
  const overrides = readEnvOverrides();
  const wallDate = wallClockDate(Date.now(), overrides, bootMs);
  const { skyHour, moon, moonPhase, moonFraction } = solarTime(wallDate);
  const skyState = forecast(wallDate, overrides.weather);
  const light = lightFor(skyHour, moon, skyState);
  const weather = skyState.fraction > 0.955 ? skyState.next : skyState.now;
  const stage = stageOf(skyHour);
  const resolvedDark = illuminate(light, activeTheme, getSystemDark());
  return { wallDate, skyHour, moonPhase, moonFraction, stage, weather, light, resolvedDark, overrides };
}

let currentMoment: EnvironmentMoment = computeMoment();

function scheduleNext() {
  if (typeof window === "undefined") return;
  window.clearTimeout(timerId);
  if (typeof document !== "undefined" && document.hidden) return;
  const fast = currentMoment.overrides.speed > 1;
  const stepMs = fast ? 120 : 15000;
  timerId = window.setTimeout(tickEnvironment, stepMs);
}

export function tickEnvironment() {
  currentMoment = computeMoment();
  for (const cb of listeners) cb();
  scheduleNext();
}

export function syncThemeMode(mode: ThemeMode) {
  activeTheme = mode;
  currentMoment = computeMoment();
  for (const cb of listeners) cb();
}

export const getEnvironment = () => currentMoment;

export function subscribeEnvironment(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) scheduleNext();
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && typeof window !== "undefined") window.clearTimeout(timerId);
  };
}

if (typeof window !== "undefined") {
  const refresh = () => tickEnvironment();
  window.addEventListener("hashchange", refresh);
  window.addEventListener("popstate", refresh);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  if (typeof window.matchMedia === "function") {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", refresh);
  }
}
