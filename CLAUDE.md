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
- **Identify the user from the `cf-access-authenticated-user-email` header** via `lib/user.ts`. Do not build a login.
- **Keep dependencies few.** Prefer what is already installed.
- **Line endings are LF.** `.gitattributes` enforces it. A CRLF in the Dockerfile breaks the container.

## Deploy target

Home server `owensfamily`: Docker behind a Cloudflare Tunnel. GitHub Actions builds the image to GHCR on every push to `main`, and Watchtower pulls it. See `docker-compose.example.yml` and the Deploy section of `docs/PLAN.md`. Do not add TLS, a reverse proxy, or port mappings to the app.

## Style

Plain, short UI text. Mobile first: 44px tap targets, safe-area insets, no hover-only controls. Test layouts at 390px wide.
