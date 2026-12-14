"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  Check,
  ChevronsUpDown,
  Link2,
  LogOut,
  MessageSquareText,
  Plus,
  Settings,
  Users,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/marketing/logo";
import type { Brand } from "@/lib/data/types";
import { cn } from "@/lib/utils";

const NAV = [
  { segment: "", label: "Pulse", icon: Activity },
  { segment: "prompts", label: "Prompts", icon: MessageSquareText },
  { segment: "competitors", label: "Competitors", icon: Users },
  { segment: "citations", label: "Citations", icon: Link2 },
  { segment: "fixes", label: "Fixes", icon: Wrench },
] as const;

function useActive() {
  const pathname = usePathname();
  const params = useParams<{ brandId?: string }>();
  const brandId = params.brandId;
  const base = brandId ? `/brands/${brandId}` : null;
  const segment =
    base && pathname.startsWith(base)
      ? (pathname.slice(base.length).replace(/^\//, "").split("/")[0] ?? "")
      : null;
  return { brandId, base, segment };
}

export interface SidebarPlan {
  name: string;
  promptsUsed: number;
  promptsLimit: number;
  canUpgrade: boolean;
}

interface SidebarProps {
  brands: Brand[];
  /** Demo brands, listed only while one of them is open. */
  demoBrands: Brand[];
  plan: SidebarPlan;
  /** Null in the demo workspace. */
  account: { email: string } | null;
}

export function Sidebar({ brands, demoBrands, plan, account }: SidebarProps) {
  const { brandId, base, segment } = useActive();
  const viewingDemo = demoBrands.some((b) => b.id === brandId);
  const list = viewingDemo ? demoBrands : brands;
  const brand = list.find((b) => b.id === brandId) ?? list[0];
  const switcher = (compact?: boolean) =>
    brand && (
      <BrandSwitcher
        brands={list}
        current={brand}
        segment={segment ?? ""}
        compact={compact}
        canAdd={Boolean(account) && !viewingDemo}
      />
    );

  return (
    <>
      {/* Desktop */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-bg md:flex">
        <div className="flex h-14 items-center px-4">
          <Link
            href="/"
            className="rounded-control"
            aria-label="GEO Radar home"
          >
            <Logo />
          </Link>
        </div>
        <div className="px-3">{switcher()}</div>
        {base && (
          <nav aria-label="Workspace" className="mt-4 grid gap-0.5 px-3">
            {NAV.map((item) => {
              const active = segment === item.segment;
              const href = base
                ? `${base}${item.segment ? `/${item.segment}` : ""}`
                : "#";
              return (
                <Link
                  key={item.label}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-9 items-center gap-2.5 rounded-control px-2.5 text-sm transition-colors duration-100",
                    active
                      ? "text-fg"
                      : "text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-control border border-line bg-surface-2"
                      transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                    />
                  )}
                  <item.icon className="relative size-4" aria-hidden="true" />
                  <span className="relative">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
        <div className="mt-auto grid gap-2 p-3">
          <PlanCard plan={plan} demo={!account || viewingDemo} />
          {account && <AccountRow email={account.email} />}
        </div>
      </aside>

      {/* Mobile */}
      <div className="sticky top-0 z-30 border-b border-line bg-bg/90 backdrop-blur-md md:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <Link
            href="/"
            aria-label="GEO Radar home"
            className="rounded-control"
          >
            <Logo />
          </Link>
          {switcher(true)}
        </div>
        {base && (
          <nav
            aria-label="Workspace"
            className="flex gap-1 relative overflow-x-auto px-3 pb-2 [scrollbar-width:none]"
          >
            {NAV.map((item) => {
              const active = segment === item.segment;
              return (
                <Link
                  key={item.label}
                  href={
                    base
                      ? `${base}${item.segment ? `/${item.segment}` : ""}`
                      : "#"
                  }
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "h-8 shrink-0 rounded-control px-3 text-[13px] leading-8",
                    active ? "bg-surface-2 text-fg" : "text-muted",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </>
  );
}

function PlanCard({ plan, demo }: { plan: SidebarPlan; demo: boolean }) {
  const pct = plan.promptsLimit
    ? Math.min(100, (plan.promptsUsed / plan.promptsLimit) * 100)
    : 0;
  return (
    <div className="rounded-card border border-line bg-surface-1 p-3.5">
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-medium">
          {demo ? "Demo workspace" : `${plan.name} plan`}
        </span>
        {demo && (
          <span className="rounded-full border border-line px-1.5 text-[10px] text-subtle">
            Sample data
          </span>
        )}
      </div>
      {demo ? (
        <p className="mt-2 text-xs text-subtle">
          Scans and fixes for two sample brands.
        </p>
      ) : (
        <>
          <p className="mt-2 text-xs text-subtle">
            <span className="font-mono text-muted tabular">
              {plan.promptsUsed}
            </span>{" "}
            of <span className="font-mono tabular">{plan.promptsLimit}</span>{" "}
            prompts tracked
          </p>
          <div
            className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-fg/50"
              style={{ width: `${pct}%` }}
            />
          </div>
        </>
      )}
      {(demo || plan.canUpgrade) && (
        <Link
          href={demo ? "/login" : "/settings/billing"}
          className="mt-3 inline-block text-xs text-accent hover:underline"
        >
          {demo ? "Track your own brand" : "Upgrade plan"}
        </Link>
      )}
    </div>
  );
}

function AccountRow({ email }: { email: string }) {
  return (
    <div className="flex items-center gap-1 rounded-card px-1">
      <Link
        href="/settings"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-control px-1.5 py-1.5 text-xs text-muted hover:bg-surface-2 hover:text-fg"
      >
        <Settings className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{email}</span>
      </Link>
      <form action="/auth/signout" method="post">
        <button
          type="submit"
          aria-label="Sign out"
          title="Sign out"
          className="grid size-7 place-items-center rounded-control text-subtle hover:bg-surface-2 hover:text-fg"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

function BrandSwitcher({
  brands,
  current,
  segment,
  compact,
  canAdd,
}: {
  brands: Brand[];
  current: Brand;
  segment: string;
  compact?: boolean;
  canAdd: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-control border border-line bg-surface-1 text-left transition-colors hover:border-line-strong",
          compact ? "h-9 max-w-[12rem] px-2" : "h-11 px-2.5",
        )}
      >
        <BrandMark name={current.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {current.name}
          </span>
          {!compact && (
            <span className="block truncate text-[11px] text-subtle">
              {current.domain}
            </span>
          )}
        </span>
        <ChevronsUpDown
          className="size-3.5 shrink-0 text-subtle"
          aria-hidden="true"
        />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={cn(
              "absolute z-50 mt-1.5 grid gap-0.5 rounded-card border border-line-strong bg-surface-2 p-1 shadow-[0_20px_40px_-12px_rgb(0_0_0/0.7)]",
              compact ? "right-0 w-56" : "inset-x-0",
            )}
          >
            <p className="px-2 pt-1.5 pb-1 text-[11px] text-subtle">Brands</p>
            {brands.map((b) => (
              <Link
                key={b.id}
                role="menuitem"
                href={`/brands/${b.id}${segment ? `/${segment}` : ""}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-sm outline-none hover:bg-surface-3 focus-visible:bg-surface-3"
              >
                <BrandMark name={b.name} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {b.id === current.id && (
                  <Check
                    className="size-3.5 text-accent"
                    aria-label="Current brand"
                  />
                )}
              </Link>
            ))}
            {canAdd && (
              <Link
                role="menuitem"
                href="/onboarding"
                onClick={() => setOpen(false)}
                className="mt-0.5 flex items-center gap-2.5 rounded-[6px] border-t border-line px-2 py-1.5 text-sm text-muted outline-none hover:bg-surface-3 hover:text-fg focus-visible:bg-surface-3"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add a brand
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BrandMark({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-6 shrink-0 place-items-center rounded-[6px] border border-line-strong bg-surface-3 text-[11px] font-semibold text-fg"
    >
      {name.charAt(0)}
    </span>
  );
}
