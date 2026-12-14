"use client";

import { MotionConfig } from "motion/react";

/** Every motion component honours the user's reduced-motion setting. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }}>
      {children}
    </MotionConfig>
  );
}
