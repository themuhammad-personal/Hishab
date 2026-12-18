import { describe, expect, it } from "vitest";
import { contrast, forecast, hexToRgb, dateAt, measure, paletteFor, phaseOf, sceneColors, solarTime, type Weather } from "../environment";

/** A wall-clock moment on this machine, whatever its time zone. */
const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const WEATHERS: Weather[] = ["clear", "fair", "cloudy", "rain", "mist"];

describe("the live environment engine", () => {
  it("reckons the sun for Dhaka: 6 is sunrise and 18 is sunset in every season", () => {
    // Dhaka, 16 December: sunrise ≈ 06:34, sunset ≈ 17:15 local
    expect(solarTime(dateAt(at(2026, 12, 16, 6, 34))).skyHour).toBeCloseTo(6, 0);
    expect(solarTime(dateAt(at(2026, 12, 16, 17, 15))).skyHour).toBeCloseTo(18, 0);
    // 21 June: sunrise ≈ 05:12, sunset ≈ 18:48
    expect(solarTime(dateAt(at(2026, 6, 21, 5, 12))).skyHour).toBeCloseTo(6, 0);
    expect(solarTime(dateAt(at(2026, 6, 21, 18, 48))).skyHour).toBeCloseTo(18, 0);
    expect(solarTime(dateAt(at(2026, 6, 21, 12))).moon).toBe(-1); // no moon arc by day
  });

  it("walks through dawn, day, golden hour, dusk and night", () => {
    const phase = (h: number, m = 0) => phaseOf(measure(at(2026, 3, 20, h, m), "clear").light);
    expect(phase(2)).toBe("night");
    expect(phase(6, 30)).toBe("dawn");
    expect(phase(12)).toBe("day");
    expect(phase(17)).toBe("gold");
    expect(phase(18, 30)).toBe("dusk");
    expect(phase(22)).toBe("night");
  });

  it("makes the same weather for the same date, offline, and follows the seasons", () => {
    const a = forecast(dateAt(at(2026, 7, 10, 15)));
    expect(forecast(dateAt(at(2026, 7, 10, 15)))).toEqual(a);
    const count = (month: number, kind: Weather, hours: number[]) => {
      let n = 0;
      for (let d = 1; d <= 28; d++) for (const h of hours) if (forecast(dateAt(at(2026, month, d, h))).now === kind) n++;
      return n;
    };
    const day = [0, 3, 6, 9, 12, 15, 18, 21];
    expect(count(7, "rain", day)).toBeGreaterThan(count(1, "rain", day) * 3); // monsoon
    expect(count(1, "mist", [5, 6])).toBeGreaterThan(0); // winter dawns
    expect(count(7, "mist", day)).toBe(0);
    for (const w of WEATHERS) expect(measure(at(2026, 5, 5, 9), w).weather).toBe(w);
  });

  it("changes smoothly: no jump in the light from one minute to the next", () => {
    let prev = measure(at(2026, 12, 16, 0), "clear").light;
    for (let min = 1; min < 24 * 60; min++) {
      const next = measure(at(2026, 12, 16, 0, min), "clear").light;
      for (const k of ["night", "dusk", "dawn", "day", "gold"] as const) expect(Math.abs(next[k] - prev[k])).toBeLessThan(0.06);
      prev = next;
    }
  });

  it("keeps every text colour readable on the paper of every hour and weather", () => {
    for (const weather of WEATHERS) {
      for (let min = 0; min < 24 * 60; min += 7) {
        const { vars } = paletteFor(measure(at(2026, 12, 16, 0, min), weather).light, "time", false);
        const on = (key: string, surface = "paper") => contrast(hexToRgb(vars[key]), hexToRgb(vars[surface]));
        const where = `${weather} ${Math.floor(min / 60)}:${min % 60}`;
        expect(on("ink"), where).toBeGreaterThanOrEqual(7);
        for (const key of ["muted", "primary", "leaf", "rose", "blue"]) expect(on(key), `${key} ${where}`).toBeGreaterThanOrEqual(4.4);
        expect(on("ink", "solid"), `card ${where}`).toBeGreaterThanOrEqual(6.5);
        expect(on("onprimary", "primary"), `button ${where}`).toBeGreaterThanOrEqual(4.4);
      }
    }
  });

  it("the money colours keep their meaning: income green, debt red, in every light", () => {
    for (let h = 0; h < 24; h++) {
      const { vars } = paletteFor(measure(at(2026, 8, 2, h), "rain").light, "time", false);
      const [lr, lg, lb] = hexToRgb(vars.leaf), [rr, rg, rb] = hexToRgb(vars.rose);
      expect(lg).toBeGreaterThan(lr);
      expect(lg).toBeGreaterThan(lb);
      expect(rr).toBeGreaterThan(rg);
      expect(rr).toBeGreaterThan(rb);
    }
  });

  it("offers four modes; the fixed ones ignore the hour, and the scene never does", () => {
    const noon = measure(at(2026, 12, 16, 12), "clear").light;
    const night = measure(at(2026, 12, 16, 23), "clear").light;
    expect(paletteFor(noon, "time", true).dark).toBe(false);
    expect(paletteFor(night, "time", false).dark).toBe(true);
    expect(paletteFor(night, "light", true)).toEqual(paletteFor(noon, "light", false));
    expect(paletteFor(noon, "dark", false).dark).toBe(true);
    expect(paletteFor(noon, "dark", false).vars.paper).toBe("#0d151a");
    expect(paletteFor(noon, "light", false).vars.paper).toBe("#f6f2e9");
    expect(paletteFor(noon, "system", true).vars).toEqual(paletteFor(noon, "dark", false).vars);
    expect(paletteFor(noon, "system", false).vars).toEqual(paletteFor(noon, "light", false).vars);
    // rain greys the paper of the hour
    expect(paletteFor(measure(at(2026, 12, 16, 12), "rain").light, "time", false).vars.paper).not.toBe(paletteFor(noon, "time", false).vars.paper);
    // the scene: lamps at night, none at noon; a different sky
    expect(sceneColors(night).lamps).toBeGreaterThan(0.9);
    expect(sceneColors(noon).lamps).toBeLessThan(0.05);
    expect(sceneColors(night).top).not.toBe(sceneColors(noon).top);
  });
});
