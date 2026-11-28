import { NextResponse } from "next/server";
import { listUsage, projectTotals } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const project = url.searchParams.get("project") ?? undefined;
  return NextResponse.json({
    usage: listUsage({ project }),
    projects: projectTotals(),
  });
}
