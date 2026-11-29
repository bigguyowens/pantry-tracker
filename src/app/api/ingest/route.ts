import { NextResponse } from "next/server";
import { parseGroceryImage, VisionNotConfigured, type IngestKind } from "@/lib/vision";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4_500_000;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Read a receipt or a photo of groceries. Returns a list to review; saves nothing. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  const kind = form?.get("kind");

  if (!(file instanceof File) || (kind !== "receipt" && kind !== "photo" && kind !== "label")) {
    return NextResponse.json({ error: "Send an image and a kind (receipt, photo, or label)." }, { status: 400 });
  }
  if (!TYPES.has(file.type)) {
    return NextResponse.json({ error: "Use a JPEG, PNG, WebP, or GIF image." }, { status: 415 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "That image is too large." }, { status: 413 });
  }

  try {
    const imageBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    const result = await parseGroceryImage({
      imageBase64,
      mediaType: file.type,
      kind: kind as IngestKind,
    });
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof VisionNotConfigured) {
      return NextResponse.json(
        { error: "Reading photos isn't set up yet. The server needs an ANTHROPIC_API_KEY." },
        { status: 503 },
      );
    }
    // Log the message only. It never contains the key or the image.
    console.error("ingest failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "Could not read that image. Try again." }, { status: 502 });
  }
}
