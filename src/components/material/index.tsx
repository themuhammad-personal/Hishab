/**
 * The material library — the things of the money world, made once and used everywhere:
 * <Coin/>, <NoteCard/>, <LeatherWallet/>, <WalletCard/>, <KheroCover/>, <CashBox/>, <Scale/>,
 * <JuteBasket/>, <ClayBank/>, <Hurricane/>.
 *
 * Small, repeated things (coins, notes, wallet cards, the khero cover) are CSS — gradients,
 * no filters — so a list of fifty costs nothing. Drawn objects are <use> of one symbol in the
 * sprite. Light comes from the environment engine through CSS variables (--daylight, --lamp,
 * --light-x, --light-warmth); nothing here runs per frame.
 *
 * Coin tokens, note cards and the khero cover each keep a fixed *slot* where any
 * `currentColor` SVG can be set — struck in relief on a coin, printed on a note, tooled in
 * gold on the cover.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { Wallet } from "@/lib/types";
import { Icon } from "../Icon";

export { MaterialSprite } from "./Sprite";
export { PageScene, MunshiDesk, SideStill } from "./scenes";

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
const vars = (v: Record<string, string | number | undefined>) => v as CSSProperties;

/* ------------------------------------------------------------------ */
/* Coin                                                                */
/* ------------------------------------------------------------------ */
/**
 * A brass coin with a reeded edge and a bevelled rim.
 *  - plain: struck with ৳ (or with `icon` / children in the slot);
 *  - `tone`: a category token — the face enamelled in the category's own colour, the rim brass;
 *  - `spin`: turns over and over in 3D (the "working" mark).
 */
export function Coin({ size = 44, tone, icon, children, spin, className, style }: {
  size?: number; tone?: string; icon?: string; children?: ReactNode; spin?: boolean; className?: string; style?: CSSProperties;
}) {
  const glyph = Math.round(size * 0.46);
  const slot = (
    <span className="coin-slot" style={{ fontSize: Math.round(size * 0.5) }}>
      {children ?? (icon ? (
        <>
          <Icon name={icon} size={glyph} className="coin-relief" />
          <Icon name={icon} size={glyph} />
        </>
      ) : "৳")}
    </span>
  );
  const face = <span className={cx("coin", tone && "coin-token", !spin && className)} style={{ width: size, height: size, ...vars({ "--c": tone }), ...(spin ? null : style) }} aria-hidden="true">{slot}</span>;
  if (!spin) return face;
  return (
    <span className={cx("coin-flip", className)} style={{ width: size, height: size, ...style }} aria-hidden="true">
      <span className="coin-3d">
        {face}
        <span className="coin coin-back" style={{ width: size, height: size }}><span className="coin-slot"><Icon name="coins" size={glyph} className="coin-relief" /><Icon name="coins" size={glyph} /></span></span>
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Banknote                                                            */
/* ------------------------------------------------------------------ */
/**
 * The হিসাব note: an invented note of the app's own — two layers of lathe-work, paper fibre, a
 * worn edge. It copies no real banknote: no portrait, no serial, no watermark, no arms.
 * `icon` is printed in the medallion (the slot); children are written on the note.
 */
export function NoteCard({ color, icon, small, className, children, style }: { color?: string; icon?: string; small?: boolean; className?: string; children?: ReactNode; style?: CSSProperties }) {
  return (
    <div className={cx("note", small && "note-sm", className)} style={{ ...vars({ "--c": color }), ...style }}>
      {!small && <span className="note-name" aria-hidden="true">হিসাব</span>}
      <span className="note-slot" aria-hidden="true">{icon && <Icon name={icon} size={small ? 12 : 26} />}</span>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Wallets                                                             */
/* ------------------------------------------------------------------ */
/** Dyed leather with a flap, saddle stitching and a brass snap; notes show at its mouth. */
export function LeatherWallet({ color, label, className, children }: { color?: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className="purse-wrap" style={vars({ "--c": color })}>
      <div className="purse-notes" aria-hidden="true">
        <NoteCard small color="#b9744a" /><NoteCard small color="#3f7fa3" /><NoteCard small color="#3f8a5c" />
      </div>
      <section className={cx("purse", className)} aria-label={label}>
        <span className="purse-flap" aria-hidden="true" />
        <span className="purse-snap" aria-hidden="true" />
        {children}
      </section>
    </div>
  );
}

export type WalletKind = "cash" | "mobile" | "bank";
/** Cash lives in leather, mobile money on a plain phone, bank money in a passbook. No brand marks — only the wallet's own colour and name. */
export const walletKind = (type: Wallet["type"]): WalletKind => (type === "bank" ? "bank" : type === "bkash" || type === "nagad" || type === "rocket" ? "mobile" : "cash");
const KIND_ICON: Record<WalletKind, string> = { cash: "banknote", mobile: "smartphone", bank: "bank" };

/** A wallet as a thing you can pick up. With children it is a card; without, a small thumbnail with the kind's mark. */
export function WalletCard({ type, color, className, children, size }: { type: Wallet["type"]; color: string; className?: string; children?: ReactNode; size?: number }) {
  const kind = walletKind(type);
  return (
    <span className={cx("wcard", `wcard-${kind}`, !children && "wcard-thumb", className)} style={{ ...vars({ "--c": color }), ...(size ? { width: size, height: Math.round(size * 0.74) } : null) }}>
      {kind === "cash" && <span className="wcard-snap" aria-hidden="true" />}
      {children ?? <Icon name={KIND_ICON[kind]} size={Math.round((size ?? 44) * 0.4)} aria-hidden="true" />}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Khero                                                               */
/* ------------------------------------------------------------------ */
/** The red cloth-bound ledger: weave, bound corners, page edges, a white thread. `icon` is tooled in gold on the cover (the slot). */
export function KheroCover({ width = 96, icon, tie, className }: { width?: number; icon?: string; tie?: boolean; className?: string }) {
  return (
    <span className={cx("khero", tie && "khero-tie", className)} style={{ width, height: Math.round(width * 0.7) }} aria-hidden="true">
      <span className="khero-slot">{icon && <Icon name={icon} size={Math.round(width * 0.24)} />}</span>
      <span className="khero-thread" /><span className="khero-knot" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Drawn objects (one symbol each, placed with <use>)                  */
/* ------------------------------------------------------------------ */
function Still({ id, box, width, className, children }: { id?: string; box: [number, number]; width: number; className?: string; children?: ReactNode }) {
  return (
    <svg className={cx("still", className)} width={width} height={Math.round((width * box[1]) / box[0])} viewBox={`0 0 ${box[0]} ${box[1]}`} aria-hidden="true" focusable="false">
      {id && <use href={`#hm-${id}`} />}
      {children}
    </svg>
  );
}
type StillProps = { width?: number; className?: string };
export const CashBox = ({ width = 136, className }: StillProps) => <Still id="cashbox" box={[130, 104]} width={width} className={className} />;
export const JuteBasket = ({ width = 136, className }: StillProps) => <Still id="basket" box={[120, 86]} width={width} className={className} />;
export const Hurricane = ({ width = 44, className }: StillProps) => <Still id="hurricane" box={[48, 84]} width={width} className={className} />;
export const Scale = ({ width = 136, className }: StillProps) => (
  <Still box={[120, 110]} width={width} className={className}><use href="#hm-scale-stand" /><use href="#hm-scale-beam" /></Still>
);
export const ClayBank = ({ width = 136, className }: StillProps) => (
  <Still box={[120, 84]} width={width} className={className}>
    <use href="#hm-claybank" x="30" y="2" width="84" height="80" />
    <use href="#hm-coin-s" x="2" y="70" width="30" height="10.6" /><use href="#hm-coin-s" x="4" y="65.5" width="30" height="10.6" /><use href="#hm-coin-s" x="3" y="61" width="30" height="10.6" />
    <use href="#hm-coin" x="100" y="62" width="20" height="20" />
  </Still>
);

/* ------------------------------------------------------------------ */
/* Flourish: a 450 ms answer to a finished act                         */
/* ------------------------------------------------------------------ */
export type FlourishKind = "coin" | "ribbon";
const EVENT = "hishab:flourish";
/** A coin lands on the table (an entry was saved) · the khero's ribbon is tied (a due was settled in full). No sound; transform and opacity only. */
export function flourish(kind: FlourishKind) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }));
}
export function FlourishHost() {
  const [show, setShow] = useState<{ kind: FlourishKind; n: number } | null>(null);
  useEffect(() => {
    let n = 0;
    let timer = 0;
    const on = (e: Event) => {
      window.clearTimeout(timer);
      setShow({ kind: (e as CustomEvent<FlourishKind>).detail, n: ++n });
      timer = window.setTimeout(() => setShow(null), 470);
    };
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener(EVENT, on); window.clearTimeout(timer); };
  }, []);
  if (!show) return null;
  return (
    <div key={show.n} className={`fl fl-${show.kind}`} aria-hidden="true">
      {show.kind === "coin" ? <><Coin size={30} /><i className="fl-table" /></> : <KheroCover width={70} tie />}
    </div>
  );
}
