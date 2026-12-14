"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

interface ScoreRingProps {
  score: number;
  /** Optional projected score, drawn as a dashed arc beyond the current one. */
  projected?: number;
  size?: number;
  stroke?: number;
  label?: string;
  className?: string;
}

export function ScoreRing({ score, projected, size = 168, stroke = 10, label = "Visibility score", className }: ScoreRingProps) {
  const reduce = useReducedMotion();
  const value = useMotionValue(0);
  const rounded = useTransform(value, (v) => Math.round(v).toString());
  const r = (size - stroke) / 2;
  const c = size / 2;

  useEffect(() => {
    if (reduce) {
      value.set(score);
      return;
    }
    const controls = animate(value, score, { type: "spring", stiffness: 60, damping: 18 });
    return () => controls.stop();
  }, [score, reduce, value]);

  const showProjected = projected !== undefined && projected > score;

  return (
    <div className={cn("relative inline-grid place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-line)" strokeWidth={stroke} />
        {showProjected && (
          <motion.circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke="var(--color-accent)"
            strokeOpacity={0.35}
            strokeWidth={stroke}
            strokeDasharray="2 5"
            initial={false}
            animate={{ pathLength: Math.min(projected, 100) / 100 }}
            transition={{ type: "spring", stiffness: 80, damping: 20 }}
          />
        )}
        <motion.circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.max(score, 0.5) / 100 }}
          transition={{ type: "spring", stiffness: 60, damping: 18 }}
          style={{ filter: "drop-shadow(0 0 10px rgb(242 181 68 / 0.35))" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <motion.span
            className="block font-mono text-[44px] leading-none font-medium tracking-[-0.04em] text-fg tabular"
            style={{ fontSize: size * 0.27 }}
          >
            {rounded}
          </motion.span>
          {label && <span className="mt-1.5 block text-xs text-subtle">{label}</span>}
        </div>
      </div>
      <span className="sr-only">
        {label || "Visibility score"}: {score} out of 100{showProjected ? `, projected ${projected}` : ""}
      </span>
    </div>
  );
}
