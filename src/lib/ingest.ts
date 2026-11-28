import { LOCATIONS, UNITS } from "./constants";

export type ParsedItem = {
  name: string;
  brand: string | null;
  quantity: number;
  unit: string;
  location: string;
};

const MAX_ITEMS = 100;

/**
 * Clean up whatever the vision model returned. The model is not trusted:
 * names are trimmed and capped, quantities must be positive, and units and
 * locations fall back to safe defaults. Nothing here is saved; the user
 * reviews every row first.
 */
export function normalizeParsed(raw: unknown): ParsedItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ParsedItem[] = [];
  for (const row of raw) {
    if (out.length >= MAX_ITEMS) break;
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 200) : "";
    if (!name) continue;

    const q = typeof r.quantity === "number" ? r.quantity : Number(r.quantity);
    const quantity = Number.isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : 1;

    const unitRaw = typeof r.unit === "string" ? r.unit.trim().toLowerCase() : "";
    const unit = (UNITS as readonly string[]).includes(unitRaw) ? unitRaw : "count";

    const locRaw = typeof r.location === "string" ? r.location.trim().toLowerCase() : "";
    const location = (LOCATIONS as readonly string[]).includes(locRaw) ? locRaw : "pantry";

    const brand = typeof r.brand === "string" && r.brand.trim() ? r.brand.trim().slice(0, 200) : null;

    out.push({ name, brand, quantity, unit, location });
  }
  return out;
}
