import { NextResponse } from "next/server";
import { z } from "zod";
import { useItem } from "@/lib/db";
import { currentUser } from "@/lib/user";

export const dynamic = "force-dynamic";

const UseSchema = z.object({
  amount: z.number().positive(),
  project: z.string().trim().max(100).nullish(),
  note: z.string().trim().max(300).nullish(),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "bad id" }, { status: 400 });
  }
  const parsed = UseSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const result = useItem(id, { ...parsed.data, user: currentUser(req) });
  return result
    ? NextResponse.json(result)
    : NextResponse.json({ error: "not found" }, { status: 404 });
}
