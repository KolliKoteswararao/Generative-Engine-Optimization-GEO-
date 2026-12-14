import "server-only";
import { safeGet } from "./safe-fetch";
import type { EntityRef } from "./types";

/**
 * Does a cited page mention the brand? Fetches the page (SSRF-guarded, capped)
 * and looks for the brand's name, aliases or domain in the visible text.
 * Unknown (fetch failed, blocked, not HTML) counts as "doesn't mention".
 */
export function textMentions(html: string, brand: EntityRef): boolean {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .toLowerCase();
  const needles = [brand.name, ...brand.aliases, brand.domain].map((n) => n.trim().toLowerCase()).filter((n) => n.length >= 3);
  return needles.some((n) => {
    const i = text.indexOf(n);
    if (i < 0) return false;
    // Whole-word-ish: "Lumora" shouldn't match "Lumorasoft".
    const after = text.charAt(i + n.length);
    return !/[a-z0-9]/.test(after);
  });
}

export function createPageChecker(brand: EntityRef, concurrency = 6) {
  const cache = new Map<string, Promise<boolean>>();
  let active = 0;
  const queue: (() => void)[] = [];
  const slot = () =>
    new Promise<void>((resolve) => {
      if (active < concurrency) {
        active++;
        resolve();
      } else queue.push(() => (active++, resolve()));
    });
  const release = () => {
    active--;
    queue.shift()?.();
  };

  return function check(url: string): Promise<boolean> {
    let hit = cache.get(url);
    if (!hit) {
      hit = (async () => {
        await slot();
        try {
          const res = await safeGet(url, { timeoutMs: 6000, bodyLimit: 400_000 });
          return res.status < 400 && textMentions(res.body, brand);
        } catch {
          return false;
        } finally {
          release();
        }
      })();
      cache.set(url, hit);
    }
    return hit;
  };
}
