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

type GroceryEntry = { id: number; name: string; note: string | null; item_id: number | null; done: number };

type View =
  | { name: "home" }
  | { name: "category"; loc: string }
  | { name: "search" }
  | { name: "add" }
  | { name: "list" };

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

const Icon = ({ d, size = 24 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const ICON = {
  home: "M4 11l8-7 8 7v9H4z",
  list: "M5 6h14M5 12h14M5 18h9",
  plus: "M12 5v14M5 12h14",
  search: "M20 20l-4-4M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z",
  scan: "M4 8V5h3M17 4h3v3M20 16v3h-3M7 20H4v-3M8 8v8M12 8v8M16 8v8",
  hand: "M12 20h8M4 20l1-4L16 5l3 3L8 19z",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  check: "M5 12l5 5 9-10",
};

export default function Inventory() {
  const [items, setItems] = useState<Item[]>([]);
  const [totals, setTotals] = useState<ProjectTotal[]>([]);
  const [grocery, setGrocery] = useState<GroceryEntry[]>([]);
  const [view, setView] = useState<View>({ name: "home" });
  const [sheet, setSheet] = useState<SheetState>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [theme, setTheme] = useState<"auto" | "light" | "dark">("auto");
  const receiptInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([fetch("/api/items"), fetch("/api/usage"), fetch("/api/grocery")]);
    if (a.ok) setItems((await a.json()).items);
    if (b.ok) setTotals((await b.json()).projects);
    if (c.ok) setGrocery((await c.json()).entries);
  }, []);

  useEffect(() => {
    load();
    try {
      const t = localStorage.getItem("pantry-theme");
      if (t === "light" || t === "dark") setTheme(t);
    } catch {}
  }, [load]);

  function chooseTheme(t: "auto" | "light" | "dark") {
    setTheme(t);
    try {
      if (t === "auto") {
        localStorage.removeItem("pantry-theme");
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem("pantry-theme", t);
        document.documentElement.dataset.theme = t;
      }
    } catch {}
  }

  const go = (v: View) => {
    setStatus(null);
    window.scrollTo(0, 0);
    setView(v);
  };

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

  const rank = (l: string) => {
    const n = (LOCATIONS as readonly string[]).indexOf(l);
    return n === -1 ? LOCATIONS.length : n;
  };

  // Home shows the two newest items per place. The category page shows them all.
  const byLocation = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const i of items) map.set(i.location, [...(map.get(i.location) ?? []), i]);
    return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  }, [items]);

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return items.filter((i) => `${i.name} ${i.brand ?? ""} ${i.location}`.toLowerCase().includes(q));
  }, [items, search]);

  onScanRef.current = onScan;
  sheetOpenRef.current = sheet !== null;

  const openItem = sheet?.type === "item" ? items.find((i) => i.id === sheet.id) : undefined;
  const open = (id: number) => setSheet({ type: "item", id });
  const toBuy = grocery.filter((g) => !g.done).length;
  const tab = view.name === "add" ? "add" : view.name === "list" ? "list" : "shelves";

  const itemRow = (i: Item, showPlace = false) => (
    <button className="item-row" key={i.id} data-loc={i.location} onClick={() => open(i.id)}>
      <Thumb name={i.name} src={i.image_url} loc={i.location} />
      <span>
        <strong>{i.name}</strong>
        <span className="muted block">{[i.brand, showPlace ? cap(i.location) : null].filter(Boolean).join(" · ")}</span>
      </span>
      <span className={i.quantity === 0 ? "qty out" : "qty"}>
        <span className="num">{fmt(i.quantity)}</span>
        <span className="unit">{unitLabel(i.unit)}</span>
      </span>
    </button>
  );

  const statusBox = status && (
    <p className="status" role="status">
      {status}
    </p>
  );

  async function toggleGrocery(g: GroceryEntry) {
    await postJson(`/api/grocery/${g.id}`, { done: !g.done }, "PATCH");
    load();
  }
  async function removeGrocery(g: GroceryEntry) {
    await fetch(`/api/grocery/${g.id}`, { method: "DELETE" });
    load();
  }
  async function clearChecked() {
    await fetch("/api/grocery", { method: "DELETE" });
    load();
  }

  return (
    <>
      {view.name === "home" && (
        <>
          <div className="pad">
            <h1>Pantry</h1>
            <p className="muted sub">
              {items.length ? `${items.length} ${items.length === 1 ? "item" : "items"} on the shelves` : "Nothing on the shelves yet"}
            </p>
            <button className="searchbar" onClick={() => go({ name: "search" })}>
              <Icon d={ICON.search} size={18} />
              Search the shelves
            </button>
          </div>
          {statusBox}
          {items.length === 0 && (
            <p className="muted empty">Tap Add below to scan a barcode or read a receipt.</p>
          )}
          {byLocation.map(([loc, list]) => {
            const recent = [...list].sort((a, b) => b.id - a.id).slice(0, 2);
            return (
              <section className="band" key={loc} data-loc={loc}>
                <div className="band-head">
                  <h2>
                    {cap(loc)}
                    <span className="count">{list.length}</span>
                  </h2>
                  {list.length > 2 && (
                    <button className="link" onClick={() => go({ name: "category", loc })}>
                      See all {list.length}
                    </button>
                  )}
                </div>
                {recent.map((i) => itemRow(i))}
              </section>
            );
          })}
          {projects.length > 0 && (
            <section className="band" data-loc="other">
              <div className="band-head">
                <h2>Used by project</h2>
              </div>
              {projects.map(([name, rows]) => (
                <div className="item-row" style={{ gridTemplateColumns: "1fr" }} key={name}>
                  <span>
                    <strong>{name}</strong>
                    {rows.map((r) => (
                      <span className="muted block" key={`${r.item_name}-${r.unit}`}>
                        {r.item_name}: {fmt(r.total)} {r.unit}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      {view.name === "category" && (
        <>
          <div className="page-head">
            <button className="ghost back" onClick={() => go({ name: "home" })}>
              Back
            </button>
            <h1>{cap(view.loc)}</h1>
          </div>
          {statusBox}
          <section className="band" data-loc={view.loc}>
            <div className="band-head">
              <h2>
                {byLocation.find(([l]) => l === view.loc)?.[1].length ?? 0} items
              </h2>
            </div>
            <div className="list-2">
              {(byLocation.find(([l]) => l === view.loc)?.[1] ?? [])
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((i) => itemRow(i))}
            </div>
          </section>
        </>
      )}

      {view.name === "search" && (
        <>
          <div className="pad search-top">
            <input
              autoFocus
              type="search"
              placeholder="Search the shelves"
              aria-label="Search the shelves"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              className="ghost"
              onClick={() => {
                setSearch("");
                go({ name: "home" });
              }}
            >
              Cancel
            </button>
          </div>
          <section className="band" data-loc="other" style={{ marginTop: 18 }}>
            <div className="band-head">
              <h2>{search.trim() ? `${results.length} ${results.length === 1 ? "result" : "results"}` : "Type to search"}</h2>
            </div>
            <div className="list-2">{results.map((i) => itemRow(i, true))}</div>
            {search.trim() && results.length === 0 && (
              <p className="muted empty">Nothing matches “{search.trim()}”.</p>
            )}
          </section>
        </>
      )}

      {view.name === "add" && (
        <>
          <div className="pad">
            <h1>Add</h1>
            <p className="muted sub">Put something on the shelves.</p>
            <p className="muted sub wide-only">Handheld scanner ready. Point it at a barcode and pull the trigger.</p>
          </div>
          {statusBox}
          <div className="actions">
            <button className="action" onClick={() => setSheet({ type: "scan" })}>
              <Icon d={ICON.scan} size={28} />
              <span><strong>Scan a barcode</strong><span className="muted">Use the camera</span></span>
            </button>
            <button className="action" onClick={() => setSheet({ type: "add", draft: blank })}>
              <Icon d={ICON.hand} size={28} />
              <span><strong>Add by hand</strong><span className="muted">Type the name and amount</span></span>
            </button>
            <button className="action" disabled={busy} onClick={() => receiptInput.current?.click()}>
              <Icon d={ICON.receipt} size={28} />
              <span><strong>Read a receipt</strong><span className="muted">Take a photo of it</span></span>
            </button>
            <button className="action" disabled={busy} onClick={() => photoInput.current?.click()}>
              <Icon d={ICON.camera} size={28} />
              <span><strong>Photo of items</strong><span className="muted">Groceries on the counter</span></span>
            </button>
          </div>
          <div className="settings">
            <h4 style={{ marginTop: 0 }}>Appearance</h4>
            <div className="seg" role="group" aria-label="Appearance">
              {(["auto", "light", "dark"] as const).map((t) => (
                <button key={t} aria-pressed={theme === t} onClick={() => chooseTheme(t)}>
                  {cap(t)}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {view.name === "list" && (
        <>
          <div className="pad">
            <h1>Grocery list</h1>
            <p className="muted sub">{toBuy ? `${toBuy} to buy` : "Nothing to buy"}</p>
          </div>
          <GroceryAdd onAdded={load} />
          <div className="glist">
            {grocery.length === 0 && <p className="muted empty">When something runs out, it shows up here.</p>}
            {grocery.map((g) => (
              <div className={g.done ? "gitem done" : "gitem"} key={g.id}>
                <button
                  className="gitem grow"
                  style={{ border: 0, padding: 0, minHeight: 0 }}
                  onClick={() => toggleGrocery(g)}
                  aria-pressed={!!g.done}
                >
                  <span className="box"><Icon d={ICON.check} size={16} /></span>
                  <span>
                    <strong>{g.name}</strong>
                    {g.note && <span className="muted block">{g.note}</span>}
                  </span>
                </button>
                <button className="link" onClick={() => removeGrocery(g)} aria-label={`Remove ${g.name}`}>
                  Remove
                </button>
              </div>
            ))}
          </div>
          {grocery.some((g) => g.done) && (
            <div className="glist-foot">
              <button className="ghost" onClick={clearChecked}>
                Clear checked
              </button>
            </div>
          )}
        </>
      )}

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

      <nav className="tabbar" aria-label="Main">
        <button className="tab" aria-current={tab === "shelves" ? "page" : undefined} onClick={() => go({ name: "home" })}>
          <Icon d={ICON.home} />
          Shelves
        </button>
        <button className="tab" aria-current={tab === "list" ? "page" : undefined} onClick={() => go({ name: "list" })}>
          <Icon d={ICON.list} />
          List
          {toBuy > 0 && <span className="badge">{toBuy}</span>}
        </button>
        <button className="tab" aria-current={tab === "add" ? "page" : undefined} onClick={() => go({ name: "add" })}>
          <Icon d={ICON.plus} />
          Add
        </button>
      </nav>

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

function GroceryAdd({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await postJson("/api/grocery", { name });
    if (res.ok) {
      setName("");
      onAdded();
    }
  }
  return (
    <form className="add-line" onSubmit={submit}>
      <input placeholder="Add to the list" aria-label="Add to the list" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="primary" type="submit">
        Add
      </button>
    </form>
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
    const base = data.clamped
      ? `You only had ${fmt(item.quantity)} ${item.unit}. ${item.name} is now at 0.`
      : `Used ${amount} ${item.unit} of ${item.name}.`;
    onChanged(data.addedToList ? `${base} Added to your grocery list.` : base);
  }

  async function setQuantity(e: React.FormEvent) {
    e.preventDefault();
    const res = await postJson(`/api/items/${item.id}`, { quantity: Number(setTo) }, "PATCH");
    if (!res.ok) return setError("Enter a quantity of zero or more.");
    onChanged(
      Number(setTo) === 0
        ? `${item.name} is at 0. Added to your grocery list.`
        : `${item.name} set to ${setTo} ${item.unit}.`,
    );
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
