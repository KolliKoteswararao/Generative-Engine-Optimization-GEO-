"use client";

import { AnimatePresence, motion } from "motion/react";
import { hashString } from "@/lib/geo/seed";
import { cn } from "@/lib/utils";

export interface Blip {
  id: string;
  isBrand: boolean;
  /** Average rank when named; null means never named. */
  avgPosition: number | null;
  label?: string;
  /** Hide the label behind a blur (free-tier competitor names). */
  masked?: boolean;
}

interface RadarScopeProps {
  phase: "idle" | "scanning" | "done" | "error";
  blips: Blip[];
  className?: string;
}

const SIZE = 400;
const C = SIZE / 2;
const RINGS = [
  { r: 52, label: "1st" },
  { r: 98, label: "2nd" },
  { r: 144, label: "3rd" },
  { r: 186, label: "5th+" },
];

/** Rank 1 sits near the centre; rank 6+ near the rim; never named sits outside. */
function radiusFor(avgPosition: number | null): number {
  if (avgPosition === null) return 214;
  const p = Math.min(Math.max(avgPosition, 1), 6);
  return 34 + ((p - 1) / 5) * 150;
}

/** Golden-angle spacing keeps competitors spread out and clear of the brand. */
function angleFor(id: string): number {
  if (id === "brand") return -128;
  const index = Number.parseInt(id.replace(/\D/g, ""), 10);
  const n = Number.isFinite(index) ? index : hashString(id) % 12;
  const jitter = (hashString(`angle:${id}`) % 14) - 7;
  return -128 + 64 + n * 137.508 + jitter;
}

function polar(r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: C + r * Math.cos(rad), y: C + r * Math.sin(rad) };
}

export function RadarScope({ phase, blips, className }: RadarScopeProps) {
  const scanning = phase === "scanning";
  const brand = blips.find((b) => b.isBrand);

  return (
    <figure className={cn("relative mx-auto aspect-square w-full max-w-[420px]", className)}>
      {/* One glow per view: this one. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-[12%] rounded-full bg-accent/10 blur-3xl transition-opacity duration-700"
        style={{ opacity: scanning ? 1 : 0.45 }}
      />

      <svg viewBox={`-30 -30 ${SIZE + 60} ${SIZE + 60}`} className="relative h-full w-full overflow-visible" role="img" aria-labelledby="radar-caption">
        <defs>
          <radialGradient id="scope-fill" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#16161a" />
            <stop offset="100%" stopColor="#0c0c0f" />
          </radialGradient>
        </defs>

        <circle cx={C} cy={C} r={RINGS[3]!.r + 6} fill="url(#scope-fill)" stroke="var(--color-line-strong)" />
        {RINGS.map((ring) => (
          <g key={ring.r}>
            <circle cx={C} cy={C} r={ring.r} fill="none" stroke="var(--color-line)" />
            <text x={C + 6} y={C - ring.r + 13} className="fill-subtle font-mono text-[10px]">
              {ring.label}
            </text>
          </g>
        ))}
        <line x1={C} y1={C - 192} x2={C} y2={C + 192} stroke="var(--color-line)" />
        <line x1={C - 192} y1={C} x2={C + 192} y2={C} stroke="var(--color-line)" />

        <AnimatePresence>
          {blips.map((b) => {
            const { x, y } = polar(radiusFor(b.avgPosition), angleFor(b.id));
            const absent = b.avgPosition === null;
            return (
              <motion.g
                key={b.id}
                initial={{ opacity: 0, scale: 0.4, x, y }}
                animate={{ opacity: 1, scale: 1, x, y }}
                exit={{ opacity: 0 }}
                transition={{ type: "spring", stiffness: 140, damping: 18 }}
              >
                {b.isBrand ? (
                  <>
                    {!absent && (
                      <circle r={6} fill="var(--color-accent)" className="animate-ping-slow" style={{ transformBox: "fill-box", transformOrigin: "center" }} />
                    )}
                    <circle
                      r={6}
                      fill={absent ? "transparent" : "var(--color-accent)"}
                      stroke="var(--color-accent)"
                      strokeWidth={1.5}
                      strokeDasharray={absent ? "2 2" : undefined}
                    />
                  </>
                ) : (
                  <circle r={4.5} fill="var(--color-muted)" />
                )}
                {b.label && (
                  <text
                    x={10}
                    y={4}
                    aria-hidden={b.masked ? true : undefined}
                    className={cn(
                      "text-[12px] select-none",
                      b.isBrand ? "fill-fg font-medium" : "fill-muted",
                      b.masked && "blur-[3.5px]",
                    )}
                  >
                    {b.label}
                  </text>
                )}
              </motion.g>
            );
          })}
        </AnimatePresence>

        {phase === "idle" && (
          <text x={C} y={C + 4} textAnchor="middle" className="fill-subtle text-[12px]">
            Waiting for a brand
          </text>
        )}
      </svg>

      {/* Sweep: conic wedge trailing a bright leading edge, rotating clockwise.
          Inset matches the scope circle (r=192 inside a 460-unit viewBox). */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-[8.26%] rounded-full transition-opacity duration-700",
          scanning ? "animate-sweep-fast" : "animate-sweep",
          phase === "done" ? "opacity-30" : "opacity-100",
        )}
        style={{
          background:
            "conic-gradient(from 0deg, transparent 0deg 300deg, rgb(242 181 68 / 0.04) 315deg, rgb(242 181 68 / 0.26) 359deg, transparent 360deg)",
        }}
      >
        <span className="absolute left-1/2 top-0 h-1/2 w-px -translate-x-1/2 bg-gradient-to-t from-accent/10 to-accent/80" />
      </div>

      <figcaption id="radar-caption" className="sr-only">
        Radar of brands recommended by AI engines. The closer to the centre, the higher the brand was ranked.
        {brand
          ? brand.avgPosition === null
            ? " Your brand was not recommended."
            : ` Your brand's average rank is ${brand.avgPosition.toFixed(1)}.`
          : ""}
      </figcaption>
    </figure>
  );
}
