import { LOCATIONS, UNITS } from "./constants";
import { normalizeParsed, type ParsedItem } from "./ingest";

export class VisionNotConfigured extends Error {
  constructor() {
    super("ANTHROPIC_API_KEY is not set");
  }
}

export type IngestKind = "receipt" | "photo" | "label";

const PROMPTS: Record<IngestKind, string> = {
  receipt:
    "This is a grocery receipt. List each food or household product that was bought. " +
    "Expand store abbreviations into plain product names (for example, 'ORG BNLS CHKN THGH' becomes 'Chicken thighs'). " +
    "Quantity is the number of packages unless the receipt shows a weight, then use lb or oz. " +
    "Skip tax, totals, discounts, coupons, bags, and fees. " +
    "If the image is not a receipt or cannot be read, return no items and say why in the note.",
  photo:
    "This is a photo of groceries or pantry shelves. List each distinct product you can clearly identify, with a count. " +
    "Include the brand only when you can read it on the package. Do not guess at items you cannot see clearly. " +
    "If you cannot identify anything, return no items and say why in the note.",
  label:
    "This is a photo of the front of one grocery product package. Return exactly one item: " +
    "the product name as a shopper would write it, without marketing words (for example 'Creamy peanut butter'), " +
    "and the brand if you can read it. Use quantity 1 and unit count. " +
    "If you cannot read a product name, return no items and say why in the note.",
};

const TOOL = {
  name: "record_items",
  description: "Record the grocery items found in the image.",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Plain product name" },
            brand: { type: "string", description: "Brand, only if visible" },
            quantity: { type: "number", description: "Packages or weight" },
            unit: { type: "string", enum: [...UNITS] },
            location: { type: "string", enum: [...LOCATIONS], description: "Where it is usually stored" },
          },
          required: ["name", "quantity", "unit", "location"],
        },
      },
      note: { type: "string", description: "Anything the user should know, such as unreadable parts" },
    },
    required: ["items"],
  },
};

/** Read grocery items out of an image with Claude. Needs ANTHROPIC_API_KEY. */
export async function parseGroceryImage(args: {
  imageBase64: string;
  mediaType: string;
  kind: IngestKind;
  fetchImpl?: typeof fetch;
}): Promise<{ items: ParsedItem[]; note: string | null }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new VisionNotConfigured();

  const doFetch = args.fetchImpl ?? fetch;
  const res = await doFetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
      max_tokens: 2000,
      tools: [TOOL],
      // Forced tool choice is rejected by current models, so ask for the tool in the prompt.
      tool_choice: { type: "auto" },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: args.mediaType, data: args.imageBase64 },
            },
            { type: "text", text: `${PROMPTS[args.kind]} Always answer by calling the ${TOOL.name} tool.` },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });

  if (!res.ok) {
    // Status only in the thrown error. The response body is never passed on.
    throw new Error(`Vision request failed with status ${res.status}`);
  }

  const data = (await res.json()) as {
    content?: { type: string; name?: string; input?: { items?: unknown; note?: unknown } }[];
  };
  const block = data.content?.find((b) => b.type === "tool_use" && b.name === TOOL.name);
  if (!block) return { items: [], note: "The reader did not return a list. Try again with a clearer photo." };
  const items = normalizeParsed(block.input?.items);
  const note = typeof block.input?.note === "string" && block.input.note.trim() ? block.input.note.trim() : null;
  return { items, note };
}
