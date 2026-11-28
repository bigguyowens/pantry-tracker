import { NextResponse, type NextRequest } from "next/server";
import { accessConfigFromEnv, verifyAccessToken } from "@/lib/access";

export const USER_HEADER = "x-pantry-user";

/**
 * Every request is checked here, whatever the edge is doing.
 *
 * - Access configured: the Cloudflare Access token must verify. The user's
 *   email is passed on in a header the client can never set (it is deleted first).
 * - Not configured, development or ALLOW_UNAUTHENTICATED=true: open, as DEV_USER.
 * - Not configured, production: refuse. A missing setting can never leave the app open.
 */
export async function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.delete(USER_HEADER);

  if (req.nextUrl.pathname === "/api/health") {
    return NextResponse.next({ request: { headers } });
  }

  const cfg = accessConfigFromEnv();
  if (cfg) {
    const token = req.headers.get("cf-access-jwt-assertion");
    const email = token ? await verifyAccessToken(token, cfg) : null;
    if (!email) return new NextResponse("Unauthorized", { status: 401 });
    headers.set(USER_HEADER, email);
    return NextResponse.next({ request: { headers } });
  }

  if (process.env.NODE_ENV !== "production" || process.env.ALLOW_UNAUTHENTICATED === "true") {
    headers.set(USER_HEADER, process.env.DEV_USER ?? "local");
    return NextResponse.next({ request: { headers } });
  }

  return new NextResponse(
    "Access is not configured. Set CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD.",
    { status: 503 },
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|manifest.webmanifest).*)"],
};
