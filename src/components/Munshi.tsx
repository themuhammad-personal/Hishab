import { Suspense, lazy, useEffect, useState } from "react";
import { useApp } from "@/lib/store";
import type { Msg } from "./MunshiPanel";
import { asset, cx } from "./ui";

/** The panel carries the on-device language model (~850 KB), so it loads on first use; the offline worker already holds it. */
const MunshiPanel = lazy(() => import("./MunshiPanel"));

const KEY = "hishab:assistant:v3";

/** মুনশি's portrait in a brass ring — the assistant has a face, not a sparkle. */
export function MunshiFace({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <span className={cx("brass relative inline-grid shrink-0 place-items-center rounded-full", className)} style={{ width: size, height: size }}>
      <span className="absolute inset-[2.5px] overflow-hidden rounded-full bg-[#efe4cc] shadow-[inset_0_2px_5px_rgba(60,36,8,.45)]">
        <img src={asset("art/munshi-face.webp")} alt="" width={size} height={size} decoding="async" draggable={false} className="h-full w-full scale-110 object-cover object-[50%_18%]" />
      </span>
    </span>
  );
}

/**
 * The way to মুনশি from every screen. On phones it is the last seat of the dock — the resting
 * place of the right thumb, inside the bar so it never covers a row. On wide screens it sits
 * in the corner of the sheet.
 */
export function MunshiSeal({ variant }: { variant: "dock" | "float" }) {
  const { openAssistant, assistantOpen } = useApp();
  if (variant === "dock") {
    return (
      <button
        type="button" onClick={() => openAssistant()} aria-label="মুনশিকে বলুন" aria-haspopup="dialog" aria-expanded={assistantOpen}
        className="group flex h-[58px] flex-col items-center justify-center gap-0.5 text-[11.5px] font-semibold text-goldink"
      >
        <MunshiFace size={34} className="seal-idle transition-transform duration-200 group-active:scale-90" />
        <span aria-hidden="true">মুনশি</span>
      </button>
    );
  }
  return (
    <button
      type="button" onClick={() => openAssistant()} aria-label="মুনশিকে বলুন" aria-haspopup="dialog" aria-expanded={assistantOpen} aria-keyshortcuts="a"
      className="no-print press group fixed bottom-7 right-[max(1.75rem,calc(50vw-550px+1.75rem))] z-40 hidden items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-4 shadow-[0_14px_30px_-12px_rgba(24,12,5,.6)] hover:bg-paper lg:flex"
    >
      <MunshiFace size={46} className="seal-idle" />
      <span className="text-left leading-tight">
        <span className="serif block text-[15.5px] font-semibold">মুনশিকে বলুন</span>
        <span className="block text-[11.5px] text-muted">লিখে বললেই খাতায় ওঠে · <kbd className="font-sans font-semibold">A</kbd></span>
      </span>
    </button>
  );
}

/** Holds the conversation while the panel is closed, and keeps the last 40 lines on this device. */
export function MunshiHost() {
  const { assistantOpen, closeAssistant } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Msg[];
      return Array.isArray(saved) ? saved.filter((m) => m && typeof m.text === "string") : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); } catch { /* storage full: the chat is disposable */ }
  }, [msgs]);

  if (!assistantOpen) return null;
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[55] grid place-items-end md:place-items-center" role="status" aria-live="polite">
          <div className="anim-fade absolute inset-0 bg-[var(--scrim)]" />
          <div className="anim-sheet paper relative flex w-full items-center gap-3 rounded-t-[24px] px-5 py-6 md:w-auto md:rounded-[22px]">
            <MunshiFace size={46} />
            <p className="serif text-[17px] font-semibold">মুনশি খাতা খুলছেন…</p>
          </div>
        </div>
      }
    >
      <MunshiPanel msgs={msgs} setMsgs={setMsgs} onClose={closeAssistant} />
    </Suspense>
  );
}
