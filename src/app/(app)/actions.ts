"use server";

import { z } from "zod";
import { createClient, getUser } from "@/lib/supabase/server";

const FixStatusInput = z.object({
  fixId: z.uuid(),
  status: z.enum(["open", "fixed", "dismissed"]),
});

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Users may change only fixes.status (column grant + RLS); everything else is runner-owned. */
export async function updateFixStatus(fixId: string, status: string): Promise<ActionResult> {
  const parsed = FixStatusInput.safeParse({ fixId, status });
  if (!parsed.success) return { ok: false, error: "That fix couldn’t be updated." };
  if (!(await getUser())) return { ok: false, error: "Your session ended. Sign in again to save changes." };
  const db = await createClient();
  if (!db) return { ok: false, error: "Saving isn’t available on this server." };

  const { data, error } = await db.from("fixes").update({ status: parsed.data.status }).eq("id", parsed.data.fixId).select("id");
  if (error || !data?.length) return { ok: false, error: "The change didn’t save. Try again." };
  return { ok: true };
}
