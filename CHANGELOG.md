# Changelog

All notable changes to **Cerne OSS** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.4.0] - 2026-12-27

### Added
- **Light / Dark / System Mode:** Added an Appearance theme switcher under Workspace Settings (`Light`, `Dark`, `System`) with live OS appearance tracking, a CSP-safe flash-free startup script (`public/theme-init.js`), and dark-mode `color-scheme`/border styling while keeping public forms and shared dashboards in light mode.
- **`.cerne` Export Dialog & Template Metadata:** Added an interactive export dialog with template metadata support when exporting reusable `.cerne` project designs.
- **Opt-In Browser Debug Logging:** Added production browser debug log opt-in with automatic cleanup on logout.

### Changed
- **Codebase & Cache Cleanup:** Removed legacy cache utilities, simplified the form appearance editor and chart CSV export helpers, and deduplicated story submission handling.
- **Desktop Release Pipeline:** Added npm registry propagation polling before desktop installer builds, pinned stable installer artifact names, and configured GitHub Releases publishing and `workflow_dispatch`.

### Fixed
- **Skipped Responses & CSV Exports:** Handled skipped slider/triangle responses accurately in CSV exports and API calls, and guarded CSV export values against formula injection.
- **Empty Signifier Sync & Dashboard Visibility:** Fixed syncing empty slider/triangle signifier lists and hiding disabled questions on the Dashboard.
- **Session Secret Rotation:** Handled session secret rotation gracefully when reading encrypted stored data.

### Security
- **Sentiment Endpoint Auth:** Secured sentiment API endpoints behind admin authentication and hardened form import/export checks.

## [2.3.0] - 2026-12-25

### Added
- **Portable `.cerne` Form Format:** Export and import reusable story form designs via the UI, `/api/forms/import`, and desktop double-click file association (`.cerne`).
- **Desktop Startup & Packaging Polish:** Added automatic port fallback with plain-English startup error dialogs and cross-platform GitHub Actions build/release workflows for macOS, Windows, and Linux.
- **Dynamic CSV Signifier Columns:** CSV export and import now preserve 4th+ slider and triangle questions dynamically (and safely handle sparse high-numbered headers).

### Changed
- **Atomic Form Publishing & CSV Story Import:** Form Builder publishing now writes atomically through `POST /api/forms/publish` (with question validation, template protection, and `localStorage` cache invalidation), and CSV story imports run transactionally via `POST /api/db/submit-story` with decimal triangle coordinate rounding, score clamping, and story `Date` preservation.
- **Public Dashboard Query Performance:** Rewrote `get_public_dashboard_data` using pre-aggregated CTEs with deterministic ordering (`created_at DESC, id ASC`) capped at the 2,000 newest stories to stay within 256 MB containers.
- **Codebase Cleanup:** Removed dead sync/URL helpers, unused benchmark scripts, and unused `@tailwindcss/typography` dependency.

### Fixed
- **Embedded Public Dashboards:** Allowed `<iframe>` embedding on `/public-dashboard/*` (`frame-ancestors *`) while keeping `X-Frame-Options: DENY` and `frame-ancestors 'none'` on all admin routes.
- **Linux (Wayland) Desktop Tray:** Added a fallback dialog when clicking **Copy Admin Password** from the system tray so users can view or copy the admin password even when Wayland blocks unfocused clipboard writes.
- **Desktop Workshop Tunnel Proxy Trust:** Enabled `TRUST_PROXY=true` in the desktop wrapper so Cloudflare Quick Tunnel traffic preserves per-participant rate limits and sets `Secure` session cookies over HTTPS.

### Security
- **Loopback Bind Default:** Local CLI, dev, and desktop servers now bind to `127.0.0.1` by default instead of `0.0.0.0` (`Dockerfile` and `docker-compose.yml` explicitly set `HOST=0.0.0.0`; bare-metal LAN/VPS deployments running `npx` or `node dist-server/index.js` directly can pass `HOST=0.0.0.0`).
- **Public AI Rate Limit:** Separated `/api/ai/interviewer` and `/api/ai/sentiment` onto a dedicated `20/min/IP` rate limiter instead of sharing the `600/min/IP` public RPC limiter.
- **Logout CSRF Guard:** Blocked cross-origin browser `POST /api/auth/logout` requests with `403`.
- **Self-Hosted `.well-known` Cleanup:** Removed leftover SaaS domain-verification files from `public/.well-known/`.

## [2.2.0] - 2026-12-19

### Added
- **Desktop App (Workshop Mode):** Introduced Electron system-tray installers bundling the Node.js/Hono server and embedded PGlite database for zero-setup local sessions:
  - macOS (Apple Silicon): `Cerne-macOS-arm64.dmg`
  - Windows (64-bit): `Cerne-Windows-Setup.exe`
  - Linux (Debian/Ubuntu): `Cerne-Linux_amd64.deb`
  - Linux (Universal): `Cerne-Linux.AppImage`
- **Documentation:** Added desktop installation instructions in `README.md`, a workshop-mode callout in `SELF_HOSTING.md`, and developer/packaging guidelines in `CONTRIBUTING.md`.

### Known Issues
- **Windows SmartScreen:** The Windows installer is currently unsigned, so SmartScreen will show a warning on first launch; click **More info → Run anyway** to proceed.
- **Linux (Wayland):** Clicking **Copy Admin Password** from the system tray may silently fail on Wayland sessions. As a workaround in `v2.2.0`, read the generated password from `~/.config/cerne-desktop/admin-password`.
- **Ubuntu 24.04+ AppImage:** Prefer the `.deb` package on Ubuntu. Running the `.AppImage` may require `libfuse2t64` (or `--appimage-extract-and-run`) and `--no-sandbox`.
