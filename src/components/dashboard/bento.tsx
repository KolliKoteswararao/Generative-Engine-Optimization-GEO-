"use client";

import { motion, type Variants } from "motion/react";
import { cn } from "@/lib/utils";

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.2, 0, 0, 1] } },
};

/** The workspace's one entrance: cards settle in once, 40ms apart. */
export function Bento({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <motion.div variants={container} initial="hidden" animate="show" className={cn("grid grid-cols-12 gap-3", className)}>
      {children}
    </motion.div>
  );
}

export function BentoItem({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <motion.div variants={item} className={cn("col-span-12 min-w-0", className)}>
      {children}
    </motion.div>
  );
}
