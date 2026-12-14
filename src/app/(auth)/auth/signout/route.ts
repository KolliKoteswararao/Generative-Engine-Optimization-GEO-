import { NextResponse, type NextRequest } from "next/server";
import { crossSiteError, isSameOrigin } from "@/lib/security/request";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return crossSiteError();
  const supabase = await createClient();
  await supabase?.auth.signOut();
  return NextResponse.redirect(new URL("/", request.nextUrl.origin), { status: 303 });
}
