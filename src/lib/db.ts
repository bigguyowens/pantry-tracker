import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export type Item = {
  id: number;
  name: string;
  brand: string | null;
  barcode: string | null;
  quantity: number;
  unit: string;
  location: string;
  image_url: string | null;
  created_at: string;
  updated_at: string;
};

export type UsageEntry = {
  id: number;
  item_id: number;
  item_name: string;
  amount: number;
  unit: string;
  project: string | null;
  note: string | null;
  user: string;
  created_at: string;
};

export type NewItem = {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  quantity: number;
  unit?: string;
  location?: string;
  image_url?: string | null;
};

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  const file =
    process.env.DB_PATH ??
    path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "pantry.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

/** Test helper: drop the cached connection. */
export function closeDb() {
  db?.close();
  db = null;
}

function migrate(d: Database.Database) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      brand TEXT,
      barcode TEXT,
      quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'count',
      location TEXT NOT NULL DEFAULT 'pantry',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_items_barcode ON items(barcode);

    CREATE TABLE IF NOT EXISTS usage_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      unit TEXT NOT NULL,
      project TEXT,
      note TEXT,
      user TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_usage_project ON usage_log(project);

    CREATE TABLE IF NOT EXISTS products (
      barcode TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT,
      unit TEXT NOT NULL DEFAULT 'count',
      location TEXT NOT NULL DEFAULT 'pantry',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS grocery (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      note TEXT,
      item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  addColumn(d, "items", "image_url", "TEXT");
  addColumn(d, "products", "image_url", "TEXT");
}

function addColumn(d: Database.Database, table: string, column: string, ddl: string) {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
}

export type Product = {
  barcode: string;
  name: string;
  brand: string | null;
  unit: string;
  location: string;
  image_url: string | null;
};

/**
 * Digits only, no leading zeros, so a UPC-A scan and the same code read as
 * EAN-13 are one product. Returns null if it is too short to be a barcode.
 */
export function normalizeBarcode(code: string | null | undefined): string | null {
  const digits = (code ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return digits.length >= 6 ? digits : null;
}

/** Save what the user called a barcode, so the next scan finds it. Last save wins. */
export function rememberProduct(p: {
  barcode: string;
  name: string;
  brand?: string | null;
  unit?: string;
  location?: string;
  image_url?: string | null;
}) {
  const code = normalizeBarcode(p.barcode);
  if (!code) return;
  getDb()
    .prepare(
      `INSERT INTO products (barcode, name, brand, unit, location, image_url) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(barcode) DO UPDATE SET name = excluded.name, brand = excluded.brand,
         unit = excluded.unit, location = excluded.location,
         image_url = COALESCE(excluded.image_url, products.image_url), updated_at = datetime('now')`,
    )
    .run(code, p.name, p.brand ?? null, p.unit ?? "count", p.location ?? "pantry", p.image_url ?? null);
}

export function findProduct(barcode: string): Product | undefined {
  const code = normalizeBarcode(barcode);
  if (!code) return undefined;
  return getDb().prepare("SELECT barcode, name, brand, unit, location, image_url FROM products WHERE barcode = ?").get(code) as
    | Product
    | undefined;
}

export function listItems(): Item[] {
  return getDb().prepare("SELECT * FROM items ORDER BY location, name COLLATE NOCASE").all() as Item[];
}

export function getItem(id: number): Item | undefined {
  return getDb().prepare("SELECT * FROM items WHERE id = ?").get(id) as Item | undefined;
}

/**
 * Add an item. If the same barcode already exists with the same unit,
 * the quantity is added to the existing row instead of creating a duplicate.
 */
export function addItem(input: NewItem): Item {
  const d = getDb();
  const unit = input.unit ?? "count";
  const code = normalizeBarcode(input.barcode);
  if (code) {
    rememberProduct({
      barcode: code,
      name: input.name,
      brand: input.brand,
      unit,
      location: input.location,
      image_url: input.image_url,
    });
    // ltrim so the same product scanned as UPC-A or EAN-13 merges into one row.
    const existing = d
      .prepare("SELECT * FROM items WHERE ltrim(barcode, '0') = ? AND unit = ?")
      .get(code, unit) as Item | undefined;
    if (existing) {
      d.prepare(
        "UPDATE items SET quantity = quantity + ?, image_url = COALESCE(image_url, ?), updated_at = datetime('now') WHERE id = ?",
      ).run(input.quantity, input.image_url ?? null, existing.id);
      const merged = getItem(existing.id)!;
      syncGrocery(merged);
      return merged;
    }
  }
  const info = d
    .prepare(
      "INSERT INTO items (name, brand, barcode, quantity, unit, location, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      input.name,
      input.brand ?? null,
      input.barcode ?? null,
      input.quantity,
      unit,
      input.location ?? "pantry",
      input.image_url ?? null,
    );
  const created = getItem(Number(info.lastInsertRowid))!;
  syncGrocery(created);
  return created;
}

export function updateItem(
  id: number,
  patch: Partial<Pick<Item, "name" | "brand" | "quantity" | "unit" | "location">>,
): Item | undefined {
  const current = getItem(id);
  if (!current) return undefined;
  const next = { ...current, ...patch };
  getDb()
    .prepare(
      "UPDATE items SET name=?, brand=?, quantity=?, unit=?, location=?, updated_at=datetime('now') WHERE id=?",
    )
    .run(next.name, next.brand, next.quantity, next.unit, next.location, id);
  const updated = getItem(id)!;
  if (patch.quantity !== undefined) syncGrocery(updated);
  return updated;
}

export function deleteItem(id: number): boolean {
  return getDb().prepare("DELETE FROM items WHERE id = ?").run(id).changes > 0;
}

/**
 * Record usage and subtract it from stock. Quantity never goes below zero;
 * `clamped` tells the caller the request asked for more than was on hand.
 */
export function useItem(
  id: number,
  args: { amount: number; project?: string | null; note?: string | null; user: string },
): { item: Item; clamped: boolean; addedToList: boolean } | undefined {
  const d = getDb();
  const tx = d.transaction(() => {
    const item = getItem(id);
    if (!item) return undefined;
    const clamped = args.amount > item.quantity;
    const newQty = Math.max(0, item.quantity - args.amount);
    d.prepare("UPDATE items SET quantity = ?, updated_at = datetime('now') WHERE id = ?").run(newQty, id);
    d.prepare(
      "INSERT INTO usage_log (item_id, amount, unit, project, note, user) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(id, args.amount, item.unit, args.project ?? null, args.note ?? null, args.user);
    const updated = getItem(id)!;
    return { item: updated, clamped, addedToList: syncGrocery(updated) };
  });
  return tx();
}

export function listUsage(opts: { project?: string; limit?: number } = {}): UsageEntry[] {
  const limit = Math.min(opts.limit ?? 100, 500);
  const base = `SELECT u.*, i.name AS item_name FROM usage_log u
                JOIN items i ON i.id = u.item_id`;
  if (opts.project) {
    return getDb()
      .prepare(`${base} WHERE u.project = ? ORDER BY u.id DESC LIMIT ?`)
      .all(opts.project, limit) as UsageEntry[];
  }
  return getDb().prepare(`${base} ORDER BY u.id DESC LIMIT ?`).all(limit) as UsageEntry[];
}

export function projectTotals(): { project: string; item_name: string; unit: string; total: number }[] {
  return getDb()
    .prepare(
      `SELECT u.project AS project, i.name AS item_name, u.unit AS unit, SUM(u.amount) AS total
       FROM usage_log u JOIN items i ON i.id = u.item_id
       WHERE u.project IS NOT NULL
       GROUP BY u.project, i.name, u.unit
       ORDER BY u.project, i.name`,
    )
    .all() as { project: string; item_name: string; unit: string; total: number }[];
}

export type GroceryEntry = {
  id: number;
  name: string;
  note: string | null;
  item_id: number | null;
  done: number;
  created_at: string;
};

export function listGrocery(): GroceryEntry[] {
  return getDb().prepare("SELECT * FROM grocery ORDER BY done, id DESC").all() as GroceryEntry[];
}

/** Add something to the list. The same open name (any case) is not added twice. */
export function addGrocery(input: { name: string; note?: string | null; item_id?: number | null }): GroceryEntry {
  const d = getDb();
  const dup = d
    .prepare("SELECT * FROM grocery WHERE done = 0 AND lower(name) = lower(?)")
    .get(input.name) as GroceryEntry | undefined;
  if (dup) return dup;
  const info = d
    .prepare("INSERT INTO grocery (name, note, item_id) VALUES (?, ?, ?)")
    .run(input.name, input.note ?? null, input.item_id ?? null);
  return d.prepare("SELECT * FROM grocery WHERE id = ?").get(Number(info.lastInsertRowid)) as GroceryEntry;
}

export function setGroceryDone(id: number, done: boolean): GroceryEntry | undefined {
  const d = getDb();
  d.prepare("UPDATE grocery SET done = ? WHERE id = ?").run(done ? 1 : 0, id);
  return d.prepare("SELECT * FROM grocery WHERE id = ?").get(id) as GroceryEntry | undefined;
}

export function deleteGrocery(id: number): boolean {
  return getDb().prepare("DELETE FROM grocery WHERE id = ?").run(id).changes > 0;
}

export function clearDoneGrocery(): number {
  return getDb().prepare("DELETE FROM grocery WHERE done = 1").run().changes;
}

/** Out of stock goes on the list. Back in stock checks it off. Returns true if it was added. */
function syncGrocery(item: Item): boolean {
  const d = getDb();
  if (item.quantity <= 0) {
    const before = d.prepare("SELECT COUNT(*) AS n FROM grocery WHERE done = 0 AND lower(name) = lower(?)").get(item.name) as { n: number };
    addGrocery({ name: item.name, note: "Ran out", item_id: item.id });
    return before.n === 0;
  }
  d.prepare("UPDATE grocery SET done = 1 WHERE done = 0 AND item_id = ?").run(item.id);
  return false;
}
