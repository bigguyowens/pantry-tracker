import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addItem, closeDb, listUsage, projectTotals, useItem } from "../src/lib/db";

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
