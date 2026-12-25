import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { appUrl } from "@/lib/origin";
import { safeNext } from "@/lib/rules/nav";

const TYPES = ["signup", "recovery", "email", "email_change", "invite", "magiclink"] as const;
/** Landing point for links in emails (verify address, reset password). Accepts token_hash links and code links. */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams, sb = await createClient(), base = await appUrl();
  const type = TYPES.find((t) => t === p.get("type")), hash = p.get("token_hash"), code = p.get("code");
  const r = hash && type ? await sb.auth.verifyOtp({ type, token_hash: hash }) : code ? await sb.auth.exchangeCodeForSession(code) : null;
  if (!r || r.error) return NextResponse.redirect(`${base}/login?error=${encodeURIComponent("That link has expired or was already used. Request a new one.")}`);
  return NextResponse.redirect(base + (type === "recovery" ? "/reset" : safeNext(p.get("next") ?? "", "/workspaces")));
}
