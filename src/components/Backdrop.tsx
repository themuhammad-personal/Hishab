import { memo, type ReactNode } from "react";

/**
 * The painted backdrop. Every page has its own scene, drawn here in SVG and "painted" by two
 * filters: one lets the edges of each shape wander like a loaded brush and breaks the colour
 * into pigment grain, the other spreads the big wet washes. The scene lies at the foot of the
 * page, under the text, and takes its pigments from the theme (CSS variables), so it is the
 * same painting by day and by lamplight.
 *
 * Shapes use one-letter classes: t teal · o ochre · s sienna · g green · i indigo · r red ·
 * p paper-white · k ink line. Props are drawn standing on y = 0 and placed with <P>.
 */
export type BackdropScene = "home" | "transactions" | "dues" | "wallets" | "shopping" | "budget" | "reports" | "categories" | "settings";

const P = ({ x, y = 204, s = 1, children }: { x: number; y?: number; s?: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>{children}</g>
);

const Boat = () => (
  <>
    <path className="s" d="M-60-14Q0 6 60-14L48 0Q0 10-48 0Z" />
    <path className="o" d="M-22-14Q-2-44 22-14Z" />
    <circle className="p" cx="-36" cy="-19" r="7" />
    <circle className="o" cx="35" cy="-20" r="6" />
    <path className="k" d="M-60-14Q0 6 60-14M-22-14Q-2-44 22-14M44-15V-54M44-54L30-22" />
  </>
);
const Stall = () => (
  <>
    <path className="r" d="M-44-46L-31-68H31L44-46Z" />
    <path className="p" d="M-19-68L-25-46H-10L-8-68ZM8-68L10-46H25L19-68Z" />
    <rect className="s" x="-36" y="-22" width="72" height="22" rx="2" />
    <path className="o" d="M-28-22a9 7 0 0 1 18 0ZM8-22a10 8 0 0 1 20 0Z" />
    <circle className="g" cx="-19" cy="-30" r="4" /><circle className="r" cx="18" cy="-31" r="4" />
    <path className="k" d="M-34 0V-46M34 0V-46M-44-46H44M-36-22H36" />
  </>
);
const Bank = () => (
  <>
    <rect className="i" x="-48" y="-52" width="96" height="44" fillOpacity=".3" />
    <path className="p" d="M-44-52h8v44h-8zM-24-52h8v44h-8zM-4-52h8v44h-8zM16-52h8v44h-8zM36-52h8v44h-8z" />
    <rect className="p" x="-54" y="-8" width="108" height="8" />
    <rect className="o" x="-52" y="-60" width="104" height="8" />
    <path className="t" d="M-56-60L0-90L56-60Z" />
    <circle className="o" cx="0" cy="-71" r="6" />
    <path className="k" d="M-56-60L0-90L56-60ZM-54-8H54M-52-52H52" />
  </>
);
const Palm = () => (
  <>
    <path className="k" strokeWidth="3" d="M0 0Q7-40-2-78" />
    <path className="g" d="M-2-78Q-30-92-44-72Q-22-84-2-78ZM-2-78Q20-100 44-84Q20-90-2-78ZM-2-78Q-14-108-36-104Q-16-100-2-78ZM-2-78Q12-112 34-106Q14-102-2-78ZM-2-78Q6-60 26-58Q10-68-2-78Z" />
  </>
);
const Coins = ({ n }: { n: number }) => (
  <>
    {Array.from({ length: n }, (_, i) => (
      <g key={i} transform={`translate(${i % 2 ? 1 : -1} ${-i * 6})`}>
        <path className="o" d="M-13-5a13 4.5 0 0 0 26 0v5a13 4.5 0 0 1-26 0z" />
        <ellipse className="p" cx="0" cy="-5" rx="13" ry="4.5" fillOpacity=".55" />
        <ellipse className="k" cx="0" cy="-5" rx="13" ry="4.5" strokeWidth="1" />
      </g>
    ))}
  </>
);
const Note = ({ c = "g" }: { c?: string }) => (
  <g transform="rotate(-8)">
    <rect className={c} x="-30" y="-30" width="60" height="30" rx="3" />
    <circle className="p" cx="0" cy="-15" r="8" fillOpacity=".6" />
    <rect className="k" x="-26" y="-26" width="52" height="22" rx="2" strokeWidth="1" />
  </g>
);
const Wallet = () => (
  <>
    <path className="g" d="M-30-34v-9h46v9z" /><path className="r" d="M-24-34v-5h46v5z" />
    <rect className="s" x="-44" y="-34" width="88" height="34" rx="6" />
    <circle className="o" cx="31" cy="-17" r="5" />
    <path className="k" d="M-44-20H44M-40-30h80M-40-4h80" strokeDasharray="3 3" strokeWidth="1" />
  </>
);
const Chest = () => (
  <>
    <rect className="s" x="-34" y="-26" width="68" height="26" rx="3" />
    <path className="t" d="M-34-26Q-34-50 0-50Q34-50 34-26Z" />
    <path className="o" d="M-21-48v48h6v-49zM15-49v49h6v-48z" />
    <rect className="o" x="-5" y="-31" width="10" height="11" rx="2" />
    <path className="k" d="M-34-26H34M-34-26Q-34-50 0-50Q34-50 34-26V0H-34Z" />
  </>
);
const Scale = () => (
  <>
    <path className="o" d="M-17 0Q0-11 17 0Z" />
    <path className="k" strokeWidth="2.4" d="M0-2V-62M-36-56H36" />
    <path className="k" d="M-36-56L-48-28M-36-56L-24-28M36-56L24-28M36-56L48-28" strokeWidth="1" />
    <path className="o" d="M-50-28Q-36-13-22-28ZM22-28Q36-13 50-28Z" />
    <circle className="o" cx="0" cy="-63" r="4.5" />
    <ellipse className="p" cx="-36" cy="-30" rx="7" ry="3" /><rect className="p" x="30" y="-36" width="11" height="8" rx="1" />
  </>
);
const Basket = () => (
  <>
    <circle className="g" cx="-10" cy="-22" r="8" /><circle className="r" cx="6" cy="-23" r="7" /><circle className="g" cx="16" cy="-20" r="5" />
    <path className="o" d="M-23-18h46l-6 18h-34z" />
    <path className="k" d="M-21-12h42M-19-6h38M-23-18h46" strokeWidth="1" />
  </>
);
const Jar = ({ f, c = "t" }: { f: number; c?: string }) => (
  <>
    <rect className="p" x="-13" y="-40" width="26" height="40" rx="6" fillOpacity=".5" />
    <rect className="o" x="-11" y={-2 - 36 * f} width="22" height={36 * f} rx="4" />
    <rect className={c} x="-11" y="-47" width="22" height="8" rx="2" />
    <rect className="k" x="-13" y="-40" width="26" height="40" rx="6" />
  </>
);
const Sack = ({ c = "o" }: { c?: string }) => (
  <>
    <path className={c} d="M-14 0Q-21-22-8-30L-11-37Q0-33 11-37L8-30Q21-22 14 0Z" />
    <path className="k" d="M-8-30Q0-26 8-30" />
  </>
);
const Safe = () => (
  <>
    <rect className="t" x="-32" y="-60" width="64" height="60" rx="5" />
    <rect className="k" x="-26" y="-54" width="52" height="48" rx="3" />
    <circle className="o" cx="0" cy="-30" r="10" />
    <path className="k" d="M0-40V-20M-10-30H10" />
    <path className="o" d="M-32-60h9v9zM32-60h-9v9zM-32 0h9v-9zM32 0h-9v-9z" />
  </>
);
const Shelf = () => (
  <>
    <rect className="s" x="-52" y="-74" width="104" height="74" rx="2" fillOpacity=".4" />
    {[-52, -28, -4].map((y, r) =>
      [-40, -24, -8, 8, 24, 40].map((x, c) => (
        <rect key={`${r}${c}`} className={"torgsi"[(r * 2 + c) % 6]} x={x - 6} y={y - (c % 2 ? 15 : 19)} width="12" height={c % 2 ? 15 : 19} rx="3" />
      )),
    )}
    <path className="k" d="M-52-52H52M-52-28H52M-52-4H52M-52-74h104v74h-104z" />
  </>
);
const Abacus = () => (
  <>
    <rect className="k" x="-30" y="-48" width="60" height="48" rx="3" strokeWidth="2.6" />
    <path className="k" d="M-30-36H30M-30-24H30M-30-12H30" strokeWidth="1" />
    {[-36, -24, -12].map((y, r) => [-20, -11, 2 + r * 4, 14 + r * 2].map((x, c) => <circle key={`${r}${c}`} className={"trog"[(r + c) % 4]} cx={x} cy={y} r="4.6" />))}
  </>
);
const Lantern = () => (
  <>
    <circle className="o" cx="0" cy="-10" r="22" fillOpacity=".2" />
    <path className="k" d="M0-36V-23" />
    <rect className="o" x="-6" y="-18" width="12" height="16" rx="3" />
    <path className="t" d="M-8-18h16l-3-5h-10zM-7-2h14v3h-14z" />
  </>
);
const Tea = () => (
  <>
    <path className="p" d="M-7-19h14l-2 19h-10z" fillOpacity=".6" />
    <path className="s" d="M-6.300-12h12.600l-1.300 12h-10z" />
    <path className="k" d="M-7-19h14l-2 19h-10z" strokeWidth="1" />
  </>
);
const Slip = () => (
  <g transform="rotate(-9)">
    <rect className="p" x="-12" y="-16" width="24" height="16" rx="1.500" />
    <path className="k" d="M-8-11h16M-8-6h10" strokeWidth="1" />
  </g>
);

/** Sky, distance and the wet ground every scene stands on. */
const Ground = ({ a = "t", b = "o" }: { a?: string; b?: string }) => (
  <g filter="url(#wc-wash)">
    <ellipse className={a} cx="610" cy="150" rx="240" ry="46" fillOpacity=".2" />
    <ellipse className={b} cx="300" cy="214" rx="330" ry="30" fillOpacity=".3" />
    <ellipse className={a} cx="640" cy="216" rx="220" ry="24" fillOpacity=".32" />
  </g>
);

const SCENES: Record<BackdropScene, ReactNode> = {
  home: (
    <>
      <g filter="url(#wc-wash)">
        <ellipse className="i" cx="560" cy="132" rx="280" ry="40" fillOpacity=".16" />
        <circle className="o" cx="250" cy="118" r="26" fillOpacity=".5" />
        <path className="t" d="M0 150Q120 122 260 150T520 140T800 150V176H0Z" fillOpacity=".2" />
        <path className="t" d="M0 196H800V240H0Z" fillOpacity=".3" />
      </g>
      <g filter="url(#wc)">
        <P x={610} y={192} s={1.050}><Bank /></P>
        <P x={520} y={194} s={0.900}><Palm /></P><P x={712} y={194} s={1.100}><Palm /></P>
        <P x={430} y={196} s={0.950}><Stall /></P>
        <P x={748} y={198}><Sack /></P><P x={770} y={200} s={0.800}><Sack c="s" /></P>
        <P x={170} y={214} s={1.150}><Boat /></P><P x={318} y={206} s={0.720}><Boat /></P>
        <path className="k" d="M60 228q14-6 28 0t28 0M250 232q14-6 28 0t28 0M420 226q14-6 28 0t28 0" strokeWidth="1" />
      </g>
    </>
  ),
  transactions: (
    <>
      <Ground />
      <g filter="url(#wc)">
        <P x={590} s={1.900}><Chest /></P>
        <P x={690} s={1.100}><Coins n={4} /></P><P x={730} s={1.100}><Coins n={2} /></P>
        <P x={470} s={1.050}><Coins n={3} /></P>
        <P x={380} s={1.100}><Note /></P><P x={300} y={208} s={0.900}><Note c="t" /></P>
        <P x={200} s={1.200}><Slip /></P><P x={236} y={206}><Slip /></P>
      </g>
    </>
  ),
  dues: (
    <>
      <Ground a="r" />
      <g filter="url(#wc)">
        <P x={590} s={2.150}><Scale /></P>
        <P x={440} s={1.600}><Tea /></P><P x={476} s={1.600}><Tea /></P>
        <P x={730} s={1.500}><Sack /></P>
        <P x={330} s={1.300}><Slip /></P><P x={366} y={206} s={1.100}><Slip /></P>
        <P x={240} s={1.100}><Coins n={3} /></P>
      </g>
    </>
  ),
  wallets: (
    <>
      <Ground a="s" b="t" />
      <g filter="url(#wc)">
        <P x={580} s={2}><Wallet /></P>
        <P x={720} s={1.500}><Sack /></P><P x={750} y={206} s={0.900}><Coins n={2} /></P>
        <P x={420} s={0.850}><Bank /></P>
        <P x={300} s={1.100}><Note c="t" /></P><P x={220} y={206} s={1.050}><Coins n={3} /></P>
      </g>
    </>
  ),
  shopping: (
    <>
      <Ground a="g" />
      <g filter="url(#wc)">
        <P x={600} s={1.950}><Stall /></P>
        <P x={452} s={1.500}><Basket /></P><P x={736} s={1.400}><Basket /></P>
        <P x={372} s={1.200}><Sack /></P><P x={330} y={206} s={0.950}><Sack c="s" /></P>
        <P x={240} s={0.900}><Scale /></P>
      </g>
    </>
  ),
  budget: (
    <>
      <Ground a="o" b="t" />
      <g filter="url(#wc)">
        <path className="s" d="M400 204h340v8H400z" />
        <P x={450} y={204} s={1.700}><Jar f={0.200} c="r" /></P><P x={520} y={204} s={1.700}><Jar f={0.450} /></P>
        <P x={590} y={204} s={1.700}><Jar f={0.700} c="g" /></P><P x={660} y={204} s={1.700}><Jar f={0.950} c="i" /></P>
        <P x={722} y={204} s={1.500}><Sack /></P>
        <P x={340} s={1.100}><Coins n={4} /></P><P x={290} y={206}><Coins n={2} /></P><P x={220} s={1.100}><Slip /></P>
      </g>
    </>
  ),
  reports: (
    <>
      <Ground a="i" />
      <g filter="url(#wc)">
        {[2, 3, 5, 4, 7, 9].map((n, i) => <P key={i} x={420 + i * 40} s={1.150}><Coins n={n} /></P>)}
        <path className="k" strokeWidth="2" strokeDasharray="6 5" d="M412 176L452 168L492 152L532 160L572 134L620 112" />
        <P x={716} s={1.600}><Abacus /></P>
        <P x={320} s={1.100}><Scale /></P><P x={230} s={1.100}><Note c="i" /></P>
      </g>
    </>
  ),
  categories: (
    <>
      <Ground a="s" />
      <g filter="url(#wc)">
        <P x={600} s={1.850}><Shelf /></P>
        <P x={452} y={150} s={1.500}><Lantern /></P>
        <P x={736} s={1.400}><Sack /></P><P x={470} s={1.300}><Basket /></P>
        <P x={372} s={1.100}><Sack c="g" /></P><P x={300} s={1.200}><Jar f={0.600} /></P><P x={250} y={206}><Jar f={0.300} c="r" /></P>
      </g>
    </>
  ),
  settings: (
    <>
      <Ground a="t" b="s" />
      <g filter="url(#wc)">
        <P x={600} s={2}><Safe /></P>
        <P x={456} s={1.250}><Chest /></P>
        <P x={716} s={1.150}><Coins n={5} /></P><P x={752} y={206}><Coins n={3} /></P>
        <g transform="translate(340 196)"><circle className="k" cx="0" cy="0" r="9" strokeWidth="2.400" /><path className="k" strokeWidth="2.400" d="M9 0h30M30 0v8M36 0v6" /><circle className="k" cx="-12" cy="-10" r="6" strokeWidth="2" /></g>
        <P x={250} s={1.100}><Sack /></P>
      </g>
    </>
  ),
};

export const Backdrop = memo(function Backdrop({ scene }: { scene: BackdropScene }) {
  return (
    <div className="backdrop" aria-hidden="true">
      <svg viewBox="0 0 800 240" preserveAspectRatio="xMaxYMax slice" focusable="false">
        <defs>
          <filter id="wc" x="-4%" y="-10%" width="108%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency=".021" numOctaves="3" seed="4" result="warp" />
            <feDisplacementMap in="SourceGraphic" in2="warp" scale="7" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="9" result="g" />
            <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.150 .320" result="ga" />
            <feComposite in="d" in2="ga" operator="in" />
          </filter>
          <filter id="wc-wash" x="-10%" y="-30%" width="120%" height="160%">
            <feTurbulence type="fractalNoise" baseFrequency=".011" numOctaves="2" seed="3" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="42" />
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        {SCENES[scene]}
      </svg>
    </div>
  );
});
