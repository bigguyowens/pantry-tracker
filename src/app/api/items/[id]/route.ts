import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteItem, getItem, updateItem } from "@/lib/db";

export const dynamic = "force-dynamic";

const PatchSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    brand: z.string().trim().max(200).nullable(),
    quantity: z.number().min(0),
    unit: z.string().trim().min(1).max(20),
    location: z.string().trim().min(1).max(40),
  })
  .partial();

type Ctx = { params: Promise<{ id: string }> };

async function parseId(ctx: Ctx): Promise<number | null> {
  const n = Number((await ctx.params).id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(_req: Request, ctx: Ctx) {
  const id = await parseId(ctx);
  const item = id ? getItem(id) : undefined;
  return item ? NextResponse.json({ item }) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const id = await parseId(ctx);
  if (!id) return NextResponse.json({ error: "bad id" }, { status: 400 });
  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const item = updateItem(id, parsed.data);
  return item ? NextResponse.json({ item }) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const id = await parseId(ctx);
  if (!id) return NextResponse.json({ error: "bad id" }, { status: 400 });
  return deleteItem(id)
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "not found" }, { status: 404 });
}
