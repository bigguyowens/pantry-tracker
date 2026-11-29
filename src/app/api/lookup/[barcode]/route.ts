import { NextResponse } from "next/server";
import { findProduct } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Look up a barcode. Products you have added before come first, then Open Food Facts.
 * Returns { found: false } on a miss.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ barcode: string }> }) {
  const { barcode } = await ctx.params;
  if (!/^\d{6,14}$/.test(barcode)) {
    return NextResponse.json({ error: "bad barcode" }, { status: 400 });
  }

  const saved = findProduct(barcode);
  if (saved) {
    return NextResponse.json({
      found: true,
      source: "saved",
      name: saved.name,
      brand: saved.brand,
      unit: saved.unit,
      location: saved.location,
      imageUrl: saved.image_url,
    });
  }

  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,quantity,image_front_small_url`,
      {
        headers: { "User-Agent": "pantry-tracker/0.1 (personal home use)" },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return NextResponse.json({ found: false });
    const data = (await res.json()) as {
      status?: number;
      product?: { product_name?: string; brands?: string; quantity?: string; image_front_small_url?: string };
    };
    if (data.status !== 1 || !data.product?.product_name) {
      return NextResponse.json({ found: false });
    }
    return NextResponse.json({
      found: true,
      source: "openfoodfacts",
      name: data.product.product_name,
      brand: data.product.brands?.split(",")[0]?.trim() ?? null,
      packageSize: data.product.quantity ?? null,
      imageUrl: data.product.image_front_small_url ?? null,
    });
  } catch {
    return NextResponse.json({ found: false, lookupFailed: true });
  }
}
