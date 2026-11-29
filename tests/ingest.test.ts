import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeParsed } from "../src/lib/ingest";
import { parseGroceryImage, VisionNotConfigured } from "../src/lib/vision";

describe("normalizeParsed", () => {
  it("keeps good rows and cleans them up", () => {
    expect(
      normalizeParsed([
        { name: "  Chicken thighs ", quantity: 2.456, unit: "LB", location: "Freezer", brand: " Perdue " },
      ]),
    ).toEqual([{ name: "Chicken thighs", brand: "Perdue", quantity: 2.46, unit: "lb", location: "freezer" }]);
  });

  it("falls back to safe defaults", () => {
    expect(normalizeParsed([{ name: "Mystery", quantity: -3, unit: "bushel", location: "moon" }])).toEqual([
      { name: "Mystery", brand: null, quantity: 1, unit: "count", location: "pantry" },
    ]);
  });

  it("drops rows without a name and ignores junk", () => {
    expect(normalizeParsed([{ quantity: 1 }, null, "x", 5, { name: "   " }])).toEqual([]);
  });

  it("returns nothing for a non-array", () => {
    expect(normalizeParsed({ name: "Rice" })).toEqual([]);
    expect(normalizeParsed(undefined)).toEqual([]);
  });

  it("caps the list at 100 rows", () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ name: `Item ${i}`, quantity: 1, unit: "count" }));
    expect(normalizeParsed(many)).toHaveLength(100);
  });

  it("caps very long names", () => {
    const [row] = normalizeParsed([{ name: "x".repeat(500), quantity: 1 }]);
    expect(row.name).toHaveLength(200);
  });
});

describe("parseGroceryImage", () => {
  afterEach(() => vi.unstubAllEnvs());

  const ok = (input: unknown) =>
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ content: [{ type: "tool_use", name: "record_items", input }] }),
    }) as unknown as typeof fetch;

  it("refuses without an API key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expect(
      parseGroceryImage({ imageBase64: "AAAA", mediaType: "image/jpeg", kind: "receipt" }),
    ).rejects.toBeInstanceOf(VisionNotConfigured);
  });

  it("sends the image and returns cleaned items", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const fetchImpl = ok({
      items: [{ name: "Whole milk", quantity: 1, unit: "l", location: "fridge" }, { name: "" }],
      note: " one line was blurry ",
    });
    const out = await parseGroceryImage({ imageBase64: "AAAA", mediaType: "image/jpeg", kind: "receipt", fetchImpl });
    expect(out.items).toEqual([{ name: "Whole milk", brand: null, quantity: 1, unit: "l", location: "fridge" }]);
    expect(out.note).toBe("one line was blurry");

    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.headers["x-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body);
    expect(body.tool_choice).toEqual({ type: "auto" });
    expect(body.tools[0].name).toBe("record_items");
    expect(body.messages[0].content[0].source.data).toBe("AAAA");
  });

  it("does not leak the response body when the API fails", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => "secret details",
    }) as unknown as typeof fetch;
    await expect(
      parseGroceryImage({ imageBase64: "AAAA", mediaType: "image/jpeg", kind: "photo", fetchImpl }),
    ).rejects.toThrow("status 429");
  });

  it("asks for a single product when reading a package label", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const fetchImpl = ok({ items: [{ name: "Creamy peanut butter", brand: "Jif", quantity: 1, unit: "count" }] });
    const out = await parseGroceryImage({ imageBase64: "AAAA", mediaType: "image/jpeg", kind: "label", fetchImpl });
    expect(out.items[0]).toMatchObject({ name: "Creamy peanut butter", brand: "Jif" });
    const body = JSON.parse((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(body.messages[0].content[1].text).toMatch(/front of one grocery product package/);
  });

  it("returns a note when the model answers in text instead of the tool", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ content: [{ type: "text", text: "I see milk." }] }),
    }) as unknown as typeof fetch;
    const out = await parseGroceryImage({ imageBase64: "AAAA", mediaType: "image/jpeg", kind: "photo", fetchImpl });
    expect(out.items).toEqual([]);
    expect(out.note).toMatch(/Try again/);
  });

  it("returns an empty list when the model finds nothing", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    const out = await parseGroceryImage({
      imageBase64: "AAAA",
      mediaType: "image/png",
      kind: "photo",
      fetchImpl: ok({ items: [], note: "Too dark to read." }),
    });
    expect(out).toEqual({ items: [], note: "Too dark to read." });
  });
});
