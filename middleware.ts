import { NextResponse, type NextRequest } from "next/server";
/** Passes the pathname to server components and rejects cross-site mutations on cookie-authenticated API routes. */
export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers); headers.set("x-pathname", req.nextUrl.pathname + req.nextUrl.search);
  if (req.nextUrl.pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const open = ["/api/webhooks/", "/api/jobs/"].some((p) => req.nextUrl.pathname.startsWith(p)); const origin = req.headers.get("origin");
    if (!open && origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "cross-site request rejected" }, { status: 403 });
  }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
