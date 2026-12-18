import { useLocation } from "react-router-dom";

export type BackdropScene =
  | "home"
  | "transactions"
  | "dues"
  | "wallets"
  | "shopping"
  | "budget"
  | "reports"
  | "categories"
  | "settings";

export function sceneForPath(pathname: string): BackdropScene {
  if (pathname.startsWith("/transactions")) return "transactions";
  if (pathname.startsWith("/dues")) return "dues";
  if (pathname.startsWith("/wallets")) return "wallets";
  if (pathname.startsWith("/shopping")) return "shopping";
  if (pathname.startsWith("/budget")) return "budget";
  if (pathname.startsWith("/reports")) return "reports";
  if (pathname.startsWith("/categories")) return "categories";
  if (pathname.startsWith("/settings")) return "settings";
  return "home";
}

/**
 * Distinct full-page watercolor & line-art SVG illustration placed softly UNDERNEATH
 * the writing on every page (inspired by Dinlipi's .river-paper architecture, crafted
 * exclusively for Hishab's universe of taka, khata, treasury, scales, bank & bazar).
 * Strictly zero human faces.
 */
export function PageBackdrop() {
  const { pathname } = useLocation();
  const scene = sceneForPath(pathname);

  return (
    <div className="page-backdrop no-print" aria-hidden="true">
      <svg viewBox="0 0 900 1200" preserveAspectRatio="xMidYMid slice" focusable="false">
        <defs>
          <radialGradient id="hb-wash-em" cx="85%" cy="18%" r="58%">
            <stop offset="0%" stopColor="var(--backdrop-ink)" stopOpacity="0.48" />
            <stop offset="100%" stopColor="var(--backdrop-ink)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hb-wash-gd" cx="14%" cy="82%" r="54%">
            <stop offset="0%" stopColor="var(--backdrop-gold)" stopOpacity="0.52" />
            <stop offset="100%" stopColor="var(--backdrop-gold)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hb-wash-cl" cx="82%" cy="86%" r="48%">
            <stop offset="0%" stopColor="var(--backdrop-clay)" stopOpacity="0.38" />
            <stop offset="100%" stopColor="var(--backdrop-clay)" stopOpacity="0" />
          </radialGradient>
          {/* Traditional Bengali alpona medallion reused softly across treasury scenes */}
          <g id="hb-alpona" fill="none" stroke="var(--backdrop-gold)" strokeWidth="1.4">
            <circle r="110" strokeDasharray="3 7" />
            <circle r="86" />
            <circle r="54" strokeDasharray="2 5" />
            <path d="M0-86Q18-56 0-28Q-18-56 0-86ZM0 86Q18 56 0 28Q-18 56 0 86ZM-86 0Q-56 18-28 0Q-56-18-86 0ZM86 0Q56 18 28 0Q56-18 86 0Z" />
            <path d="M-61-61Q-28-48-20-20Q-48-28-61-61ZM61-61Q28-48 20-20Q48-28 61-61ZM-61 61Q-28 48-20 20Q-48 28-61 61ZM61 61Q28 48 20 20Q48 28 61 61Z" opacity="0.7" />
            <circle r="14" stroke="var(--backdrop-ink)" />
          </g>
          {/* Folk kalka motif */}
          <path
            id="hb-kalka"
            d="M44 102C8 100-4 64 12 36C24 14 48 4 60-12C65 14 96 26 94 58C92 88 74 104 44 102Z"
            fill="none"
            stroke="var(--backdrop-clay)"
            strokeWidth="1.8"
          />
        </defs>

        {/* Soft watercolor pigment washes on every page */}
        <rect width="900" height="1200" fill="url(#hb-wash-em)" />
        <rect width="900" height="1200" fill="url(#hb-wash-gd)" />
        <rect width="900" height="1200" fill="url(#hb-wash-cl)" />

        {scene === "home" && (
          <g stroke="var(--backdrop-ink)" fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* Engraved banknote guilloché rings & alpona treasury corners */}
            <use href="#hb-alpona" transform="translate(805 260) scale(1.5)" />
            <use href="#hb-alpona" transform="translate(85 980) scale(1.35)" />
            {/* River reeds & water ripples along lower edge */}
            <g strokeWidth="1.6" opacity="0.7">
              <path d="M0 1055q140-26 280 0t280-12 340 16" />
              <path d="M0 1095q160-18 320 6t320-14 260 12" stroke="var(--backdrop-gold)" />
              <path d="M70 1160q-8-65-28-115M86 1160q6-78 14-128M104 1160q16-58 34-94" />
              <path d="M790 1165q-14-70-36-118M812 1165q4-82 12-135M832 1165q18-62 32-96" />
            </g>
            {/* Subtle floating brass coin contours */}
            <g stroke="var(--backdrop-gold)" strokeWidth="1.5" opacity="0.65">
              <circle cx="135" cy="460" r="34" />
              <circle cx="135" cy="460" r="25" strokeDasharray="3 4" />
              <circle cx="770" cy="740" r="44" />
              <circle cx="770" cy="740" r="33" strokeDasharray="3 4" />
            </g>
          </g>
        )}

        {scene === "transactions" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Merchant cashbox & receipt ledger scrolls */}
            <g transform="translate(520 710)" strokeWidth="2">
              <rect x="0" y="90" width="310" height="175" rx="18" />
              <path d="M18 90l26-58h222l26 58" stroke="var(--backdrop-gold)" />
              <rect x="128" y="138" width="54" height="28" rx="8" stroke="var(--backdrop-gold)" />
              <path d="M32 125h246M32 230h246" strokeDasharray="4 6" opacity="0.7" />
              {/* Folded taka banknotes peeking out */}
              <path d="M62 88v-42h96v42M118 88v-54h98v54" strokeWidth="1.7" />
              <circle cx="167" cy="61" r="11" stroke="var(--backdrop-gold)" />
            </g>
            {/* Receipt tape ribbons & fountain ink flourish on left */}
            <g transform="translate(46 260)" strokeWidth="1.7" opacity="0.85">
              <path d="M0 0h155v260l-18-14-18 14-18-14-18 14-18-14-18 14-18-14-29 14Z" />
              <path d="M26 42h102M26 74h86M26 106h102M26 138h74M26 184h102" strokeDasharray="2 5" stroke="var(--backdrop-gold)" />
            </g>
            <use href="#hb-kalka" transform="translate(730 160) scale(1.2)" />
          </g>
        )}

        {scene === "dues" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Ornate brass two-pan balance scale (দাঁড়িপাল্লা) */}
            <g transform="translate(530 220)" strokeWidth="2">
              <path d="M160 15v330" stroke="var(--backdrop-gold)" strokeWidth="2.4" />
              <path d="M72 345h176M98 345q62-34 124 0" stroke="var(--backdrop-gold)" />
              <path d="M35 84q125-26 250 0" strokeWidth="2.4" />
              <circle cx="160" cy="70" r="14" stroke="var(--backdrop-gold)" />
              {/* Left pan */}
              <path d="M48 86L18 196M48 86L78 196M10 196q38 28 76 0Z" />
              {/* Right pan */}
              <path d="M272 86L242 196M272 86L302 196M234 196q38 28 76 0Z" />
            </g>
            {/* Crimson cotton-tied khata booklet lower-left */}
            <g transform="translate(54 780)" strokeWidth="2" stroke="var(--backdrop-clay)">
              <rect x="0" y="0" width="210" height="270" rx="14" />
              <path d="M32 0v270" strokeWidth="2.4" />
              <path d="M0 135h210M105 0v270" stroke="var(--backdrop-gold)" strokeDasharray="5 5" />
              <circle cx="105" cy="135" r="22" stroke="var(--backdrop-gold)" />
            </g>
            <use href="#hb-alpona" transform="translate(790 950) scale(1.2)" />
          </g>
        )}

        {scene === "wallets" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Classical Bengal bank/treasury arches (কোষাগার) */}
            <g transform="translate(490 150)" strokeWidth="1.9">
              <path d="M20 82L185 12L350 82Z" stroke="var(--backdrop-gold)" />
              <path d="M12 82h346M12 318h346M36 96v222M112 96v222M258 96v222M334 96v222" />
              <path d="M140 318V190a45 45 0 0 1 90 0v128" stroke="var(--backdrop-gold)" />
              <circle cx="185" cy="54" r="14" stroke="var(--backdrop-gold)" />
            </g>
            {/* Stitched emerald leather wallet & brass clasp lower-left */}
            <g transform="translate(48 770)" strokeWidth="2">
              <rect x="0" y="30" width="290" height="196" rx="28" />
              <rect x="14" y="44" width="262" height="168" rx="20" strokeDasharray="5 5" stroke="var(--backdrop-gold)" />
              <path d="M206 102h84v54h-84a27 27 0 0 1 0-54Z" stroke="var(--backdrop-gold)" />
              <circle cx="232" cy="129" r="9" stroke="var(--backdrop-gold)" />
            </g>
            <use href="#hb-alpona" transform="translate(790 910) scale(1.3)" />
          </g>
        )}

        {scene === "shopping" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Woven jute bazar basket & botanical foliage */}
            <g transform="translate(520 720)" strokeWidth="2">
              <path d="M40 120h280l-34 150a26 26 0 0 1-25 20H99a26 26 0 0 1-25-20L40 120Z" />
              <path d="M92 120C105 32 255 32 268 120" stroke="var(--backdrop-gold)" strokeWidth="2.4" />
              {/* Woven lattice lines */}
              <path d="M56 168h248M66 214h228M76 256h208M112 120l12 170M180 120v170M248 120l-12 170" stroke="var(--backdrop-gold)" opacity="0.72" />
              {/* Leafy vegetables & market produce peeking out */}
              <path d="M108 118q-26-44 10-72q26 30 8 72M176 118q-14-58 26-84q20 42-6 84M228 118q16-42 46-48q-2 36-32 48" stroke="var(--backdrop-ink)" />
              <circle cx="148" cy="100" r="22" stroke="var(--backdrop-clay)" />
              <circle cx="216" cy="104" r="18" stroke="var(--backdrop-clay)" />
            </g>
            {/* Flowing botanical bazar sprig on upper-left */}
            <g transform="translate(40 220)" strokeWidth="1.7" opacity="0.85">
              <path d="M20 340Q85 190 190 40" />
              <path d="M62 255q-48-24-44-60q46 8 44 60ZM106 185q44-16 62-52q-46-6-62 52ZM138 125q-46-22-40-56q42 8 40 56Z" stroke="var(--backdrop-gold)" />
            </g>
          </g>
        )}

        {scene === "budget" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Traditional painted Bengali terracotta piggy bank (মাটির ব্যাংক) */}
            <g transform="translate(520 710)" strokeWidth="2.1" stroke="var(--backdrop-clay)">
              <ellipse cx="165" cy="158" rx="122" ry="96" />
              <path d="M135 66h60" stroke="var(--backdrop-gold)" strokeWidth="3.5" />
              {/* Folk alpona band across clay bank */}
              <path d="M48 140q117 34 234 0M48 176q117 34 234 0" stroke="var(--backdrop-gold)" strokeDasharray="4 5" />
              <path d="M98 242v36M232 242v36" />
              {/* Dropping brass coins above slot */}
              <circle cx="165" cy="18" r="22" stroke="var(--backdrop-gold)" />
              <circle cx="165" cy="18" r="15" stroke="var(--backdrop-gold)" strokeDasharray="2 3" />
              <circle cx="118" cy="-24" r="16" stroke="var(--backdrop-ink)" />
            </g>
            {/* Three graduated coin jars upper-left */}
            <g transform="translate(46 250)" strokeWidth="1.8">
              <rect x="0" y="90" width="76" height="128" rx="16" />
              <rect x="92" y="42" width="84" height="176" rx="18" stroke="var(--backdrop-gold)" />
              <rect x="192" y="114" width="70" height="104" rx="14" />
              <path d="M10 156h56M10 180h56M102 108h64M102 138h64M102 168h64M202 170h50" stroke="var(--backdrop-gold)" strokeDasharray="3 4" />
            </g>
          </g>
        )}

        {scene === "reports" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Rising stacked coin columns & traditional wooden abacus */}
            <g transform="translate(520 680)" strokeWidth="1.9">
              {[
                { x: 18, h: 90 },
                { x: 94, h: 150 },
                { x: 170, h: 215 },
                { x: 246, h: 275 },
              ].map((col) => (
                <g key={col.x} stroke={col.h > 180 ? "var(--backdrop-gold)" : "var(--backdrop-ink)"}>
                  <rect x={col.x} y={310 - col.h} width="54" height={col.h} rx="8" />
                  <ellipse cx={col.x + 27} cy={310 - col.h} rx="27" ry="9" />
                  <path d={`M${col.x} ${310 - col.h + 28}h54M${col.x} ${310 - col.h + 56}h54`} opacity="0.6" />
                </g>
              ))}
              <path d="M8 310h312" strokeWidth="2.4" />
              <path d="M36 180Q150 130 278 22" stroke="var(--backdrop-clay)" strokeWidth="2" strokeDasharray="5 5" />
            </g>
            {/* Abacus frame upper-left */}
            <g transform="translate(46 230)" strokeWidth="1.8">
              <rect x="0" y="0" width="220" height="168" rx="14" />
              <path d="M0 44h220M0 86h220M0 128h220" stroke="var(--backdrop-gold)" />
              <circle cx="46" cy="44" r="11" /><circle cx="72" cy="44" r="11" /><circle cx="172" cy="44" r="11" />
              <circle cx="52" cy="86" r="11" /><circle cx="136" cy="86" r="11" /><circle cx="164" cy="86" r="11" />
              <circle cx="38" cy="128" r="11" /><circle cx="64" cy="128" r="11" /><circle cx="90" cy="128" r="11" />
            </g>
          </g>
        )}

        {scene === "categories" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Arched grocer/apothecary cubby shelves */}
            <g transform="translate(520 680)" strokeWidth="1.8">
              <rect x="0" y="0" width="310" height="290" rx="18" />
              <path d="M0 98h310M0 196h310M104 0v290M206 0v290" stroke="var(--backdrop-gold)" />
              <rect x="24" y="34" width="54" height="64" rx="12" />
              <circle cx="155" cy="58" r="24" stroke="var(--backdrop-clay)" />
              <path d="M232 98l12-46h32l12 46" />
              <rect x="26" y="138" width="50" height="58" rx="10" stroke="var(--backdrop-gold)" />
              <path d="M126 196q29-56 58 0" />
              <circle cx="258" cy="160" r="20" />
            </g>
            <use href="#hb-kalka" transform="translate(68 230) scale(1.45)" />
            <use href="#hb-alpona" transform="translate(115 960) scale(1.1)" />
          </g>
        )}

        {scene === "settings" && (
          <g fill="none" stroke="var(--backdrop-ink)" strokeLinecap="round" strokeLinejoin="round">
            {/* Ornate Bengal iron treasury vault (লোহার সিন্দুক) & antique brass key */}
            <g transform="translate(515 700)" strokeWidth="2">
              <rect x="0" y="20" width="305" height="250" rx="22" />
              <rect x="18" y="38" width="269" height="214" rx="14" stroke="var(--backdrop-gold)" />
              {/* Vault wheel & keyhole */}
              <circle cx="152" cy="145" r="56" stroke="var(--backdrop-gold)" strokeWidth="2.4" />
              <circle cx="152" cy="145" r="18" />
              <path d="M152 89v38M152 163v38M96 145h38M170 145h38" stroke="var(--backdrop-gold)" />
              <path d="M40 270v22M265 270v22" strokeWidth="2.6" />
            </g>
            {/* Antique brass skeleton key upper-left */}
            <g transform="translate(54 250) rotate(-24)" strokeWidth="2.1" stroke="var(--backdrop-gold)">
              <circle cx="52" cy="52" r="38" />
              <circle cx="52" cy="52" r="20" strokeDasharray="3 4" />
              <path d="M90 52h178M218 52v32M246 52v24M246 76h-18" />
            </g>
            <use href="#hb-alpona" transform="translate(795 210) scale(1.15)" />
          </g>
        )}
      </svg>
    </div>
  );
}
