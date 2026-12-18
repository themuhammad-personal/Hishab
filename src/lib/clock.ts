/**
 * Offline Solar, Lunar & Deterministic Seasonal Weather Engine for Hishab.
 * Adapted directly from Dinlipi's clock.ts:
 *  - Computes true sunrise & sunset for Dhaka (23.8103° N, 90.4125° E) using SunCalc.
 *  - Generates smooth, reproducible seasonal weather (clear / fair / cloudy / rain / mist)
 *    with zero network calls, zero Weather API, and zero GPS permissions.
 *  - Supports hidden dev/test query parameters (?time=HH:MM, ?weather=..., ?speed=N)
 *    from either URL search or HashRouter query string.
 */
import * as SunCalc from "suncalc";

export type Weather = "clear" | "fair" | "cloudy" | "rain" | "mist";
export type DayStage = "dawn" | "morning" | "noon" | "afternoon" | "golden" | "dusk" | "night";

const HOUR = 3600000;
const DAY = 24 * HOUR;
const DHAKA_LAT = 23.8;
const DHAKA_LON = 90.4;

export interface EnvOverrides {
  /** Override wall-clock minutes from midnight (0..1439), or null for real local time. */
  timeMinutes: number | null;
  /** Override weather condition, or null for deterministic seasonal offline forecast. */
  weather: Weather | null;
  /** Time speed multiplier for animation testing (default 1). */
  speed: number;
}

const VALID_WEATHER = new Set<Weather>(["clear", "fair", "cloudy", "rain", "mist"]);

/** Reads hidden test query parameters from both window.location.search and hash query. */
export function readEnvOverrides(loc?: { search?: string; hash?: string }): EnvOverrides {
  const out: EnvOverrides = { timeMinutes: null, weather: null, speed: 1 };
  if (typeof window === "undefined" && !loc) return out;
  const search = loc?.search ?? window.location.search ?? "";
  const hash = loc?.hash ?? window.location.hash ?? "";
  const hashQ = hash.includes("?") ? hash.slice(hash.indexOf("?")) : "";
  const merged = new URLSearchParams(search);
  if (hashQ) {
    for (const [k, v] of new URLSearchParams(hashQ).entries()) merged.set(k, v);
  }
  const tParam = merged.get("time");
  if (tParam) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(tParam.trim());
    if (m) {
      const hh = Number(m[1]);
      const mm = Number(m[2]);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) out.timeMinutes = hh * 60 + mm;
    }
  }
  const wParam = merged.get("weather")?.trim().toLowerCase() as Weather | undefined;
  if (wParam && VALID_WEATHER.has(wParam)) out.weather = wParam;
  const sParam = Number(merged.get("speed"));
  if (Number.isFinite(sParam) && sParam > 0 && sParam <= 86400) out.speed = sParam;
  return out;
}

/** Local wall-clock Date encoded as UTC fields (matching Dinlipi's DST-safe wall-clock pattern). */
export function wallClockDate(nowMs: number, overrides: EnvOverrides, bootMs: number): Date {
  const elapsed = (nowMs - bootMs) * overrides.speed;
  const offsetMin = -new Date(nowMs).getTimezoneOffset();
  if (overrides.timeMinutes != null) {
    const baseLocal = new Date(nowMs + offsetMin * 60000);
    const midnightUtc = Date.UTC(baseLocal.getUTCFullYear(), baseLocal.getUTCMonth(), baseLocal.getUTCDate());
    return new Date(midnightUtc + overrides.timeMinutes * 60000 + (overrides.speed > 1 ? elapsed : 0));
  }
  const virtualMs = bootMs + elapsed;
  return new Date(virtualMs + offsetMin * 60000);
}

function dhakaAlmanac(midnightUtc: number) {
  const origin = midnightUtc - 6 * HOUR;
  const sun = (dayOffset: number) => SunCalc.getTimes(new Date(origin + dayOffset * DAY + 12 * HOUR), DHAKA_LAT, DHAKA_LON);
  const s0 = sun(0);
  const fallbackRise = origin + 6 * HOUR;
  const fallbackSet = origin + 18 * HOUR;
  return {
    midnight: midnightUtc,
    rise: s0.sunrise ? +s0.sunrise : fallbackRise,
    set: s0.sunset ? +s0.sunset : fallbackSet,
    previousSet: sun(-1).sunset ? +sun(-1).sunset! : fallbackSet - DAY,
    nextRise: sun(1).sunrise ? +sun(1).sunrise! : fallbackRise + DAY,
  };
}

let cachedAlmanac: ReturnType<typeof dhakaAlmanac> | undefined;

/**
 * Maps wall-clock time to continuous solar hour (0..24 where 6.0 = Dhaka sunrise and 18.0 = Dhaka sunset)
 * and smooth lunar arc (0..1 across each seasonal night) + lunar illumination phase.
 */
export function solarTime(wallDate: Date) {
  const wall = wallDate.getTime();
  const midnight = Math.floor(wall / DAY) * DAY;
  if (midnight !== cachedAlmanac?.midnight) cachedAlmanac = dhakaAlmanac(midnight);
  const { rise, set, previousSet, nextRise } = cachedAlmanac;
  const instant = wall - 6 * HOUR;
  const solar =
    instant < rise
      ? 6 - (12 * (rise - instant)) / Math.max(1, rise - previousSet)
      : instant > set
        ? 18 + (12 * (instant - set)) / Math.max(1, nextRise - set)
        : 6 + (12 * (instant - rise)) / Math.max(1, set - rise);
  const skyHour = ((solar % 24) + 24) % 24;
  // Lunar arc glides smoothly across each night (moonrise around dusk, moonset around dawn).
  const moon = ((skyHour + 6) % 24) / 12;
  const illum = SunCalc.getMoonIllumination(new Date(instant));
  return {
    skyHour,
    moon: moon <= 1 ? moon : -1,
    moonPhase: illum.phase,
    moonFraction: illum.fraction,
  };
}

export interface ForecastState {
  now: Weather;
  next: Weather;
  fraction: number;
}

/**
 * Reproducible, seasonal offline weather windows for Bengal (adapted from Dinlipi).
 * Winter early mornings (Dec–Feb) favour mist; monsoon months (May–Sep) favour rain & clouds.
 */
export function forecast(wallDate: Date, forcedWeather: Weather | null = null): ForecastState {
  if (forcedWeather) return { now: forcedWeather, next: forcedWeather, fraction: 0 };
  const period = wallDate.getTime() / (HOUR * 1.5);
  function scene(i: number): Weather {
    const stamp = new Date(i * HOUR * 1.5);
    const m = stamp.getUTCMonth();
    const h = stamp.getUTCHours();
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

/** Classifies solar hour into the 7 natural stages of the Bengali day. */
export function stageOf(skyHour: number): DayStage {
  if (skyHour < 5.0 || skyHour >= 19.35) return "night";
  if (skyHour < 6.8) return "dawn";
  if (skyHour < 11.5) return "morning";
  if (skyHour < 14.8) return "noon";
  if (skyHour < 16.5) return "afternoon";
  if (skyHour < 18.0) return "golden";
  return "dusk";
}

export function stageLabel(stage: DayStage, en: boolean): string {
  if (en) {
    return { dawn: "Dawn", morning: "Morning", noon: "Midday", afternoon: "Afternoon", golden: "Golden Hour", dusk: "Twilight", night: "Night" }[stage];
  }
  return { dawn: "ভোর", morning: "সকাল", noon: "দুপুর", afternoon: "বিকেল", golden: "গোল্ডেন আওয়ার", dusk: "সন্ধ্যা", night: "রাত" }[stage];
}

export function weatherLabel(weather: Weather, en: boolean): string {
  if (en) {
    return { clear: "Clear sky", fair: "Light breeze", cloudy: "Cloudy", rain: "Rainy", mist: "Misty" }[weather];
  }
  return { clear: "পরিষ্কার আকাশ", fair: "হালকা মেঘ", cloudy: "মেঘলা", rain: "বৃষ্টি", mist: "কুয়াশা" }[weather];
}

export function greetingForHour(hour: number, en: boolean): string {
  if (hour < 5 || hour >= 20) return en ? "Good night" : "শুভ রাত্রি";
  if (hour < 12) return en ? "Good morning" : "শুভ সকাল";
  if (hour < 15.5) return en ? "Good afternoon" : "শুভ দুপুর";
  if (hour < 18) return en ? "Good afternoon" : "শুভ বিকেল";
  return en ? "Good evening" : "শুভ সন্ধ্যা";
}
