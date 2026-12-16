"use client";

import { useSyncExternalStore } from "react";

/** "Add to Home screen" support: captures Chrome's install prompt, detects iOS and standalone mode. */
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: InstallEvent | null = null;
let installed = false;
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function initInstall() {
  if (started || typeof window === "undefined") return;
  started = true;
  installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    emit();
  });
}

export type InstallState = "installed" | "promptable" | "ios" | "unavailable";
let cached: InstallState = "unavailable";

function snapshot(): InstallState {
  let next: InstallState = "unavailable";
  if (installed) next = "installed";
  else if (deferred) next = "promptable";
  else if (typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent)) next = "ios";
  if (next !== cached) cached = next;
  return cached;
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    snapshot,
    () => "unavailable",
  );
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const choice = await deferred.userChoice;
  deferred = null;
  emit();
  return choice.outcome === "accepted";
}
