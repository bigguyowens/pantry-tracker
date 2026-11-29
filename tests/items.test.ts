import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "../src/app/api/items/route";
import { closeDb } from "../src/lib/db";

const post = (body: unknown) =>
  POST(new Request("http://x/api/items", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  process.env.DB_PATH = ":memory:";
});
afterEach(() => closeDb());

describe("POST /api/items image_url", () => {
  it("accepts an Open Food Facts photo", async () => {
    const res = await post({ name: "Oats", image_url: "https://images.openfoodfacts.org/images/products/1/front.jpg" });
    expect(res.status).toBe(201);
    expect((await res.json()).item.image_url).toMatch(/openfoodfacts\.org/);
  });

  it("refuses a photo from anywhere else", async () => {
    expect((await post({ name: "Oats", image_url: "https://evil.example.com/pixel.gif" })).status).toBe(400);
    expect((await post({ name: "Oats", image_url: "http://images.openfoodfacts.org/x.jpg" })).status).toBe(400);
    expect((await post({ name: "Oats", image_url: "javascript:alert(1)" })).status).toBe(400);
  });

  it("works without a photo", async () => {
    const res = await post({ name: "Oats" });
    expect(res.status).toBe(201);
    expect((await res.json()).item.image_url).toBeNull();
  });
});
