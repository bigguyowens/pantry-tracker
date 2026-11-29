import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addItem,
  closeDb,
  findProduct,
  listUsage,
  normalizeBarcode,
  projectTotals,
  useItem,
} from "../src/lib/db";

beforeEach(() => {
  process.env.DB_PATH = ":memory:";
});
afterEach(() => closeDb());

describe("inventory", () => {
  it("merges a repeat barcode with the same unit into one row", () => {
    const a = addItem({ name: "Rice", barcode: "012345678905", quantity: 2, unit: "lb" });
    const b = addItem({ name: "Rice", barcode: "012345678905", quantity: 3, unit: "lb" });
    expect(b.id).toBe(a.id);
    expect(b.quantity).toBe(5);
  });

  it("keeps different units as separate rows", () => {
    const a = addItem({ name: "Flour", barcode: "111111111111", quantity: 1, unit: "lb" });
    const b = addItem({ name: "Flour", barcode: "111111111111", quantity: 1, unit: "kg" });
    expect(b.id).not.toBe(a.id);
  });

  it("subtracts usage, logs it, and totals by project", () => {
    const flour = addItem({ name: "Flour", quantity: 10, unit: "cup" });
    useItem(flour.id, { amount: 2, project: "bread", user: "mike" });
    const r = useItem(flour.id, { amount: 1.5, project: "bread", user: "kelen" });
    expect(r?.item.quantity).toBe(6.5);
    expect(listUsage({ project: "bread" })).toHaveLength(2);
    expect(projectTotals()).toEqual([
      { project: "bread", item_name: "Flour", unit: "cup", total: 3.5 },
    ]);
  });

  it("never goes below zero and reports the clamp", () => {
    const eggs = addItem({ name: "Eggs", quantity: 2, unit: "count" });
    const r = useItem(eggs.id, { amount: 5, user: "mike" });
    expect(r?.item.quantity).toBe(0);
    expect(r?.clamped).toBe(true);
  });

  it("returns undefined for an unknown item", () => {
    expect(useItem(999, { amount: 1, user: "mike" })).toBeUndefined();
  });
});

describe("remembered products", () => {
  it("remembers the name, brand, unit, and location of a scanned item", () => {
    addItem({ name: "Creamy peanut butter", brand: "Jif", barcode: "051500255162", quantity: 1, unit: "count", location: "pantry" });
    expect(findProduct("051500255162")).toEqual({
      barcode: "51500255162",
      name: "Creamy peanut butter",
      brand: "Jif",
      unit: "count",
      location: "pantry",
      image_url: null,
    });
  });

  it("keeps the product photo, and does not lose it when the item is re-added without one", () => {
    const img = "https://images.openfoodfacts.org/images/products/051/500/255/162/front_en.small.jpg";
    addItem({ name: "Peanut butter", barcode: "051500255162", quantity: 1, image_url: img });
    addItem({ name: "Peanut butter", barcode: "051500255162", quantity: 1 });
    expect(findProduct("051500255162")?.image_url).toBe(img);
  });

  it("fills in a missing photo on an existing row", () => {
    const img = "https://images.openfoodfacts.org/x.jpg";
    const a = addItem({ name: "Oats", barcode: "012345678905", quantity: 1 });
    expect(a.image_url).toBeNull();
    const b = addItem({ name: "Oats", barcode: "012345678905", quantity: 1, image_url: img });
    expect(b.id).toBe(a.id);
    expect(b.image_url).toBe(img);
  });

  it("finds a product whether it is scanned as UPC-A or EAN-13", () => {
    addItem({ name: "Oats", barcode: "012345678905", quantity: 1 });
    expect(findProduct("0012345678905")?.name).toBe("Oats");
    expect(findProduct("012345678905")?.name).toBe("Oats");
  });

  it("uses the latest name when you correct it", () => {
    addItem({ name: "Mystery tin", barcode: "999999999999", quantity: 1 });
    addItem({ name: "Chickpeas", barcode: "999999999999", quantity: 1, unit: "oz" });
    expect(findProduct("999999999999")?.name).toBe("Chickpeas");
    expect(findProduct("999999999999")?.unit).toBe("oz");
  });

  it("merges the same product scanned as UPC-A and EAN-13 into one row", () => {
    const a = addItem({ name: "Rice", barcode: "012345678905", quantity: 1, unit: "lb" });
    const b = addItem({ name: "Rice", barcode: "0012345678905", quantity: 2, unit: "lb" });
    expect(b.id).toBe(a.id);
    expect(b.quantity).toBe(3);
  });

  it("does not remember items without a barcode", () => {
    addItem({ name: "Loose lemons", quantity: 3 });
    expect(findProduct("123456")).toBeUndefined();
  });

  it("normalizes barcodes", () => {
    expect(normalizeBarcode("0012-3456 78905")).toBe("12345678905");
    expect(normalizeBarcode("123")).toBeNull();
    expect(normalizeBarcode(null)).toBeNull();
  });
});
