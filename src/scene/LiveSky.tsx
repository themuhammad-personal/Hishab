/**
 * Pure Watercolor / Gouache Live Sky & River Canvas Renderer for Hishab Home.
 * Technical lifecycle & optical algorithms adapted directly from Dinlipi's River.tsx,
 * sky.ts, riverbank.ts, and paint.ts:
 *  - DPR-capped ResizeObserver, IntersectionObserver, visibilitychange & prefers-reduced-motion.
 *  - Back-to-front layers (strictly NO bazar, ghat, settlement, boat, or extra buildings):
 *      1. Watercolor paper wash & gouache texture
 *      2. Continuous time- & weather-blended sky gradient
 *      3. Twinkling night stars
 *      4. Sun & Moon with multi-ring halos along natural sunrise/sunset & moonrise/moonset arcs
 *      5. Multi-layer drifting watercolor clouds modulated by cloud cover & breeze
 *      6. Open river with live sky tint, shimmering sun/moon reflection column & interactive ripples
 *      7. Rain streaks + surface splashes (rain) and horizon mist veils (mist)
 */
import { useEffect, useRef } from "react";
import { clamp, smooth, tones, type Light } from "./palette";

type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];
interface Ripple { x: number; y: number; start: number }

const TAU = Math.PI * 2;

// Deterministic PRNG matching Dinlipi's paint.ts so stars, clouds & raindrops never flicker on resize.
let seed = 79821;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const drops = Array.from({ length: 420 }, () => ({ u: rand(), v: rand(), a: rand(), b: rand(), c: rand() }));

const hex = (h: string): RGB => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const mix = (a: RGB, b: RGB, p: number): RGB => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
const rgb = (a: RGB, alpha = 1) => `rgba(${Math.round(clamp(a[0], 0, 255))},${Math.round(clamp(a[1], 0, 255))},${Math.round(clamp(a[2], 0, 255))},${alpha})`;

function pigment(light: Light, stops: [string, string, string, string, string]): RGB {
  return tones.reduce<RGB>(
    (acc, tone, i) => {
      const c = hex(stops[i]);
      return [acc[0] + c[0] * light[tone], acc[1] + c[1] * light[tone], acc[2] + c[2] * light[tone]];
    },
    [0, 0, 0],
  );
}

function glow(c: Ctx, x: number, y: number, rx: number, ry: number, color: string, strength: number) {
  if (strength <= 0.003 || rx <= 0 || ry <= 0) return;
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${color},${clamp(strength)})`);
  g.addColorStop(0.36, `rgba(${color},${clamp(strength * 0.52)})`);
  g.addColorStop(1, `rgba(${color},0)`);
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

/** Offscreen cold-pressed watercolor paper grain tile (generated once, zero network requests). */
function createPaperPattern(c: Ctx): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = 96;
  tile.height = 96;
  const tc = tile.getContext("2d");
  if (!tc) return null;
  const img = tc.createImageData(96, 96);
  let s = 1337;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const v = 225 + (s % 30);
    img.data[i] = v;
    img.data[i + 1] = v - 2;
    img.data[i + 2] = v - 8;
    img.data[i + 3] = 20;
  }
  tc.putImageData(img, 0, 0);
  return c.createPattern(tile, "repeat");
}

function drawWatercolorClouds(c: Ctx, w: number, h: number, horizon: number, light: Light, t: number) {
  const density = clamp(0.18 + light.cloud * 0.88 + light.fog * 0.25);
  const depth = light.night + light.dusk * 0.72;
  const bodyBase = pigment(light, ["1b2c44", "5b4d6d", "f2dfd5", "f8faf5", "f7d6a6"]);
  const bodyColor = mix(bodyBase, mix(hex("8fa2ad"), hex("1b2b3d"), depth), light.cloud * 0.65);
  const rimBase = pigment(light, ["557499", "eb9d7e", "ffe9cc", "ffffff", "ffdf9c"]);
  const rimColor = mix(rimBase, bodyColor, light.cloud * 0.45);
  const count = Math.round(5 + density * 9);

  c.save();
  for (let i = 0; i < count; i++) {
    const d = drops[30 + i];
    const layer = i % 3;
    const speed = (0.0028 + layer * 0.0018) * (0.65 + light.breeze * 0.55);
    const span = w * (0.24 + d.a * 0.26 + light.cloud * 0.12);
    const ch = h * (0.055 + d.b * 0.058 + light.cloud * 0.025);
    const cx = ((d.u + t * speed) % 1.38 - 0.19) * w;
    const cy = horizon * (0.16 + layer * 0.22 + d.v * 0.14);
    const alpha = clamp((0.26 + density * 0.52) * (0.65 + d.c * 0.35), 0.12, 0.86);

    // Painted multi-lobe gouache cloud wash
    const puffs = [
      [-0.32, 0.16, 0.36, 0.48],
      [-0.1, -0.08, 0.42, 0.68],
      [0.14, 0.02, 0.38, 0.58],
      [0.34, 0.18, 0.3, 0.42],
    ];
    for (const [ox, oy, rx, ry] of puffs) {
      const px = cx + ox * span;
      const py = cy + oy * ch;
      const grad = c.createRadialGradient(px, py - ry * ch * 0.32, ch * 0.08, px, py, rx * span);
      grad.addColorStop(0, rgb(rimColor, alpha));
      grad.addColorStop(0.55, rgb(bodyColor, alpha * 0.82));
      grad.addColorStop(1, rgb(bodyColor, 0));
      c.fillStyle = grad;
      c.beginPath();
      c.ellipse(px, py, rx * span, ry * ch * 1.45, 0, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

function drawSunAndMoon(
  c: Ctx,
  w: number,
  h: number,
  horizon: number,
  cssWidth: number,
  light: Light,
  moonFraction: number,
) {
  const lunar = light.altitude < 0;
  const phase = lunar ? light.moon : light.sun;
  const elevation = lunar ? light.moonHeight : Math.sin(Math.PI * phase);
  const east = 0.44 + 0.08 * smooth(760, 380, cssWidth);
  const west = 0.86;
  const travel = phase * 0.74 + smooth(0, 1, phase) * 0.26;
  const x = w * (east + (west - east) * travel);
  const r = Math.min(w * 0.052, h * 0.105) * (lunar ? 0.92 - 0.08 * elevation : 1.08 - 0.24 * elevation);
  const highY = h * (lunar ? 0.2 : 0.17);
  const lowY = horizon + r * 0.58;
  const y = lowY + (highY - lowY) * elevation ** 0.78;

  const visibility = clamp(1 - light.cloud * 1.08) * (1 - 0.72 * light.fog);
  const strength = visibility * smooth(0, 0.025, elevation) * (lunar ? smooth(0, 0.65, light.dusk + light.night) : 1);

  if (strength > 0.01) {
    c.save();
    // Clip above horizon so sunrise/sunset & moonrise/moonset emerge organically from the river line
    c.beginPath();
    c.rect(0, 0, w, horizon + 2);
    c.clip();
    c.globalAlpha = strength;

    if (lunar) {
      const low = smooth(0.32, 0, elevation);
      glow(c, x, y, r * 4.4, r * 4.4, `${Math.round(176 + low * 72)},${Math.round(214 - low * 18)},${Math.round(252 - low * 110)}`, 0.44);
      glow(c, x, y, r * 1.9, r * 1.9, "245,248,255", 0.52);
      // Luminous gouache crescent moon clipped cleanly so zero shadow leaks into the halo
      const mCanvas = document.createElement("canvas");
      const mSize = Math.max(8, Math.ceil(r * 2.4));
      mCanvas.width = mSize;
      mCanvas.height = mSize;
      const mc = mCanvas.getContext("2d");
      if (mc) {
        const cxm = mSize / 2;
        mc.fillStyle = "#faf8eb";
        mc.beginPath();
        mc.arc(cxm, cxm, r, 0, TAU);
        mc.fill();
        if (moonFraction < 0.88) {
          mc.globalCompositeOperation = "destination-out";
          mc.beginPath();
          mc.arc(cxm + r * (0.36 + moonFraction * 0.55), cxm - r * 0.14, r * 0.94, 0, TAU);
          mc.fill();
        }
        c.drawImage(mCanvas, x - cxm, y - cxm);
      }
    } else {
      const low = smooth(0.62, 0.12, elevation);
      const warm = clamp(light.gold * (0.48 + low * 0.52) + light.dusk * 0.78 + light.dawn * (0.3 + low * 0.65));
      glow(c, x, y, r * 5.6, r * 2.5, "255,142,58", 0.46 * low);
      glow(c, x, y, r * 5.2, r * 4.2, "255,218,108", 0.2 + 0.34 * low);
      glow(c, x, y, r * 2.4, r * 2.4, "255,168,54", warm * 0.78);
      glow(c, x, y, r * 1.65, r * 1.65, "255,252,216", 0.78 - 0.32 * warm);
      const discGrad = c.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r);
      discGrad.addColorStop(0, "#fffff2");
      discGrad.addColorStop(0.65, warm > 0.45 ? "#ffd47e" : "#fff7cc");
      discGrad.addColorStop(1, warm > 0.45 ? "#f58a3c" : "#ffe08a");
      c.fillStyle = discGrad;
      c.beginPath();
      c.arc(x, y, r * 0.96, 0, TAU);
      c.fill();
    }
    c.restore();
  }
  return { x, r, moon: lunar, strength };
}

function drawRiverAndReflection(
  c: Ctx,
  w: number,
  h: number,
  horizon: number,
  light: Light,
  disc: { x: number; r: number; moon: boolean; strength: number },
  t: number,
  ripples: Ripple[],
) {
  const depth = light.night + light.dusk * 0.72;
  const overcast = clamp(light.cloud * 0.58 + light.fog * 0.32, 0, 0.85);
  const waterTop = mix(
    pigment(light, ["142c44", "6f5b72", "d9c1b0", "8dc9cd", "d89f6b"]),
    mix(hex("879fa8"), hex("132436"), depth),
    overcast,
  );
  const waterDeep = mix(
    pigment(light, ["081829", "2a354d", "6d8ea0", "3d7e8a", "7c5442"]),
    mix(hex("5f7680"), hex("0a1724"), depth),
    overcast,
  );

  const riverH = h - horizon;
  const wg = c.createLinearGradient(0, horizon, 0, h);
  wg.addColorStop(0, rgb(waterTop));
  wg.addColorStop(1, rgb(waterDeep));
  c.fillStyle = wg;
  c.fillRect(0, horizon, w, riverH);

  // Soft watercolor horizon shoreline mist seam
  const seam = c.createLinearGradient(0, horizon - 6, 0, horizon + 12);
  const mistTone = pigment(light, ["344e6b", "cf9784", "f7e3c9", "eef4e8", "f8dca8"]);
  seam.addColorStop(0, rgb(mistTone, 0));
  seam.addColorStop(0.5, rgb(mistTone, 0.36 + light.fog * 0.35));
  seam.addColorStop(1, rgb(mistTone, 0));
  c.fillStyle = seam;
  c.fillRect(0, horizon - 6, w, 18);

  // Shimmering sun/moon reflection column on water (Dinlipi riverbank.ts optical shimmer)
  c.save();
  c.beginPath();
  c.rect(0, horizon, w, riverH);
  c.clip();

  const power = disc.strength * (disc.moon ? 0.82 : 1.15 - light.day * 0.55);
  if (power > 0.01) {
    const cool = disc.moon ? 1 : smooth(0.56, 0.96, light.day);
    const col = `${Math.round(255 - 46 * cool)},${Math.round(176 + 62 * cool)},${Math.round(44 + 210 * cool)}`;
    const gleam = `rgb(255,${Math.round(248 + cool * 5)},${Math.round(212 + cool * 22)})`;
    glow(c, disc.x, horizon + riverH * 0.24, disc.r * 2.5, riverH * 0.9, col, power * (0.48 - 0.16 * cool));
    glow(c, disc.x, horizon + riverH * 0.32, disc.r * 0.95, riverH * 0.88, col, power * 0.6);

    const stripes = 86;
    for (let i = 0; i < stripes; i++) {
      const { u, v, a, b } = drops[i];
      const p = (i + a) / stripes;
      const spread = (0.24 + 1.05 * p) * disc.r * 1.45;
      const wave = Math.sin(p * 54 + t * 1.8 + a * 3) + 0.45 * Math.cos(p * 90 - t * 1.3);
      const shine = 0.52 + 0.48 * Math.sin(v * 58 + t * (1.2 + a * 0.8));
      const px = disc.x + spread * (wave * 0.28 + (u - 0.5) * (0.7 + a * 1.35));
      const py = horizon + 2 + p * riverH + Math.cos(t * 1.8 + 18 * v) * 1.2;
      const radX = disc.r * (0.1 + 0.52 * b) * (0.55 + p * 0.95);
      const radY = Math.max(0.8, (0.55 + v * 1.45) * (riverH / 160));
      c.globalAlpha = clamp(power * (0.22 + shine * 0.72) * (1 - smooth(0.5, 1.02, p)));
      c.fillStyle = i % 3 === 0 ? `rgb(${col})` : gleam;
      c.beginPath();
      c.ellipse(px, py, radX, radY, 0, 0, TAU);
      c.fill();
    }
  }

  // Gentle ambient river ripples across the water
  c.fillStyle = disc.moon ? "#c6ddff" : "#fff7d6";
  for (let i = 0; i < 64; i++) {
    const { u, v, a, b } = drops[180 + i];
    const pulse = Math.cos(u * 42 + t * (1.35 + a));
    const px = u * w + Math.sin(t * 0.65 + b * 18) * 6;
    const py = horizon + 4 + v * (riverH - 6);
    c.globalAlpha = (disc.moon ? 0.24 : 0.36) * (1 - light.cloud * 0.7) * (0.45 + pulse * 0.5) * (0.5 + b * 0.5);
    c.beginPath();
    c.ellipse(px, py, (5 + 16 * a) * (0.5 + v * 0.9), 0.75 + b * 0.85, 0, 0, TAU);
    c.fill();
  }

  // Interactive pointer water ripples
  for (const rp of ripples) {
    const dFactor = clamp((rp.y - horizon) / Math.max(1, riverH));
    for (let i = 0; i < 3; i++) {
      const age = (t - rp.start - 0.17 * i) / 1.85;
      if (age <= 0 || age > 1) continue;
      const rad = (24 + 44 * dFactor) * age ** 0.68;
      c.globalAlpha = (1 - age) * (0.7 - i * 0.12);
      c.lineWidth = Math.max(1, 1.8 - age);
      c.strokeStyle = disc.moon ? "#cfe3ff" : "#fff8dc";
      c.beginPath();
      c.ellipse(rp.x, rp.y, rad, rad * (0.14 + 0.1 * dFactor), 0, 0, TAU);
      c.stroke();
    }
  }
  c.restore();
}

function drawWeatherEffects(c: Ctx, w: number, h: number, horizon: number, light: Light, t: number) {
  // Mist veil across horizon & river
  if (light.fog > 0.015 || light.dawn > 0.2) {
    const mistPower = clamp(light.fog * 0.78 + light.dawn * 0.16);
    const mistRgb = light.night > 0.55 ? "78,104,136" : "244,242,232";
    c.save();
    if (light.fog > 0.01) {
      c.fillStyle = `rgba(${mistRgb},${light.fog * 0.26})`;
      c.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 6; i++) {
      const { u, a, b } = drops[110 + i];
      const mx = ((u + t * (0.003 + a * 0.002)) % 1.4 - 0.2) * w;
      const my = horizon + (a - 0.45) * h * 0.26;
      glow(c, mx, my, w * (0.34 + b * 0.24), h * (0.16 + a * 0.12), mistRgb, mistPower * (0.32 + b * 0.24));
    }
    c.restore();
  }

  // Rain streaks & river raindrops
  if (light.rainfall > 0.015) {
    const rain = light.rainfall;
    c.save();
    c.lineCap = "round";
    c.strokeStyle = "#e4f4ff";
    const count = Math.min(210, Math.round((w * h) / 2600 + 80));
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      for (let i = k; i < count; i += 3) {
        const { u, v, a, b } = drops[i];
        const y = ((v + t * (0.78 + a * 0.36 + k * 0.2)) % 1) * (h + 36) - 18;
        const x = ((u * (w + 0.26 * h) - y * 0.18 + w) % (w + 0.22 * h)) - h * 0.1;
        const len = 10 + b * 14 + k * 4;
        c.moveTo(x, y);
        c.lineTo(x - len * 0.18, y + len);
      }
      c.lineWidth = 0.85 + 0.35 * k;
      c.globalAlpha = (0.24 + k * 0.07) * rain;
      c.stroke();
    }
    // Raindrop splashes on river surface
    for (let i = 0; i < 42; i++) {
      const { u, v, a, b } = drops[250 + i];
      const rx = u * w;
      const ry = horizon + 6 + v * (h - horizon - 10);
      const phase = (a + t * (1.25 + b * 0.55)) % 1;
      c.globalAlpha = rain * (1 - phase) * 0.58;
      c.lineWidth = 0.9 + a * 0.6;
      c.beginPath();
      c.ellipse(rx, ry, 2 + phase * 13, 0.7 + phase * 2.1, 0, 0, TAU);
      c.stroke();
    }
    c.restore();
  }
}

export function LiveSky({
  light,
  moonFraction,
  ariaLabel,
}: {
  light: Light;
  moonFraction: number;
  ariaLabel: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ light, moonFraction });
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    stateRef.current = { light, moonFraction };
    wakeRef.current();
  }, [light, moonFraction]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ctx = el.getContext("2d", { alpha: false });
    if (!ctx) return;

    const paperPattern = createPaperPattern(ctx);
    const reducedMq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const ripples: Ripple[] = [];
    let frame = 0;
    let visible = true;
    let alive = true;
    let dirty = true;
    let elapsed = 0;
    let last = 0;
    let view = { w: 600, h: 260, cssWidth: 600 };

    const render = (ms: number) => {
      frame = 0;
      if (!alive || !visible || document.hidden) return;
      const motion = !(reducedMq?.matches ?? false);
      if (motion) frame = requestAnimationFrame(render);
      if (!dirty && ms >= last && ms - last < 1000 / 32) return;
      const dt = last ? Math.max(0, Math.min(0.09, (ms - last) / 1000)) : 0;
      last = ms;
      if (motion) elapsed += dt;
      else ripples.length = 0;
      while (ripples.length && elapsed - ripples[0].start > 2.2) ripples.shift();

      if (el.width !== view.w) el.width = view.w;
      if (el.height !== view.h) el.height = view.h;
      dirty = false;

      const { w, h, cssWidth } = view;
      const horizon = Math.round(h * 0.64);
      const { light: L, moonFraction: mf } = stateRef.current;
      const depth = L.night + L.dusk * 0.72;
      const overcast = clamp(L.cloud * 0.54 + L.fog * 0.3, 0, 0.82);

      // 1 & 2. Watercolor sky gradient driven by time & weather
      const topC = mix(pigment(L, ["061326", "343855", "a9cae0", "6bbbe2", "d39869"]), mix(hex("94acb5"), hex("162638"), depth), overcast);
      const midC = mix(pigment(L, ["132d4a", "6f5b7c", "edd0bd", "a9dae6", "f2ba74"]), mix(hex("aebfc6"), hex("1d3043"), depth), overcast);
      const lowC = mix(pigment(L, ["24435b", "db917a", "fae2be", "edf4df", "fcd796"]), mix(hex("c8d4d6"), hex("293a49"), depth), overcast);

      const sg = ctx.createLinearGradient(0, 0, 0, horizon + 4);
      sg.addColorStop(0, rgb(topC));
      sg.addColorStop(0.55, rgb(midC));
      sg.addColorStop(1, rgb(lowC));
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, horizon + 4);

      // Subtle watercolor cold-pressed paper wash
      if (paperPattern) {
        ctx.save();
        ctx.globalCompositeOperation = "soft-light";
        ctx.fillStyle = paperPattern;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // 3. Night stars
      const starAlpha = (L.night + L.dusk * 0.4) * (1 - L.cloud * 0.92) * (1 - L.fog * 0.75);
      if (starAlpha > 0.02) {
        ctx.save();
        ctx.fillStyle = "#fffde4";
        for (let i = 0; i < 92; i++) {
          const { u, v, a, b } = drops[i];
          const sx = u * w;
          const sy = v * horizon * 0.86;
          ctx.globalAlpha = starAlpha * (0.55 + Math.sin(elapsed * (0.5 + b) + 75 * a) * 0.4);
          const sr = (0.5 + b * 1.1) * Math.max(0.85, w / 900);
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, TAU);
          ctx.fill();
          if (b > 0.9) glow(ctx, sx, sy, sr * 5, sr * 5, "198,232,255", 0.42);
        }
        ctx.restore();
      }

      // 4. Sun & Moon with halos along natural arc
      const disc = drawSunAndMoon(ctx, w, h, horizon, cssWidth, L, mf);

      // 5. Multi-layer watercolor clouds
      drawWatercolorClouds(ctx, w, h, horizon, L, elapsed);

      // 6. Calm open river & live reflection
      drawRiverAndReflection(ctx, w, h, horizon, L, disc, elapsed, ripples);

      // 7. Rain & Mist overlays
      drawWeatherEffects(ctx, w, h, horizon, L, elapsed);

      // Soft left-side atmospheric readability wash (only under greeting text)
      const leftWash = ctx.createLinearGradient(0, 0, w * 0.68, 0);
      const washRgb = depth > 0.52 ? "7,18,28" : "245,244,238";
      leftWash.addColorStop(0, `rgba(${washRgb},${depth > 0.52 ? 0.62 : 0.74})`);
      leftWash.addColorStop(0.55, `rgba(${washRgb},${depth > 0.52 ? 0.24 : 0.34})`);
      leftWash.addColorStop(1, `rgba(${washRgb},0)`);
      ctx.fillStyle = leftWash;
      ctx.fillRect(0, 0, w * 0.68, h);
    };

    const wake = () => {
      if (!alive || !visible || document.hidden) return;
      dirty = true;
      if (!frame) frame = requestAnimationFrame(render);
    };

    const resize = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      if (!cw || !ch) return;
      const dpr = Math.min(Math.max(1.15, window.devicePixelRatio || 1), 2, Math.sqrt(1080000 / (cw * ch)));
      view = { w: Math.round(cw * dpr), h: Math.round(ch * dpr), cssWidth: cw };
      ripples.length = 0;
      wake();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (reducedMq?.matches || e.button !== 0) return;
      const rx = (e.offsetX * view.w) / Math.max(1, el.clientWidth);
      const ry = (e.offsetY * view.h) / Math.max(1, el.clientHeight);
      if (ry < view.h * 0.64) return;
      if (ripples.length >= 6) ripples.shift();
      ripples.push({ x: rx, y: ry, start: elapsed });
      wake();
    };

    const ro = new ResizeObserver(resize);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    ro.observe(el);
    io.observe(el);
    document.addEventListener("visibilitychange", wake);
    reducedMq?.addEventListener("change", wake);
    el.addEventListener("pointerdown", onPointerDown);
    wakeRef.current = wake;
    resize();

    return () => {
      alive = false;
      wakeRef.current = () => {};
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", wake);
      reducedMq?.removeEventListener("change", wake);
      el.removeEventListener("pointerdown", onPointerDown);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full cursor-pointer"
      role="img"
      aria-label={ariaLabel}
    />
  );
}
