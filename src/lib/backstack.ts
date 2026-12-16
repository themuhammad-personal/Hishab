"use client";

import { useEffect, useRef } from "react";

/**
 * Makes the hardware/gesture Back button close the top-most overlay (sheet, drawer, dialog)
 * instead of leaving the page — the behaviour people expect from a native app.
 *
 * Every open overlay pushes one history entry. Back pops it and closes only the top overlay.
 * When an overlay closes by itself (button, swipe, save) its history entry is removed again,
 * but only if it is still the current entry, so a navigation that happened in between
 * (router.push after saving) is never undone.
 */
interface Entry {
  id: number;
  close: () => void;
}

const stack: Entry[] = [];
let seq = 0;
let installed = false;
let ignore = 0;

function onPop() {
  if (ignore > 0) {
    ignore--;
    return;
  }
  const top = stack.pop();
  top?.close();
}

export function useBackClose(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    if (!installed) {
      window.addEventListener("popstate", onPop);
      installed = true;
    }
    const entry: Entry = { id: ++seq, close: () => closeRef.current() };
    stack.push(entry);
    window.history.pushState({ overlay: entry.id }, "");
    return () => {
      const i = stack.indexOf(entry);
      if (i === -1) return; // already popped by the Back button
      stack.splice(i, 1);
      const state = window.history.state as { overlay?: number } | null;
      if (state?.overlay === entry.id) {
        ignore++;
        window.history.back();
      }
    };
  }, [open]);
}
