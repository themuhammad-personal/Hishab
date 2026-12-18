import { Suspense, lazy, useEffect, useId, useState } from "react";
import { useApp } from "@/lib/store";
import type { Msg } from "./MunshiPanel";
import { cx } from "./ui";

const MunshiPanel = lazy(() => import("./MunshiPanel"));
const KEY = "hishab:assistant:v3";

/**
 * মুনশি / Munshi's bespoke brass-framed medallion emblem:
 * emerald enamel seal with golden quill nib, crimson khata & round brass spectacles.
 * Zero human faces.
 */
export function MunshiFace({ size = 44, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <span
      className={cx("brass relative inline-grid shrink-0 place-items-center rounded-full", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="h-[88%] w-[88%]">
        <defs>
          <radialGradient id={`${id}bg`} cx=".35" cy=".3" r=".85">
            <stop offset="0%" stopColor="#1b7b5b" />
            <stop offset="100%" stopColor="#073124" />
          </radialGradient>
          <linearGradient id={`${id}nib`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff0b8" />
            <stop offset="55%" stopColor="#e4b546" />
            <stop offset="100%" stopColor="#9c6c10" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r="30" fill={`url(#${id}bg)`} stroke="#8f6410" strokeWidth="1.2" />
        <circle cx="32" cy="32" r="26.5" fill="none" stroke="#f5d98a" strokeOpacity=".28" strokeWidth="1" strokeDasharray="2 2.4" />
        <rect x="14" y="34" width="36" height="16" rx="4" fill="#9c2f24" stroke="#f4d482" strokeOpacity=".55" strokeWidth="1.1" />
        <path d="M18 42h28" stroke="#f6e6b8" strokeOpacity=".45" strokeWidth="1.1" strokeLinecap="round" />
        <g stroke="#f6dc8d" strokeWidth="2.1" fill="#06231a" fillOpacity=".45">
          <circle cx="23.5" cy="24.5" r="7.2" />
          <circle cx="40.5" cy="24.5" r="7.2" />
          <path d="M30.7 24.5q1.3-1.6 2.6 0" fill="none" strokeLinecap="round" />
        </g>
        <path d="M47 11c-6.5 1.8-12 6.8-15.4 13.5l-2.6 7.8 7.6-3c6.4-3.6 10.6-9.8 10.4-18.3Z" fill={`url(#${id}nib)`} stroke="#5a3b04" strokeWidth="0.9" strokeLinejoin="round" />
        <path d="M29 32.3 39.5 21.8" stroke="#5a3b04" strokeWidth="1.1" strokeLinecap="round" />
        <circle cx="36.5" cy="24.8" r="1.4" fill="#5a3b04" />
      </svg>
    </span>
  );
}

/**
 * Right-thumb trigger on phones (5th dock seat — never blocks rows or forms)
 * and clean floating brass pill on desktop.
 */
export function MunshiSeal({ variant }: { variant: "dock" | "float" }) {
  const { openAssistant, assistantOpen, t } = useApp();
  if (variant === "dock") {
    return (
      <button
        type="button"
        onClick={() => openAssistant()}
        aria-label={t("মুনশিকে বলুন", "Ask Munshi")}
        aria-haspopup="dialog"
        aria-expanded={assistantOpen}
        className="group relative flex h-[62px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-goldink"
      >
        <MunshiFace size={36} className="seal-idle transition-transform duration-200 group-active:scale-90" />
        <span aria-hidden="true" className="leading-none">{t("মুনশি", "Munshi")}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openAssistant()}
      aria-label={t("মুনশিকে বলুন", "Ask Munshi")}
      aria-haspopup="dialog"
      aria-expanded={assistantOpen}
      aria-keyshortcuts="a"
      className="no-print glass-card press group fixed bottom-7 right-[max(1.5rem,calc(50vw-550px+1.5rem))] z-40 hidden items-center gap-2.5 rounded-full border border-line py-1.5 pl-1.5 pr-4 shadow-[0_14px_30px_-12px_rgba(8,32,22,.5)] hover:bg-paper lg:flex"
    >
      <MunshiFace size={46} className="seal-idle" />
      <span className="text-left leading-tight">
        <span className="serif block text-[15.5px] font-semibold">{t("মুনশিকে বলুন", "Ask Munshi")}</span>
        <span className="block text-[11.5px] text-muted">{t("বাংলায় বললেই খাতায় ওঠে", "Offline ledger assistant")} · <kbd className="font-sans font-semibold">A</kbd></span>
      </span>
    </button>
  );
}

export function MunshiHost() {
  const { assistantOpen, closeAssistant, t } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
      return Array.isArray(saved) ? saved.filter((m) => m && typeof m.text === "string") : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); } catch { /* disposable chat */ }
  }, [msgs]);

  if (!assistantOpen) return null;
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[55] grid place-items-end md:place-items-center" role="status" aria-live="polite">
          <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" />
          <div className="anim-sheet paper relative flex w-full items-center gap-3 rounded-t-[26px] px-5 py-6 md:w-auto md:rounded-[22px]">
            <MunshiFace size={46} />
            <p className="serif text-[17px] font-semibold">{t("মুনশি খাতা খুলছেন…", "Munshi is opening the ledger…")}</p>
          </div>
        </div>
      }
    >
      <MunshiPanel msgs={msgs} setMsgs={setMsgs} onClose={closeAssistant} />
    </Suspense>
  );
}
