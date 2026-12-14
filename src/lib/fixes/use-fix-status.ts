"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { updateFixStatus } from "@/app/(app)/actions";
import type { FixStatus } from "@/lib/data/types";

/**
 * Fix status per brand, shared by every component on the page.
 * - Demo brands: kept in localStorage.
 * - Saved brands (`saved` passed): seeded from fixes.status, changed
 *   optimistically and written through a server action; rolled back on failure.
 */
export type SavedStatuses = Record<string, Exclude<FixStatus, "open">>;

const EVENT = "geo:fix-status";
const EMPTY: SavedStatuses = {};
const localCache = new Map<string, { raw: string | null; value: SavedStatuses }>();
const remote = new Map<string, SavedStatuses>();

const keyFor = (brandId: string) => `geo:fixes:${brandId}`;

function readLocal(brandId: string): SavedStatuses {
  const key = keyFor(brandId);
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(key);
  const hit = localCache.get(key);
  if (hit && hit.raw === raw) return hit.value;
  let value: SavedStatuses = EMPTY;
  try {
    value = raw ? (JSON.parse(raw) as SavedStatuses) : EMPTY;
  } catch {
    value = EMPTY;
  }
  localCache.set(key, { raw, value });
  return value;
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

const notify = () => window.dispatchEvent(new Event(EVENT));

function withStatus(map: SavedStatuses, fixId: string, status: FixStatus): SavedStatuses {
  const next = { ...map };
  if (status === "open") delete next[fixId];
  else next[fixId] = status;
  return next;
}

export function useFixStatuses(brandId: string, saved?: SavedStatuses | null) {
  const isRemote = saved != null;
  if (isRemote && !remote.has(brandId)) remote.set(brandId, saved);
  const [error, setError] = useState<string | null>(null);

  const statuses = useSyncExternalStore(
    subscribe,
    () => (isRemote ? (remote.get(brandId) ?? EMPTY) : readLocal(brandId)),
    () => (isRemote ? saved : EMPTY),
  );

  const setStatus = useCallback(
    (fixId: string, status: FixStatus) => {
      setError(null);
      if (!isRemote) {
        window.localStorage.setItem(keyFor(brandId), JSON.stringify(withStatus(readLocal(brandId), fixId, status)));
        notify();
        return;
      }
      const before = (remote.get(brandId) ?? EMPTY)[fixId] ?? "open";
      remote.set(brandId, withStatus(remote.get(brandId) ?? EMPTY, fixId, status));
      notify();
      void updateFixStatus(fixId, status).then((res) => {
        if (res.ok) return;
        remote.set(brandId, withStatus(remote.get(brandId) ?? EMPTY, fixId, before));
        notify();
        setError(res.error);
      });
    },
    [brandId, isRemote],
  );

  const statusOf = useCallback((fixId: string): FixStatus => statuses[fixId] ?? "open", [statuses]);

  return { statuses, statusOf, setStatus, error };
}
