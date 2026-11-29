import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../src/app/api/lookup/[barcode]/route";
import { addItem, closeDb } from "../src/lib/db";

const call = (barcode: string) => GET(new Request("http://x/"), { params: Promise.resolve({ barcode }) });

beforeEach(() => {
  process.env.DB_PATH = ":memory:";
});
afterEach(() => {
  closeDb();
  vi.unstubAllGlobals();
});

describe("barcode lookup", () => {
  it("answers from saved products without calling Open Food Facts", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    addItem({
      name: "Chickpeas",
      brand: "Goya",
      barcode: "041331124560",
      quantity: 1,
      unit: "oz",
      location: "pantry",
      image_url: "https://images.openfoodfacts.org/c.jpg",
    });
    const body = await (await call("041331124560")).json();
    expect(body).toMatchObject({ found: true, source: "saved", name: "Chickpeas", brand: "Goya", unit: "oz", imageUrl: "https://images.openfoodfacts.org/c.jpg" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("falls back to Open Food Facts for an unknown barcode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 1,
          product: { product_name: "Oat milk", brands: "Oatly, Other", image_front_small_url: "https://images.openfoodfacts.org/o.jpg" },
        }),
      }),
    );
    const body = await (await call("7394376616228")).json();
    expect(body).toMatchObject({ found: true, source: "openfoodfacts", name: "Oat milk", brand: "Oatly", imageUrl: "https://images.openfoodfacts.org/o.jpg" });
  });

  it("reports a miss", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 0 }) }));
    expect(await (await call("123456789012")).json()).toEqual({ found: false });
  });

  it("tells the client when the lookup itself failed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await (await call("123456789012")).json()).toEqual({ found: false, lookupFailed: true });
  });

  it("rejects a malformed barcode", async () => {
    expect((await call("abc")).status).toBe(400);
  });
});
