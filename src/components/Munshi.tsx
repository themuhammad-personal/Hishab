import { Suspense, lazy, useEffect, useState } from "react";
import { tb } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Icon } from "./Icon";
import type { Msg } from "./MunshiPanel";
import { cx, haptic } from "./ui";

/** The panel carries the on-device language model (~850 KB), so it loads on first use; the offline worker already holds it. */
const MunshiPanel = lazy(() => import("./MunshiPanel"));

const KEY = "hishab:assistant:v3";

/**
 * মুনশি's mark. No portrait and no face — the bookkeeper is known by his round spectacles,
 * struck on a brass seal.
 */
export function MunshiFace({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <span className={cx("coin relative inline-grid shrink-0 place-items-center rounded-full", className)} style={{ width: size, height: size }} aria-hidden="true">
      <span className="absolute inset-[3px] grid place-items-center rounded-full bg-[#0c3f4c] text-[#f6dc8b] shadow-[inset_0_2px_5px_rgba(0,0,0,.5)]">
        <Icon name="glasses" size={Math.round(size * 0.52)} strokeWidth={2} />
      </span>
    </span>
  );
}

/**
 * The way to মুনশি from every screen. On phones his seal is the last thing in the bottom row —
 * under the right thumb, and inside the row the page already keeps clear, so it never covers
 * what is being read. On wide screens it rests in the corner.
 */
export function MunshiSeal({ variant }: { variant: "dock" | "float" }) {
  const { openAssistant, assistantOpen } = useApp();
  const label = tb("মুনশিকে বলুন", "Ask Munshi");
  if (variant === "dock") {
    return (
      <button
        type="button" onClick={() => { haptic(); openAssistant(); }} aria-label={label} aria-haspopup="dialog" aria-expanded={assistantOpen}
        className="pointer-events-auto grid h-[62px] w-[62px] shrink-0 place-items-center rounded-full transition-transform duration-200 active:scale-90"
      >
        <MunshiFace size={58} className="seal-idle shadow-[0_14px_22px_-12px_rgba(4,22,30,.8)]" />
      </button>
    );
  }
  return (
    <button
      type="button" onClick={() => openAssistant()} aria-label={label} aria-haspopup="dialog" aria-expanded={assistantOpen} aria-keyshortcuts="a"
      className="no-print press group fixed bottom-7 right-[max(1.75rem,calc(50vw-560px+1.75rem))] z-40 hidden items-center gap-2.5 rounded-full border border-line bg-solid py-1.5 pl-1.5 pr-4 shadow-[0_14px_30px_-12px_rgba(8,22,28,.6)] lg:flex"
    >
      <MunshiFace size={46} className="seal-idle" />
      <span className="text-left leading-tight">
        <span className="block text-[15.5px] font-semibold">{label}</span>
        <span className="block text-[11.5px] text-muted">{tb("লিখে বললেই হিসাবে ওঠে", "Tell him; he writes it down")} · <kbd className="font-sans font-semibold">A</kbd></span>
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
          <div className="anim-sheet paper relative flex w-full items-center gap-3 rounded-t-[26px] px-5 py-6 md:w-auto md:rounded-[22px]">
            <MunshiFace size={46} />
            <p className="text-[17px] font-semibold">{tb("মুনশি আসছেন…", "Munshi is coming…")}</p>
          </div>
        </div>
      }
    >
      <MunshiPanel msgs={msgs} setMsgs={setMsgs} onClose={closeAssistant} />
    </Suspense>
  );
}
