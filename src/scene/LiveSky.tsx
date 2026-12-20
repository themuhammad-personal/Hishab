/**
 * The home scene: sky above, water below — the same open view the earth gives everywhere.
 * The sun rises out of the water in the morning and goes down into it in the evening; the
 * moon follows by night in its true phase; clouds, mist and rain come with the weather.
 *
 * Taken from the হিসাব repository's LiveSky (itself after দিনলিপি's River, sky and riverbank)
 * and refined: the sky is mirrored in the water, clouds are lit from the side the sun is on
 * and leave their smear on the river, the swell is drawn in perspective, the moon is painted
 * once and reused, and the sheet keeps the tooth and the pooled edge of watercolour paper.
 *
 * Lifecycle: the frame loop never runs off-screen or in a hidden tab (IntersectionObserver,
 * visibilitychange), follows the element's size (ResizeObserver) and stands still for
 * anyone who asks for reduced motion. Nothing is fetched: every pixel is drawn here.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { clamp, getMoment, phaseOf, smooth, subscribeMoment, tones, type Light } from "@/lib/environment";
import { tb } from "@/lib/i18n";

type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];
interface Ripple { x: number; y: number; start: number }
interface Disc { x: number; y: number; r: number; moon: boolean; strength: number }

const TAU = Math.PI * 2;
/** Where the water meets the sky, as a share of the height. */
const HORIZON = 0.62;

// One fixed table of random numbers (দিনলিপি paint.ts): stars, clouds and raindrops never jump on resize.
let seed = 79821;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const drops = Array.from({ length: 420 }, () => ({ u: rand(), v: rand(), a: rand(), b: rand(), c: rand() }));

const hex = (h: string): RGB => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const mix = (a: RGB, b: RGB, p: number): RGB => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
const rgb = (a: RGB, alpha = 1) => `rgba(${Math.round(clamp(a[0], 0, 255))},${Math.round(clamp(a[1], 0, 255))},${Math.round(clamp(a[2], 0, 255))},${alpha})`;

/** Five pigments — night · dusk · dawn · day · golden hour — mixed by the weights of the hour. */
function pigment(light: Light, stops: [string, string, string, string, string]): RGB {
  return tones.reduce<RGB>((acc, tone, i) => {
    const c = hex(stops[i]);
    return [acc[0] + c[0] * light[tone], acc[1] + c[1] * light[tone], acc[2] + c[2] * light[tone]];
  }, [0, 0, 0]);
}

/** How far into the dark the sky is, 0–1. The greeting written over it takes its ink from this. */
export const skyDepth = (light: Light) => clamp(light.night + light.dusk * 0.72);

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

/** Cold-pressed paper tooth, made once in memory. */
function paperPattern(c: Ctx): CanvasPattern | null {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 96;
  const tc = tile.getContext("2d");
  if (!tc) return null;
  const img = tc.createImageData(96, 96);
  let s = 1337;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const v = 222 + (s % 34);
    img.data[i] = v;
    img.data[i + 1] = v - 2;
    img.data[i + 2] = v - 8;
    img.data[i + 3] = 22;
  }
  tc.putImageData(img, 0, 0);
  return c.createPattern(tile, "repeat");
}

/** The moon in its phase, painted once per size and phase and then only blitted. */
function makeMoon(r: number, fraction: number): HTMLCanvasElement {
  const size = Math.max(8, Math.ceil(r * 2.4));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const m = canvas.getContext("2d");
  if (!m) return canvas;
  const o = size / 2;
  // earthshine: the dark limb is never quite black
  m.fillStyle = "rgba(214,226,246,.13)";
  m.beginPath(); m.arc(o, o, r, 0, TAU); m.fill();
  // the lit part: the bright limb, closed by the terminator — an ellipse that thins to a line at half moon
  const k = clamp(fraction, 0.04, 1) * 2 - 1;
  m.save();
  m.translate(o, o);
  m.rotate(-0.42);
  m.beginPath();
  m.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  if (k >= 0) m.ellipse(0, 0, Math.max(0.01, r * k), r, 0, Math.PI / 2, (3 * Math.PI) / 2);
  else m.ellipse(0, 0, Math.max(0.01, -r * k), r, 0, Math.PI / 2, -Math.PI / 2, true);
  m.closePath();
  const g = m.createRadialGradient(r * 0.3, -r * 0.2, r * 0.1, 0, 0, r);
  g.addColorStop(0, "#fffdf2");
  g.addColorStop(1, "#efe9cf");
  m.fillStyle = g;
  m.fill();
  // a few grey seas, kept inside the light
  m.clip();
  m.fillStyle = "rgba(150,160,170,.2)";
  for (const [x, y, s] of [[0.28, -0.3, 0.26], [0.5, 0.18, 0.2], [0.08, 0.36, 0.22], [-0.3, -0.1, 0.24]]) {
    m.beginPath(); m.ellipse(r * x, r * y, r * s, r * s * 0.8, 0.5, 0, TAU); m.fill();
  }
  m.restore();
  return canvas;
}

const flock = [[0, 0, 1], [-40, 25, 0.78], [55, -18, 0.69], [85, 10, 0.62], [-84, 6, 0.51]];
/** A few birds crossing by day (দিনলিপি sky.ts). */
function birds(c: Ctx, w: number, horizon: number, light: Light, t: number) {
  const opacity = (1 - Math.max(light.night, light.rainfall)) * (1 - light.fog * 0.6);
  if (opacity < 0.03) return;
  c.save();
  c.fillStyle = "#2b2a30";
  const factor = Math.min(w / 1100, horizon / 190) * 0.72;
  const p = (t * 0.012 + 0.31) % 1;
  const x = (0.3 + p * 0.62) * w;
  const y = horizon * (0.5 + Math.cos(p * 5.9) * 0.1);
  for (let i = 0; i < flock.length; i++) {
    const [dx, dy, scale] = flock[i];
    const bx = x + factor * (dx + Math.sin(t * 0.8 + 4 * i) * 7);
    const by = y + factor * (dy + Math.sin(t * 1.45 + i) * 5);
    const k = factor * scale;
    const wing = 4.9 + (2.3 + 3.35 * Math.sin(t * 1.3 + i)) * Math.sin(t * (10.2 + i * 0.52) + i * 9);
    c.globalAlpha = opacity * 0.8 * smooth(0, 0.13, p) * smooth(1, 0.81, p);
    c.beginPath();
    c.moveTo(bx - 11 * k, by - (wing + 1) * k);
    c.quadraticCurveTo(bx - 4.8 * k, by - wing * k, bx, by - k);
    c.quadraticCurveTo(bx + 4 * k, by - wing * k, bx + 10.5 * k, by - wing * k);
    c.quadraticCurveTo(bx + 4 * k, by - 0.47 * wing * k, bx + 1.1 * k, by + 1.3 * k);
    c.lineTo(bx - 1.5 * k, by + 1.45 * k);
    c.quadraticCurveTo(bx - 5 * k, by - wing * 0.62 * k, bx - 11 * k, by - (wing + 1) * k);
    c.fill();
  }
  c.restore();
}

function drawClouds(c: Ctx, w: number, h: number, horizon: number, light: Light, disc: Disc, t: number) {
  const density = clamp(0.18 + light.cloud * 0.88 + light.fog * 0.25);
  const depth = skyDepth(light);
  const bodyBase = pigment(light, ["1b2c44", "5b4d6d", "f2dfd5", "f8faf5", "f7d6a6"]);
  const body = mix(bodyBase, mix(hex("8fa2ad"), hex("1b2b3d"), depth), light.cloud * 0.65);
  const rim = mix(pigment(light, ["557499", "eb9d7e", "ffe9cc", "ffffff", "ffdf9c"]), body, light.cloud * 0.45);
  const shade = mix(body, mix(hex("64788a"), hex("0c1826"), depth), 0.5);
  const count = Math.round(5 + density * 9);
  const riverH = h - horizon;
  const puffs = [[-0.32, 0.16, 0.36, 0.48], [-0.1, -0.08, 0.42, 0.68], [0.14, 0.02, 0.38, 0.58], [0.34, 0.18, 0.3, 0.42]];

  c.save();
  // high, thin streaks first: the brush dragged almost dry
  for (let i = 0; i < 4; i++) {
    const d = drops[60 + i];
    const cx = (((d.u + t * 0.0016 * (0.6 + light.breeze * 0.4)) % 1.4) - 0.2) * w;
    c.fillStyle = rgb(rim, (0.1 + density * 0.14) * (0.5 + d.c * 0.5));
    c.beginPath();
    c.ellipse(cx, horizon * (0.08 + d.v * 0.2), w * (0.16 + d.a * 0.14), h * 0.006 * (1 + d.b), -0.05, 0, TAU);
    c.fill();
  }
  for (let i = 0; i < count; i++) {
    const d = drops[30 + i];
    const layer = i % 3;
    const speed = (0.0028 + layer * 0.0018) * (0.65 + light.breeze * 0.55);
    const span = w * (0.24 + d.a * 0.26 + light.cloud * 0.12);
    const ch = h * (0.055 + d.b * 0.058 + light.cloud * 0.025);
    const cx = (((d.u + t * speed) % 1.38) - 0.19) * w;
    const cy = horizon * (0.16 + layer * 0.22 + d.v * 0.14);
    const alpha = clamp((0.26 + density * 0.52) * (0.65 + d.c * 0.35), 0.12, 0.86);
    // the side that faces the sun or the moon catches the light
    const toward = clamp((disc.x - cx) / (w * 0.5), -1, 1) * disc.strength;

    // the cloud's smear on the water, before the cloud itself
    const ry = horizon + (horizon - cy) * 0.5;
    if (ry < h) {
      c.fillStyle = rgb(mix(body, rim, 0.4), alpha * 0.2 * (1 - light.fog * 0.5));
      c.beginPath();
      c.ellipse(cx, ry, span * 0.46, Math.max(1, ch * 0.34 + riverH * 0.012), 0, 0, TAU);
      c.fill();
    }
    // flat, shaded underside
    c.fillStyle = rgb(shade, alpha * 0.3);
    c.beginPath();
    c.ellipse(cx, cy + ch * 0.46, span * 0.4, ch * 0.3, 0, 0, TAU);
    c.fill();
    for (const [ox, oy, rx, ryy] of puffs) {
      const px = cx + ox * span;
      const py = cy + oy * ch;
      const g = c.createRadialGradient(px + toward * rx * span * 0.3, py - ryy * ch * 0.32, ch * 0.08, px, py, rx * span);
      g.addColorStop(0, rgb(rim, alpha));
      g.addColorStop(0.55, rgb(body, alpha * 0.82));
      g.addColorStop(1, rgb(body, 0));
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(px, py, rx * span, ryy * ch * 1.45, 0, 0, TAU);
      c.fill();
    }
  }
  c.restore();
}

function drawDisc(c: Ctx, w: number, h: number, horizon: number, cssWidth: number, light: Light, moon: (r: number) => HTMLCanvasElement): Disc {
  const lunar = light.altitude < 0;
  const phase = lunar ? light.moon : light.sun;
  const elevation = lunar ? light.moonHeight : Math.sin(Math.PI * phase);
  // east to west across the right of the sheet, clear of the greeting on the left
  const east = 0.44 + 0.08 * smooth(760, 380, cssWidth);
  const west = 0.88;
  const travel = phase * 0.74 + smooth(0, 1, phase) * 0.26;
  const x = w * (east + (west - east) * travel);
  const r = Math.min(w * 0.052, h * 0.105) * (lunar ? 0.92 - 0.08 * elevation : 1.08 - 0.24 * elevation);
  const highY = h * (lunar ? 0.2 : 0.17);
  const lowY = horizon + r * 0.58;
  const y = lowY + (highY - lowY) * elevation ** 0.78;
  const visibility = clamp(1 - light.cloud * 1.08) * (1 - 0.72 * light.fog);
  const strength = visibility * smooth(0, 0.025, elevation) * (lunar ? smooth(0, 0.65, light.dusk + light.night) : 1);
  if (strength <= 0.01) return { x, y, r, moon: lunar, strength };

  c.save();
  // clipped at the horizon: the sun and the moon come up out of the water and go down into it
  c.beginPath();
  c.rect(0, 0, w, horizon + 1);
  c.clip();
  c.globalAlpha = strength;
  if (lunar) {
    const low = smooth(0.32, 0, elevation);
    glow(c, x, y, r * 4.4, r * 4.4, `${Math.round(176 + low * 72)},${Math.round(214 - low * 18)},${Math.round(252 - low * 110)}`, 0.44);
    glow(c, x, y, r * 1.9, r * 1.9, "245,248,255", 0.4);
    const picture = moon(r);
    c.drawImage(picture, x - picture.width / 2, y - picture.height / 2);
  } else {
    const low = smooth(0.62, 0.12, elevation);
    const warm = clamp(light.gold * (0.48 + low * 0.52) + light.dusk * 0.78 + light.dawn * (0.3 + low * 0.65));
    // the band of colour the low sun lays along the horizon
    glow(c, x, horizon, w * 0.6, h * 0.2, "255,150,70", 0.34 * low * warm);
    glow(c, x, y, r * 5.6, r * 2.5, "255,142,58", 0.46 * low);
    glow(c, x, y, r * 5.2, r * 4.2, "255,218,108", 0.2 + 0.34 * low);
    glow(c, x, y, r * 2.4, r * 2.4, "255,168,54", warm * 0.78);
    glow(c, x, y, r * 1.65, r * 1.65, "255,252,216", 0.78 - 0.32 * warm);
    const g = c.createRadialGradient(x - r * 0.2, y - r * 0.2, r * 0.1, x, y, r);
    g.addColorStop(0, "#fffff2");
    g.addColorStop(0.65, rgb(mix(hex("fff7cc"), hex("ffd47e"), warm)));
    g.addColorStop(1, rgb(mix(hex("ffe08a"), hex("f58a3c"), warm)));
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r * 0.96, 0, TAU);
    c.fill();
  }
  c.restore();
  return { x, y, r, moon: lunar, strength };
}

function drawWater(c: Ctx, w: number, h: number, horizon: number, light: Light, sky: RGB, disc: Disc, t: number, ripples: Ripple[]) {
  const depth = skyDepth(light);
  const overcast = clamp(light.cloud * 0.58 + light.fog * 0.32, 0, 0.85);
  const top = mix(pigment(light, ["142c44", "6f5b72", "d9c1b0", "8dc9cd", "d89f6b"]), mix(hex("879fa8"), hex("132436"), depth), overcast);
  const deep = mix(pigment(light, ["081829", "2a354d", "6d8ea0", "3d7e8a", "7c5442"]), mix(hex("5f7680"), hex("0a1724"), depth), overcast);
  const riverH = h - horizon;
  const unit = Math.max(0.7, w / 900);

  // at the horizon the water is the sky's own colour, and deepens toward the viewer
  const g = c.createLinearGradient(0, horizon, 0, h);
  g.addColorStop(0, rgb(mix(sky, top, 0.38)));
  g.addColorStop(0.2, rgb(top));
  g.addColorStop(1, rgb(deep));
  c.fillStyle = g;
  c.fillRect(0, horizon, w, riverH);

  c.save();
  c.beginPath();
  c.rect(0, horizon, w, riverH);
  c.clip();

  // the swell, in perspective: close together and faint far off, long and slow near the viewer
  c.lineCap = "round";
  for (let i = 1; i <= 13; i++) {
    const p = i / 13;
    const y = horizon + riverH * p ** 1.7;
    const amp = (0.5 + 2.4 * p) * unit;
    const len = (46 + 190 * p) * unit;
    const shift = t * (5 + 16 * p) * unit * (0.5 + light.breeze * 0.5) + i * 97;
    for (const [dy, tone, alpha] of [[0, deep, 0.2], [amp * 1.3 + 1, sky, 0.12]] as [number, RGB, number][]) {
      c.strokeStyle = rgb(tone, alpha * (0.35 + 0.65 * p));
      c.lineWidth = (0.6 + 1.3 * p) * unit;
      c.beginPath();
      for (let x = -len; x < w + len; x += len) {
        const x0 = x + (shift % len);
        const gap = (drops[(i * 7 + Math.floor((x + len) / len)) % drops.length].a * 0.5 + 0.2) * len;
        c.moveTo(x0, y + dy);
        c.quadraticCurveTo(x0 + (len - gap) / 2, y + dy - amp * 2, x0 + len - gap, y + dy);
      }
      c.stroke();
    }
  }

  // the column of light under the sun or the moon (দিনলিপি riverbank.ts)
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
      c.globalAlpha = clamp(power * (0.22 + shine * 0.72) * (1 - smooth(0.5, 1.02, p)));
      c.fillStyle = i % 3 === 0 ? `rgb(${col})` : gleam;
      c.beginPath();
      c.ellipse(px, py, disc.r * (0.1 + 0.52 * b) * (0.55 + p * 0.95), Math.max(0.8, (0.55 + v * 1.45) * (riverH / 160)), 0, 0, TAU);
      c.fill();
    }
  }

  // small lights scattered over the whole river
  c.fillStyle = disc.moon ? "#c6ddff" : "#fff7d6";
  for (let i = 0; i < 64; i++) {
    const { u, v, a, b } = drops[180 + i];
    const pulse = Math.cos(u * 42 + t * (1.35 + a));
    c.globalAlpha = (disc.moon ? 0.24 : 0.36) * (1 - light.cloud * 0.7) * (0.45 + pulse * 0.5) * (0.5 + b * 0.5);
    c.beginPath();
    c.ellipse(u * w + Math.sin(t * 0.65 + b * 18) * 6, horizon + 4 + v * v * (riverH - 6), (5 + 16 * a) * (0.3 + v * 0.9) * unit, (0.6 + b * 0.85) * (0.5 + v * 0.6) * unit, 0, 0, TAU);
    c.fill();
  }

  // a touch on the water leaves rings
  for (const rp of ripples) {
    const d = clamp((rp.y - horizon) / Math.max(1, riverH));
    for (let i = 0; i < 3; i++) {
      const age = (t - rp.start - 0.17 * i) / 1.85;
      if (age <= 0 || age > 1) continue;
      const rad = (24 + 44 * d) * age ** 0.68 * unit;
      c.globalAlpha = (1 - age) * (0.7 - i * 0.12);
      c.lineWidth = Math.max(1, 1.8 - age) * unit;
      c.strokeStyle = disc.moon ? "#cfe3ff" : "#fff8dc";
      c.beginPath();
      c.ellipse(rp.x, rp.y, rad, rad * (0.14 + 0.1 * d), 0, 0, TAU);
      c.stroke();
    }
  }
  c.restore();

  // the seam: a breath of mist where water and sky meet
  const tone = pigment(light, ["344e6b", "cf9784", "f7e3c9", "eef4e8", "f8dca8"]);
  const band = Math.max(8, h * 0.035);
  const seam = c.createLinearGradient(0, horizon - band, 0, horizon + band * 1.6);
  seam.addColorStop(0, rgb(tone, 0));
  seam.addColorStop(0.4, rgb(tone, 0.34 + light.fog * 0.35));
  seam.addColorStop(1, rgb(tone, 0));
  c.fillStyle = seam;
  c.fillRect(0, horizon - band, w, band * 2.6);
}

function drawWeather(c: Ctx, w: number, h: number, horizon: number, light: Light, t: number) {
  if (light.fog > 0.015 || light.dawn > 0.2) {
    const power = clamp(light.fog * 0.78 + light.dawn * 0.16);
    const tone = light.night > 0.55 ? "78,104,136" : "244,242,232";
    c.save();
    if (light.fog > 0.01) {
      c.fillStyle = `rgba(${tone},${light.fog * 0.26})`;
      c.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 6; i++) {
      const { u, a, b } = drops[110 + i];
      const mx = (((u + t * (0.003 + a * 0.002)) % 1.4) - 0.2) * w;
      glow(c, mx, horizon + (a - 0.45) * h * 0.26, w * (0.34 + b * 0.24), h * (0.16 + a * 0.12), tone, power * (0.32 + b * 0.24));
    }
    c.restore();
  }
  if (light.rainfall > 0.015) {
    const rain = light.rainfall;
    const unit = Math.max(0.75, w / 900);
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
        const len = (10 + b * 14 + k * 4) * unit;
        c.moveTo(x, y);
        c.lineTo(x - len * 0.18, y + len);
      }
      c.lineWidth = (0.85 + 0.35 * k) * unit;
      c.globalAlpha = (0.24 + k * 0.07) * rain;
      c.stroke();
    }
    for (let i = 0; i < 42; i++) {
      const { u, v, a, b } = drops[250 + i];
      const phase = (a + t * (1.25 + b * 0.55)) % 1;
      c.globalAlpha = rain * (1 - phase) * 0.58;
      c.lineWidth = (0.9 + a * 0.6) * unit;
      c.beginPath();
      c.ellipse(u * w, horizon + 6 + v * (h - horizon - 10), (2 + phase * 13) * unit, (0.7 + phase * 2.1) * unit, 0, 0, TAU);
      c.stroke();
    }
    c.restore();
  }
}

function describe(light: Light): string {
  const hour = {
    night: tb("রাত", "night"), dusk: tb("গোধূলি", "twilight"), dawn: tb("ভোর", "dawn"), day: tb("দিন", "daytime"), gold: tb("পড়ন্ত বিকেল", "late afternoon"),
  }[phaseOf(light)];
  const sky = light.rainfall > 0.5 ? tb("বৃষ্টি পড়ছে", "raining") : light.fog > 0.5 ? tb("কুয়াশা", "misty") : light.cloud > 0.5 ? tb("মেঘলা", "overcast") : tb("পরিষ্কার আকাশ", "clear sky");
  return tb(`আকাশ ও জলের আঁকা দৃশ্য — এখন ${hour}, ${sky}।`, `A painted view of sky and water — ${hour}, ${sky}.`);
}

export function LiveSky() {
  const moment = useSyncExternalStore(subscribeMoment, getMoment);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const state = useRef(moment);
  const wakeRef = useRef<() => void>(() => {});
  useEffect(() => {
    state.current = moment;
    wakeRef.current();
  }, [moment]);

  useEffect(() => {
    const el = canvasRef.current;
    const ctx = el?.getContext("2d", { alpha: false });
    if (!el || !ctx) return;
    const paper = paperPattern(ctx);
    const reduced = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const ripples: Ripple[] = [];
    let frame = 0, elapsed = 0, last = 0;
    let visible = true, alive = true, dirty = true;
    let view = { w: 600, h: 260, cssWidth: 600 };
    let moonKey = "", moonPicture: HTMLCanvasElement | null = null;
    // a slow device gets a coarser sheet and fewer frames rather than a stuttering page
    let quality = 1, cost = 0;

    const render = (ms: number) => {
      frame = 0;
      if (!alive || !visible || document.hidden) return;
      const motion = !(reduced?.matches ?? false);
      if (motion) frame = requestAnimationFrame(render);
      if (!dirty && ms >= last && ms - last < 1000 / (cost > 7 ? 16 : 32)) return;
      const began = performance.now();
      const dt = last ? Math.max(0, Math.min(0.09, (ms - last) / 1000)) : 0;
      last = ms;
      if (motion) elapsed += dt;
      else ripples.length = 0;
      while (ripples.length && elapsed - ripples[0].start > 2.2) ripples.shift();
      if (el.width !== view.w) el.width = view.w;
      if (el.height !== view.h) el.height = view.h;
      dirty = false;

      const { w, h, cssWidth } = view;
      const horizon = Math.round(h * HORIZON);
      const { light: L, moonFraction } = state.current;
      const depth = skyDepth(L);
      const overcast = clamp(L.cloud * 0.54 + L.fog * 0.3, 0, 0.82);
      const grey = (a: string, b: string) => mix(hex(a), hex(b), depth);

      // 1. the sky: three washes laid one into the next
      const top = mix(pigment(L, ["061326", "343855", "a9cae0", "6bbbe2", "d39869"]), grey("94acb5", "162638"), overcast);
      const mid = mix(pigment(L, ["132d4a", "6f5b7c", "edd0bd", "a9dae6", "f2ba74"]), grey("aebfc6", "1d3043"), overcast);
      const low = mix(pigment(L, ["24435b", "db917a", "fae2be", "edf4df", "fcd796"]), grey("c8d4d6", "293a49"), overcast);
      const sg = ctx.createLinearGradient(0, 0, 0, horizon + 4);
      sg.addColorStop(0, rgb(top));
      sg.addColorStop(0.55, rgb(mid));
      sg.addColorStop(1, rgb(low));
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, horizon + 4);
      // granulation: a few broad, barely-there blooms where the wash dried unevenly
      for (let i = 0; i < 5; i++) {
        const d = drops[400 + i];
        glow(ctx, d.u * w, d.v * horizon * 0.8, w * (0.16 + d.a * 0.14), horizon * (0.2 + d.b * 0.2), i % 2 ? "255,255,255" : "20,40,70", 0.05);
      }

      // 2. stars
      const starAlpha = (L.night + L.dusk * 0.4) * (1 - L.cloud * 0.92) * (1 - L.fog * 0.75);
      if (starAlpha > 0.02) {
        ctx.save();
        ctx.fillStyle = "#fffde4";
        for (let i = 0; i < 92; i++) {
          const { u, v, a, b } = drops[i];
          const sx = u * w, sy = v * horizon * 0.9;
          ctx.globalAlpha = starAlpha * (0.55 + Math.sin(elapsed * (0.5 + b) + 75 * a) * 0.4) * smooth(1, 0.7, v);
          const sr = (0.5 + b * 1.1) * Math.max(0.85, w / 900);
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, TAU);
          ctx.fill();
          if (b > 0.9) glow(ctx, sx, sy, sr * 5, sr * 5, "198,232,255", 0.42);
        }
        ctx.restore();
      }

      // 3. sun or moon on its arc
      const disc = drawDisc(ctx, w, h, horizon, cssWidth, L, (r) => {
        const key = `${Math.round(r)}:${Math.round(moonFraction * 40)}`;
        if (key !== moonKey || !moonPicture) {
          moonKey = key;
          moonPicture = makeMoon(r, moonFraction);
        }
        return moonPicture;
      });
      // 4. water, then the clouds and their smears over it, then birds and weather
      drawWater(ctx, w, h, horizon, L, low, disc, elapsed, ripples);
      drawClouds(ctx, w, h, horizon, L, disc, elapsed);
      birds(ctx, w, horizon, L, elapsed);
      drawWeather(ctx, w, h, horizon, L, elapsed);

      // 5. the sheet itself: paper tooth, and pigment pooled a little darker toward the edges
      if (paper) {
        ctx.save();
        ctx.globalCompositeOperation = "soft-light";
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      const edge = ctx.createRadialGradient(w * 0.55, h * 0.45, h * 0.3, w * 0.55, h * 0.45, Math.max(w, h) * 0.78);
      edge.addColorStop(0, "rgba(10,24,38,0)");
      edge.addColorStop(1, `rgba(10,24,38,${0.16 + depth * 0.12})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, w, h);

      // 6. a quiet wash behind the greeting on the left
      const wash = ctx.createLinearGradient(0, 0, w * 0.62, 0);
      const tone = depth > 0.5 ? "7,18,28" : "250,247,238";
      wash.addColorStop(0, `rgba(${tone},${depth > 0.5 ? 0.5 : 0.56})`);
      wash.addColorStop(0.55, `rgba(${tone},${depth > 0.5 ? 0.18 : 0.22})`);
      wash.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w * 0.62, horizon);
      if (!el.classList.contains("painted")) el.classList.add("painted");
      cost = cost * 0.8 + (performance.now() - began) * 0.2;
      if (cost > 7 && quality > 0.5) {
        quality = Math.max(0.5, quality - 0.17);
        cost = 0;
        resize();
      }
    };

    const wake = () => {
      if (!alive || !visible || document.hidden) return;
      dirty = true;
      if (!frame) frame = requestAnimationFrame(render);
    };
    const resize = () => {
      const cw = el.clientWidth, ch = el.clientHeight;
      if (!cw || !ch) return;
      const dpr = Math.min(Math.max(1.15, window.devicePixelRatio || 1), 2, Math.sqrt(1080000 / (cw * ch))) * quality;
      view = { w: Math.round(cw * dpr), h: Math.round(ch * dpr), cssWidth: cw };
      ripples.length = 0;
      wake();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (reduced?.matches || e.button !== 0) return;
      const x = (e.offsetX * view.w) / Math.max(1, el.clientWidth);
      const y = (e.offsetY * view.h) / Math.max(1, el.clientHeight);
      if (y < view.h * HORIZON) return;
      if (ripples.length >= 6) ripples.shift();
      ripples.push({ x, y, start: elapsed });
      wake();
    };

    const ro = new ResizeObserver(resize);
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
    ro.observe(el);
    io.observe(el);
    document.addEventListener("visibilitychange", wake);
    reduced?.addEventListener("change", wake);
    el.addEventListener("pointerdown", onPointerDown);
    wakeRef.current = wake;
    resize();
    return () => {
      alive = false;
      wakeRef.current = () => {};
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", wake);
      reduced?.removeEventListener("change", wake);
      el.removeEventListener("pointerdown", onPointerDown);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={canvasRef} className="live-canvas" role="img" aria-label={describe(moment.light)} />;
}
