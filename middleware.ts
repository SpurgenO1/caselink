import { NextResponse, type NextRequest } from "next/server";
import { authMode, readSessionToken, SESSION_COOKIE } from "@/lib/session";
import { updateSupabaseSession } from "@/lib/supabase/middleware";

// Paths anyone may open. The job route checks its own secret header.
const PUBLIC = ["/login", "/status", "/api/v1/auth", "/api/v1/status", "/api/v1/jobs"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  let response = NextResponse.next({ request });
  let signedIn: boolean;
  if (authMode() === "supabase") {
    ({ response, signedIn } = await updateSupabaseSession(request));
  } else {
    signedIn = Boolean(await readSessionToken(request.cookies.get(SESSION_COOKIE)?.value));
  }

  if (isPublic || signedIn) return response;

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Please sign in again." } }, { status: 401 });
  }
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + request.nextUrl.search)}`;
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico|webp)$).*)"],
};
