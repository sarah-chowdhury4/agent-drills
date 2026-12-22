"use client";

import { useEffect } from "react";
import { backend } from "@/lib/backend";

/**
 * Wakes the backend when someone opens the site, so it has answered once before they sign in or
 * answer a drill (a sleeping backend can take seconds to answer its first request). One small public
 * read per browser tab session; failures are ignored.
 */
export function WarmUp() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem("agentdrills-warm")) return;
      sessionStorage.setItem("agentdrills-warm", "1");
    } catch {
      // Storage blocked: warm up anyway.
    }
    backend()
      .from("tools")
      .select("id")
      .limit(1)
      .then(
        () => undefined,
        () => undefined,
      );
  }, []);
  return null;
}
