# Pantry Tracker

Personal pantry inventory PWA for Mike and Kelen. Read `docs/PLAN.md` for goals, phases, and decisions. Work one phase at a time.

## Commands

- `npm run dev`: dev server on 0.0.0.0:3000. Data goes to `./data/` (gitignored).
- `npm test`: Vitest, runs against in-memory SQLite (`DB_PATH=:memory:`).
- `npm run lint`: `tsc --noEmit`.
- `npm run build`: production build (standalone output).

## Layout

- `src/lib/db.ts`: all SQLite access. Add queries here, not in route files.
- `src/app/api/**`: thin route handlers. Validate with zod, call `lib/db`, return JSON.
- `src/components/`: client components. `Scanner.tsx` is the ZXing camera scanner.
- `tests/`: Vitest tests.

## Rules

- **Pin TypeScript to 5.x.** TypeScript 7 breaks Next 15's path alias resolution.
- **Config is `next.config.mjs`**, not `.ts`.
- **No secrets in the repo.** Every env var goes in `.env.example` with a one-line purpose.
- **All state lives under `DATA_DIR`.** The container filesystem is disposable.
- **Bind to 0.0.0.0** and listen on port 3000 inside the container. No host port mapping.
- **Use `node:22-slim`, not alpine.** better-sqlite3 uses glibc prebuilds.
- **Parsed AI output is never saved without a review step.** Receipts, photos, and voice all show a confirm screen first.
- **Auth is Cloudflare Access plus `src/middleware.ts`.** The middleware verifies the Access token on every request and fails closed in production when `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` are unset. `lib/user.ts` reads the verified email from `x-pantry-user`, which clients cannot set. Do not build a login. Keep `/api/health` open and nothing else.
- **Photo and receipt reading** goes through `lib/vision.ts` (forced tool call to the Claude API) and `lib/ingest.ts` (cleans the model's output). Mock `fetch` in tests. Never log request bodies or the API key.
- **On Mike's Windows desktop `NODE_ENV=production` is set globally.** Run `Remove-Item Env:NODE_ENV` and `npm install --include=dev` before working, or dev tools are skipped.
- **Keep dependencies few.** Prefer what is already installed.
- **Line endings are LF.** `.gitattributes` enforces it. A CRLF in the Dockerfile breaks the container.

## Deploy target

Home server `owensfamily`: Docker behind a Cloudflare Tunnel. GitHub Actions builds the image to GHCR on every push to `main`, and Watchtower pulls it. See `docker-compose.example.yml` and the Deploy section of `docs/PLAN.md`. Do not add TLS, a reverse proxy, or port mappings to the app.

## Style

Plain, short UI text. Mobile first: 44px tap targets, safe-area insets, no hover-only controls. Test layouts at 390px wide.
