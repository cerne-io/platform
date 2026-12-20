# Changelog

All notable changes to **Cerne OSS** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- **Linux (Wayland) Desktop Tray:** Added a fallback dialog when clicking **Copy Admin Password** from the system tray so users can view or copy the admin password even when Wayland blocks unfocused clipboard writes.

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
