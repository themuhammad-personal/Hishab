/**
 * The nine scenes: one layered still life for each page, drawn from the material sprite.
 *
 * A scene is a stack of 4–7 <svg> layers in one box (always 9:5, so a point in the drawing is
 * the same percentage of the box at every size — the scale's beam turns on its pivot, the
 * lamplight is centred on its flame).
 *   · `bg`   the surfaces — table, window, shelves — which run out softly on every side, so
 *            no scene has an edge: it is painted on the page, not hung in a frame;
 *   · `obj`  the things on the table, with the watercolour filter (rasterised once);
 *   · `lit`  the same things again in warm lamplight, shown only near the flame (an SVG mask
 *            centred on it): light falls off with distance, and only on the things themselves;
 *   · the lamp's flame, halo and its pool on the table; glints; and whatever moves — each its
 *     own layer, animated by transform or opacity only.
 * Day and night come from CSS: --daylight dims the room, --lamp lights the lamp, --light-x
 * turns the cast shadows, --sky-top/--sky-low fill the window. There is no person anywhere.
 */
import { memo, type CSSProperties, type ReactNode } from "react";

export type SceneName = "transactions" | "dues" | "wallets" | "shopping" | "budget" | "reports" | "categories" | "settings";

const VB = "0 0 360 200";
/** A point of the drawing as a percentage of the box. */
const at = ([x, y]: [number, number]) => `${(x / 3.6).toFixed(1)}% ${(y / 2).toFixed(1)}%`;
const L = ({ c, children, style }: { c?: string; children: ReactNode; style?: CSSProperties }) => (
  <svg className={`sc-l ${c ?? ""}`} viewBox={VB} style={style} focusable="false">{children}</svg>
);
const W = ({ children }: { children: ReactNode }) => <g filter="url(#hm-wc)">{children}</g>;
const U = ({ id, x, y, w, h, ...rest }: { id: string; x: number; y: number; w: number; h: number } & React.SVGProps<SVGUseElement>) => (
  <use href={`#hm-${id}`} x={x} y={y} width={w} height={h} {...rest} />
);
/** A stack of n coins standing on y. */
const Stack = ({ x, y, n, w = 26 }: { x: number; y: number; n: number; w?: number }) => (
  <>{Array.from({ length: n }, (_, i) => <U key={i} id="coin-s" x={x + (i % 2 ? 0.8 : -0.6)} y={y - (w * 12) / 34 - i * w * 0.135} w={w} h={(w * 12) / 34} />)}</>
);
/** A glass jar standing on y, filled to `level` with `fill`. */
const Jar = ({ x, y, w, level, fill, lid }: { x: number; y: number; w: number; level: number; fill: string; lid?: string }) => {
  const h = w * 1.5, body = h * 0.74 * level;
  return (
    <g style={{ ["--lid" as string]: lid }}>
      <rect x={x + w * 0.11} y={y - h * 0.045 - body} width={w * 0.78} height={body} rx={w * 0.15} fill={fill} />
      <ellipse cx={x + w / 2} cy={y - h * 0.045 - body} rx={w * 0.36} ry={w * 0.06} fill="#fff" fillOpacity=".3" />
      <U id="jar" x={x} y={y - h} w={w} h={h} />
    </g>
  );
};
/** The hurricane lamp standing on y; returns nothing but the lamp — its flame is at `flameOf`. */
const Lamp = ({ x, y, w = 29 }: { x: number; y: number; w?: number }) => <U id="hurricane" x={x} y={y - w * 1.75} w={w} h={w * 1.75} />;
const flameOf = (x: number, y: number, w = 29): [number, number] => [x + w / 2, y - w * 1.75 * 0.4];
const Table = ({ y = 164 }: { y?: number }) => (
  <>
    <rect x="40" y={y} width="320" height={200 - y} fill="url(#hm-wood-l)" />
    <rect x="40" y={y} width="320" height={200 - y} fill="url(#hm-grain)" opacity=".55" />
    <rect x="40" y={y} width="320" height="2.4" fill="#fff" fillOpacity=".3" />
  </>
);
const Glint = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-7Q.8-.8 7 0 .8.8 0 7-.8.8-7 0-.8-.8 0-7z" fill="#fffbe6" />
);
/** A soft contact shadow: dark under the thing, gone a little way out. */
const Shadow = ({ x, y, rx, ry = 5 }: { x: number; y: number; rx: number; ry?: number }) => <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="url(#hm-shadow)" />;
/** Daylight from the window lying on the table; it brightens and fades as clouds pass. */
const Sun = ({ d }: { d: string }) => <L c="sc-sun"><path d={d} fill="url(#hm-soft)" /></L>;

interface Scene { lamp: [number, number]; bg: ReactNode; obj: ReactNode; live?: ReactNode }

/**
 * Lays a scene out in its layers. `id` names the scene's own lamplight mask (two scenes can be
 * on screen at once — a page's and the sidebar's); `surface` is where the lamp's pool of light
 * lies (the table top). Both fades are part of the drawing, so each still layer is one bitmap
 * and nothing is masked again while other layers move.
 */
function Layers({ id, lamp, bg, obj, live, surface = 172 }: Scene & { id: string; surface?: number }) {
  const [x, y] = lamp;
  return (
    <>
      <L c="sc-bg"><g mask="url(#hm-fade-v)"><g mask="url(#hm-fade-h)">{bg}</g></g></L>
      <L c="sc-obj"><W>{obj}</W></L>
      <L c="sc-lit">
        <defs>
          {/* lamplight falls off with distance: full beside the flame, a third of it half-way across, gone at the far side */}
          <radialGradient id={`hm-lg-${id}`} gradientUnits="userSpaceOnUse" cx={x} cy={y} r="216"><stop stopColor="#fff" /><stop offset=".22" stopColor="#bdbdbd" /><stop offset=".48" stopColor="#575757" /><stop offset=".8" stopColor="#000" /></radialGradient>
          <mask id={`hm-lm-${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="360" height="200"><rect width="360" height="200" fill={`url(#hm-lg-${id})`} /></mask>
        </defs>
        <g mask={`url(#hm-lm-${id})`}><W>{obj}</W></g>
      </L>
      {live}
      {/* the lamp: its light on the table, the halo in the air, the flame itself */}
      <L c="sc-glow" style={{ transformOrigin: at(lamp) }}>
        <ellipse cx={x} cy={surface} rx="92" ry="13" fill="url(#hm-pool)" />
        <circle cx={x} cy={y} r="64" fill="url(#hm-glow)" />
        <circle cx={x} cy={y} r="10" fill="url(#hm-flame)" />
      </L>
    </>
  );
}

const SCENES: Record<SceneName, Scene> = {
  /* লেনদেন — the half-open cash box, folded notes, a tray of coins, the pen and the receipt pad */
  transactions: {
    lamp: flameOf(212, 170, 28),
    bg: <><U id="window" x={126} y={20} w={90} h={106.4} /><Table /></>,
    obj: (
      <>
        <g transform="rotate(-7 168 172)"><rect x="136" y="152" width="58" height="34" rx="2" fill="#f8f1dc" /><rect x="136" y="152" width="58" height="6" fill="#c2452f" fillOpacity=".7" /><path d="M142 165h44M142 171h44M142 177h30" stroke="#6f8fa3" strokeOpacity=".6" strokeWidth=".8" /></g>
        <U id="pen" x={146} y={186} w={62} h={9} transform="rotate(-9 177 190)" />
        <Shadow x={226} y={170} rx={17} ry={3} /><Lamp x={212} y={170} w={28} />
        <Shadow x={298} y={178} rx={62} />
        <U id="cashbox" x={240} y={84} w={116} h={92.8} />
        <U id="note" x={214} y={166} w={44} h={23.4} transform="rotate(-11 236 178)" style={{ ["--n" as string]: "#e3c08a" }} /><U id="note" x={222} y={171} w={44} h={23.4} transform="rotate(5 244 183)" />
        <Stack x={272} y={196} n={3} w={24} /><U id="coin" x={302} y={178} w={18} h={18} />
      </>
    ),
    live: (
      <>
        <Sun d="M150 128h62l52 70H168z" />
        <L c="sc-glint"><Glint x={340} y={92} /><Glint x={286} y={182} s={0.55} /></L>
      </>
    ),
  },
  /* বাকির খাতা — the brass scale, the red khero tied with thread, the inkpot, a clay cup of tea */
  dues: {
    lamp: flameOf(214, 176, 26),
    bg: <><U id="window" x={120} y={20} w={90} h={106.4} /><Table /></>,
    obj: (
      <>
        <Shadow x={298} y={172} rx={42} /><U id="scale-stand" x={236} y={58} w={124} h={113.7} />
        <Shadow x={227} y={176} rx={16} ry={3} /><Lamp x={214} y={176} w={26} />
        <U id="cup" x={334} y={150} w={21} h={21} />
        <Shadow x={282} y={193} rx={44} /><U id="khero" x={242} y={140} w={78} h={53.9} transform="rotate(-4 281 167)" />
        <U id="inkpot" x={324} y={170} w={22} h={23.7} />
      </>
    ),
    live: (
      <>
        <L c="sc-sway" style={{ transformOrigin: at([298, 74.7]) }}><U id="scale-beam" x={236} y={58} w={124} h={113.7} /></L>
        <L c="sc-steam"><path d="M341 147q-3-4 0-7t0-7M348 148q3-4 0-8t1-6" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" /></L>
        <L c="sc-glint"><Glint x={298} y={74} s={0.8} /><Glint x={249} y={117} s={0.4} /></L>
      </>
    ),
  },
  /* ওয়ালেট — the stitched green leather wallet, a pouch of change, the passbook */
  wallets: {
    lamp: flameOf(246, 124, 30),
    bg: <Table />,
    obj: (
      <>
        <U id="passbook" x={296} y={72} w={56} h={76.5} transform="rotate(7 324 110)" style={{ ["--c" as string]: "#2f628a" }} />
        <U id="note" x={148} y={166} w={50} h={26.6} transform="rotate(-8 173 179)" />
        <Lamp x={246} y={124} w={30} />
        <Shadow x={278} y={187} rx={68} />
        <U id="wallet" x={214} y={100} w={126} h={88.2} style={{ ["--c" as string]: "#1f6b4f" }} />
        <U id="pouch" x={176} y={136} w={46} h={51.5} /><U id="coin-s" x={196} y={185} w={24} h={8.5} /><U id="coin" x={332} y={173} w={19} h={19} />
      </>
    ),
    live: <L c="sc-glint"><Glint x={246} y={128} /><Glint x={277} y={151} s={0.5} /></L>,
  },
  /* কেনার তালিকা — the jute basket of fresh vegetables, a sack of rice, jars of spice, in early market light */
  shopping: {
    lamp: flameOf(324, 188, 27),
    bg: (
      <>
        <path d="M150 0h210v30q-13 9-26 0t-26 0-26 0-26 0-27 0-26 0-27 0-26 0z" fill="#c2452f" fillOpacity=".75" /><path d="M176 0h26v30q-13 9-26 0zM228 0h27v30q-13 9-27 0zM281 0h26v30q-13 9-26 0zM334 0h26v30q-13 9-26 0z" fill="#f8f1dc" fillOpacity=".9" />
        <Table />
      </>
    ),
    obj: (
      <>
        <U id="sack" x={290} y={98} w={64} h={76} />
        <Jar x={166} y={188} w={24} level={0.7} fill="#c2452f" lid="#8a5632" /><Jar x={144} y={192} w={22} level={0.55} fill="#d9a441" />
        <Shadow x={262} y={189} rx={62} /><U id="basket" x={200} y={100} w={124} h={88.9} />
        <Shadow x={338} y={188} rx={16} ry={3} /><Lamp x={324} y={188} w={27} />
      </>
    ),
    live: (
      <>
        <L c="sc-rays"><path d="M360 0L150 200h70L360 60zM360 80L236 200h44L360 124z" fill="url(#hm-soft)" /></L>
        <L c="sc-glint"><Glint x={284} y={122} s={0.5} /><Glint x={240} y={128} s={0.42} /><Glint x={262} y={116} s={0.36} /></L>
      </>
    ),
  },
  /* বাজেট — the clay bank and glass jars filled with coins to different heights */
  budget: {
    lamp: flameOf(320, 142, 28),
    bg: <Table />,
    obj: (
      <>
        <Lamp x={320} y={142} w={28} />
        <Jar x={210} y={182} w={32} level={0.28} fill="url(#hm-brass)" lid="#c2452f" /><Jar x={244} y={184} w={36} level={0.56} fill="url(#hm-brass)" lid="#2e6f8e" /><Jar x={280} y={186} w={40} level={0.86} fill="url(#hm-brass)" lid="#4f8a4a" />
        {[[219, 169], [256, 154], [293, 135], [295, 152], [295, 169], [258, 171]].map(([x, y]) => <path key={`${x}${y}`} d={`M${x} ${y}h14`} stroke="#7a5208" strokeOpacity=".5" strokeWidth="1" />)}
        <Shadow x={324} y={186} rx={34} /><U id="claybank" x={292} y={124} w={64} h={61} /><Stack x={236} y={197} n={2} w={24} /><U id="coin" x={270} y={180} w={17} h={17} />
      </>
    ),
    live: <L c="sc-glint"><Glint x={300} y={131} s={0.7} /><Glint x={262} y={151} s={0.5} /><Glint x={309} y={140} s={0.5} /></L>,
  },
  /* রিপোর্ট — stacks of coins from tall to short, the abacus, a wooden rule */
  reports: {
    lamp: flameOf(224, 152, 28),
    bg: <><U id="window" x={112} y={20} w={90} h={106.4} /><Table /></>,
    obj: (
      <>
        <Lamp x={224} y={152} w={28} />
        <U id="abacus" x={258} y={78} w={98} h={74.8} /><path d="M262 152l-6 18M352 152l6 18" stroke="#8a5632" strokeWidth="4" strokeLinecap="round" />
        <Shadow x={274} y={187} rx={84} />
        <Stack x={200} y={184} n={10} w={30} /><Stack x={233} y={185} n={8} w={30} /><Stack x={266} y={186} n={6} w={30} /><Stack x={299} y={187} n={4} w={30} /><Stack x={328} y={188} n={2} w={28} />
        <U id="ruler" x={116} y={186} w={84} h={7.8} transform="rotate(-4 158 190)" />
      </>
    ),
    live: (
      <>
        <Sun d="M136 128h62l44 70H150z" />
        <L c="sc-bead"><ellipse cx="304" cy="110" rx="5" ry="5.9" fill="#2e6f8e" /><ellipse cx="315" cy="110" rx="5" ry="5.9" fill="#2e6f8e" /></L>
        <L c="sc-glint"><Glint x={216} y={136} s={0.7} /><Glint x={282} y={158} s={0.45} /></L>
      </>
    ),
  },
  /* ক্যাটাগরি — the grocer's wooden shelves: glass jars, small baskets, weights and tins */
  categories: {
    lamp: flameOf(322, 178, 27),
    bg: (
      <>
        <rect x="130" y="0" width="230" height="200" fill="#8a5632" fillOpacity=".12" />
        {[72, 132].map((y) => <g key={y}><rect x="120" y={y} width="240" height="7" fill="url(#hm-wood)" /><rect x="120" y={y} width="240" height="1.6" fill="#fff" fillOpacity=".3" /><rect x="120" y={y + 7} width="240" height="5" fillOpacity=".14" /></g>)}
        <Table y={176} />
      </>
    ),
    obj: (
      <>
        <Jar x={176} y={72} w={26} level={0.8} fill="#d9a441" /><Jar x={206} y={72} w={26} level={0.6} fill="#c2452f" lid="#2e6f8e" /><Jar x={236} y={72} w={26} level={0.9} fill="#7a9a4a" lid="#8a5632" />
        <U id="tin" x={272} y={40} w={24} h={32} /><U id="tin" x={299} y={44} w={21} h={28} style={{ ["--c" as string]: "#2e6f8e" }} /><U id="tin" x={323} y={38} w={26} h={34.6} style={{ ["--c" as string]: "#d19a2e" }} />
        <U id="basket" x={170} y={88} w={62} h={44.4} /><U id="sack" x={238} y={90} w={36} h={42.7} /><Jar x={282} y={132} w={28} level={0.7} fill="#e2cfa3" lid="#c2452f" /><U id="basket" x={310} y={98} w={46} h={33} />
        <Shadow x={262} y={178} rx={32} ry={3} /><U id="weight" x={238} y={152} w={20} h={25} /><U id="weight" x={260} y={158} w={15} h={18.8} /><U id="weight" x={277} y={163} w={11} h={13.8} />
        <Stack x={292} y={190} n={3} w={22} /><Shadow x={336} y={178} rx={16} ry={3} /><Lamp x={322} y={178} w={27} />
      </>
    ),
    live: (
      <>
        <L c="sc-beam"><path d="M200 0h46L176 200h-46z" fill="#fff" fillOpacity=".5" /></L>
        <L c="sc-glint"><Glint x={249} y={30} s={0.5} /><Glint x={244} y={156} s={0.5} /></L>
      </>
    ),
  },
  /* সেটিংস — the worked strongbox, an old brass key, a seal of red lac */
  settings: {
    lamp: flameOf(278, 75, 26),
    bg: <Table />,
    obj: (
      <>
        <g transform="rotate(-6 158 174)"><rect x="126" y="158" width="62" height="34" rx="2" fill="#f8f1dc" /><path d="M132 166h40M132 172h46M132 178h30" stroke="#6f8fa3" strokeOpacity=".5" strokeWidth=".8" /></g>
        <U id="seal" x={166} y={170} w={22} h={22} />
        <Shadow x={292} y={177} rx={72} /><Lamp x={278} y={75} w={26} /><U id="safe" x={226} y={66} w={130} h={110} />
        <U id="key" x={198} y={166} w={66} h={26.8} transform="rotate(-14 231 179)" />
      </>
    ),
    live: <L c="sc-glint"><Glint x={210} y={176} s={0.8} /><Glint x={291} y={112} s={0.5} /></L>,
  },
};

/** The scene at the top of a page. Decorative: hidden from assistive tech; its box is fixed by CSS before anything is drawn. */
export const PageScene = memo(function PageScene({ name }: { name: SceneName }) {
  return <div className="sc" data-scene={name} aria-hidden="true"><Layers id={name} {...SCENES[name]} /></div>;
});

/** মুনশি's desk: the ruled ledger, pen and ink, brass-rimmed spectacles and the seal stamp — never a face. */
export const MunshiDesk = memo(function MunshiDesk({ width = 232 }: { width?: number }) {
  return (
    <div className="sc sc-desk" style={{ width, ["--tint" as string]: "var(--primary)" }} aria-hidden="true">
      <Layers
        id="desk" lamp={flameOf(300, 156, 48)} surface={170}
        bg={<Table y={150} />}
        obj={
          <>
            <U id="khero" x={22} y={96} w={84} h={58} transform="rotate(-5 64 125)" /><Shadow x={324} y={156} rx={30} ry={4} /><Lamp x={300} y={156} w={48} />
            <Shadow x={170} y={178} rx={112} ry={6} />
            <U id="ledger" x={70} y={98} w={196} h={83.6} />
            <U id="glasses" x={92} y={134} w={62} h={23.2} transform="rotate(-8 123 146)" />
            <U id="inkpot" x={270} y={148} w={30} h={32.3} /><U id="pen" x={196} y={122} w={84} h={12} transform="rotate(-24 238 128)" />
            <U id="stamp" x={32} y={146} w={26} h={38} /><U id="seal" x={226} y={152} w={20} h={20} />
          </>
        }
        live={<L c="sc-glint"><Glint x={108} y={140} s={0.6} /><Glint x={285} y={152} s={0.4} /></L>}
      />
    </div>
  );
});

/** The foot of the sidebar: the lamp, the khero and a little money on a shelf. */
export const SideStill = memo(function SideStill() {
  return (
    <div className="sc sc-side" style={{ ["--tint" as string]: "var(--gold)" }} aria-hidden="true">
      <Layers
        id="side" lamp={flameOf(300, 172, 46)} surface={178}
        bg={<Table y={170} />}
        obj={
          <>
            <U id="khero" x={148} y={116} w={84} h={58} transform="rotate(-3 190 145)" /><U id="claybank" x={234} y={112} w={64} h={61} />
            <Shadow x={323} y={172} rx={28} ry={4} /><Lamp x={300} y={172} w={46} /><Stack x={196} y={190} n={4} w={26} /><Stack x={226} y={192} n={2} w={26} /><U id="pouch" x={106} y={128} w={42} h={47} />
          </>
        }
      />
    </div>
  );
});
