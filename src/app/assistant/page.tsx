"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/lib/store";

/** The assistant lives in a panel reachable from every screen; this route only keeps old links/shortcuts working. */
export default function AssistantRoute() {
  const { ready, openAssistant } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    router.replace("/");
    openAssistant();
  }, [ready, router, openAssistant]);
  return null;
}
