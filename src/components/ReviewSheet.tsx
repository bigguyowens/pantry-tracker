"use client";

import { useState } from "react";
import { LOCATIONS, UNITS } from "@/lib/constants";
import type { ParsedItem } from "@/lib/ingest";
import Sheet from "./Sheet";

type Row = ParsedItem & { key: number; quantityText: string };

/**
 * Review what the camera read before anything is saved. Fix names, change
 * amounts, drop rows that are wrong, then add the rest.
 */
export default function ReviewSheet({
  title,
  items,
  note,
  onSave,
  onClose,
}: {
  title: string;
  items: ParsedItem[];
  note: string | null;
  onSave: (rows: ParsedItem[]) => Promise<void>;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    items.map((it, i) => ({ ...it, key: i, quantityText: String(it.quantity) })),
  );
  const [saving, setSaving] = useState(false);

  const patch = (key: number, p: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const valid = rows.filter((r) => r.name.trim() && Number(r.quantityText) > 0);

  async function save() {
    setSaving(true);
    try {
      await onSave(
        valid.map(({ name, brand, unit, location, quantityText }) => ({
          name: name.trim(),
          brand,
          unit,
          location,
          quantity: Number(quantityText),
        })),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      {note && <p className="status">{note}</p>}
      {rows.length === 0 && <p className="muted">Nothing was found. Try a clearer, closer photo.</p>}
      {rows.map((r) => (
        <div className="card review-row" key={r.key}>
          <input
            aria-label="Name"
            value={r.name}
            onChange={(e) => patch(r.key, { name: e.target.value })}
          />
          <div className="review-grid">
            <input
              aria-label="Quantity"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={r.quantityText}
              onChange={(e) => patch(r.key, { quantityText: e.target.value })}
            />
            <select aria-label="Unit" value={r.unit} onChange={(e) => patch(r.key, { unit: e.target.value })}>
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
            <select
              aria-label="Location"
              value={r.location}
              onChange={(e) => patch(r.key, { location: e.target.value })}
            >
              {LOCATIONS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <button
              className="danger"
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              aria-label={`Remove ${r.name}`}
            >
              ×
            </button>
          </div>
        </div>
      ))}
      <button
        className="primary"
        style={{ width: "100%", marginTop: 8 }}
        disabled={saving || valid.length === 0}
        onClick={save}
      >
        {saving ? "Adding…" : `Add ${valid.length} item${valid.length === 1 ? "" : "s"}`}
      </button>
    </Sheet>
  );
}
