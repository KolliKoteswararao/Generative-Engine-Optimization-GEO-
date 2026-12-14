"use client";

import { buttonVariants } from "@/components/ui/button";
import type { VariantProps } from "class-variance-authority";

type Props = VariantProps<typeof buttonVariants> & { children: React.ReactNode; className?: string };

/** Scrolls to the scanner and puts the cursor in the first field. */
export function ScanLink({ children, className, variant, size }: Props) {
  return (
    <a
      href="#scan"
      className={buttonVariants({ variant, size, className })}
      onClick={(e) => {
        const input = document.getElementById("scan-brand");
        const panel = document.getElementById("scan");
        if (!panel) return;
        e.preventDefault();
        panel.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
        window.setTimeout(() => input?.focus({ preventScroll: true }), 350);
      }}
    >
      {children}
    </a>
  );
}
