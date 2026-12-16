"use client";

import { useEffect } from "react";
import { initInstall } from "@/lib/install";
import { useApp } from "@/lib/store";

/**
 * Registers the service worker and, when a new build takes over, offers a one-tap reload.
 * The build id goes in the URL so every deploy produces a byte-different worker script
 * and the browser reliably runs the update flow.
 */
export function SwRegister() {
  const { toast } = useApp();

  useEffect(() => {
    initInstall();
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    const hadController = Boolean(sw.controller);
    let announced = false;

    const onControllerChange = () => {
      // The first controller after install is not an "update"; only announce replacements.
      if (!hadController || announced) return;
      announced = true;
      toast("হিসাবের নতুন সংস্করণ প্রস্তুত", {
        action: { label: "রিলোড", run: () => window.location.reload() },
      });
    };
    sw.addEventListener("controllerchange", onControllerChange);

    // Hand the already-loaded JS/CSS to the worker so the very first visit also works offline.
    const warm = (reg: ServiceWorkerRegistration) => {
      const urls = performance
        .getEntriesByType("resource")
        .map((e) => new URL(e.name))
        .filter((u) => u.origin === location.origin && u.pathname.startsWith("/_next/static/"))
        .map((u) => u.pathname + u.search);
      (reg.active ?? sw.controller)?.postMessage({ type: "WARM", urls: [...new Set(urls)], page: location.pathname });
    };

    const build = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
    sw.register(`/sw.js?v=${encodeURIComponent(build)}`, { updateViaCache: "none" })
      .then((reg) => {
        sw.ready.then(warm).catch(() => {});
        // check for a newer build whenever the app comes back to the foreground
        const check = () => document.visibilityState === "visible" && reg.update().catch(() => {});
        document.addEventListener("visibilitychange", check);
      })
      .catch(() => {
        /* offline support is a bonus; the app works without it */
      });
    return () => sw.removeEventListener("controllerchange", onControllerChange);
  }, [toast]);

  return null;
}
