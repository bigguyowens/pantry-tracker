"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LOCATIONS, UNITS } from "@/lib/constants";
import { downscaleToJpeg } from "@/lib/image";
import type { ParsedItem } from "@/lib/ingest";
import ReviewSheet from "./ReviewSheet";
import Scanner from "./Scanner";
import Sheet from "./Sheet";
import Thumb from "./Thumb";
import { emptyWedge, wedgeKey, type Wedge } from "@/lib/wedge";

type Item = {
  id: number;
  name: string;
  brand: string | null;
  barcode: string | null;
  quantity: number;
  unit: string;
  location: string;
  image_url: string | null;
};

type ProjectTotal = { project: string; item_name: string; unit: string; total: number };

type Draft = {
  name: string;
  brand: string;
  barcode: string;
  quantity: string;
  unit: string;
  location: string;
  imageUrl: string;
};
const blank: Draft = {
  name: "",
  brand: "",
  barcode: "",
  quantity: "1",
  unit: "count",
  location: "pantry",
  imageUrl: "",
};

type SheetState =
  | null
  | { type: "scan" }
  | { type: "add"; draft: Draft; lookup?: "missed" | "failed" }
  | { type: "item"; id: number }
  | { type: "review"; kind: "receipt" | "photo"; items: ParsedItem[]; note: string | null };

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// A bare lowercase "l" reads as a stray bar next to a big number.
const unitLabel = (u: string) => (u === "l" ? "L" : u);

async function postJson(url: string, body: unknown, method = "POST") {
  return fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

export default function Inventory() {
  const [items, setItems] = useState<Item[]>([]);
  const [totals, setTotals] = useState<ProjectTotal[]>([]);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const receiptInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/items"), fetch("/api/usage")]);
    if (a.ok) setItems((await a.json()).items);
    if (b.ok) setTotals((await b.json()).projects);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const close = useCallback(() => setSheet(null), []);

  // A handheld USB scanner types the digits and presses Enter. Catch that anywhere on the
  // page, unless a form field has focus or a sheet is open.
  const onScanRef = useRef<(code: string) => void>(() => {});
  const sheetOpenRef = useRef(false);
  useEffect(() => {
    let state: Wedge = emptyWedge;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (sheetOpenRef.current || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const r = wedgeKey(state, e.key, Date.now());
      state = r.state;
      if (r.code) onScanRef.current(r.code);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function onScan(code: string) {
    setSheet(null);
    setStatus(`Looking up ${code}…`);
    try {
      const data = await (await fetch(`/api/lookup/${code}`)).json();
      setStatus(null);
      if (data.found) {
        setSheet({
          type: "add",
          draft: {
            ...blank,
            barcode: code,
            name: data.name,
            brand: data.brand ?? "",
            unit: data.unit ?? blank.unit,
            location: data.location ?? blank.location,
            imageUrl: data.imageUrl ?? "",
          },
        });
      } else {
        setSheet({ type: "add", draft: { ...blank, barcode: code }, lookup: data.lookupFailed ? "failed" : "missed" });
      }
    } catch {
      setStatus(null);
      setSheet({ type: "add", draft: { ...blank, barcode: code }, lookup: "failed" });
    }
  }

  async function readImage(kind: "receipt" | "photo", file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setStatus(kind === "receipt" ? "Reading receipt…" : "Looking at your photo…");
    try {
      const blob = await downscaleToJpeg(file);
      const form = new FormData();
      form.set("image", blob, "upload.jpg");
      form.set("kind", kind);
      const res = await fetch("/api/ingest", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setStatus(data.error ?? "Could not read that image.");
        return;
      }
      setStatus(null);
      setSheet({ type: "review", kind, items: data.items, note: data.note });
    } catch {
      setStatus("Could not read that image. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function saveReviewed(rows: ParsedItem[]) {
    let failed = 0;
    for (const r of rows) {
      const res = await postJson("/api/items", r);
      if (!res.ok) failed++;
    }
    setSheet(null);
    setStatus(failed ? `Added ${rows.length - failed}. ${failed} could not be saved.` : `Added ${rows.length}.`);
    load();
  }

  const projects = useMemo(() => {
    const map = new Map<string, ProjectTotal[]>();
    for (const t of totals) map.set(t.project, [...(map.get(t.project) ?? []), t]);
    return [...map.entries()];
  }, [totals]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? items.filter((i) => `${i.name} ${i.brand ?? ""}`.toLowerCase().includes(q)) : items;
  }, [items, search]);

  const byLocation = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const i of visible) map.set(i.location, [...(map.get(i.location) ?? []), i]);
    // Fixed aisle order, not alphabetical. Unknown places go last.
    const rank = (l: string) => {
      const n = (LOCATIONS as readonly string[]).indexOf(l);
      return n === -1 ? LOCATIONS.length : n;
    };
    return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  }, [visible]);

  onScanRef.current = onScan;
  sheetOpenRef.current = sheet !== null;

  const openItem = sheet?.type === "item" ? items.find((i) => i.id === sheet.id) : undefined;

  return (
    <>
      <button className="primary scan" onClick={() => setSheet({ type: "scan" })}>
        <svg width="34" height="26" viewBox="0 0 34 26" aria-hidden="true">
          <g fill="#fff">
            <rect x="0" y="0" width="4" height="26" />
            <rect x="7" y="0" width="2" height="26" />
            <rect x="12" y="0" width="5" height="26" />
            <rect x="20" y="0" width="2" height="26" />
            <rect x="25" y="0" width="3" height="26" />
            <rect x="31" y="0" width="3" height="26" />
          </g>
        </svg>
        Scan barcode
      </button>
      <div className="toolbar">
        <button className="ghost" onClick={() => setSheet({ type: "add", draft: blank })}>
          Add by hand
        </button>
        <button className="ghost" disabled={busy} onClick={() => receiptInput.current?.click()}>
          Read receipt
        </button>
        <button className="ghost" disabled={busy} onClick={() => photoInput.current?.click()}>
          Photo of items
        </button>
      </div>
      <input
        ref={receiptInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          readImage("receipt", e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          readImage("photo", e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p className="muted wide-only">Handheld scanner ready. Point it at a barcode and pull the trigger.</p>
      {status && (
        <p className="status" role="status">
          {status}
        </p>
      )}

      <input
        className="find"
        placeholder="Search the shelves"
        aria-label="Search the shelves"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {items.length > 0 && (
        <p className="muted summary">
          {items.length} {items.length === 1 ? "item" : "items"} in {byLocation.length}{" "}
          {byLocation.length === 1 ? "place" : "places"}
        </p>
      )}
      {byLocation.length === 0 && (
        <p className="muted">
          {items.length ? "No matches." : "Nothing on the shelves yet. Scan a barcode or read a receipt."}
        </p>
      )}
      {byLocation.map(([loc, list]) => (
        <section key={loc} data-loc={loc}>
          <h2 className="aisle">
            <span>{cap(loc)}</span>
            <span className="count">{list.length}</span>
          </h2>
          {list.map((i) => (
            <button className="item-row" key={i.id} data-loc={i.location} onClick={() => setSheet({ type: "item", id: i.id })}>
              <Thumb name={i.name} src={i.image_url} loc={i.location} />
              <span>
                <strong>{i.name}</strong>
                {i.brand && <span className="muted block">{i.brand}</span>}
              </span>
              <span className={i.quantity === 0 ? "qty out" : "qty"}>
                <span className="num">{fmt(i.quantity)}</span>
                <span className="unit">{unitLabel(i.unit)}</span>
              </span>
            </button>
          ))}
        </section>
      ))}

      {projects.length > 0 && (
        <section data-loc="other">
          <h2 className="aisle">
            <span>Used by project</span>
          </h2>
          {projects.map(([name, rows]) => (
            <div className="project" key={name}>
              <strong>{name}</strong>
              {rows.map((r) => (
                <div className="muted" key={`${r.item_name}-${r.unit}`}>
                  <span>{r.item_name}</span>
                  <span>
                    {fmt(r.total)} {r.unit}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {sheet?.type === "scan" && (
        <Sheet title="Scan a barcode" onClose={close}>
          <Scanner onScan={onScan} onClose={close} />
        </Sheet>
      )}

      {sheet?.type === "add" && (
        <AddSheet
          draft={sheet.draft}
          lookup={sheet.lookup}
          onClose={close}
          onSaved={() => {
            setSheet(null);
            setStatus("Added.");
            load();
          }}
        />
      )}

      {sheet?.type === "item" && openItem && (
        <ItemSheet
          item={openItem}
          projects={projects.map(([n]) => n)}
          onClose={close}
          onChanged={(msg) => {
            setSheet(null);
            setStatus(msg ?? null);
            load();
          }}
        />
      )}

      {sheet?.type === "review" && (
        <ReviewSheet
          title={sheet.kind === "receipt" ? "Check the receipt" : "Check the photo"}
          items={sheet.items}
          note={sheet.note}
          onSave={saveReviewed}
          onClose={close}
        />
      )}
    </>
  );
}

function AddSheet({
  draft,
  lookup,
  onClose,
  onSaved,
}: {
  draft: Draft;
  lookup?: "missed" | "failed";
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelNote, setLabelNote] = useState<string | null>(null);
  const labelInput = useRef<HTMLInputElement>(null);

  // Only runs when the user taps the button. Fills the form; nothing is saved until Add.
  async function readLabel(file: File | undefined) {
    if (!file) return;
    setLabelBusy(true);
    setLabelNote(null);
    try {
      const blob = await downscaleToJpeg(file);
      const body = new FormData();
      body.set("image", blob, "label.jpg");
      body.set("kind", "label");
      const res = await fetch("/api/ingest", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setLabelNote(data.error ?? "Could not read that label. Type the name in.");
        return;
      }
      const first = data.items?.[0] as ParsedItem | undefined;
      if (!first) {
        setLabelNote(data.note ?? "Could not read a name. Type it in.");
        return;
      }
      setForm((f) => ({ ...f, name: first.name, brand: first.brand ?? f.brand }));
      setLabelNote("Filled in from the label. Check it before adding.");
    } catch {
      setLabelNote("Could not read that label. Type the name in.");
    } finally {
      setLabelBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await postJson("/api/items", {
      name: form.name,
      brand: form.brand || null,
      barcode: form.barcode || null,
      image_url: form.imageUrl || null,
      quantity: Number(form.quantity),
      unit: form.unit,
      location: form.location,
    });
    if (res.ok) onSaved();
    else setError("Could not add that. Check the name and quantity.");
  }

  return (
    <Sheet title="Add an item" onClose={onClose}>
      {lookup && (
        <div className="status">
          <p style={{ margin: "0 0 8px" }}>
            {lookup === "missed" ? "That barcode isn't in the database yet." : "Could not reach the database."} Type the
            name in, or take a picture of the label. Either way, the next scan will remember it.
          </p>
          <button className="ghost" type="button" disabled={labelBusy} onClick={() => labelInput.current?.click()}>
            {labelBusy ? "Reading label…" : "Take a picture of the label"}
          </button>
          {labelNote && <p className="muted" style={{ margin: "8px 0 0" }}>{labelNote}</p>}
          <input
            ref={labelInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              readLabel(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}
      <form className="form-grid" onSubmit={submit}>
        <input
          className="full"
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
          autoFocus
        />
        <input
          placeholder="Brand"
          value={form.brand}
          onChange={(e) => setForm({ ...form, brand: e.target.value })}
        />
        <select value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })}>
          {LOCATIONS.map((l) => (
            <option key={l}>{l}</option>
          ))}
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
          {UNITS.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        {error && <p className="warn full">{error}</p>}
        <button className="full primary" type="submit">
          Add to inventory
        </button>
      </form>
    </Sheet>
  );
}

function ItemSheet({
  item,
  projects,
  onClose,
  onChanged,
}: {
  item: Item;
  projects: string[];
  onClose: () => void;
  onChanged: (message?: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [project, setProject] = useState("");
  const [setTo, setSetTo] = useState(String(item.quantity));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function use(e: React.FormEvent) {
    e.preventDefault();
    const res = await postJson(`/api/items/${item.id}/use`, {
      amount: Number(amount),
      project: project.trim() || null,
    });
    if (!res.ok) return setError("Enter an amount above zero.");
    const data = await res.json();
    onChanged(
      data.clamped
        ? `You only had ${fmt(item.quantity)} ${item.unit}. ${item.name} is now at 0.`
        : `Used ${amount} ${item.unit} of ${item.name}.`,
    );
  }

  async function setQuantity(e: React.FormEvent) {
    e.preventDefault();
    const res = await postJson(`/api/items/${item.id}`, { quantity: Number(setTo) }, "PATCH");
    if (!res.ok) return setError("Enter a quantity of zero or more.");
    onChanged(`${item.name} set to ${setTo} ${item.unit}.`);
  }

  async function remove() {
    await fetch(`/api/items/${item.id}`, { method: "DELETE" });
    onChanged(`Deleted ${item.name}.`);
  }

  return (
    <Sheet title={item.name} aisle={item.location} onClose={onClose}>
      <div className="sheet-lead">
        <Thumb name={item.name} src={item.image_url} loc={item.location} />
        <p className="muted" style={{ margin: 0 }}>
          {item.brand ? `${item.brand} · ` : ""}
          {fmt(item.quantity)} {unitLabel(item.unit)} in the {item.location}
        </p>
      </div>

      <h4>Use some</h4>
      <form className="form-grid" onSubmit={use}>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder={`Amount (${item.unit})`}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
        <input
          list="project-names"
          placeholder="Project (optional)"
          value={project}
          onChange={(e) => setProject(e.target.value)}
        />
        <datalist id="project-names">
          {projects.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <button className="full primary" type="submit">
          Log use
        </button>
      </form>

      <h4>Fix the count</h4>
      <form className="row" onSubmit={setQuantity}>
        <input
          className="grow"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={setTo}
          onChange={(e) => setSetTo(e.target.value)}
          aria-label="Quantity"
        />
        <button className="ghost" type="submit">
          Save
        </button>
      </form>

      {error && <p className="warn">{error}</p>}

      <div style={{ marginTop: 20 }}>
        {confirmDelete ? (
          <div className="row">
            <button className="danger grow" onClick={remove}>
              Yes, delete {item.name}
            </button>
            <button className="ghost" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button className="danger" onClick={() => setConfirmDelete(true)}>
            Delete item
          </button>
        )}
      </div>
    </Sheet>
  );
}
