"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders the page from the server every few seconds while a scan runs, so new results appear without a reload. */
export function RefreshWhileRunning({ intervalMs = 5000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = window.setInterval(() => router.refresh(), intervalMs);
    return () => window.clearInterval(t);
  }, [router, intervalMs]);
  return null;
}
