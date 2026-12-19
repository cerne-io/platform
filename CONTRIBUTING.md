# Contributing to Cerne OSS

Thank you for contributing to **Cerne OSS**. This guide covers local
development, testing, packaging, and releases for both the web platform (repo
root) and the Electron desktop wrapper (`desktop/`).

For user-facing setup, Docker deployment, and environment variables, see
[README.md](README.md) and [SELF_HOSTING.md](SELF_HOSTING.md).

## 1. Prerequisites

- **Node.js 22+** (matches CI and release workflows in `.github/workflows/`)
- **npm** (bundled with Node.js)
- **Playwright Chromium** (only if running `npm run test:e2e`):
  ```bash
  npx playwright install chromium
  ```
- **Desktop wrapper / `electron-builder` OS dependencies:**
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`) for native
    packaging steps.
  - **Windows:** No extra toolchain is required for standard NSIS builds;
    installing from `desktop/` downloads Electron and `electron-builder`
    binaries automatically.
  - **Linux:** On Debian/Ubuntu, install standard packaging libraries if
    `AppImage` or `.deb` builds fail (typically `libfuse2t64` or `libfuse2`
    for running AppImages, plus `libgtk-3-0`, `libnss3`, `libasound2t64` /
    `libasound2` for Electron).

## 2. Web & Server Development

The root package (`@cerne-io/platform`) runs the React 18 + Vite frontend
(`src/`), the Hono API server (`server/`), and the embedded PGlite database.

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the backend and frontend dev servers in separate terminals:
   ```bash
   npm run dev:server
   npm run dev
   ```
   - `npm run dev:server` watches `server/index.ts` on `http://localhost:3000`
     and loads `.env` if present (`--env-file-if-exists=.env`).
   - `npm run dev` starts Vite on `http://localhost:8080` and proxies `/api/*`
     to port `3000`.
   - When `NODE_ENV !== production` and `ADMIN_PASSWORD` is unset, the dev
     workspace unlocks automatically. Set `ADMIN_PASSWORD` in `.env` to test
     the unlock screen locally.

3. Run verification checks before opening a pull request:
   ```bash
   npm run typecheck   # tsc across tsconfig.app.json and tsconfig.node.json
   npm run lint        # ESLint
   npm run build       # Build SPA (dist/) and server bundle (dist-server/)
   npm run test        # Vitest unit & PGlite server integration tests
   npm run test:e2e    # Headless Chromium smoke suite (tests/e2e/oss-smoke.mjs)
   ```

   Pull requests targeting `main` run `.github/workflows/ci.yml` (`npm ci`,
   `lint`, `typecheck`, `build`, and `test`).

## 3. Desktop Wrapper Development (`desktop/`)

The desktop wrapper (`cerne-desktop`) is an Electron system-tray app that
starts the Hono + embedded PGlite server on `http://localhost:3000` and opens
it in the default browser.

`desktop/main.js` loads `@cerne-io/platform/server` and its built `dist/` SPA
from `desktop/node_modules/@cerne-io/platform` (installed from the version
declared in `desktop/package.json`).

1. Install desktop dependencies and start the tray app:
   ```bash
   cd desktop
   npm install
   npm start
   ```
   (`npm start` runs `electron .`.)

   > **Tip:** To test local changes to the root web/server code inside the
   > desktop wrapper before publishing a new npm version, run `npm run build`
   > in the repo root and install or link the root package in `desktop/`
   > (without committing the temporary lockfile change).

2. **Local desktop data & resetting between runs:**

   Electron stores the embedded PGlite database (`pgdata/`) and the generated
   `admin-password` file in the OS user data directory:

   | Platform | Path |
   | :--- | :--- |
   | **macOS** | `~/Library/Application Support/cerne-desktop` |
   | **Windows** | `%APPDATA%\cerne-desktop` |
   | **Linux** | `~/.config/cerne-desktop` |

   Quit the Cerne tray app before deleting these directories so PGlite releases
   its database lock, then remove the folder to start fresh on the next launch:

   ```bash
   # macOS
   rm -rf "$HOME/Library/Application Support/cerne-desktop"

   # Linux
   rm -rf "$HOME/.config/cerne-desktop"
   ```

   ```powershell
   # Windows (PowerShell)
   Remove-Item -Recurse -Force "$env:APPDATA\cerne-desktop"
   ```

## 4. Local Packaging (Unsigned Installers)

Run these commands from `desktop/` after `npm install`. Pass
`--publish never` so `electron-builder` does not attempt to upload to GitHub
Releases, and disable macOS code-signing/notarization discovery for local
unsigned builds.

```bash
cd desktop

# macOS (.dmg, Apple Silicon) — unsigned local build
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dmg --arm64 --publish never -c.mac.notarize=false

# Windows (.exe NSIS installer)
npx electron-builder --win nsis --publish never

# Linux (.AppImage and .deb)
npx electron-builder --linux AppImage deb --publish never
```

Note:
- `desktop/package.json` also provides `npm run build:mac`
  (`electron-builder --mac dmg`), which uses the default `mac` config
  (`arm64` + `x64`, hardened runtime, and `notarize: true`).
- All packaged installers and intermediate files are written to
  `desktop/dist/`.
- To smoke-test Windows and Linux installers in GitHub Actions without cutting
  a release, trigger the **Test Desktop Builds** workflow
  (`.github/workflows/test-desktop.yml`) manually via `workflow_dispatch`. It
  builds with `--publish never` and uploads the installers as workflow
  artifacts.

## 5. Release Process & Stable Asset Naming

1. Bump the version in `package.json` (and `desktop/package.json` when
   updating the desktop wrapper) and commit to `main`.
2. Push a matching `v*` semver git tag (e.g., `v2.2.0`):
   ```bash
   git tag v2.2.0
   git push origin v2.2.0
   ```
3. Pushing a `v*.*.*` tag triggers:
   - **`.github/workflows/npm-publish.yml`:** Verifies the tag matches
     `package.json`, runs `typecheck`, `test`, and `build`, publishes
     `@cerne-io/platform` to npm with provenance, and then runs the
     `build-desktop` matrix across `macos-latest`, `windows-latest`, and
     `ubuntu-latest` to build and upload installers to the GitHub
     Release (`--publish always`).
   - **`.github/workflows/docker-publish.yml`:** Builds and pushes multi-arch
     (`linux/amd64`, `linux/arm64`) images to `ghcr.io/cerne-io/platform`.

> **Important — Keep release asset filenames stable:**
> Both `cerne.io/open-source` and [README.md](README.md) link directly to
> `/releases/latest/download/<filename>`. Do **not** rename these release
> assets without updating all download links at the same time:
>
> - `Cerne-macOS-arm64.dmg`
> - `Cerne-Windows-Setup.exe`
> - `Cerne-Linux_amd64.deb`
> - `Cerne-Linux.AppImage`
