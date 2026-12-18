import {
  useEffect, useId, useRef,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { useBackClose } from "@/lib/backstack";
import { addDays, formatDate, todayISO } from "@/lib/dates";
import { WALLET_TYPES } from "@/lib/defaults";
import { tb, tn } from "@/lib/i18n";
import { formatMoney, formatNumber, parseTaka, poishaToInput } from "@/lib/money";
import type { Wallet } from "@/lib/types";
import { Icon } from "./Icon";

export function cx(...a: (string | false | null | undefined)[]) {
  return a.filter(Boolean).join(" ");
}

/** Public file under the app's base path, so the build runs from any folder on any static host. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;

/** A short tick in the hand on phones that can give one; silent everywhere else. */
export function haptic(ms = 8) {
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}

export type ArtName = "pouch" | "bag" | "scale" | "chest" | "desk";
const ART_SIZE: Record<ArtName, [number, number]> = { pouch: [320, 289], bag: [320, 319], scale: [320, 265], chest: [320, 306], desk: [320, 213] };

/** One of the small watercolour still lifes. Decorative: hidden from assistive tech. */
export function Art({ name, width = 132, className }: { name: ArtName; width?: number; className?: string }) {
  const [w, h] = ART_SIZE[name];
  return <img src={asset(`art/${name}.webp`)} alt="" aria-hidden="true" width={width} height={Math.round((width * h) / w)} loading="lazy" decoding="async" draggable={false} className={cx("pointer-events-none select-none", className)} />;
}

/* ---------------- buttons ---------------- */
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: React.Ref<HTMLButtonElement>;
  variant?: "primary" | "soft" | "ghost" | "danger" | "outline";
  size?: "md" | "sm" | "lg";
  icon?: string;
  full?: boolean;
};

export function Button({ variant = "primary", size = "md", icon, full, className, children, ...rest }: BtnProps) {
  const v = {
    primary: "bg-primary text-onprimary hover:brightness-110 shadow-[inset_0_1px_0_rgba(255,255,255,.16),0_8px_16px_-10px_var(--primary)]",
    soft: "bg-primarysoft text-primary hover:brightness-95",
    ghost: "text-primary hover:bg-primarysoft",
    outline: "border border-line bg-surface text-ink hover:bg-surface2",
    danger: "bg-rose text-paper hover:brightness-110",
  }[variant];
  const s = { sm: "h-10 px-4 text-[14px]", md: "h-12 px-5 text-[15px]", lg: "h-14 px-6 text-[16px]" }[size];
  return (
    <button
      {...rest}
      className={cx(
        "press inline-flex items-center justify-center gap-2 rounded-[14px] font-semibold disabled:pointer-events-none disabled:opacity-45",
        v, s, full && "w-full", className,
      )}
    >
      {icon && <Icon name={icon} size={size === "sm" ? 18 : 20} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className, size = 22, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: string; label: string; size?: number }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx("press grid h-12 w-12 shrink-0 place-items-center rounded-full text-ink hover:bg-surface2 active:scale-90", className)}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

/* ---------------- surfaces ---------------- */
export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("rounded-[20px] border border-line bg-surface shadow-card", className)}>
      {children}
    </div>
  );
}

/** Section heading: a dab of paint with the section's mark, the title on a dry brush stroke, an optional quiet action. */
export function SectionTitle({ children, action, icon }: { children: ReactNode; action?: ReactNode; icon?: string }) {
  return (
    <div className="mb-3.5 mt-9 flex min-h-9 items-center gap-2.5">
      {icon && <span className="dab h-8 w-8" style={{ ["--c" as string]: "var(--gold)" }}><Icon name={icon} size={17} /></span>}
      <div className="min-w-0 flex-1"><h2 className="brush max-w-full truncate align-bottom text-[18.5px] font-semibold leading-tight">{children}</h2></div>
      {action}
    </div>
  );
}

export function Money({ value, className, sign, symbol }: { value: number; className?: string; sign?: boolean; symbol?: boolean }) {
  return <span className={cx("num", className)}>{formatMoney(value, { sign, symbol })}</span>;
}

/** A category's mark: its icon on a dab of its own colour, edge dried darker like real paint. */
export function CategoryBadge({ color, icon, size = 48 }: { color: string; icon: string; size?: number }) {
  return (
    <span className="dab" style={{ width: size, height: size, ["--c" as string]: color }}>
      <Icon name={icon} size={Math.round(size * 0.46)} />
    </span>
  );
}

/** Progress painted with one stroke of the brush. */
export function ProgressBar({ percent, tone = "primary", height = 10 }: { percent: number; tone?: "primary" | "gold" | "rose"; height?: number }) {
  const color = { primary: "var(--primary)", gold: "var(--gold)", rose: "var(--rose)" }[tone];
  return (
    <div className="w-full overflow-hidden rounded-full bg-surface2" style={{ height }} role="progressbar" aria-valuenow={Math.min(percent, 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="anim-grow-x h-full rounded-full" style={{ width: `${Math.min(100, Math.max(percent > 0 ? 3 : 0, percent))}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 72%, transparent), ${color})` }} />
    </div>
  );
}

/** A blank state: a small painting, one line of what goes here, one way forward. */
export function EmptyState({ icon, art, title, body, action }: { icon?: string; art?: ArtName; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="anim-rise flex flex-col items-center px-6 py-10 text-center">
      {art ? <Art name={art} width={136} className="mb-4" /> : icon ? (
        <span className="dab mb-4 h-16 w-16"><Icon name={icon} size={30} /></span>
      ) : null}
      <p className="serif text-[19px] font-semibold">{title}</p>
      {body && <p className="mt-1.5 max-w-[19rem] text-[14.5px] leading-relaxed text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "bad" | "info" }) {
  const t = {
    neutral: "bg-surface2 text-muted",
    good: "bg-primarysoft text-primary",
    warn: "bg-goldsoft text-goldink",
    bad: "bg-rosesoft text-rose",
    info: "bg-bluesoft text-blue",
  }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold", t)}>{children}</span>;
}

/* ---------------- form controls ---------------- */
export function Field({ label, error, hint, children, className }: { label: string; error?: string | null; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1.5 block text-[13px] font-semibold text-muted">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="mt-1.5 flex items-center gap-1 text-[13px] font-medium text-rose">
          <Icon name="alert" size={14} /> {error}
        </span>
      ) : hint ? (
        <span className="mt-1.5 block text-[12.5px] text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

const control =
  "w-full rounded-[14px] border border-line bg-solid px-4 text-[16px] text-ink shadow-[inset_0_1px_2px_rgba(27,42,51,.06)] transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";

export function TextInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...rest} aria-invalid={invalid || undefined} className={cx(control, "h-12", invalid && "border-rose", className)} />;
}

export function MoneyInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[17px] font-semibold text-muted">৳</span>
      <input
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        {...rest}
        aria-invalid={invalid || undefined}
        className={cx(control, "num h-12 pl-9 font-semibold", invalid && "border-rose", className)}
      />
    </div>
  );
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx(control, "min-h-[84px] resize-none py-3", className)} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...rest} className={cx(control, "h-12 appearance-none pr-10", className)}>
        {children}
      </select>
      <Icon name="chevron-down" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted" />
    </div>
  );
}

/**
 * The amount is the hero of every money form: large serif figures on a wash of the form's
 * colour, with quick steps that add to what is already there (৫০০ + ১০০ + ৫০ = ৬৫০ in three
 * taps, no keyboard). Bangla or Latin digits are both accepted.
 */
export function AmountField({ label, value, onChange, error, hint, tone = "primary", autoFocus, steps = [50, 100, 500, 1000], display, id }: {
  label: string; value: string; onChange: (v: string) => void; error?: string | null; hint?: string;
  tone?: "primary" | "rose" | "leaf" | "gold" | "blue"; autoFocus?: boolean; steps?: number[]; id?: string;
  /** Show a computed amount instead of the input (quantity × unit price). */
  display?: string;
}) {
  const auto = useId();
  const fid = id ?? auto;
  const bump = (taka: number) => {
    haptic();
    onChange(poishaToInput((parseTaka(value) ?? 0) + taka * 100));
  };
  return (
    <div>
      <div className="amount px-4 pb-3 pt-2.5" data-invalid={error ? "true" : undefined} style={{ ["--c" as string]: `var(--${tone})` }}>
        <label htmlFor={fid} className="block text-[13px] font-semibold text-muted">{label}</label>
        <div className="flex items-center gap-2">
          <span className="num text-[30px] font-semibold leading-none opacity-70" aria-hidden="true">৳</span>
          {display !== undefined ? (
            <output id={fid} className="num h-14 flex-1 truncate text-[38px] font-semibold leading-[3.5rem]">{display}</output>
          ) : (
            <input
              id={fid} inputMode="decimal" autoComplete="off" enterKeyHint="next" autoFocus={autoFocus} placeholder="০" value={value}
              onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined}
              className="num h-14 min-w-0 flex-1 text-[38px] font-semibold outline-none"
            />
          )}
          {display === undefined && value !== "" && (
            <button type="button" onClick={() => onChange("")} aria-label={tb("পরিমাণ মুছুন", "Clear amount")} className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface2"><Icon name="close" size={18} /></button>
          )}
        </div>
        {display === undefined && steps.length > 0 && (
          <div className="no-scrollbar -mx-1 mt-1 flex gap-1.5 overflow-x-auto px-1" role="group" aria-label={tb("দ্রুত যোগ", "Quick add")}>
            {steps.map((n) => (
              <button key={n} type="button" onClick={() => bump(n)} className="press num h-9 shrink-0 rounded-full border border-line bg-solid px-3 text-[13.5px] font-semibold text-ink">+{formatNumber(n)}</button>
            ))}
          </div>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 flex items-center gap-1 text-[13px] font-medium text-rose"><Icon name="alert" size={14} /> {error}</p>
      ) : hint ? <p className="mt-1.5 text-[12.5px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** Wallets as things you can pick up: a row of pockets, each showing what is in it. */
export function WalletPicker({ label, wallets, balances, value, onChange, error, exclude }: {
  label: string; wallets: Wallet[]; balances: Map<string, number>; value: string; onChange: (id: string) => void; error?: string | null; exclude?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1.5 text-[13px] font-semibold text-muted">{label}</p>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {wallets.filter((w) => w.id !== exclude).map((w) => {
          const on = w.id === value;
          const type = WALLET_TYPES.find((x) => x.value === w.type);
          const bal = balances.get(w.id) ?? 0;
          return (
            <button
              key={w.id} type="button" role="radio" aria-checked={on} onClick={() => { haptic(); onChange(w.id); }}
              className={cx("press flex min-h-[56px] shrink-0 items-center gap-2.5 rounded-[16px] border py-1.5 pl-2 pr-3.5 text-left", on ? "border-primary bg-primarysoft shadow-[inset_0_0_0_1px_var(--primary)]" : "border-line bg-solid")}
            >
              <span className="dab h-10 w-10" style={{ ["--c" as string]: w.color }}><Icon name={type?.icon ?? "wallet"} size={18} /></span>
              <span className="leading-tight">
                <span className="block max-w-[8.5rem] truncate text-[14px] font-semibold">{tn(w.name)}</span>
                <span className={cx("num block text-[12.5px]", bal < 0 ? "text-rose" : "text-muted")}>{formatMoney(bal)}</span>
              </span>
              {on && <Icon name="check" size={17} strokeWidth={2.6} className="text-primary" />}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-1 flex items-center gap-1 text-[13px] font-medium text-rose"><Icon name="alert" size={14} /> {error}</p>}
    </div>
  );
}

/** A date, with the two answers that cover most entries one tap away. */
export function DateField({ label, value, onChange, error, quick = true, max, min }: { label: string; value: string; onChange: (v: string) => void; error?: string | null; quick?: boolean; max?: string; min?: string }) {
  const today = todayISO();
  const yesterday = addDays(today, -1);
  const chip = (d: string, text: string) => (
    <button type="button" onClick={() => { haptic(); onChange(d); }} aria-pressed={value === d}
      className={cx("press h-12 shrink-0 rounded-[14px] border px-4 text-[14.5px] font-semibold", value === d ? "border-primary bg-primarysoft text-primary" : "border-line bg-solid text-ink")}>{text}</button>
  );
  return (
    <Field label={label} error={error}>
      <div className="flex gap-2">
        {quick && chip(today, tb("আজ", "Today"))}
        {quick && chip(yesterday, tb("গতকাল", "Yesterday"))}
        <TextInput type="date" value={value} max={max ?? "2100-12-31"} min={min} onChange={(e) => onChange(e.target.value)} aria-label={value ? `${label}: ${formatDate(value, true)}` : label} className="num min-w-0 flex-1" />
      </div>
    </Field>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; badge?: string | number }[]; className?: string }) {
  return (
    <div role="tablist" className={cx("grid gap-1 rounded-[16px] bg-surface2 p-1 shadow-[inset_0_1px_2px_rgba(34,20,10,.08)]", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "h-11 rounded-[12px] px-2 text-[14.5px] font-semibold transition",
            value === o.value ? "bg-surface text-primary shadow-[0_1px_3px_rgba(34,20,10,.16)]" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
          {o.badge !== undefined && <span className="num ml-1.5 text-[12.5px] opacity-75">{o.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function ChipRow<T extends string>({ value, onChange, options }: { value: T | null; onChange: (v: T) => void; options: { value: T; label: string; icon?: string; color?: string }[] }) {
  return (
    <div className="-mx-1 flex flex-wrap gap-2 px-1">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={on}
            className={cx(
              "press inline-flex min-h-[44px] items-center gap-1.5 rounded-[14px] border px-3.5 text-[14.5px] font-medium",
              on ? "border-primary bg-primarysoft text-primary" : "border-line bg-surface text-ink hover:bg-surface2",
            )}
          >
            {o.icon && <span style={{ color: o.color }}><Icon name={o.icon} size={17} /></span>}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- sheet / modal ---------------- */
export function Sheet({ title, subtitle, onClose, children, footer, wide }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useBackClose(true, onClose);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = ref.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return closeRef.current();
      if (e.key !== "Tab" || !panel) return;
      // keep keyboard focus inside the dialog
      const items = [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    const first = panel?.querySelector<HTMLElement>("input:not([type=hidden]), textarea, select");
    // only auto-focus with a physical keyboard; on phones it would pop the keyboard up uninvited
    // an `autoFocus` field (e.g. the amount in a new entry) already holds focus — leave it alone
    if (panel?.contains(document.activeElement)) {
      /* keep */
    } else if (first && window.matchMedia("(pointer:fine)").matches) first.focus();
    else panel?.focus();

    // The on-screen keyboard: keep the sheet inside what is actually visible (iOS does not
    // resize the layout for the keyboard), and bring the field being typed in into view.
    const wrap = wrapRef.current;
    const vv = window.visualViewport;
    const fit = () => {
      if (!wrap || !vv) return;
      wrap.style.height = `${vv.height}px`;
      wrap.style.top = `${vv.offsetTop}px`;
    };
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    fit();
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (!el.matches?.("input, textarea, select") || !window.matchMedia("(pointer:coarse)").matches) return;
      window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 280);
    };
    panel?.addEventListener("focusin", onFocusIn);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      panel?.removeEventListener("focusin", onFocusIn);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  // swipe the handle/header down to dismiss (phones only)
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(min-width: 768px)").matches || (e.target as HTMLElement).closest("button")) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const panel = ref.current;
    if (!d || !panel) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.style.transition = "none";
    panel.style.transform = `translateY(${d.dy}px)`;
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const panel = ref.current;
    drag.current = null;
    if (!d || !panel) return;
    const fast = d.dy / Math.max(1, e.timeStamp - d.t) > 0.6;
    panel.style.transition = "transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)";
    if (d.dy > 120 || (fast && d.dy > 40)) {
      panel.style.transform = "translateY(100%)";
      setTimeout(() => closeRef.current(), 160);
    } else panel.style.transform = "";
  };

  return (
    <div ref={wrapRef} className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onAnimationEnd={(e) => {
          // the entry animation's fill-mode would otherwise pin `transform` and block swipe-to-dismiss
          if (e.target === e.currentTarget) e.currentTarget.classList.remove("anim-sheet");
        }}
        className={cx(
          "anim-sheet paper relative flex max-h-[94%] w-full flex-col overflow-hidden rounded-t-[26px] shadow-[0_-10px_40px_-12px_rgba(8,22,28,.55)] outline-none md:max-h-[88%] md:rounded-[24px]",
          wide ? "md:max-w-2xl" : "md:max-w-lg",
        )}
      >
        <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className="touch-none select-none md:touch-auto">
          <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-muted/35 md:hidden" />
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-3 md:pt-5">
            <div className="min-w-0">
              <h2 id={titleId} className="display text-[25px] leading-tight text-primary">{title}</h2>
              {subtitle && <p className="mt-0.5 break-words text-[13.5px] text-muted">{subtitle}</p>}
            </div>
            <IconButton icon="close" label={tb("বন্ধ করুন", "Close")} onClick={onClose} className="-mr-2 -mt-1" />
          </div>
        </div>
        <div className="flex-1 overscroll-contain overflow-y-auto px-5 pb-5 pt-2">{children}</div>
        {footer && <div className="safe-b border-t border-line bg-paper/80 px-5 pt-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-[16px]", className)} />;
}
