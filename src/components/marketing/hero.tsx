"use client";

import { motion } from "motion/react";
import { ACTIVE_ENGINES, ENGINE_LABEL } from "@/lib/geo/types";
import { LiveScanner } from "./live-scanner";

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, delay, ease: [0.2, 0, 0, 1] as const },
});

/** The page's one orchestrated entrance: headline, then copy, then the scanner. */
export function Hero() {
  return (
    <section className="mx-auto max-w-[1200px] px-5 pt-16 pb-24 sm:px-8 sm:pt-24">
      <div className="max-w-[46rem]">
        <motion.h1
          {...rise(0)}
          className="text-[40px] leading-[1.04] font-medium tracking-[-0.045em] text-balance sm:text-[56px] lg:text-[64px]"
        >
          When buyers ask AI what to choose, does it say your name?
        </motion.h1>
        <motion.p {...rise(0.12)} className="mt-6 max-w-[36rem] text-[17px] leading-relaxed text-muted">
          GEO Radar asks {ACTIVE_ENGINES.map((e) => ENGINE_LABEL[e]).join(" and ")} the questions your customers
          ask. It tracks who gets recommended, which sources the engines trust, and what to change so they name you next.
        </motion.p>
      </div>

      <motion.div {...rise(0.26)} className="mt-12">
        <LiveScanner />
      </motion.div>
    </section>
  );
}
