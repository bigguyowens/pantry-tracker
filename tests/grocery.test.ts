import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addGrocery,
  addItem,
  clearDoneGrocery,
  closeDb,
  deleteItem,
  listGrocery,
  setGroceryDone,
  updateItem,
  useItem,
} from "../src/lib/db";

beforeEach(() => {
  process.env.DB_PATH = ":memory:";
});
afterEach(() => closeDb());

describe("grocery list", () => {
  it("adds an item to the list when the last of it is used", () => {
    const flour = addItem({ name: "Flour", quantity: 2, unit: "cup" });
    const r = useItem(flour.id, { amount: 2, user: "mike" });
    expect(r?.addedToList).toBe(true);
    expect(listGrocery()).toMatchObject([{ name: "Flour", note: "Ran out", item_id: flour.id, done: 0 }]);
  });

  it("does not add it while some is left", () => {
    const flour = addItem({ name: "Flour", quantity: 5, unit: "cup" });
    expect(useItem(flour.id, { amount: 2, user: "mike" })?.addedToList).toBe(false);
    expect(listGrocery()).toHaveLength(0);
  });

  it("adds it once even if it runs out twice", () => {
    const eggs = addItem({ name: "Eggs", quantity: 1 });
    useItem(eggs.id, { amount: 1, user: "mike" });
    updateItem(eggs.id, { quantity: 0 });
    expect(listGrocery()).toHaveLength(1);
  });

  it("adds it when the count is set to zero", () => {
    const milk = addItem({ name: "Milk", quantity: 1, unit: "l" });
    updateItem(milk.id, { quantity: 0 });
    expect(listGrocery().map((g) => g.name)).toEqual(["Milk"]);
  });

  it("checks the entry off when the item is back in stock", () => {
    const milk = addItem({ name: "Milk", barcode: "012345678905", quantity: 1, unit: "l" });
    useItem(milk.id, { amount: 1, user: "mike" });
    addItem({ name: "Milk", barcode: "012345678905", quantity: 2, unit: "l" });
    expect(listGrocery()[0].done).toBe(1);
  });

  it("keeps manual entries, ignores repeats, and clears checked ones", () => {
    const a = addGrocery({ name: "Bananas" });
    expect(addGrocery({ name: "bananas" }).id).toBe(a.id);
    setGroceryDone(a.id, true);
    addGrocery({ name: "Coffee" });
    expect(clearDoneGrocery()).toBe(1);
    expect(listGrocery().map((g) => g.name)).toEqual(["Coffee"]);
  });

  it("keeps the entry if the item is deleted", () => {
    const flour = addItem({ name: "Flour", quantity: 1 });
    useItem(flour.id, { amount: 1, user: "mike" });
    deleteItem(flour.id);
    expect(listGrocery()[0]).toMatchObject({ name: "Flour", item_id: null });
  });
});
