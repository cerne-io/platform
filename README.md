# Cerne OSS

Self-hosted platform based on participatory narrative inquiry (PNI) powered by
Node.js, Hono, and embedded PGlite—runnable as a desktop app, via npx, or in a
single Docker container. Design story instruments, collect anonymous narratives,
analyze slider/triangle patterns, and share read-only dashboards without
external databases, queues, or SaaS dependencies—with an optional
OpenAI-compatible AI endpoint (cloud or local) for facilitator-triggered helpers
such as instrument design, translation, and sentiment grouping.

> **Looking for managed hosting or semantic clustering?** **Cerne OSS** is the
> self-hosted, single-workspace edition. For multi-user workspaces, managed
> cloud hosting, and automated semantic clustering, visit
> **[cerne.io](https://cerne.io)**.

## Key Features & Privacy

- **Story Instruments & Sensemaking:** Build structured story prompts paired
  with custom sliders, triangles, and multiple-choice signifiers, then filter
  and explore narrative patterns locally in SQL and the UI.
- **Structural Respondent Anonymity:** Public forms and AI-assisted interviews
  enforce zero-identifier collection (no IP addresses, `User-Agent` headers, or
  tracking cookies persisted) and truncate all public timestamps to
  `00:00:00 UTC`. See **[FEATURES.md](FEATURES.md)** for full technical details.
- **Zero Automatic Story Transmission:** Stories remain strictly inside your
  local PGlite database. No story data is ever sent to an LLM automatically or
  in the background; `/chat/completions` calls occur **only** when a facilitator
  explicitly runs an optional helper (e.g., drafting prompts in the Design
  Assistant, or manually running translation or sentiment grouping on selected
  text).
- **Bring Your Own LLM (Cloud or Local):** Optional OpenAI-compatible
  `/chat/completions` integration configurable at runtime in `/settings`. Leave
  unconfigured to run 100% offline with zero AI calls, or point `LLM_BASE_URL`
  to a local runtime (Ollama, LM Studio) so even optional AI helpers never leave
  your machine.

## Architecture

- **Frontend:** React 18 + Vite SPA served statically by Node
- **Backend:** Hono HTTP server ([server/index.ts](server/index.ts)) exposing
  `/api/health`, `/api/auth/*`, `/api/db/*`, `/api/rpc/*`, `/api/public/*`,
  `/api/settings/*`, and `/api/ai/*`
- **Database:** Embedded PGlite Postgres persisted on disk under `DATA_DIR`
  (defaults to `./data/pgdata` locally and `/data/pgdata` in Docker)
- **AI:** Optional, facilitator-triggered OpenAI-compatible `/chat/completions`
  client configurable at runtime in `/settings` (disabled by default; used only
  when manually invoked for instrument design or text helpers—never for
  background ingestion or storage)
- **Desktop Wrapper:** Electron system-tray app (`desktop/`) bundling the local
  server and PGlite for zero-setup workshop sessions on macOS, Windows, and
  Linux

## Desktop App (Workshop Mode)

Run Cerne locally with zero terminal or Docker setup—ideal for live workshops,
offline sessions, or quick local evaluation. The desktop app runs in your menu
bar / system tray and bundles the Node.js server and embedded PGlite database.

| Platform                  | Download                                                                                                         | Notes                                                         |
| :------------------------ | :--------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| **macOS** (Apple Silicon) | [Cerne-macOS-arm64.dmg](https://github.com/Cerne-io/platform/releases/latest/download/Cerne-macOS-arm64.dmg)     | Drag to Applications                                          |
| **Windows** (64-bit)      | [Cerne-Windows-Setup.exe](https://github.com/Cerne-io/platform/releases/latest/download/Cerne-Windows-Setup.exe) | Click _More info → Run anyway_ if SmartScreen prompts         |
| **Linux** (Debian/Ubuntu) | [Cerne-Linux_amd64.deb](https://github.com/Cerne-io/platform/releases/latest/download/Cerne-Linux_amd64.deb)     | Install via `sudo apt install ./Cerne-Linux_amd64.deb`        |
| **Linux** (Universal)     | [Cerne-Linux.AppImage](https://github.com/Cerne-io/platform/releases/latest/download/Cerne-Linux.AppImage)       | Run `chmod +x Cerne-Linux.AppImage && ./Cerne-Linux.AppImage` |

- **How it works:** Launch Cerne, click the tray icon to open the workspace at
  `http://127.0.0.1:3000`, and copy the auto-generated admin password from the
  tray menu.
- **Ubuntu 24.04+ AppImage note:** Prefer the `.deb` package on Ubuntu. If using
  the `.AppImage`, you may need `libfuse2t64` (or `--appimage-extract-and-run`)
  and `--no-sandbox` due to AppArmor user-namespace restrictions.
- **Where data is stored:**
  - **macOS:** `~/Library/Application Support/cerne-desktop`
  - **Windows:** `%APPDATA%\cerne-desktop`
  - **Linux:** `~/.config/cerne-desktop`

## Run Locally (No Docker)

Requires **Node.js 20+**. Run a single command in your terminal—no repo clone,
database setup, or API keys required:

```bash
npx @cerne-io/platform
```

- Opens at `http://127.0.0.1:3000` and stores your embedded PGlite database in
  `~/.cerne/pgdata`.
- Prints an auto-generated `ADMIN_PASSWORD` in your terminal for the session.
- Works 100% offline out of the box (pass `LLM_API_KEY` / `LLM_BASE_URL` for
  optional OpenAI-compatible AI features).

To keep a fixed password or customize the port and data folder:

```bash
ADMIN_PASSWORD="your-strong-password" npx @cerne-io/platform --port 8080 --data-dir ./my-cerne-data
```

## Quick Start (Docker Compose)

1. Copy the example environment file and set a strong workspace password:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set `ADMIN_PASSWORD`.

2. Pull the pre-built image and start the container:
   ```bash
   docker compose up -d
   ```

3. Open [http://localhost:3000](http://localhost:3000), unlock the workspace
   with `ADMIN_PASSWORD`, and explore the pre-seeded sample project
   (`Team Onboarding Retrospective`).

Or test it in one command without cloning the repo:

```bash
docker run -d \
  --name cerne-oss \
  -p 3000:3000 \
  -e ADMIN_PASSWORD="replace-with-strong-password" \
  -v cerne_data:/data \
  ghcr.io/cerne-io/platform:latest
```

Database files are persisted in `./cerne-data` (mounted at `/data` inside the
container). For an interactive AI Deployment Advisor prompt, Linux volume
permissions (`chown`), reverse-proxy setup, and backup/upgrade commands, see
[SELF_HOSTING.md](SELF_HOSTING.md).

## Local Development

Requirements: Node.js 22+ and npm.

1. Install dependencies:
   ```bash
   npm install
   ```

2. Run the backend and Vite dev server in separate terminals:
   ```bash
   npm run dev:server
   npm run dev
   ```
   Vite runs on [http://localhost:8080](http://localhost:8080) and proxies
   `/api/*` to the backend on port `3000`. Without `ADMIN_PASSWORD` set locally
   (`NODE_ENV !== production`), the dev workspace unlocks automatically; set
   `ADMIN_PASSWORD` in `.env` to test the unlock screen locally.

### Browser Debug Logs (Production)

Production builds keep verbose browser debug logs off by default (only
critical sanitized errors and warnings are emitted). To temporarily enable
verbose logs in an unlocked workspace, run in the browser DevTools Console:

```js
localStorage.setItem("cerne_debug_logs", "true");
```

To disable them again:

```js
localStorage.removeItem("cerne_debug_logs");
```

The flag is cleared automatically when you click **Lock Workspace**, sensitive
fields and tokens remain redacted in production, and debug logs are always
disabled on public routes (`/submit-story/*`, `/interview/*`,
`/public-dashboard/*`).

For Electron desktop wrapper development, local packaging, and release
guidelines, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Cloud Deployment (Single Container)

Three single-instance deployment manifests are included:

- **Railway:** [railway.toml](railway.toml) — attach a Railway Volume mounted at
  `/data`, set `ADMIN_PASSWORD`, and set `TRUST_PROXY=true`.
- **Render Blueprint:** [render.yaml](render.yaml) — provisions a Docker web
  service with a 1 GB disk mounted at `/data`, auto-generated `ADMIN_PASSWORD`
  and `SESSION_SECRET`, and `TRUST_PROXY=true`.
- **Fly.io:** [fly.toml](fly.toml) — run `fly launch --no-deploy`, create a
  `cerne_data` volume (`fly volumes create cerne_data --size 1`), set
  `fly secrets set ADMIN_PASSWORD=...`, and run `fly deploy`.

> **Important:** Because PGlite uses embedded single-writer storage, keep
> deployments pinned to **1 replica / 1 machine** and mount persistent storage
> at `/data` (with `DATA_DIR=/data/pgdata`).

## Environment Variables

| Variable                      | Default                                  | Description                                                                                                                             |
| :---------------------------- | :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `ADMIN_PASSWORD`              | _(unset)_                                | Required in `NODE_ENV=production` to unlock the workspace; production fails closed if omitted.                                          |
| `ALLOW_UNAUTHENTICATED_ADMIN` | `false`                                  | Set `true` only if intentionally running behind an external auth proxy without `ADMIN_PASSWORD`.                                        |
| `SESSION_SECRET`              | _(auto-generated)_                       | Optional override for HMAC session signing; if omitted, persisted in PGlite on first boot.                                              |
| `PORT`                        | `3000`                                   | HTTP listen port.                                                                                                                       |
| `DATA_DIR`                    | `./data/pgdata` (Docker: `/data/pgdata`) | Directory where PGlite persists Postgres data.                                                                                          |
| `SEED_SAMPLE_PROJECT`         | `true`                                   | Seeds `Team Onboarding Retrospective` and a starter template on an empty database (`false` skips sample projects; prompts always seed). |
| `TRUST_PROXY`                 | `false`                                  | Set `true` behind Railway, Render, Fly.io, Caddy, or Nginx so `X-Forwarded-Proto` and client IP headers are honored.                    |
| `LLM_API_KEY`                 | _(unset)_                                | Optional default API key (can be set/masked/encrypted at runtime under `/settings`).                                                    |
| `LLM_BASE_URL`                | `https://api.openai.com/v1`              | Default OpenAI-compatible API base URL (optional key when pointing to local Ollama/LM Studio).                                          |
| `LLM_MODEL`                   | `gpt-4o-mini`                            | Default chat completion model.                                                                                                          |

## Scripts & Verification

```bash
npm run typecheck   # TypeScript checks across src/ and server/
npm run lint        # ESLint
npm run build       # Build Vite SPA (dist/) + Hono server (dist-server/)
npm run test        # Vitest unit & PGlite server integration tests
npm run test:e2e    # Headless Chromium smoke suite against built bundle
```

## Code Signing

Windows desktop installers are currently unsigned, so Windows SmartScreen will
display a warning on first launch. Click **More info → Run anyway** to proceed
with installation.

## Trademark Notice

"Cerne" is a trademark of Hosting Learning LLC. See
[TRADEMARKS.md](TRADEMARKS.md).

## License

Apache License Version 2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Acknowledgments

We would like to acknowledge the work on PNI (Participatory Narrative Inquiry)
by Cynthia F. Kurtz ([cfkurtz.com](https://cfkurtz.com/)), her opus "Working
with Stories" ([workingwithstories.org](https://www.workingwithstories.org/)),
and the work (together with Paul D. Fernhout) on the open source NarraFirma™
application that you can find at
[github.com/pdfernhout/narrafirma](https://github.com/pdfernhout/narrafirma).
