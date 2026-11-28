import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Open on purpose so Docker and uptime checks work. Reveals nothing. */
export function GET() {
  return NextResponse.json({ ok: true });
}
