import { NextResponse } from "next/server";
import { z } from "zod";
import { addItem, listItems } from "@/lib/db";

export const dynamic = "force-dynamic";

const NewItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  brand: z.string().trim().max(200).nullish(),
  barcode: z.string().trim().max(64).nullish(),
  quantity: z.number().min(0).default(1),
  unit: z.string().trim().min(1).max(20).default("count"),
  location: z.string().trim().min(1).max(40).default("pantry"),
  // Product photos come from Open Food Facts only.
  image_url: z
    .string()
    .url()
    .max(500)
    .refine((u) => /^https:\/\/([a-z0-9-]+\.)*openfoodfacts\.org\//i.test(u))
    .nullish(),
});

export async function GET() {
  return NextResponse.json({ items: listItems() });
}

export async function POST(req: Request) {
  const parsed = NewItemSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  return NextResponse.json({ item: addItem(parsed.data) }, { status: 201 });
}
