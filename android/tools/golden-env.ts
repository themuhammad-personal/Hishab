/** TZ=Asia/Dhaka npx vite-node android/tools/golden-env.ts — records the web's light and colours. */
import { writeFileSync } from "node:fs";
import { measure, paletteFor, sceneColors, type Weather } from "../../src/lib/environment";
const rows: unknown[] = [];
const fixed: (Weather | null)[] = [null, null, "rain", "mist", "cloudy", "clear", "fair"];
for (let i = 0; i < 220; i++) {
  const now = Date.UTC(2025, 0, 1) + i * 100_003_000 + (i % 24) * 3_600_000;
  const w = fixed[i % fixed.length];
  const m = measure(now, w);
  const mode = (["time", "time", "time", "light", "dark", "system"] as const)[i % 6];
  const p = paletteFor(m.light, mode, i % 12 === 5);
  const s = sceneColors(m.light);
  rows.push({ now, fixed: w, mode, systemDark: i % 12 === 5, skyHour: m.skyHour, weather: m.weather, moon: m.moonFraction,
    dark: p.dark, vars: p.vars, scene: [s.top, s.low, s.water, s.deep] });
}
writeFileSync("android/core/src/test/resources/env.json", JSON.stringify(rows));
console.log(rows.length);
