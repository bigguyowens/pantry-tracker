# Pantry Tracker

Pantry inventory for two people. Scan groceries in, log what you use by project, check stock from anywhere.

See [`docs/PLAN.md`](docs/PLAN.md) for the roadmap and [`CLAUDE.md`](CLAUDE.md) for working rules.

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:3000. The database is created at `./data/pantry.db`.

Camera scanning needs HTTPS or localhost. On a phone, use the deployed URL.

## Environment variables

See `.env.example`. Phase 1 needs only `DATA_DIR` (and `DEV_USER` for local dev).

## Install on iPhone

Open the site in Safari, tap Share, then Add to Home Screen.

## Deploy

Pushes to `main` build `ghcr.io/bigguyowens/pantry-tracker:latest`. The home server pulls it automatically. Expected hostname: a `treemud.dev` subdomain behind Cloudflare Access. Stack example: `docker-compose.example.yml`.
