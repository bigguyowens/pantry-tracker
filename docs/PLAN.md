# Pantry Tracker: Build Plan

A personal pantry inventory app for two users (Mike and Kelen), all on iPhone. It runs on the home server and works from anywhere.

## Goals

1. **Get groceries in fast.** Scan a barcode, photograph items, or photograph a receipt.
2. **Log usage by voice.** Say "used two cups of flour on the bread project" and the app deducts it and tags the project.
3. **Check inventory from anywhere.** Same URL on a phone or desktop, behind a login.

## Decisions already made

| Decision | Choice | Why |
|---|---|---|
| App type | Installable web app (PWA) | One codebase for iPhone and desktop. Camera and mic work in Safari standalone mode. |
| Framework | Next.js 15, App Router, TypeScript | Matches the existing Next.js apps on the server. |
| Database | SQLite via better-sqlite3, file in `DATA_DIR` | Two users. No separate DB service. Easy to back up. |
| Auth | Cloudflare Access (email one-time code), verified in the app | No password system to build. `src/middleware.ts` checks the Access token on every request and refuses everything in production until `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are set. |
| Barcode scanning | `@zxing/browser` | Safari has no `BarcodeDetector`. |
| Product lookup | Open Food Facts API | Free, no key. |
| Receipts and photos (Phase 2) | Claude API vision, structured JSON out | Reads messy receipts better than classic OCR. |
| Voice (Phase 3) | Record audio in the app, transcribe on the server, parse with Claude | Safari's built-in speech recognition is unreliable. |
| Hosting | Docker image on GHCR, auto-deployed by Watchtower | Server contract is in `CLAUDE.md`. |

## Data model

- `items`: id, name, brand, barcode, quantity (REAL), unit, location, timestamps.
- `usage_log`: id, item_id, amount, unit, project, note, user (email), created_at.

Rule: a repeat scan of the same barcode in the same unit adds to the existing row.

**Units are the hard part.** Phase 1 stores one unit per item and requires usage in that unit. Phase 3 adds conversions (cup to tbsp, oz to lb, g to kg) so "used 3 tablespoons" works against an item stored in cups. Design the conversion table before building voice.

## Phases

### Phase 1: Core (done in the initial commit)
- Add item by form or barcode scan with Open Food Facts lookup.
- Inventory list grouped by location, search, delete.
- "Use" action that subtracts stock and logs the project.
- Per-project usage totals.
- Dockerfile, GHCR workflow, PWA manifest and icons.

UI pass done: inventory first, bottom sheets instead of browser pop-ups, one card per project.

Remembered scans: every item added with a barcode is saved in the `products` table (name, brand, unit, location). `/api/lookup` checks it before Open Food Facts, so a product you named once is found on every later scan. On a miss, the add form offers an opt-in "Take a picture of the label" button (`kind=label` on `/api/ingest`). It fills the form only; nothing is saved until Add.

**Left to verify on a real phone:** camera permission prompt, scanning in Safari standalone mode, Add to Home Screen.

### Phase 2: Photos and receipts (built, not yet tried with a real key)
- `POST /api/ingest` takes an image and a kind (`receipt` or `photo`), calls Claude with automatic tool choice (Sonnet 5.5 rejects a forced `tool_choice`, so the prompt asks for the tool), and returns `{items, note}`. It saves nothing. A third kind, `label`, reads one product label to fill the Add form after a barcode miss.
- Scans are remembered in a `products` table keyed by normalized barcode (UPC-A and EAN-13 match). Lookup order: saved products, then Open Food Facts. The Open Food Facts front photo is stored on the item and the product.
- The UI uses Archivo, a yellow scan button, one colored bar per storage place, and product photos (or a letter tile). Icons come from `node scripts/make-icons.mjs`.
- Review screen: the parsed list is editable. Fix names, amounts, units, and locations, drop wrong rows, then add. Never auto-save.
- Images are shrunk in the browser to 1600px on the long edge before upload.
- Env: `ANTHROPIC_API_KEY` (required), `ANTHROPIC_MODEL` (optional, default `claude-sonnet-5-5`).
- Tested with a mocked API only. First real receipt will show how well store abbreviations come out. Tune the prompt in `lib/vision.ts`.

### Phase 3: Voice and units
- Mic button records audio (MediaRecorder). `POST /api/voice` transcribes it.
- Claude parses the text into `{item, amount, unit, project}` against the current inventory list. Fuzzy-match item names ("the flour" to "King Arthur Flour").
- Confirm screen before deducting: "Use 2 cup of Flour for bread?"
- Unit conversion table with tests.
- Siri Shortcut that dictates and posts to the same endpoint, for hands-free use.
- A project view: totals per project, per item, over time.

### Phase 4: Nice to have
- Low-stock list and a shopping list.
- Expiration dates.
- Restock suggestions from usage rate.
- Nightly SQLite backup to a second location.

## Deploy contract (home server)

- Public hostname is a subdomain on `treemud.dev`. Added at deploy time, not in code.
- Image: `ghcr.io/bigguyowens/pantry-tracker:latest`. Pushes to `main` build it. Watchtower redeploys within about 5 minutes.
- Data bind mount: `/srv/apps/pantry-data` to `/data`. Env file: `/srv/apps/pantry/.env`.
- Gate the hostname with a Cloudflare Access email allow-list (Mike and Kelen). Do not add the tunnel hostname until the Access application exists.
- Copy the application's AUD tag and the team domain into the server `.env` as `CF_ACCESS_AUD` and `CF_ACCESS_TEAM_DOMAIN`. Until then the container runs but returns 503 for everything except `/api/health`.
- Example stack: `docker-compose.example.yml`.

## Definition of done per phase

- `npm run lint`, `npm test`, and `npm run build` all pass.
- New behavior has tests where logic is involved (DB, parsing, unit conversion).
- Any new env var is added to `.env.example`.
- Tried once on an iPhone in Safari, installed to the Home Screen.
