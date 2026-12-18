import { tr } from "./i18n";
import { useEffect } from "react";
import { initInstall } from "./install";

/**
 * Registers the offline worker (production builds only) and, when a new build takes over,
 * offers a one-tap reload. The worker holds every file of the app, so after the first visit
 * nothing needs the network again.
 */
export function useOffline(toast: (message: string, opts?: { action?: { label: string; run: () => void } }) => void) {
  useEffect(() => {
    initInstall();
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    const hadController = Boolean(sw.controller);
    let announced = false;
    const onControllerChange = () => {
      // The first controller after install is not an "update"; only announce replacements.
      if (!hadController || announced) return;
      announced = true;
      toast(tr("হিসাবের নতুন সংস্করণ প্রস্তুত"), { action: { label: tr("রিলোড"), run: () => window.location.reload() } });
    };
    sw.addEventListener("controllerchange", onControllerChange);
    let check: (() => void) | null = null;
    sw.register(new URL("sw.js", document.baseURI), { updateViaCache: "none" })
      .then((reg) => {
        // look for a newer build whenever the app returns to the foreground (no-op when offline)
        check = () => { if (document.visibilityState === "visible" && navigator.onLine) reg.update().catch(() => {}); };
        document.addEventListener("visibilitychange", check);
      })
      .catch(() => { /* offline support is a bonus; the app itself never needs the worker */ });
    return () => {
      sw.removeEventListener("controllerchange", onControllerChange);
      if (check) document.removeEventListener("visibilitychange", check);
    };
  }, [toast]);
}

/** True when every file of the app is stored on this device (the worker controls the page). */
export function offlineReady(): boolean {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator && Boolean(navigator.serviceWorker.controller);
}
