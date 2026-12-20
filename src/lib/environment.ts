/**
 * The Live Environment Engine — one source for the hour, the weather, the painted scene and
 * the colours of the whole app.
 *
 * The method and much of the code are দিনলিপি's (clock.ts · palette.ts · daylight.ts), adapted
 * to হিসাব: the device's own clock gives the wall time; sunrise and sunset are reckoned for
 * Dhaka (23.8° N, 90.4° E) with SunCalc; the weather is a seasonal, reproducible forecast made
 * from the date alone — no network, no GPS, no API. From that one `Light` come
 *   - the canvas scene on the home page (always the real hour and weather), and
 *   - every CSS colour variable of the app (`paletteFor`), in the chosen theme mode.
 * Nothing here shows a clock; the time is only used inside.
 */
import * as SunCalcModule from "suncalc";
import type { ThemeMode } from "./types";

// suncalc is a CommonJS module: take its functions whichever way the bundler hands them over
const SunCalc: typeof SunCalcModule = (SunCalcModule as { default?: typeof SunCalcModule }).default ?? SunCalcModule;

/* ------------------------------------------------------------------ */
/* Light (দিনলিপি palette.ts)                                          */
/* ------------------------------------------------------------------ */
export type Weather = "clear" | "fair" | "cloudy" | "rain" | "mist";
export const tones = ["night", "dusk", "dawn", "day", "gold"] as const;
export type Tone = (typeof tones)[number];
export type Light = Record<Tone, number> & {
  sun: number; moon: number; moonHeight: number; altitude: number;
  cloud: number; fog: number; rainfall: number; breeze: number;
};

/** Solar hours (6 = sunrise, 18 = sunset) at which each paint takes over: night → dawn → day → golden hour → dusk → night. */
const cycle: [number, Tone][] = [
  [0, "night"], [4.8, "night"], [5.46, "dusk"], [6.09, "dawn"], [7.55, "dawn"],
  [10.22, "day"], [13.8, "day"], [16.68, "gold"], [17.92, "gold"],
  [18.52, "dusk"], [19.35, "night"], [24, "night"],
];
const skies = {
  clear: { cloud: 0, fog: 0, rainfall: 0, breeze: 0.74 },
  fair: { cloud: 0.06, fog: 0, rainfall: 0, breeze: 1.06 },
  cloudy: { cloud: 0.68, fog: 0.11, rainfall: 0, breeze: 1.65 },
  rain: { cloud: 1, fog: 0.23, rainfall: 1, breeze: 2.4 },
  mist: { cloud: 0.32, fog: 1, rainfall: 0, breeze: 0.4 },
} satisfies Record<Weather, object>;

export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
export const smooth = (a: number, b: number, v: number) => {
  const p = clamp((v - a) / (b - a));
  return p * p * (3 - 2 * p);
};

export interface Forecast { now: Weather; next: Weather; fraction: number }

export function lightFor(hour: number, moon: number, sky: Forecast): Light {
  const i = cycle.findIndex(([start]) => start > hour);
  const [a, from] = cycle[i - 1], [b, to] = cycle[i];
  const ratio = smooth(a, b, hour);
  const result: Light = {
    night: 0, dusk: 0, dawn: 0, day: 0, gold: 0,
    sun: clamp((hour - 6) / 12), moon: clamp(moon),
    moonHeight: moon < 0 ? 0 : Math.sin(moon * Math.PI),
    altitude: Math.sin(((hour - 6) * Math.PI) / 12), ...skies[sky.now],
  };
  result[from] += 1 - ratio;
  result[to] += ratio;
  // the last minutes of a weather window mix into the next, so the sky never jumps
  const blend = smooth(0.91, 1, sky.fraction);
  for (const k of ["cloud", "fog", "breeze", "rainfall"] as const) result[k] += (skies[sky.next][k] - result[k]) * blend;
  return result;
}

/* ------------------------------------------------------------------ */
/* Clock, sun and weather (দিনলিপি clock.ts)                           */
/* ------------------------------------------------------------------ */
const HOUR = 3600000, DAY = 24 * HOUR;

/** Wall time of this device as a Date whose UTC accessors read local hours (independent of host DST). */
export function dateAt(time: number) {
  return new Date(time - new Date(time).getTimezoneOffset() * 60000);
}

function dhakaDay(midnight: number) {
  const origin = midnight - 6 * HOUR;
  const sun = (day: number) => SunCalc.getTimes(new Date(origin + day * DAY + 12 * HOUR), 23.8, 90.4);
  const { sunrise, sunset } = sun(0);
  return { midnight, rise: Number(sunrise), set: Number(sunset), previousSet: Number(sun(-1).sunset), nextRise: Number(sun(1).sunrise) };
}
let almanac: ReturnType<typeof dhakaDay> | undefined;

/** Stretches the day so that 6 is always sunrise and 18 always sunset at Dhaka, in any season. */
export function solarTime(date: Date) {
  const wall = date.getTime(), midnight = Math.floor(wall / DAY) * DAY;
  if (midnight !== almanac?.midnight) almanac = dhakaDay(midnight);
  const { rise, set, previousSet, nextRise } = almanac;
  const instant = wall - 6 * HOUR;
  const solar = instant < rise ? 6 - (12 * (rise - instant)) / (rise - previousSet)
    : instant > set ? 18 + (12 * (instant - set)) / (nextRise - set)
      : 6 + (12 * (instant - rise)) / (set - rise);
  const skyHour = (solar + 24) % 24;
  // the moon completes its arc over each seasonal night
  const moon = ((skyHour + 6) % 24) / 12;
  return { skyHour, moon: moon <= 1 ? moon : -1 };
}

/**
 * Seasonal, reproducible weather in 90-minute windows: the same date always has the same
 * sky. Monsoon months rain often; winter dawns can be misty.
 */
export function forecast(date: Date): Forecast {
  const period = date.getTime() / (HOUR * 1.5);
  function scene(i: number): Weather {
    const stamp = new Date(i * HOUR * 1.5);
    const m = stamp.getUTCMonth(), h = stamp.getUTCHours();
    const monsoon = m >= 4 && m <= 8;
    let n = Math.imul(i ^ (i >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    const key = ((n ^ (n >>> 16)) >>> 0) % 100;
    if ((m === 11 || m < 2) && h >= 4 && h <= 7 && key < 26) return "mist";
    if (key < (monsoon ? 23 : 3)) return "rain";
    if (key < (monsoon ? 46 : 12)) return "cloudy";
    return key < 62 ? "fair" : "clear";
  }
  const i = Math.floor(period);
  return { now: scene(i), next: scene(i + 1), fraction: period - i };
}

export interface Moment { at: number; date: Date; skyHour: number; light: Light; weather: Weather; /** lit share of the moon tonight, 0 (new) – 1 (full) */ moonFraction: number }

export function measure(now: number, fixed?: Weather | null): Moment {
  const date = dateAt(now);
  const { skyHour, moon } = solarTime(date);
  const sky = fixed ? { now: fixed, next: fixed, fraction: 0 } : forecast(date);
  return { at: now, date, skyHour, light: lightFor(skyHour, moon, sky), weather: sky.fraction > 0.955 ? sky.next : sky.now, moonFraction: SunCalc.getMoonIllumination(new Date(now)).fraction };
}

/* ------------------------------------------------------------------ */
/* Colour (দিনলিপি daylight.ts)                                        */
/* ------------------------------------------------------------------ */
export type RGB = [number, number, number];
const parse = (hex: string): RGB => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4), 16)];
const color = (a: RGB) => "#" + a.map((n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0")).join("");
const mix = (a: RGB, b: RGB, p: number) => a.map((v, i) => v + (b[i] - v) * p) as RGB;
const triple = (a: RGB) => a.map((n) => Math.round(clamp(n, 0, 255))).join(",");
const white = parse("ffffff"), black = parse("000000");
function luma(a: RGB) {
  const [r, g, b] = a.map((v) => (v / 255 <= 0.04045 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
export function contrast(a: RGB, b: RGB) {
  const x = luma(a), y = luma(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export const hexToRgb = (hex: string) => parse(hex.replace("#", ""));

// Near the middle of twilight a naive crossfade would turn both paper and ink grey. Keep the
// paper continuous and constrain each ink to the perceptually stronger side of the surface.
function surface(basis: RGB) {
  let paper = parse(color(basis).slice(1));
  const dark = luma(paper) < 0.179;
  const deepest = dark ? white : black;
  // হিসাব is read for its figures: the paper never rests in the middle greys of twilight, where
  // no ink can be strong. It keeps to the light or the dark side of them (the change-over is faded).
  if (contrast(paper, deepest) < 8) {
    const away = dark ? black : white;
    let low = 0, high = 1;
    for (let i = 0; i < 10; i++) {
      const p = (low + high) / 2;
      if (contrast(mix(paper, away, p), deepest) < 8) low = p;
      else high = p;
    }
    paper = parse(color(mix(paper, away, high)).slice(1));
  }
  const headroom = smooth(4.6, 10.5, contrast(paper, deepest));
  const ground = (light: string, night: string, fraction: number) => mix(paper, parse(dark ? night : light), fraction * headroom);
  const ink = (light: string, night: string, floor = 6.9) => {
    const preferred = parse(dark ? night : light);
    const target = Math.min(contrast(paper, deepest), floor);
    if (contrast(paper, preferred) >= target) return color(preferred);
    let low = 0, high = 1;
    for (let i = 0; i < 10; i++) {
      const p = (low + high) / 2;
      if (contrast(paper, mix(preferred, deepest, p)) < target) low = p;
      else high = p;
    }
    return color(mix(preferred, deepest, high));
  };
  return { paper, dark, headroom, ink, ground };
}

/** The five paint weights of the hour applied to five pigments: night · dusk · dawn · day · golden hour. */
const pigmentOf = (light: Light) => (...stops: string[]) =>
  tones.reduce((sum, tone, i) => {
    const stop = parse(stops[i]);
    return sum.map((v, j) => v + stop[j] * light[tone]) as RGB;
  }, [0, 0, 0] as RGB);

export interface Palette { vars: Record<string, string>; dark: boolean }

/**
 * Every colour of the app for one moment of light.
 *  - `time`   follows the hour and the weather: cool and soft at dawn, bright by day, warm gold
 *             in the late afternoon, mixed at dusk, deep and cool at night; cloud, rain and mist
 *             grey the paper.
 *  - `light` / `dark` / `system` are fixed papers made by the very same formulas.
 * The meaning of the money colours never changes: income stays green, debt red, the brand
 * green and gold — only their strength is tuned so they stay readable on the paper of the hour.
 */
export function paletteFor(light: Light, mode: ThemeMode, systemDark: boolean): Palette {
  const pigment = pigmentOf(light);
  const manualDark = mode === "dark" || (mode === "system" && systemDark);
  const timed = mode === "time";
  const depth = light.night + 0.74 * light.dusk;
  const shade = timed ? depth : Number(manualDark);
  const cloud = light.cloud * 0.23;
  const paperTone = pigment("0b161c", "3c3d55", "edf1ee", "f8f5ec", "f8e9cf");
  const weathered = mix(mix(paperTone, mix(parse("dbe4e2"), parse("12273a"), depth), cloud), mix(parse("eceeec"), parse("1b2b37"), depth), light.fog * 0.16);
  const { paper, dark, ink, ground, headroom } = surface(timed ? weathered : parse(manualDark ? "0d151a" : "f6f2e9"));
  const warmth = timed ? light.gold * 0.92 + light.dawn * 0.4 + light.dusk * 0.32 : 0.13 * (1 - shade);
  const pair = (day: string, night: string) => color(mix(parse(day), parse(night), shade));
  const card = ground("fffdf8", "22343f", 0.62);
  const tone = dark ? "0 0 0" : "27 42 51";
  // the two wet washes behind every page take the colour of the sky of the hour
  const washTop = timed ? pigment("2e4a7d", "7b5c8d", "8fb9c6", "1b7184", "d9962e") : parse(manualDark ? "3b93a5" : "1b7184");
  const washLow = timed ? pigment("1b7184", "c26a4f", "e7b98c", "d19a2e", "cf6a37") : parse(manualDark ? "d5a443" : "d19a2e");
  // what the materials and the page scenes are lit by — the theme's own light, so a scene always
  // belongs to the page it sits on: the real hour in `time`, fixed day or night otherwise
  const real = sceneColors(light);
  const sky = timed ? real : manualDark ? { top: "#0d2041", low: "#7288b2" } : { top: "#84c9ed", low: "#fff3d0" };
  const lamp = timed ? real.lamps : Number(manualDark);
  // the light crosses from one side to the other with the sun, and with the moon by night
  const lightX = timed ? clamp((light.altitude < 0 ? Math.max(light.moon, 0) : light.sun) * 2 - 1, -1, 1) * 0.9 : manualDark ? 0.3 : -0.35;
  const lightWarmth = timed ? clamp(light.gold * 0.9 + light.dusk * 0.75 + light.dawn * 0.45 + light.night * 0.34 + lamp * 0.2) : manualDark ? 0.42 : 0.14;
  const tint = (day: string, night: string) => ink(day, night, 5.2);
  const vars: Record<string, string> = {
    daylight: (1 - shade).toFixed(3), lamp: lamp.toFixed(3), "light-x": lightX.toFixed(3), "light-warmth": lightWarmth.toFixed(3),
    "sky-top": sky.top, "sky-low": sky.low,
    // each page's own pigment, held to 4.5:1 against the paper of the hour
    "t-transactions": tint("0f5a6b", "8fd0dc"), "t-dues": tint("b53b2c", "f3a091"), "t-wallets": tint("8a4f24", "e0b48a"), "t-shopping": tint("3d7a34", "a5d79b"),
    "t-budget": tint("96640b", "ecc878"), "t-reports": tint("2c5f94", "a3c6ea"), "t-categories": tint("0d6c70", "8fd4d2"), "t-settings": tint("44586a", "b7c7d6"),
    paper: color(paper), solid: color(card), surface: `rgb(${card.map((n) => Math.round(n)).join(" ")} / 0.9)`,
    surface2: color(ground("cfc4a8", "7c98a8", dark ? 0.2 : 0.42)), line: color(ground("8a7b5e", "9fb6c2", dark ? 0.2 : 0.3)),
    ink: ink("1b2a33", "ebe6d9", 10), muted: ink("58666c", "9aa8ac", 4.6),
    primary: ink("0d5c50", "7fd0bd", 5.2), onprimary: dark ? "#06231c" : "#ffffff", primarysoft: color(ground("5fb3a1", "3f9c88", dark ? 0.26 : 0.3)),
    leaf: ink("2c7548", "8fcd9d", 4.7), leafsoft: color(ground("6fbf7f", "4fa76a", 0.28)),
    gold: ink("b97a12", "e0b45c", 3), goldsoft: color(ground("e8b84a", "b98f33", dark ? 0.24 : 0.34)), goldink: ink("6c4706", "f0d792", 6.5),
    rose: ink("b53b2c", "f0917f", 4.7), rosesoft: color(ground("e58a78", "c25a47", 0.28)),
    blue: ink("2c5f94", "9cc0e6", 4.7), bluesoft: color(ground("7fa9d6", "4d7fb3", 0.26)),
    shadow: `0 1px 1px rgb(${tone} / ${(0.05 + shade * 0.2).toFixed(3)}), 0 12px 24px -18px rgb(${tone} / ${(0.36 + shade * 0.45).toFixed(3)})`,
    scrim: `rgb(${dark ? "0 0 0" : "12 24 30"} / ${(0.5 + shade * 0.16).toFixed(3)})`,
    w1: pair("1b7184", "3b93a5"), w2: pair("d19a2e", "d5a443"), w3: pair("a65a33", "b06a44"), w4: pair("5a8f4a", "6c9c5a"),
    w5: pair("2e4a7d", "5373b3"), w6: pair("c2452f", "cf5b45"), wp: pair("fff6de", "d9cfb4"), wl: pair("3a2c22", "d8cdb6"),
    "wash-top": color(washTop), "wash-low": color(washLow),
    backdrop: (0.4 - 0.08 * shade).toFixed(3), warmth: warmth.toFixed(3), shade: shade.toFixed(3), grainlight: headroom.toFixed(3),
  };
  return { vars, dark };
}

export interface SceneColors {
  top: string; middle: string; low: string; mist: string; water: string; deep: string;
  /** rgb triples ("r,g,b") for canvas rgba() */
  cloud: string; haze: string;
  /** what the outdoor / indoor paintings are multiplied by */
  ambient: string; interior: RGB;
  /** how strongly lamps and lanterns are lit, 0–1 */
  lamps: number; depth: number;
}

/** The colours of the painted scene. Always the real hour and weather, whatever theme is chosen. */
export function sceneColors(light: Light): SceneColors {
  const pigment = pigmentOf(light);
  const depth = light.night + 0.74 * light.dusk;
  const overcast = light.cloud;
  const grey = mix(parse("9fb7c1"), parse("1b324e"), depth);
  const atmosphere = (...stops: string[]) => mix(pigment(...stops), grey, overcast * 0.54);
  const top = atmosphere("0d2041", "373554", "ffc89f", "84c9ed", "f5ad74");
  return {
    top: color(top), middle: color(atmosphere("234876", "6d5881", "ffd6ae", "b0dded", "ffbc70")),
    low: color(atmosphere("7288b2", "e49783", "ffdfb0", "fff3d0", "ffcb81")), mist: color(atmosphere("9cbfe6", "fcc6a2", "fff0cf", "fff9e7", "ffe599")),
    water: color(atmosphere("254f80", "7d6579", "d5bba5", "8fcfd6", "d59861")), deep: color(atmosphere("112c52", "3b4662", "97b6c5", "4f9aa8", "aa7058")),
    cloud: triple(mix(pigment("3a4a6e", "d9a3a8", "fff1e2", "ffffff", "ffe2b8"), mix(parse("8e9aa5"), parse("2b3850"), depth), overcast * 0.7)),
    haze: triple(atmosphere("5a79a8", "e0a898", "fff0d6", "eaf3f2", "ffdca0")),
    ambient: color(mix(pigment("2f4379", "b98a9f", "ffe1cc", "ffffff", "ffd9a3"), mix(parse("b7c3ca"), parse("44557a"), depth), overcast * 0.5 + light.rainfall * 0.14)),
    interior: mix(pigment("3b3644", "86696c", "efdccd", "f3ebe0", "f7d7a8"), mix(parse("a9b0b3"), parse("2b3140"), depth), overcast * 0.42),
    lamps: clamp(light.night + 0.53 * light.dusk + 0.24 * light.gold + 0.24 * light.rainfall),
    depth,
  };
}

/** A word for the hour, for screen readers (never shown as a clock). */
export function phaseOf(light: Light): Tone {
  return tones.reduce((best, tone) => (light[tone] > light[best] ? tone : best), "night" as Tone);
}

/* ------------------------------------------------------------------ */
/* Runtime: one clock for the scene and the theme                      */
/* ------------------------------------------------------------------ */
/** Testing aids, read once from the address: ?time=18:30 · ?weather=rain|mist|cloudy|clear|fair · ?speed=600. No UI. */
interface Override { minutes: number | null; weather: Weather | null; speed: number; origin: number }
let override: Override | null | undefined;
function readOverride(): Override | null {
  if (typeof location === "undefined") return null;
  // read from the address itself or from after the # (the app routes by hash)
  const q = new URLSearchParams(location.search || location.hash.split("?")[1] || "");
  const t = /^(\d{1,2}):(\d{2})$/.exec(q.get("time") ?? "");
  const weather = (["clear", "fair", "cloudy", "rain", "mist"] as const).find((w) => w === q.get("weather")) ?? null;
  const speed = Number(q.get("speed"));
  if (!t && !weather && !(speed > 0)) return null;
  return { minutes: t ? Math.min(23, +t[1]) * 60 + Math.min(59, +t[2]) : null, weather, speed: speed > 0 ? Math.min(speed, 86400) : 1, origin: Date.now() };
}
function clock(): { now: number; weather: Weather | null; fast: boolean } {
  if (override === undefined) override = readOverride();
  const real = Date.now();
  if (!override) return { now: real, weather: null, fast: false };
  let base = override.origin;
  if (override.minutes != null) {
    const d = new Date(base);
    d.setHours(0, override.minutes, 0, 0);
    base = d.getTime();
  }
  return { now: base + (real - override.origin) * override.speed, weather: override.weather, fast: override.speed !== 1 };
}

let mode: ThemeMode = "time";
let moment: Moment | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;
let shown: Record<string, string> | null = null;
let darkNow = false;
let tween = 0;
let tweenStart = 0;
const sceneListeners = new Set<() => void>();
const themeListeners = new Set<() => void>();
const systemDark = () => (typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null);

function read(): Moment {
  const c = clock();
  return measure(c.now, c.weather);
}
export const getMoment = (): Moment => (moment ??= read());
export const isDark = () => darkNow;

export function subscribeMoment(callback: () => void) {
  sceneListeners.add(callback);
  return () => { sceneListeners.delete(callback); };
}
export function subscribeDark(callback: () => void) {
  themeListeners.add(callback);
  return () => { themeListeners.delete(callback); };
}

function paint(vars: Record<string, string>, dark: boolean) {
  const root = document.documentElement;
  for (const [key, value] of Object.entries(vars)) {
    if (root.style.getPropertyValue("--" + key) !== value) root.style.setProperty("--" + key, value);
  }
  const scheme = dark ? "dark" : "light";
  if (root.dataset.theme !== scheme) root.dataset.theme = scheme;
  if (root.dataset.appearance !== mode) root.dataset.appearance = mode;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", vars.paper);
  if (dark !== darkNow) {
    darkNow = dark;
    for (const callback of themeListeners) callback();
  }
}

const HEX = /^#[0-9a-f]{6}$/;
/** Writes the palette of this moment to the page. Slow drifts are set directly; a jump (a new mode, a return after hours) is faded. */
function illuminate() {
  if (typeof document === "undefined") return;
  const target = paletteFor(getMoment().light, mode, Boolean(systemDark()?.matches));
  // a fade already under way keeps its clock: a new target only bends it, never restarts it
  const running = tween !== 0;
  if (tween && typeof cancelAnimationFrame === "function") cancelAnimationFrame(tween);
  tween = 0;
  const from = shown;
  const jump = from ? hexToRgb(from.paper).reduce((sum, v, i) => sum + Math.abs(v - hexToRgb(target.vars.paper)[i]), 0) : 0;
  if (!from || (jump < 30 && !running) || document.hidden || typeof requestAnimationFrame !== "function") {
    shown = target.vars;
    return paint(target.vars, target.dark);
  }
  const start = running ? tweenStart : performance.now();
  tweenStart = start;
  const step = (now: number) => {
    const p = smooth(0, 1, (now - start) / 700);
    const vars: Record<string, string> = {};
    for (const [key, to] of Object.entries(target.vars)) {
      const was = from[key] ?? to;
      vars[key] = HEX.test(was) && HEX.test(to) ? color(mix(hexToRgb(was), hexToRgb(to), p)) : p < 0.5 ? was : to;
    }
    shown = vars;
    paint(vars, target.dark);
    tween = p < 1 ? requestAnimationFrame(step) : 0;
  };
  tween = requestAnimationFrame(step);
}

function tick() {
  clearTimeout(timer);
  moment = read();
  illuminate();
  for (const callback of sceneListeners) callback();
  if (typeof document !== "undefined" && document.hidden) return;
  // the light moves slowly: every ten seconds is far finer than the eye (faster only under ?speed=)
  timer = setTimeout(tick, clock().fast ? 120 : 10000);
}

/** Chooses how the app is coloured and starts the clock. Safe to call again with a new mode. */
export function setThemeMode(next: ThemeMode) {
  mode = next;
  if (!started && typeof window !== "undefined") {
    started = true;
    systemDark()?.addEventListener("change", tick);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    window.addEventListener("focus", tick);
  }
  tick();
}

export function stopEnvironment() {
  clearTimeout(timer);
  if (tween && typeof cancelAnimationFrame === "function") cancelAnimationFrame(tween);
  tween = 0;
  if (!started || typeof window === "undefined") return;
  started = false;
  systemDark()?.removeEventListener("change", tick);
  document.removeEventListener("visibilitychange", tick);
  window.removeEventListener("pageshow", tick);
  window.removeEventListener("focus", tick);
}
