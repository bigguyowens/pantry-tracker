import { NextResponse } from "next/server";
import { z } from "zod";
import { addGrocery, clearDoneGrocery, listGrocery } from "@/lib/db";

export const dynamic = "force-dynamic";

const NewEntry = z.object({
  name: z.string().trim().min(1).max(200),
  note: z.string().trim().max(200).nullish(),
});

export async function GET() {
  return NextResponse.json({ entries: listGrocery() });
}

export async function POST(req: Request) {
  const parsed = NewEntry.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  return NextResponse.json({ entry: addGrocery(parsed.data) }, { status: 201 });
}

/** Clear everything that is checked off. */
export async function DELETE() {
  return NextResponse.json({ cleared: clearDoneGrocery() });
}
