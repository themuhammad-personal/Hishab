import {
  useEffect, useId, useRef,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { useBackClose } from "@/lib/backstack";
import { getLang } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { Icon } from "./Icon";

export function cx(...a: (string | false | null | undefined)[]) {
  return a.filter(Boolean).join(" ");
}

export const asset = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\//, "")}`;

export type ArtName = "khata" | "bag" | "bank" | "munshi";

/**
 * Handcrafted watercolor-and-ink SVG spot illustrations (zero photorealistic images,
 * zero human faces, crisp at any Retina DPI, adaptive to light & dark themes).
 */
export function Art({ name, width = 124, className }: { name: ArtName; width?: number; className?: string }) {
  const id = useId();
  return (
    <svg
      width={width}
      height={width}
      viewBox="0 0 160 160"
      aria-hidden="true"
      focusable="false"
      className={cx("pointer-events-none select-none", className)}
    >
      <defs>
        <radialGradient id={`${id}wash`} cx="50%" cy="54%" r="48%">
          <stop offset="0%" stopColor="var(--gold)" stopOpacity="0.24" />
          <stop offset="60%" stopColor="var(--primary)" stopOpacity="0.12" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff1b8" />
          <stop offset="50%" stopColor="#dfb042" />
          <stop offset="100%" stopColor="#94620d" />
        </linearGradient>
      </defs>

      <circle cx="80" cy="84" r="70" fill={`url(#${id}wash)`} />

      {name === "khata" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Crimson cloth-bound Bengali accounting khata tied with cream cord */}
          <rect x="34" y="28" width="84" height="106" rx="10" fill="#a23326" stroke="#5b1810" strokeWidth="2.2" />
          <rect x="46" y="28" width="72" height="106" rx="6" fill="#ba4133" opacity="0.55" />
          <path d="M46 28v106" stroke="#f2cf7e" strokeWidth="2.2" />
          <path d="M34 80h84M78 28v106" stroke="#f5e7c4" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="78" cy="80" r="11" fill={`url(#${id}gold)`} stroke="#5c3a04" strokeWidth="1.5" />
          {/* Golden fountain pen resting diagonally */}
          <g transform="translate(106 38) rotate(24)">
            <rect x="-5" y="0" width="10" height="68" rx="4" fill="#0d5a42" stroke="#062c20" strokeWidth="1.8" />
            <path d="M-5 68L0 86L5 68Z" fill={`url(#${id}gold)`} stroke="#5c3a04" strokeWidth="1.4" />
            <rect x="-5" y="14" width="10" height="5" fill={`url(#${id}gold)`} />
          </g>
        </g>
      )}

      {name === "bank" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Traditional painted Bengali terracotta piggy bank (মাটির ব্যাংক) */}
          <ellipse cx="80" cy="96" rx="48" ry="38" fill="#c46238" stroke="#6d2d14" strokeWidth="2.4" />
          <path d="M36 90q44 16 88 0M36 106q44 16 88 0" fill="none" stroke="#f6d88a" strokeWidth="2.2" strokeDasharray="5 4" />
          <path d="M64 62h32" stroke="#4d1d0c" strokeWidth="4.5" />
          <path d="M56 128l-4 14M104 128l4 14" stroke="#6d2d14" strokeWidth="4" />
          {/* Gleaming coins hovering above */}
          <circle cx="80" cy="36" r="14" fill={`url(#${id}gold)`} stroke="#634005" strokeWidth="1.8" />
          <circle cx="80" cy="36" r="9.5" fill="none" stroke="#fff6d0" strokeWidth="1" strokeDasharray="2 2.5" />
          <circle cx="118" cy="126" r="11" fill={`url(#${id}gold)`} stroke="#634005" strokeWidth="1.6" />
          <circle cx="42" cy="128" r="9" fill={`url(#${id}gold)`} stroke="#634005" strokeWidth="1.6" />
        </g>
      )}

      {name === "bag" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Woven natural jute bazar basket with fresh produce */}
          <path d="M50 66C55 32 105 32 110 66" fill="none" stroke="#996b30" strokeWidth="4.5" />
          {/* Fresh leafy greens & red tomatoes */}
          <path d="M52 68q-14-26 10-38q14 18 4 38Z" fill="#2a7c58" stroke="#13452f" strokeWidth="1.8" />
          <path d="M84 68q-4-32 22-40q8 22-8 40Z" fill="#3b9468" stroke="#13452f" strokeWidth="1.8" />
          <circle cx="72" cy="60" r="13" fill="#c94632" stroke="#6f1f14" strokeWidth="1.8" />
          <circle cx="98" cy="62" r="11" fill="#db7c32" stroke="#7a3c0e" strokeWidth="1.8" />
          {/* Woven basket body */}
          <path d="M32 68h96l-12 58a12 12 0 0 1-12 10H56a12 12 0 0 1-12-10L32 68Z" fill="#d9b272" stroke="#7a5624" strokeWidth="2.2" />
          <path d="M38 88h84M42 108h76M64 68l4 68M96 68l-4 68" stroke="#8f6529" strokeWidth="1.6" opacity="0.7" />
        </g>
      )}

      {name === "munshi" && (
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Munshi's desk emblem: red khata, brass lotus inkwell, golden quill & round spectacles */}
          <rect x="28" y="88" width="104" height="36" rx="8" fill="#a23326" stroke="#5c1a12" strokeWidth="2.2" />
          <path d="M38 106h84" stroke="#f5d58b" strokeWidth="1.8" strokeDasharray="5 4" />
          {/* Round brass spectacles */}
          <g stroke="#d49e2d" strokeWidth="3.2" fill="#0d5a42" fillOpacity="0.22">
            <circle cx="62" cy="68" r="16" />
            <circle cx="98" cy="68" r="16" />
            <path d="M78 68q2-4 4 0" fill="none" />
          </g>
          {/* Brass inkwell & golden quill nib */}
          <path d="M112 22c-16 5-30 18-38 36l-6 19 19-7c16-9 26-25 25-48Z" fill={`url(#${id}gold)`} stroke="#5c3a04" strokeWidth="1.8" />
          <path d="M68 77 94 51" stroke="#5c3a04" strokeWidth="1.8" />
          <circle cx="86" cy="59" r="3" fill="#5c3a04" />
        </g>
      )}
    </svg>
  );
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
    primary: "bg-primary text-onprimary hover:brightness-110 shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_8px_16px_-10px_var(--primary)]",
    soft: "bg-primarysoft text-primary hover:brightness-95",
    ghost: "text-primary hover:bg-primarysoft",
    outline: "border border-line bg-surface/90 text-ink hover:bg-surface2",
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
      className={cx("press grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface2 active:scale-90", className)}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

/* ---------------- surfaces ---------------- */
export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("glass-card rounded-[20px] border border-line shadow-card", className)}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, icon }: { children: ReactNode; action?: ReactNode; icon?: string }) {
  return (
    <div className="mb-3 mt-8 flex items-center gap-2.5 first:mt-0">
      {icon && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-goldsoft text-goldink"><Icon name={icon} size={17} /></span>}
      <h2 className="min-w-0 flex-1 truncate text-[18px] font-semibold leading-tight">{children}</h2>
      {action}
    </div>
  );
}

export function Money({ value, className, sign, symbol }: { value: number; className?: string; sign?: boolean; symbol?: boolean }) {
  return <span className={cx("num", className)}>{formatMoney(value, { sign, symbol })}</span>;
}

export function CategoryBadge({ color, icon, size = 48 }: { color: string; icon: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full"
      style={{
        width: size, height: size,
        background: `color-mix(in srgb, ${color} 15%, var(--surface))`,
        color: `color-mix(in srgb, ${color} 74%, var(--ink))`,
        boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 34%, transparent), inset 0 0 0 3.5px color-mix(in srgb, ${color} 15%, var(--surface)), inset 0 0 0 4.5px color-mix(in srgb, ${color} 20%, transparent)`,
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.46)} />
    </span>
  );
}

export function ProgressBar({ percent, tone = "primary", height = 10 }: { percent: number; tone?: "primary" | "gold" | "rose"; height?: number }) {
  const color = { primary: "var(--primary)", gold: "var(--gold)", rose: "var(--rose)" }[tone];
  return (
    <div className="w-full overflow-hidden rounded-full bg-surface2" style={{ height }} role="progressbar" aria-valuenow={Math.min(percent, 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="anim-grow-x h-full rounded-full" style={{ width: `${Math.min(100, Math.max(percent > 0 ? 2 : 0, percent))}%`, background: color }} />
    </div>
  );
}

export function EmptyState({ icon, art, title, body, action }: { icon?: string; art?: ArtName; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="anim-rise flex flex-col items-center px-6 py-9 text-center">
      {art ? <Art name={art} width={126} className="mb-3 drop-shadow-[0_10px_12px_rgba(12,44,32,.14)]" /> : icon ? (
        <span className="mb-4 grid h-16 w-16 place-items-center rounded-[22px] bg-primarysoft text-primary"><Icon name={icon} size={30} /></span>
      ) : null}
      <p className="serif text-[20px] font-semibold">{title}</p>
      {body && <p className="mt-1.5 max-w-[20rem] text-[14.5px] leading-relaxed text-muted">{body}</p>}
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
  "w-full rounded-[14px] border border-line bg-surface px-4 text-[16px] text-ink shadow-[inset_0_1px_2px_rgba(12,44,32,.06)] transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25";

export function TextInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...rest} aria-invalid={invalid || undefined} className={cx(control, "h-12", invalid && "border-rose", className)} />;
}

export function MoneyInput({ className, invalid, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <span className="num pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[20px] font-bold text-primary/80">৳</span>
      <input
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        {...rest}
        aria-invalid={invalid || undefined}
        className={cx(control, "num h-12 pl-10 font-semibold", invalid && "border-rose", className)}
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

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; badge?: string | number }[]; className?: string }) {
  return (
    <div role="tablist" className={cx("grid gap-1 rounded-[16px] bg-surface2 p-1 shadow-[inset_0_1px_2px_rgba(12,44,32,.08)]", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "h-11 rounded-[12px] px-2 text-[14.5px] font-semibold transition",
            value === o.value ? "bg-surface text-primary shadow-[0_2px_6px_-2px_rgba(12,44,32,.22)]" : "text-muted hover:text-ink",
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
              "press inline-flex min-h-[44px] items-center gap-2 rounded-[14px] border px-3 text-[14px] font-semibold transition",
              on
                ? "border-primary bg-primarysoft text-primary shadow-[0_2px_8px_-4px_var(--primary)]"
                : "border-line bg-surface text-ink hover:bg-surface2",
            )}
          >
            {o.icon && (
              <span
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full"
                style={{
                  background: o.color ? `color-mix(in srgb, ${o.color} 18%, var(--surface))` : "var(--surface2)",
                  color: o.color ?? "var(--primary)",
                }}
              >
                <Icon name={o.icon} size={14} />
              </span>
            )}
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
      const items = [...panel.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    const first = panel?.querySelector<HTMLElement>("input:not([type=hidden]), textarea, select");
    if (panel?.contains(document.activeElement)) {
      /* keep */
    } else if (first && window.matchMedia("(pointer:fine)").matches) first.focus();
    else panel?.focus();
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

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
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.classList.remove("anim-sheet");
        }}
        className={cx(
          "anim-sheet paper relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[26px] border-t border-line/60 shadow-[0_-12px_44px_-10px_rgba(6,24,16,.55)] outline-none md:max-h-[88dvh] md:rounded-[24px] md:border",
          wide ? "md:max-w-2xl" : "md:max-w-lg",
        )}
      >
        <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} className="touch-none select-none border-b border-line/60 md:touch-auto">
          <div className="mx-auto mt-2.5 h-1.5 w-11 shrink-0 rounded-full bg-line md:hidden" />
          <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-3 md:pt-4">
            <div className="min-w-0">
              <h2 id={titleId} className="display text-[24px] leading-tight text-primary">{title}</h2>
              {subtitle && <p className="mt-0.5 break-words text-[13.5px] text-muted">{subtitle}</p>}
            </div>
            <IconButton icon="close" label={getLang() === "en" ? "Close" : "বন্ধ করুন"} onClick={onClose} className="-mr-1.5 -mt-1" />
          </div>
        </div>
        <div className="flex-1 overscroll-contain overflow-y-auto px-5 pb-6 pt-4">{children}</div>
        {footer && <div className="safe-b border-t border-line bg-surface/90 px-5 pt-3 backdrop-blur">{footer}</div>}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-[16px]", className)} />;
}
