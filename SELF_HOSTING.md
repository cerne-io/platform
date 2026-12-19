# Self-Hosting Cerne OSS

Cerne OSS runs as a single Docker container (`node:22-slim`, running as
`USER node`) with Hono, an embedded PGlite database (`DATA_DIR=/data/pgdata`),
and optional Bring-Your-Own-LLM (BYO-LLM) support. Because PGlite is embedded
inside the container's `/data` volume, you do not need to provision or manage a
separate PostgreSQL server.

> **Important architectural note:** Embedded PGlite is single-writer. Keep your
> deployment scaled to **1 container / 1 replica**.

> **Just running a live workshop or local session?** Skip server setup and use
> the zero-config
> **[Desktop App (Workshop Mode)](README.md#desktop-app-workshop-mode)**
> instead.

---

## Option A: Get a Tailored Hosting Plan First (Recommended for New Setups)

If you are deciding where to host (Railway, Render, Fly.io, Coolify, or a raw
VPS) or want step-by-step instructions tailored to your comfort level, copy the
prompt below into any AI assistant (Gemini, ChatGPT, Claude):

<details>
<summary><strong>Click to expand & copy the AI Deployment Advisor Prompt</strong></summary>

```markdown
I want to self-host Cerne OSS (https://github.com/Cerne-io/platform), an
open-source narrative inquiry platform built as a single Docker container
(`ghcr.io/cerne-io/platform:latest`, `node:22-slim`, running as `USER node`)
with Hono, embedded PGlite (`DATA_DIR=/data/pgdata`), and optional
Bring-Your-Own-LLM (BYO-LLM) support.

Act as my infrastructure advisor and help me plan my deployment. Walk me through
this in two steps:

### Step 1: Audit What I Need & Ask Me 4 Quick Questions

Briefly confirm the baseline requirements to run Cerne OSS smoothly:

- **Compute & Storage:** A Linux server or container host with 1–2 vCPUs, **1 GB
  (`--max-old-space-size=256`; pre-built multi-arch images are pulled from
  `ghcr.io/cerne-io/platform:latest` so no on-server build is needed), and
  persistent disk storage mapped to `/data` (via `./cerne-data:/data` or a
  persistent volume so PGlite at `/data/pgdata` survives container restarts and
  matches `USER node` permissions). Keep replicas set to **1** (PGlite is
  single-writer).
- **Domain & HTTPS:** A custom domain or subdomain with automatic SSL/TLS
  termination (required for secure admin/participant sessions and
  microphone/voice features if used).
- **Required Admin Secret & Optional `.env`:** In `NODE_ENV=production`,
  **`ADMIN_PASSWORD` is required** (the server fails closed if unset). Copy
  `.env.example` to `.env` or set variables directly in your host UI (Compose
  treats `.env` as `required: false`). Internal container `PORT` stays pinned to
  `3000`, while host port mapping can be customized via `${PORT:-3000}:3000`. If
  putting a reverse proxy (Caddy, Nginx, Cloudflare Tunnel) in front of the
  container, set `TRUST_PROXY=true`.
- **Optional LLM Provider (OpenAI-Compatible):** Leave `LLM_API_KEY` blank to
  run 100% offline with zero external API calls, or configure an
  OpenAI-compatible `/chat/completions` endpoint (such as OpenAI, OpenRouter,
  Ollama, or LM Studio) for AI-assisted design and synthesis features.
- **Health Checks & Backups:** Monitoring `/api/health` (which verifies both
  HTTP responsiveness and PGlite `SELECT 1` connectivity) and periodically
  backing up `./cerne-data`.

Then, before recommending a setup, ask me these 4 questions:

1. **Comfort level:** Do I prefer a click-to-deploy PaaS (like Railway, Render,
   or Fly.io), a managed VPS with a UI (like Coolify on Hetzner/DigitalOcean),
   or raw `docker compose up -d` over SSH?
2. **Expected scale:** Is this just for personal testing, a small consulting
   team, or a live project with hundreds of participants?
3. **LLM preference:** Do I want to run completely offline without an LLM, use a
   commercial OpenAI-compatible API (OpenAI/OpenRouter), or use a local model
   (Ollama/LM Studio)?
4. **Domain:** Do I already own a domain name I can point to this server?

### Step 2: Recommend My Stack & Give Me the Setup Steps

Once I reply with my answers, give me:

1. **Your top 2 hosting recommendations** tailored to my comfort level and
   budget (with estimated monthly costs).
2. **A checklist of everything I need to grab** (accounts, `ADMIN_PASSWORD`,
   optional LLM credentials, DNS records) before starting.
3. **The exact setup and deployment commands** using the repository's
   `docker-compose.yml` and `.env.example`, including:
   - Ensuring `./cerne-data` permissions work cleanly with `USER node`
     (UID 1000) on Linux hosts.
   - Setting `ADMIN_PASSWORD` (and `TRUST_PROXY=true` if behind a reverse
     proxy).
   - Setting up HTTPS reverse proxy routing to port `3000`, keeping replicas at
     1, and verifying `/api/health`.
   - Running a safe backup command (`cp -r ./cerne-data ...`) before container
     updates.
```

</details>

---

## Option B: Direct Docker Compose Quickstart (VPS / Local)

If you already have a Linux VPS or local machine with Docker installed, clone
the repository and launch Cerne OSS directly:

```bash
# 1. Clone the repository
git clone https://github.com/Cerne-io/platform.git
cd platform

# 2. Create your environment file and set a strong ADMIN_PASSWORD
# REQUIRED: Edit .env and replace ADMIN_PASSWORD (the server fails closed if unset,
#           and .env.example ships with a placeholder password)
# OPTIONAL: Set LLM_API_KEY / LLM_BASE_URL for an OpenAI-compatible endpoint (OpenAI, OpenRouter, Ollama, LM Studio),
#           or leave blank to run 100% offline.
cp .env.example .env
${EDITOR:-nano} .env

# 3. Create the persistent data directory with permissions matching container USER node (UID 1000)
mkdir -p ./cerne-data
chown -R 1000:1000 ./cerne-data

# 4. Pull the pre-built image and start the container in the background (1 replica only)
docker compose up -d

# 5. Verify both HTTP and PGlite database readiness
curl -f http://127.0.0.1:3000/api/health
```

- **Customizing the host port:** Internal container `PORT` stays pinned to
  `3000`. To expose a different host port (e.g., `8080`), set `PORT=8080` in
  `.env`—Compose maps `${PORT:-3000}:3000` automatically.
- **Production HTTPS & Reverse Proxies:** In production, place a reverse proxy
  (such as Caddy, Nginx, or Cloudflare Tunnel) in front of `127.0.0.1:3000` to
  terminate TLS, and set `TRUST_PROXY=true` in `.env`.

---

## Option C: Run Locally Without Docker (`npx`)

If you want to evaluate Cerne OSS or run an offline workshop on macOS, Windows,
or Linux without installing Docker, use the npm CLI (requires **Node.js 20+**):

```bash
npx @cerne-io/platform
```

On startup, the CLI automatically:

1. Creates a persistent PGlite directory at `~/.cerne/pgdata`.
2. Generates a temporary `ADMIN_PASSWORD` and prints it in your terminal (unless
   `ADMIN_PASSWORD` is already set in your environment).
3. Starts the server at `http://127.0.0.1:3000`.

### CLI Options & Environment Variables

```bash
# Keep a fixed admin password across restarts (macOS / Linux)
ADMIN_PASSWORD="your-strong-password" npx @cerne-io/platform

# Custom port and data directory
npx @cerne-io/platform --port 8080 --data-dir ./cerne-local-data

# View all options
npx @cerne-io/platform --help
```

- **Backups:** Stop the server (`Ctrl+C`) and copy `~/.cerne/pgdata` (or your
  custom `--data-dir`).
- **Upgrading:** Run `npx @cerne-io/platform@latest` to pull the newest release
  while keeping your existing `~/.cerne/pgdata` intact.

---

## Backups & Safe Upgrades

All application state and embedded PGlite database files live inside
`./cerne-data` (mounted to `/data` inside the container). Always snapshot this
directory before pulling updates:

```bash
# 1. Stop the container cleanly so PGlite flushes pending writes
docker compose stop cerne

# 2. Create a timestamped backup of your persistent data folder
cp -r ./cerne-data "./cerne-data-backup-$(date +%Y%m%d-%H%M%S)"

# 3. Pull the latest image and restart
docker compose pull
docker compose up -d

# 4. Confirm the upgraded instance passes health checks
curl -f http://127.0.0.1:3000/api/health
```
