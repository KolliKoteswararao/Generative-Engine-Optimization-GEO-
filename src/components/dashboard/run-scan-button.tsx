"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Starts a manual scan. The server checks the plan's weekly manual-scan quota. */
export function RunScanButton({ brandId, label = "Run scan", size = "md" }: { brandId: string; label?: string; size?: "sm" | "md" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setMessage(null);
    const res = await fetch("/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandId }),
    }).catch(() => null);
    if (!res) return setMessage("We couldn’t reach the server. Check your connection and try again.");
    const body: unknown = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof body === "object" && body && "error" in body && typeof body.error === "string" ? body.error : "The scan didn’t start. Try again.";
      return setMessage(msg);
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button size={size} variant="secondary" onClick={() => startTransition(run)} disabled={pending}>
        <RefreshCw className={pending ? "animate-spin" : undefined} aria-hidden="true" />
        {pending ? "Starting scan…" : label}
      </Button>
      {message && (
        <p role="alert" className="max-w-[40ch] text-[13px] text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
