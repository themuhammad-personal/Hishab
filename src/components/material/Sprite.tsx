import { memo } from "react";
import { TAKA } from "../Icon";

/**
 * The material sprite: every drawn thing of the money world, once.
 *
 * Coins, notes, the cash box, the scale, the khero ledger, baskets, jars, the clay bank, the
 * hurricane lamp … are each a <symbol>; scenes and components place them with <use>. The
 * shared gradients, patterns and the watercolour filter live here too, under one prefix
 * (`hm-`), so no two SVGs on a page ever define the same id. The sprite is rendered exactly
 * once (in Shell) inside a zero-size svg — never `display:none`, which breaks gradients that
 * other SVGs point at.
 *
 * Per-instance colour comes through CSS custom properties, which inherit into <use>:
 * `--c` leather / cover / tin colour, `--n` note colour, `--lid` jar lid.
 */
const brass = "url(#hm-brass)";
const ticks = Array.from({ length: 21 }, (_, i) => `M${5 + i * 6} 0v${i % 5 ? 3 : 5.5}`).join("");

export const MaterialSprite = memo(function MaterialSprite() {
  return (
    <svg aria-hidden="true" focusable="false" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <defs>
        <linearGradient id="hm-brass" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fbe7a6" /><stop offset=".45" stopColor="#dcae45" /><stop offset="1" stopColor="#9b6c12" /></linearGradient>
        <radialGradient id="hm-brass-r" cx=".34" cy=".28" r=".9"><stop stopColor="#fff3c4" /><stop offset=".5" stopColor="#e0b24a" /><stop offset="1" stopColor="#9a6a10" /></radialGradient>
        <linearGradient id="hm-wood" x2="0" y2="1"><stop stopColor="#b9824e" /><stop offset="1" stopColor="#8a5632" /></linearGradient>
        <linearGradient id="hm-wood-d" x2="0" y2="1"><stop stopColor="#7a4a2a" /><stop offset="1" stopColor="#55321c" /></linearGradient>
        <linearGradient id="hm-wood-l" x2="0" y2="1"><stop stopColor="#d6ab74" /><stop offset="1" stopColor="#b58349" /></linearGradient>
        <linearGradient id="hm-red" x2=".4" y2="1"><stop stopColor="#c5382c" /><stop offset="1" stopColor="#8a1a15" /></linearGradient>
        <radialGradient id="hm-clay" cx=".35" cy=".28" r=".85"><stop stopColor="#e7a274" /><stop offset=".55" stopColor="#c96f4a" /><stop offset="1" stopColor="#8a4224" /></radialGradient>
        <linearGradient id="hm-jute" x2="0" y2="1"><stop stopColor="#d9b67e" /><stop offset="1" stopColor="#a1763b" /></linearGradient>
        <linearGradient id="hm-shade" x2="0" y2="1"><stop stopOpacity="0" /><stop offset="1" stopOpacity=".34" /></linearGradient>
        <linearGradient id="hm-gloss" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff" stopOpacity=".4" /><stop offset=".55" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id="hm-wb" x2="0" y2="1"><stop stopColor="#fff" /><stop offset="1" /></linearGradient>
        {/* lamplight: a small bright heart, a clear halo that is gone by a third of the way, then only a breath of warmth */}
        <radialGradient id="hm-glow"><stop stopColor="#ffd999" stopOpacity=".62" /><stop offset=".16" stopColor="#ffbe66" stopOpacity=".3" /><stop offset=".42" stopColor="#ff9f3f" stopOpacity=".1" /><stop offset="1" stopColor="#ff8a2a" stopOpacity="0" /></radialGradient>
        <radialGradient id="hm-flame"><stop stopColor="#fffbe8" /><stop offset=".4" stopColor="#ffe09a" stopOpacity=".85" /><stop offset="1" stopColor="#ffb84d" stopOpacity="0" /></radialGradient>
        <radialGradient id="hm-pool"><stop stopColor="#ffc778" stopOpacity=".5" /><stop offset=".5" stopColor="#ff9f3f" stopOpacity=".16" /><stop offset="1" stopColor="#ff8a2a" stopOpacity="0" /></radialGradient>
        <radialGradient id="hm-shadow"><stop stopColor="#1c1208" stopOpacity=".42" /><stop offset=".6" stopColor="#1c1208" stopOpacity=".16" /><stop offset="1" stopColor="#1c1208" stopOpacity="0" /></radialGradient>
        <radialGradient id="hm-soft"><stop stopColor="#fff" stopOpacity=".7" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        {/* surfaces run out on all four sides: two crossed fades in the scene's own coordinates, painted into the layer once */}
        <linearGradient id="hm-fh" gradientUnits="userSpaceOnUse" x1="0" x2="360"><stop offset=".06" stopColor="#000" /><stop offset=".44" stopColor="#fff" /><stop offset=".8" stopColor="#fff" /><stop offset=".99" stopColor="#000" /></linearGradient>
        <linearGradient id="hm-fv" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="200"><stop offset=".01" stopColor="#000" /><stop offset=".2" stopColor="#fff" /><stop offset=".76" stopColor="#fff" /><stop offset=".99" stopColor="#000" /></linearGradient>
        <mask id="hm-fade-h" maskUnits="userSpaceOnUse" x="0" y="0" width="360" height="200"><rect width="360" height="200" fill="url(#hm-fh)" /></mask>
        <mask id="hm-fade-v" maskUnits="userSpaceOnUse" x="0" y="0" width="360" height="200"><rect width="360" height="200" fill="url(#hm-fv)" /></mask>
        <mask id="hm-vmask" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#hm-wb)" /></mask>
        <pattern id="hm-grain" width="46" height="9" patternUnits="userSpaceOnUse"><path d="M0 2.5q11-2.4 23 0t23 0M0 6.5q8 1.8 17 0t29 .6" fill="none" stroke="#4a2b14" strokeOpacity=".3" strokeWidth=".7" /></pattern>
        <pattern id="hm-weave" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 .5h3" stroke="#fff" strokeOpacity=".13" /><path d="M.5 0v3" stroke="#000" strokeOpacity=".16" /></pattern>
        <pattern id="hm-jweave" width="10" height="8" patternUnits="userSpaceOnUse"><path d="M0 2h5M5 6h5" stroke="#6b4a1f" strokeOpacity=".5" strokeWidth="1.5" /><path d="M5 0v4M0 4v4M10 4v4" stroke="#fff4d6" strokeOpacity=".3" /></pattern>
        <pattern id="hm-leather" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.4" r=".55" fillOpacity=".16" /><circle cx="3.8" cy="3.7" r=".5" fill="#fff" fillOpacity=".1" /></pattern>
        {/* watercolour edge: the outline wanders like a loaded brush. Applied to still layers only, so it is rasterised once. */}
        <filter id="hm-wc" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="11" result="n" /><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" /></filter>
      </defs>

      {/* —— coins —— */}
      <symbol id="hm-coin" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="19.2" fill="#8a5f0c" />
        <circle cx="20" cy="20" r="18.7" fill="none" stroke="#f1cf74" strokeWidth="1.9" strokeDasharray="1.1 1.25" />
        <circle cx="20" cy="20" r="16.6" fill="url(#hm-brass-r)" />
        <circle cx="20" cy="20" r="12.7" fill="none" stroke="#8a5f0c" strokeOpacity=".55" strokeWidth=".9" />
        <g transform="translate(13.6 28.2) scale(.022 -.022)"><path d={TAKA} fill="#fff6cf" fillOpacity=".7" transform="translate(22 -26)" /><path d={TAKA} fill="#6b4708" /></g>
        <path d="M8.5 15a13 13 0 0 1 11-9" stroke="#fffbe0" strokeOpacity=".85" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-coin-s" viewBox="0 0 34 12">
        <path d="M1 5v2.6a16 4.4 0 0 0 32 0V5z" fill={brass} />
        <path d="M1.2 7.6a15.8 4.2 0 0 0 31.6 0" fill="none" stroke="#7a5208" strokeWidth="2.4" strokeDasharray=".7 1.3" strokeOpacity=".55" />
        <ellipse cx="17" cy="5" rx="16" ry="4.4" fill="#f3d37c" />
        <ellipse cx="17" cy="5" rx="12.4" ry="3.1" fill="none" stroke="#a8761a" strokeWidth=".6" />
        <path d="M6 4.3a13 3.2 0 0 1 11-2.5" stroke="#fffbe0" strokeWidth=".9" fill="none" strokeOpacity=".9" strokeLinecap="round" />
      </symbol>

      {/* —— the হিসাব note: its own lathe-work, no portrait, no serial, no real design —— */}
      <symbol id="hm-note" viewBox="0 0 64 34">
        <rect x=".5" y=".5" width="63" height="33" rx="2.5" fill="var(--n, #9cc7a2)" />
        <rect x=".5" y=".5" width="63" height="33" rx="2.5" fill="url(#hm-gloss)" />
        <rect x="3.5" y="3.5" width="57" height="27" rx="1.5" fill="none" stroke="#143f2e" strokeOpacity=".5" strokeWidth=".7" />
        <path d="M6 10q4-4 8 0t8 0M42 24q4-4 8 0t8 0M6 13q4-4 8 0t8 0M42 21q4-4 8 0t8 0" fill="none" stroke="#143f2e" strokeOpacity=".42" strokeWidth=".5" />
        <circle cx="32" cy="17" r="8.6" fill="#f6efd6" fillOpacity=".72" stroke="#143f2e" strokeOpacity=".5" strokeWidth=".6" />
        <circle cx="32" cy="17" r="5.6" fill="none" stroke="#143f2e" strokeOpacity=".45" strokeWidth=".5" strokeDasharray="1 1" />
        <path d="M7 24h11M46 10h11" stroke="#143f2e" strokeOpacity=".4" strokeWidth=".8" />
      </symbol>

      {/* —— the wooden cash box, lid half open —— */}
      <symbol id="hm-cashbox" viewBox="0 0 130 104">
        <path d="M11 54L20 9h90l9 45z" fill="url(#hm-wood-d)" />
        <path d="M20 9h90l-2-5H22z" fill="#8a5632" />
        <path d="M18 49L25 15h80l7 34z" fill="#3f2515" fillOpacity=".6" />
        <path d="M11 54L20 9h90l9 45z" fill="url(#hm-grain)" opacity=".6" />
        <path d="M112 56L101 30M18 56l11-26" stroke="#c9972f" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M11 54h108l3 6H8z" fill="#2c1a0e" />
        <rect x="18" y="40" width="34" height="17" rx="1.5" fill="#9cc7a2" transform="rotate(-5 35 48)" /><rect x="22" y="43" width="34" height="15" rx="1.5" fill="#e6c48c" /><path d="M25 47h28M25 51h20" stroke="#6b4a1f" strokeOpacity=".4" strokeWidth=".7" />
        <use href="#hm-coin-s" x="66" y="46" width="24" height="8.5" /><use href="#hm-coin-s" x="68" y="42.5" width="24" height="8.5" /><use href="#hm-coin-s" x="92" y="47" width="22" height="7.8" />
        <path d="M60 54v6M88 54v6" stroke="#5e3820" strokeWidth="1.4" />
        <rect x="8" y="58" width="114" height="42" rx="3" fill="url(#hm-wood)" />
        <rect x="8" y="58" width="114" height="42" rx="3" fill="url(#hm-grain)" />
        <rect x="8" y="58" width="114" height="3" fill="#fff" fillOpacity=".22" />
        <rect x="8" y="58" width="114" height="42" rx="3" fill="url(#hm-shade)" opacity=".6" />
        <path d="M8 58h13L8 71zM122 58h-13l13 13zM8 100h13L8 87zM122 100h-13l13-13z" fill={brass} />
        <circle cx="12.5" cy="62.5" r="1.1" fill="#6b4708" /><circle cx="117.5" cy="62.5" r="1.1" fill="#6b4708" /><circle cx="12.5" cy="95.5" r="1.1" fill="#6b4708" /><circle cx="117.5" cy="95.5" r="1.1" fill="#6b4708" />
        <rect x="57" y="60" width="16" height="18" rx="3" fill={brass} stroke="#7a5208" strokeWidth=".6" /><circle cx="65" cy="67" r="2" fill="#3f2a04" /><path d="M65 68v4.5" stroke="#3f2a04" strokeWidth="1.5" strokeLinecap="round" />
      </symbol>

      {/* —— the brass scale: the stand stays, the beam (with chains and pans) is its own symbol so it can sway —— */}
      <symbol id="hm-scale-stand" viewBox="0 0 120 110">
        <rect x="28" y="102" width="64" height="7" rx="3.5" fill="#9b6c12" /><path d="M36 103h48l-7-9H43z" fill={brass} />
        <path d="M57 95V22h6v73z" fill={brass} /><path d="M58.3 24v70" stroke="#fffbe0" strokeOpacity=".6" strokeWidth="1" />
        <rect x="54" y="88" width="12" height="4" rx="2" fill="#9b6c12" /><rect x="55" y="40" width="10" height="3" rx="1.5" fill="#9b6c12" />
        <path d="M60 10V3" stroke="#9b6c12" strokeWidth="2" strokeLinecap="round" /><circle cx="60" cy="2.6" r="2.2" fill={brass} />
      </symbol>
      <symbol id="hm-scale-beam" viewBox="0 0 120 110">
        <path d="M12 17.5L2.5 58M12 17.5L21.5 58M108 17.5L98.5 58M108 17.5l9.5 40.5" stroke="#7a5208" strokeWidth=".8" fill="none" />
        <rect x="9" y="14" width="102" height="4.4" rx="2.2" fill={brass} /><circle cx="12" cy="16.2" r="3" fill={brass} /><circle cx="108" cy="16.2" r="3" fill={brass} />
        <circle cx="60" cy="16.2" r="5.4" fill="url(#hm-brass-r)" stroke="#7a5208" strokeWidth=".6" /><circle cx="60" cy="16.2" r="1.6" fill="#5c3d06" />
        <use href="#hm-weight" x="5" y="44" width="10" height="13" /><use href="#hm-weight" x="13" y="47.5" width="7.5" height="10" />
        <use href="#hm-coin-s" x="99" y="50.5" width="18" height="6.4" /><use href="#hm-coin-s" x="100" y="47.8" width="18" height="6.4" />
        <path d="M0 57.5h24a12 7.5 0 0 1-24 0z" fill={brass} /><path d="M96 57.5h24a12 7.5 0 0 1-24 0z" fill={brass} />
        <path d="M0 57.5h24M96 57.5h24" stroke="#fffbe0" strokeOpacity=".7" strokeWidth="1" />
      </symbol>
      <symbol id="hm-weight" viewBox="0 0 16 20">
        <path d="M5.5 8V6a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="#9b6c12" strokeWidth="1.8" />
        <path d="M2.5 20h11l1.5-11.5H1z" fill={brass} /><path d="M3.8 10.5l-.9 8" stroke="#fffbe0" strokeOpacity=".7" strokeWidth="1" /><path d="M1.6 12.5h12.8" stroke="#7a5208" strokeOpacity=".5" strokeWidth=".6" />
      </symbol>

      {/* —— the red khero: cloth cover, bound corners, white thread, page edges; the plate in the middle is the emblem slot —— */}
      <symbol id="hm-khero" viewBox="0 0 110 76">
        <path d="M9 64h97l3 8H13z" fill="#efe6cf" /><path d="M11 67h97M12 69.5h97" stroke="#b9ac8a" strokeWidth=".6" />
        <rect x="5" y="5" width="100" height="62" rx="4" fill="url(#hm-red)" /><rect x="5" y="5" width="100" height="62" rx="4" fill="url(#hm-weave)" />
        <rect x="5" y="5" width="10" height="62" rx="3" fill="#000" fillOpacity=".28" />
        <path d="M105 9v13L91 5h10a4 4 0 0 1 4 4zM105 63V50L91 67h10a4 4 0 0 0 4-4z" fill="#5d100c" />
        <rect x="36" y="23" width="44" height="24" rx="2" fill="#f6efd9" fillOpacity=".94" /><rect x="38.5" y="25.5" width="39" height="19" rx="1" fill="none" stroke="#8a1a15" strokeOpacity=".5" strokeWidth=".6" />
        <path d="M5 36h100M62 5v62" stroke="#f6efd9" strokeWidth="1.5" />
        <path d="M62 36c-7-8-14-3-10 2.5M62 36c7-8 14-3 10 2.5M62 36l-5 10M62 36l5 10" fill="none" stroke="#f6efd9" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="5" y="5" width="100" height="62" rx="4" fill="url(#hm-gloss)" opacity=".5" />
      </symbol>

      <symbol id="hm-inkpot" viewBox="0 0 26 28">
        <path d="M5 12h16a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3z" fill="#1f2d3c" /><rect x="8" y="5" width="10" height="8" rx="1.5" fill="#33475a" />
        <rect x="6.5" y="2.5" width="13" height="3.8" rx="1.6" fill={brass} /><path d="M5.5 16v8" stroke="#8fb0c8" strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-pen" viewBox="0 0 70 10">
        <path d="M0 4.2L46 2v6L0 5.8z" fill="#6b3f24" /><path d="M2 4.4L44 3" stroke="#c99a6a" strokeOpacity=".7" strokeWidth=".8" /><rect x="43" y="2" width="4" height="6" rx="1" fill={brass} />
        <path d="M47 2.3L68 5 47 7.7z" fill={brass} /><path d="M52 5h13" stroke="#5c3d06" strokeWidth=".6" />
      </symbol>
      <symbol id="hm-cup" viewBox="0 0 24 24">
        <path d="M3 4.5h18L18 22.5a1.5 1.5 0 0 1-1.5 1.2h-9A1.5 1.5 0 0 1 6 22.5z" fill="url(#hm-clay)" /><ellipse cx="12" cy="4.5" rx="9" ry="2.7" fill="#7a3a1e" /><ellipse cx="12" cy="4.9" rx="7.3" ry="1.8" fill="#b47238" />
        <path d="M6 8l1.8 13" stroke="#f5c4a0" strokeOpacity=".6" strokeWidth="1.2" strokeLinecap="round" />
      </symbol>

      {/* —— where money is kept: leather wallet, coin pouch, passbook, a plain phone (no brand marks anywhere) —— */}
      <symbol id="hm-wallet" viewBox="0 0 120 84">
        <rect x="20" y="5" width="72" height="22" rx="2" fill="#9cc7a2" transform="rotate(-4 56 16)" /><rect x="28" y="8" width="72" height="22" rx="2" fill="#e6c48c" /><path d="M32 13h64M32 17h40" stroke="#6b4a1f" strokeOpacity=".35" strokeWidth=".8" />
        <rect x="4" y="17" width="112" height="63" rx="10" fill="var(--c, #1f6b4f)" /><rect x="4" y="17" width="112" height="63" rx="10" fill="url(#hm-leather)" /><rect x="4" y="17" width="112" height="63" rx="10" fill="url(#hm-shade)" />
        <path d="M4 27a10 10 0 0 1 10-10h92a10 10 0 0 1 10 10v11q-56 23-112 0z" fill="var(--c, #1f6b4f)" /><path d="M4 27a10 10 0 0 1 10-10h92a10 10 0 0 1 10 10v11q-56 23-112 0z" fill="url(#hm-gloss)" />
        <path d="M4.5 38.5q55.5 22.5 111 0" fill="none" stroke="#000" strokeOpacity=".3" strokeWidth="1.4" />
        <rect x="9" y="22" width="102" height="53" rx="7" fill="none" stroke="#f6e6b4" strokeOpacity=".8" strokeWidth="1.1" strokeDasharray="3.2 2.6" />
        <circle cx="60" cy="51" r="5.8" fill="url(#hm-brass-r)" stroke="#7a5208" strokeWidth=".7" /><circle cx="60" cy="51" r="2.3" fill="none" stroke="#7a5208" strokeOpacity=".6" strokeWidth=".7" />
      </symbol>
      <symbol id="hm-pouch" viewBox="0 0 50 56">
        <path d="M16 13c-6-8 1-12 6-7 1-5 8-5 9 0 5-5 11-1 5 7z" fill="#ead092" />
        <path d="M11 21C1 31 1 48 11 53.5h28C49 48 49 31 39 21c-3-3-5-5-5.5-7h-17c-.5 2-2.5 4-5.5 7z" fill="#d8ab55" /><path d="M11 21C1 31 1 48 11 53.5h28C49 48 49 31 39 21c-3-3-5-5-5.5-7h-17c-.5 2-2.5 4-5.5 7z" fill="url(#hm-shade)" opacity=".8" />
        <path d="M12 24c-6 7-6 19 0 25" fill="none" stroke="#fff3c9" strokeOpacity=".65" strokeWidth="2" strokeLinecap="round" />
        <rect x="14.5" y="12.5" width="21" height="4.4" rx="2.2" fill="#a8301f" /><path d="M34 16.5l6 7M16 16.5l-5 6" stroke="#a8301f" strokeWidth="1.8" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-passbook" viewBox="0 0 60 82">
        <path d="M56 7v70" stroke="#efe6cf" strokeWidth="3" /><rect x="3" y="3" width="53" height="76" rx="4" fill="var(--c, #2f628a)" /><rect x="3" y="3" width="53" height="76" rx="4" fill="url(#hm-shade)" /><rect x="3" y="3" width="53" height="76" rx="4" fill="url(#hm-gloss)" opacity=".6" />
        <rect x="3" y="3" width="7.5" height="76" rx="3" fill="#000" fillOpacity=".25" />
        <rect x="15" y="9" width="36" height="64" rx="2" fill="none" stroke="#f1cf74" strokeWidth="1" /><rect x="17.5" y="11.5" width="31" height="59" rx="1" fill="none" stroke="#f1cf74" strokeOpacity=".5" strokeWidth=".5" />
        <path d="M24 39l9-6.5 9 6.5zM26.5 41.5v9M33 41.5v9M39.5 41.5v9M23.5 53h19" fill="none" stroke="#f1cf74" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-phone" viewBox="0 0 46 82">
        <rect x="2" y="2" width="42" height="78" rx="8" fill="#1b232c" /><rect x="5" y="9" width="36" height="61" rx="3" fill="var(--c, #a83e3e)" /><rect x="5" y="9" width="36" height="61" rx="3" fill="url(#hm-gloss)" />
        <rect x="17" y="4.5" width="12" height="2" rx="1" fill="#4a5866" /><circle cx="23" cy="75" r="2.6" fill="none" stroke="#4a5866" strokeWidth="1" />
        <circle cx="23" cy="33" r="8.5" fill="none" stroke="#fff" strokeOpacity=".85" strokeWidth="1.3" /><path d="M19 33h8M23 29v8M11 49h24M14 55h18" stroke="#fff" strokeOpacity=".8" strokeWidth="1.3" strokeLinecap="round" />
      </symbol>

      {/* —— the bazaar: a jute basket of vegetables, a sack of rice, glass jars, tins —— */}
      <symbol id="hm-basket" viewBox="0 0 120 86">
        <path d="M22 38c-10-16 6-30 17-16 6 8 4 16-1 22z" fill="#8fba5c" /><path d="M24 30c0-8 6-11 11-6" fill="none" stroke="#d7eba9" strokeWidth="1.6" strokeLinecap="round" strokeOpacity=".8" />
        <path d="M72 34c-12-18 2-28 9-15 3-15 19-9 11 8 12-7 17 5 3 12z" fill="#4f9a4a" /><path d="M80 34V20M88 34l5-10M74 33l-4-9" stroke="#2f6e33" strokeWidth="1" fill="none" />
        <circle cx="50" cy="29" r="9.5" fill="#d9482f" /><circle cx="63" cy="34" r="7.8" fill="#c53a24" /><path d="M46 24a6 6 0 0 1 5-3M60 30a5 5 0 0 1 4-2.5" stroke="#ffc9b8" strokeWidth="1.5" fill="none" strokeLinecap="round" /><path d="M50 20l-2-3M50 20l2.5-2.5M63 27l-1-3" stroke="#3f8a3a" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M93 39c3-15 18-19 20-8 1 8-8 13-17 13z" fill="#6a3d7c" /><path d="M93 39l-5-4 7-2z" fill="#4f9a4a" /><path d="M100 30c4-5 9-6 11-2" fill="none" stroke="#b79acb" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M34 33q7-12 15-9M38 36q8-10 14-6" fill="none" stroke="#3f8a3a" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M8 40h104l-11 43H19z" fill="url(#hm-jute)" /><path d="M8 40h104l-11 43H19z" fill="url(#hm-jweave)" /><path d="M8 40h104l-11 43H19z" fill="url(#hm-shade)" opacity=".7" />
        <rect x="4" y="35" width="112" height="10" rx="5" fill="#c79a56" stroke="#7a5626" strokeWidth=".8" /><path d="M9 40h102" stroke="#7a5626" strokeWidth="1.4" strokeDasharray="4 3" strokeOpacity=".7" /><path d="M10 37.5h100" stroke="#fff4d6" strokeOpacity=".5" strokeWidth="1" />
      </symbol>
      <symbol id="hm-sack" viewBox="0 0 64 76">
        <ellipse cx="32" cy="11" rx="17" ry="5" fill="#fbf6e6" /><path d="M20 10q3-3 6 0t6 0 6 0 6 0" fill="none" stroke="#d8ccae" strokeWidth=".8" />
        <path d="M9 75C1 50 5 27 16 18l-4-8c9 4 31 4 40 0l-4 8c11 9 15 32 7 57z" fill="#e2cfa3" /><path d="M9 75C1 50 5 27 16 18l-4-8c9 4 31 4 40 0l-4 8c11 9 15 32 7 57z" fill="url(#hm-weave)" /><path d="M9 75C1 50 5 27 16 18l-4-8c9 4 31 4 40 0l-4 8c11 9 15 32 7 57z" fill="url(#hm-shade)" opacity=".55" />
        <path d="M16 18q16 7 32 0" fill="none" stroke="#8a6a3a" strokeWidth="1.6" strokeLinecap="round" /><path d="M13 30c-5 12-5 28-1 40" fill="none" stroke="#fff8e2" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
        <path d="M22 44h20M22 50h20" stroke="#a8301f" strokeOpacity=".55" strokeWidth="1.6" />
      </symbol>
      <symbol id="hm-jar" viewBox="0 0 40 60">
        <rect x="3" y="12" width="34" height="46.5" rx="8" fill="#fff" fillOpacity=".14" stroke="#8fb0b9" strokeOpacity=".9" strokeWidth="1.1" />
        <path d="M8.5 20v29" stroke="#fff" strokeOpacity=".75" strokeWidth="2.4" strokeLinecap="round" /><path d="M31.5 22v8" stroke="#fff" strokeOpacity=".4" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="7.5" y="3.5" width="25" height="9.5" rx="2.5" fill="var(--lid, #b9824e)" /><rect x="7.5" y="3.5" width="25" height="9.5" rx="2.5" fill="url(#hm-shade)" /><path d="M9.5 6h21" stroke="#fff" strokeOpacity=".4" />
      </symbol>
      <symbol id="hm-tin" viewBox="0 0 30 40">
        <rect x="2" y="5" width="26" height="33.5" rx="3" fill="var(--c, #c9482f)" /><rect x="2" y="5" width="26" height="33.5" rx="3" fill="url(#hm-shade)" /><path d="M6 9v27" stroke="#fff" strokeOpacity=".4" strokeWidth="2" strokeLinecap="round" />
        <rect x="1" y="2" width="28" height="6" rx="2" fill="#cdd3d6" /><path d="M2 5h26" stroke="#8d989d" strokeWidth=".7" /><rect x="8" y="16" width="16" height="12" rx="1.5" fill="#f6efd9" /><circle cx="16" cy="22" r="3" fill="none" stroke="#8a6a3a" strokeWidth=".8" />
      </symbol>

      {/* —— saving and counting: the clay bank, the abacus, a wooden rule —— */}
      <symbol id="hm-claybank" viewBox="0 0 84 80">
        <ellipse cx="42" cy="75" rx="27" ry="3.5" fill="#000" fillOpacity=".18" />
        <path d="M33 13c0-9 18-9 18 0z" fill="#a2512f" /><path d="M42 10c27 0 39 18 39 36S67 76 42 76 3 64 3 46 15 10 42 10z" fill="url(#hm-clay)" />
        <rect x="30" y="23" width="24" height="4.6" rx="2.3" fill="#3d1c0e" />
        <path d="M8 52q34 13 68 0" fill="none" stroke="#f6efd9" strokeWidth="2.2" strokeDasharray=".6 4.2" strokeLinecap="round" /><path d="M6.5 45q35.5 13 71 0M9.5 59q32.5 12 65 0" fill="none" stroke="#7c3a20" strokeOpacity=".55" strokeWidth="1" />
        <path d="M15 28c-6 8-7 20-3 29" fill="none" stroke="#ffd9bd" strokeOpacity=".75" strokeWidth="3" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-abacus" viewBox="0 0 110 84">
        <path d="M6 20h98M6 36h98M6 52h98M6 68h98" stroke="#8a5f0c" strokeWidth="1.3" />
        {[[20, "#c2452f", [14, 26, 38, 84, 96]], [36, "#2e6f8e", [14, 26, 84, 96]], [52, "#d19a2e", [14, 58, 70, 82, 94]], [68, "#4f8a4a", [14, 26, 38, 50, 96]]].map(([y, c, xs]) =>
          (xs as number[]).map((x) => <g key={`${y}${x}`}><ellipse cx={x} cy={y as number} rx="5.6" ry="6.6" fill={c as string} /><path d={`M${x - 2.6} ${(y as number) - 3.4}a4 4.6 0 0 1 3-1.6`} stroke="#fff" strokeOpacity=".6" strokeWidth="1.1" fill="none" strokeLinecap="round" /></g>),
        )}
        <rect x="3" y="3" width="104" height="78" rx="5" fill="none" stroke="#8a5632" strokeWidth="6" /><rect x="1.5" y="1.5" width="107" height="81" rx="6" fill="none" stroke="#c99a6a" strokeOpacity=".7" strokeWidth="1.2" />
      </symbol>
      <symbol id="hm-ruler" viewBox="0 0 130 12">
        <rect width="130" height="12" rx="2" fill="url(#hm-wood-l)" /><rect width="130" height="12" rx="2" fill="url(#hm-grain)" opacity=".5" /><path d={ticks} stroke="#4a2b14" strokeWidth=".8" /><rect y="9.5" width="130" height="2.5" rx="1" fillOpacity=".18" />
      </symbol>

      {/* —— kept safe: the strongbox, its key, a wax seal —— */}
      <symbol id="hm-safe" viewBox="0 0 130 110">
        <path d="M6 36C6 13 30 6 65 6s59 7 59 30z" fill="#27707f" /><rect x="6" y="32" width="118" height="72" rx="5" fill="#1d5460" /><rect x="6" y="32" width="118" height="72" rx="5" fill="url(#hm-shade)" />
        <path d="M14 30C16 17 34 12 62 11" fill="none" stroke="#9fd6de" strokeOpacity=".5" strokeWidth="2" strokeLinecap="round" />
        <path d="M44 60q10.5-13 21 0t21 0M44 84q10.5-13 21 0t21 0M40 72h50" fill="none" stroke="#f1cf74" strokeOpacity=".6" strokeWidth="1.2" /><circle cx="65" cy="72" r="3" fill="none" stroke="#f1cf74" strokeOpacity=".6" />
        <path d="M23 104V15.5Q27.5 13.5 32 12v92zM98 104V12q4.5 1.5 9 3.5V104z" fill={brass} /><rect x="6" y="31" width="118" height="6.5" fill={brass} />
        {[20, 44, 62, 80, 96].map((y) => <g key={y}><circle cx="27.5" cy={y} r="1.7" fill="#6b4708" /><circle cx="102.5" cy={y} r="1.7" fill="#6b4708" /></g>)}
        <path d="M6 104h118v-5H6zM6 44v-8h10zM124 44v-8h-10z" fill={brass} opacity=".9" />
        <path d="M58.5 44v-6a6.5 6.5 0 0 1 13 0v6" fill="none" stroke="#9b6c12" strokeWidth="3.2" /><rect x="54" y="43" width="22" height="19" rx="3.5" fill={brass} stroke="#7a5208" strokeWidth=".7" /><circle cx="65" cy="50.5" r="2.3" fill="#3f2a04" /><path d="M65 51.5v5" stroke="#3f2a04" strokeWidth="1.7" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-key" viewBox="0 0 64 26">
        <circle cx="13" cy="13" r="8.8" fill="none" stroke={brass} strokeWidth="4.6" /><circle cx="13" cy="13" r="3.2" fill="none" stroke="#9b6c12" strokeWidth="1.2" />
        <rect x="21" y="10.8" width="39" height="4.4" rx="2.2" fill={brass} /><rect x="24" y="8.8" width="3.2" height="8.4" rx="1" fill="#b98822" />
        <path d="M46 15v8.5h4.2v-5h3.6v5H58V15z" fill={brass} /><path d="M23 12h35" stroke="#fffbe0" strokeOpacity=".7" strokeWidth=".9" />
      </symbol>
      <symbol id="hm-seal" viewBox="0 0 32 32">
        <path d="M16 1.5c5 0 6 3 10 5s5.5 6 4.5 10-1 8-5 10.5-7 4-11 3-8-2-10.5-6-4-7.5-2-11.5 3-6 6-8 4-3 8-3z" fill="#a3221b" /><circle cx="16" cy="16" r="9" fill="#8a1a15" /><circle cx="16" cy="16" r="9" fill="none" stroke="#e0705f" strokeOpacity=".7" strokeWidth=".8" />
        <path d="M16 10.5l1.7 3.7 4 .5-3 2.8.8 4-3.5-2-3.5 2 .8-4-3-2.8 4-.5z" fill="none" stroke="#e7897a" strokeWidth="1" strokeLinejoin="round" /><path d="M7 9c2-3 5-4.5 8-4.5" fill="none" stroke="#f2a99c" strokeOpacity=".8" strokeWidth="1.5" strokeLinecap="round" />
      </symbol>

      {/* —— মুনশি's desk: brass spectacles, the ruled ledger, the seal stamp —— */}
      <symbol id="hm-glasses" viewBox="0 0 64 24">
        <path d="M6.5 9.5L1 3M57.5 9.5L63 3" stroke="#9b6c12" strokeWidth="1.8" strokeLinecap="round" /><path d="M25.5 11q6.5-5.5 13 0" fill="none" stroke="#b98822" strokeWidth="2.2" />
        <circle cx="16" cy="13" r="10" fill="#d6ecf2" fillOpacity=".35" stroke={brass} strokeWidth="2.5" /><circle cx="48" cy="13" r="10" fill="#d6ecf2" fillOpacity=".35" stroke={brass} strokeWidth="2.5" />
        <path d="M10 9.5a7 7 0 0 1 5-3.5M42 9.5a7 7 0 0 1 5-3.5" stroke="#fff" strokeOpacity=".8" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </symbol>
      <symbol id="hm-ledger" viewBox="0 0 150 64">
        <path d="M2 14v47q36-8 73 0 37-8 73 0V14" fill="#8a1a15" /><path d="M6 10q34-8 69 0v48q-35-8-69 0z" fill="#f8f1dc" /><path d="M144 10q-34-8-69 0v48q35-8 69 0z" fill="#f3ebd3" />
        <path d="M75 10v48" stroke="#8a7a56" strokeOpacity=".6" strokeWidth="1.6" /><path d="M75 10q-6-1.5-10-1.5v48q4 0 10 1.5z" fillOpacity=".06" />
        <path d="M11 19q29-6 59 0M11 26q29-6 59 0M11 33q29-6 59 0M11 40q29-6 59 0M11 47q29-6 59 0M80 19q29-6 59 0M80 26q29-6 59 0M80 33q29-6 59 0M80 40q29-6 59 0M80 47q29-6 59 0" fill="none" stroke="#6f8fa3" strokeOpacity=".55" strokeWidth=".7" />
        <path d="M20 9.5v46.5M128 9.5v46.5" stroke="#c2452f" strokeOpacity=".6" strokeWidth=".8" />
      </symbol>
      <symbol id="hm-stamp" viewBox="0 0 26 38">
        <circle cx="13" cy="7" r="6.2" fill="url(#hm-wood)" /><path d="M10 12h6l2.5 15h-11z" fill="url(#hm-wood)" /><path d="M9.8 5.5a4 4 0 0 1 3-2.5" stroke="#f0cfa3" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        <rect x="3" y="26" width="20" height="8" rx="2" fill={brass} /><rect x="4.5" y="34" width="17" height="3" rx="1" fill="#7d1a14" />
      </symbol>

      {/* —— light: the brass hurricane lamp (its flame follows --lamp) and a window on the sky of the hour —— */}
      <symbol id="hm-hurricane" viewBox="0 0 48 84">
        <path d="M10 31C8 7 40 7 38 31" fill="none" stroke="#9b6c12" strokeWidth="1.6" /><circle cx="24" cy="8.5" r="3.4" fill="none" stroke="#b98822" strokeWidth="1.6" />
        <rect x="20" y="11.5" width="8" height="7.5" rx="2" fill={brass} /><path d="M17 18.5h14l3.5 8.5h-21z" fill={brass} />
        <path d="M15 28c-7.5 10-7.5 26 0 34h18c7.5-8 7.5-24 0-34z" fill="#fff3cf" fillOpacity=".3" stroke="#b9c8cb" strokeWidth="1" />
        <path d="M24 57.5c-6-5.5-1.5-11 0-17 2 6 6 11.5 0 17z" fill="#ffcf6e" style={{ opacity: "calc(0.3 + 0.7 * var(--lamp, 0))" }} /><path d="M24 56.5c-2.5-3-.5-6 0-8.5 1 2.5 2.5 5.5 0 8.5z" fill="#fff6d0" style={{ opacity: "calc(0.3 + 0.7 * var(--lamp, 0))" }} />
        <path d="M18.5 31c-4 8-4 20 0 28" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M12 29.5v32M36 29.5v32M11.5 44.5h25" stroke="#9b6c12" strokeWidth="1.4" fill="none" />
        <rect x="16.5" y="60" width="15" height="5.5" rx="1.5" fill="#b98822" /><path d="M9.5 66h29l3 12.5a3 3 0 0 1-3 3.7h-29a3 3 0 0 1-3-3.7z" fill={brass} /><path d="M12 69l-1.8 9" stroke="#fffbe0" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="6" y="80.5" width="36" height="3.5" rx="1.7" fill="#9b6c12" />
      </symbol>
      <symbol id="hm-window" viewBox="0 0 110 130">
        <rect x="6" y="6" width="98" height="116" fill="var(--sky-low, #fff3d0)" /><rect x="6" y="6" width="98" height="116" fill="var(--sky-top, #84c9ed)" mask="url(#hm-vmask)" />
        <circle cx="79" cy="36" r="20" fill="url(#hm-soft)" /><circle cx="79" cy="36" r="8.5" fill="#fff6d2" />
        <path d="M6 96q24-9 49-3t49-4v33H6z" fill="#3f7d5a" fillOpacity=".4" />
        <rect x="4" y="4" width="102" height="120" rx="3" fill="none" stroke="#8a5632" strokeWidth="7" /><path d="M55 6v116M6 62h98" stroke="#8a5632" strokeWidth="4.2" /><rect x="1.5" y="1.5" width="107" height="125" rx="4" fill="none" stroke="#c99a6a" strokeOpacity=".7" strokeWidth="1.2" />
        <rect y="121" width="110" height="9" rx="2" fill="#a56e40" /><rect y="121" width="110" height="2.2" rx="1" fill="#fff" fillOpacity=".3" />
      </symbol>
    </svg>
  );
});
