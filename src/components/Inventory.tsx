"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Scanner from "./Scanner";

type Item = {
  id: number;
  name: string;
  brand: string | null;
  barcode: string | null;
  quantity: number;
  unit: string;
  location: string;
};

type ProjectTotal = { project: string; item_name: string; unit: string; total: number };

const UNITS = ["count", "cup", "tbsp", "tsp", "oz", "lb", "g", "kg", "ml", "l"];
const LOCATIONS = ["pantry", "fridge", "freezer", "garage", "other"];

const blank = { name: "", brand: "", barcode: "", quantity: "1", unit: "count", location: "pantry" };

export default function Inventory() {
  const [items, setItems] = useState<Item[]>([]);
  const [totals, setTotals] = useState<ProjectTotal[]>([]);
  const [form, setForm] = useState(blank);
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/items"), fetch("/api/usage")]);
    setItems((await a.json()).items);
    setTotals((await b.json()).projects);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onScan(code: string) {
    setScanning(false);
    setStatus(`Looking up ${code}…`);
    const res = await fetch(`/api/lookup/${code}`);
    const data = await res.json();
    setForm((f) => ({
      ...f,
      barcode: code,
      name: data.found ? data.name : f.name,
      brand: data.found ? (data.brand ?? "") : f.brand,
    }));
    setStatus(data.found ? `Found: ${data.name}` : "Not in the database. Type the name in.");
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        brand: form.brand || null,
        barcode: form.barcode || null,
        quantity: Number(form.quantity),
        unit: form.unit,
        location: form.location,
      }),
    });
    if (res.ok) {
      setForm(blank);
      setStatus("Added.");
      load();
    } else {
      setStatus("Could not add that item. Check the name and quantity.");
    }
  }

  async function use(item: Item) {
    const raw = window.prompt(`How much ${item.name} did you use? (${item.unit})`);
    if (!raw) return;
    const amount = Number(raw);
    if (!(amount > 0)) return;
    const project = window.prompt("Project? (optional)") || null;
    const res = await fetch(`/api/items/${item.id}/use`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount, project }),
    });
    const data = await res.json();
    if (data.clamped) setStatus(`You only had ${item.quantity} ${item.unit}. Stock is now 0.`);
    load();
  }

  async function remove(item: Item) {
    if (!window.confirm(`Delete ${item.name}?`)) return;
    await fetch(`/api/items/${item.id}`, { method: "DELETE" });
    load();
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? items.filter((i) => `${i.name} ${i.brand ?? ""}`.toLowerCase().includes(q)) : items;
  }, [items, search]);

  const byLocation = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const i of visible) map.set(i.location, [...(map.get(i.location) ?? []), i]);
    return [...map.entries()];
  }, [visible]);

  return (
    <>
      <h2>Add groceries</h2>
      {scanning ? (
        <Scanner onScan={onScan} onClose={() => setScanning(false)} />
      ) : (
        <button onClick={() => setScanning(true)} style={{ width: "100%", marginBottom: 8 }}>
          Scan a barcode
        </button>
      )}
      {status && <p className="muted">{status}</p>}
      <form className="card form-grid" onSubmit={add}>
        <input
          className="full"
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <input
          placeholder="Brand"
          value={form.brand}
          onChange={(e) => setForm({ ...form, brand: e.target.value })}
        />
        <select value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })}>
          {LOCATIONS.map((l) => <option key={l}>{l}</option>)}
        </select>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={form.quantity}
          onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          required
        />
        <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
          {UNITS.map((u) => <option key={u}>{u}</option>)}
        </select>
        <button className="full" type="submit">Add to inventory</button>
      </form>

      <h2>Inventory ({items.length})</h2>
      <input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {byLocation.length === 0 && <p className="muted">Nothing here yet. Scan or add your first item.</p>}
      {byLocation.map(([loc, list]) => (
        <section key={loc}>
          <h2>{loc}</h2>
          {list.map((i) => (
            <div className="card row" key={i.id}>
              <div className="grow">
                <strong>{i.name}</strong>
                <div className="muted">
                  {i.brand ? `${i.brand} · ` : ""}
                  {i.quantity} {i.unit}
                </div>
              </div>
              <button className="ghost" onClick={() => use(i)}>Use</button>
              <button className="danger" onClick={() => remove(i)} aria-label={`Delete ${i.name}`}>×</button>
            </div>
          ))}
        </section>
      ))}

      {totals.length > 0 && (
        <>
          <h2>Used by project</h2>
          {totals.map((t, idx) => (
            <div className="card" key={idx}>
              <strong>{t.project}</strong>
              <div className="muted">{t.item_name}: {t.total} {t.unit}</div>
            </div>
          ))}
        </>
      )}
    </>
  );
}
