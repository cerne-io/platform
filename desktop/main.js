import { app, Tray, Menu, shell, clipboard, nativeImage, dialog, BrowserWindow } from 'electron';
import { bin as cloudflaredBin, install as installCloudflared } from 'cloudflared';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findAvailablePort, formatStartupError } from './startupHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let tray = null;
let server = null;
let serverDataDir = null;
let adminPassword = null;
let isQuitting = false;
let tunnelProcess = null;
let tunnelStatus = 'idle';
let tunnelStartTimer = null;
let tunnelAttemptId = 0;
const PREFERRED_PORT = Number(process.env.PORT || 3000);
let activePort = PREFERRED_PORT;
const MAX_CERNE_FILE_BYTES = 250 * 1024;
const TRYCLOUDFLARE_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
let pendingFilePath = null;

function extractCernePathFromArgv(argv) {
  for (const arg of argv) {
    if (typeof arg !== 'string' || !arg.toLowerCase().endsWith('.cerne')) continue;
    try {
      if (fs.statSync(arg).isFile()) return arg;
    } catch {
      // Ignore non-existent paths or flags
    }
  }
  return null;
}

function openCerneFile(filePath) {
  if (!server || typeof server.queuePendingImport !== 'function') {
    shell.openExternal(`http://localhost:${activePort}/projects`);
    return;
  }
  try {
    const stat = fs.statSync(filePath);
    if (stat.size === 0 || stat.size > MAX_CERNE_FILE_BYTES) {
      dialog.showErrorBox(
        'Cannot Open Project Design',
        stat.size === 0 ? 'The selected file is empty.' : 'File exceeds the 250 KB limit.'
      );
      return;
    }
    const rawText = fs.readFileSync(filePath, 'utf8');
    const token = server.queuePendingImport(rawText);
    shell.openExternal(`http://localhost:${activePort}/projects?importToken=${encodeURIComponent(token)}`);
  } catch (err) {
    dialog.showErrorBox('Cannot Open Project Design', err?.message || String(err));
  }
}

// Register macOS open-file before ready so double-clicking a .cerne file to launch works
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (!filePath || !filePath.toLowerCase().endsWith('.cerne')) return;
  if (server) {
    openCerneFile(filePath);
  } else {
    pendingFilePath = filePath;
  }
});

// Prevent multiple instances: if the user double-clicks the app again, just open the browser
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const filePath = extractCernePathFromArgv(argv);
    if (filePath) {
      if (server) {
        openCerneFile(filePath);
      } else {
        pendingFilePath = filePath;
      }
      return;
    }
    if (!server) return;
    shell.openExternal(`http://localhost:${activePort}`);
  });

  app.whenReady().then(async () => {
    // Hide from the macOS Dock so it behaves purely as a Menu Bar app
    if (process.platform === 'darwin') {
      app.dock.hide();
    }

    try {
      await startCerneServer();
      createTray(server.dataDir);

      // Auto-open the default browser (or import the double-clicked .cerne file)
      const initialFile = pendingFilePath || extractCernePathFromArgv(process.argv);
      pendingFilePath = null;
      if (initialFile) {
        openCerneFile(initialFile);
      } else {
        shell.openExternal(`http://localhost:${activePort}`);
      }
    } catch (err) {
      console.error('Failed to start Cerne server:', err);
      await showStartupErrorDialog(err);
      app.quit();
    }
  });

  // Keep the app alive in the background with no open Electron windows
  app.on('window-all-closed', (e) => {
    e.preventDefault();
  });

  // Cleanly close cloudflared and Hono/PGlite when quitting to prevent orphans or DB locks
  app.on('before-quit', async (e) => {
    stopTunnel();
    if (isQuitting || !server || typeof server.close !== 'function') {
      return;
    }
    e.preventDefault();
    isQuitting = true;
    try {
      await server.close();
    } finally {
      app.quit();
    }
  });
}

function resolveCloudflaredBin() {
  return cloudflaredBin.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');
}

async function ensureCloudflaredBin() {
  const bundled = resolveCloudflaredBin();
  if (fs.existsSync(bundled)) {
    return bundled;
  }

  const userBin = path.join(app.getPath('userData'), 'bin', path.basename(cloudflaredBin));
  if (!fs.existsSync(userBin)) {
    fs.mkdirSync(path.dirname(userBin), { recursive: true });
    await installCloudflared(userBin);
  }
  return userBin;
}

function resetTunnelState() {
  if (tunnelStartTimer) {
    clearTimeout(tunnelStartTimer);
    tunnelStartTimer = null;
  }
  const proc = tunnelProcess;
  tunnelProcess = null;
  tunnelStatus = 'idle';
  server?.setPublicUrl?.(null);
  rebuildTrayMenu();
  return proc;
}

async function startTunnel() {
  if (tunnelStatus !== 'idle' || tunnelProcess) return;

  const attemptId = ++tunnelAttemptId;
  tunnelStatus = 'starting';
  rebuildTrayMenu();

  tunnelStartTimer = setTimeout(() => {
    if (attemptId === tunnelAttemptId && tunnelStatus === 'starting') {
      stopTunnel();
      dialog.showErrorBox(
        'Cloudflare Tunnel Timeout',
        'Could not establish a Cloudflare Quick Tunnel within 45 seconds.'
      );
    }
  }, 45_000);

  let binPath;
  try {
    binPath = await ensureCloudflaredBin();
  } catch (err) {
    if (attemptId === tunnelAttemptId && tunnelStatus === 'starting') {
      resetTunnelState();
      dialog.showErrorBox('Cloudflare Tunnel Error', err?.message || String(err));
    }
    return;
  }

  if (isQuitting || attemptId !== tunnelAttemptId || tunnelStatus !== 'starting') return;

  const proc = spawn(
    binPath,
    ['tunnel', '--url', `http://127.0.0.1:${activePort}`],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  tunnelProcess = proc;
  let lastErrorLine = '';
  let outputBuffer = '';

  const handleOutput = (chunk) => {
    if (proc !== tunnelProcess) return;
    const text = chunk.toString('utf8');
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length > 0) {
      lastErrorLine = lines[lines.length - 1];
    }

    if (tunnelStatus !== 'starting') return;
    outputBuffer = (outputBuffer + text).slice(-4096);
    const match = outputBuffer.match(TRYCLOUDFLARE_RE);
    if (match) {
      clearTimeout(tunnelStartTimer);
      tunnelStartTimer = null;
      tunnelStatus = 'running';
      server?.setPublicUrl?.(match[0]);
      rebuildTrayMenu();
    }
  };

  proc.stderr.on('data', handleOutput);
  proc.stdout.on('data', handleOutput);

  proc.on('error', (err) => {
    if (proc !== tunnelProcess) return;
    resetTunnelState();
    dialog.showErrorBox('Cloudflare Tunnel Error', err?.message || String(err));
  });

  proc.on('exit', (code) => {
    if (proc !== tunnelProcess) return;
    const wasStarting = tunnelStatus === 'starting';
    resetTunnelState();
    if (wasStarting && !isQuitting) {
      dialog.showErrorBox(
        'Cloudflare Tunnel Failed',
        lastErrorLine || `cloudflared exited with code ${code}`
      );
    }
  });
}

function stopTunnel() {
  tunnelAttemptId += 1;
  const proc = resetTunnelState();

  if (proc && proc.exitCode === null && proc.signalCode === null) {
    proc.kill('SIGTERM');
    const forceKillTimer = setTimeout(() => {
      if (proc.exitCode === null && proc.signalCode === null) {
        proc.kill('SIGKILL');
      }
    }, 2_000);
    forceKillTimer.unref();
  }
}

// Load or create a persistent admin password in userData if ADMIN_PASSWORD is not set
function resolveAdminPassword(userDataDir) {
  if (process.env.ADMIN_PASSWORD?.trim()) {
    return process.env.ADMIN_PASSWORD.trim();
  }

  fs.mkdirSync(userDataDir, { recursive: true });
  const passwordPath = path.join(userDataDir, 'admin-password');
  if (fs.existsSync(passwordPath)) {
    const existing = fs.readFileSync(passwordPath, 'utf8').trim();
    if (existing) return existing;
  }

  const generated = crypto.randomBytes(12).toString('base64url');
  fs.writeFileSync(passwordPath, `${generated}\n`, { mode: 0o600 });
  return generated;
}

// Resolve the built SPA dist directory inside the installed @cerne-io/platform package
function resolveDistDir() {
  const pkgJsonPath = require.resolve('@cerne-io/platform/package.json');
  return path.join(path.dirname(pkgJsonPath), 'dist');
}

async function showStartupErrorDialog(err) {
  const formatted = formatStartupError(err, {
    appVersion: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
  });

  const { response } = await dialog.showMessageBox({
    type: 'error',
    title: formatted.title,
    message: formatted.message,
    detail: formatted.detail,
    buttons: ['Quit', 'Copy Technical Details'],
    defaultId: 0,
    cancelId: 0,
  });

  if (response === 1) {
    clipboard.writeText(formatted.technicalDetails);
    if (process.platform === 'linux') {
      // Keep process alive on Linux/X11/Wayland until user pastes or closes the dialog
      await dialog.showMessageBox({
        type: 'info',
        title: 'Technical Details Copied',
        message: 'Technical details copied to clipboard. Paste them before clicking Quit.',
        detail: formatted.technicalDetails,
        buttons: ['Quit'],
        defaultId: 0,
        cancelId: 0,
      });
    }
  }
}

async function startCerneServer() {
  const userDataDir = app.getPath('userData');
  // Store PGlite data under the OS userData dir (e.g. ~/Library/Application Support/Cerne/pgdata on macOS)
  const dataDir = path.join(userDataDir, 'pgdata');
  const distDir = resolveDistDir();

  adminPassword = resolveAdminPassword(userDataDir);

  process.env.NODE_ENV ||= 'production';
  process.env.ADMIN_PASSWORD = adminPassword;
  process.env.TRUST_PROXY ||= 'true';

  const { startServer } = await import('@cerne-io/platform/server');
  const candidatePort = await findAvailablePort(PREFERRED_PORT);

  try {
    server = await startServer({ port: candidatePort, hostname: '127.0.0.1', dataDir, distDir });
  } catch (err) {
    if (err?.code === 'EADDRINUSE' && candidatePort !== 0) {
      server = await startServer({ port: 0, hostname: '127.0.0.1', dataDir, distDir });
    } else {
      throw err;
    }
  }

  activePort = server.port;
  process.env.PORT = String(activePort);
}

// Keep a focused window open on Linux/Wayland so clipboard writes succeed and stay alive until closed
let passwordWindow = null;
function showLinuxPasswordWindow(password) {
  if (passwordWindow && !passwordWindow.isDestroyed()) {
    passwordWindow.focus();
    return;
  }

  const escaped = password.replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{font:14px system-ui,sans-serif;margin:16px;color:#111;background:#fff}
    input{width:100%;box-sizing:border-box;padding:8px;font:14px monospace;margin:8px 0 12px}
    a{display:inline-block;padding:6px 14px;margin-right:8px;border:1px solid #ccc;border-radius:4px;color:inherit;text-decoration:none}
    a.primary{background:#111;color:#fff;border-color:#111}
  </style><div>Admin password (keep open to paste on Wayland):</div>
  <input readonly value="${escaped}">
  <a class="primary" href="cerne-action://copy">Copy</a><a href="cerne-action://close">Close</a>`;

  passwordWindow = new BrowserWindow({
    width: 380,
    height: 160,
    title: 'Admin Password',
    resizable: false,
    minimizable: false,
    maximizable: false,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  passwordWindow.on('closed', () => { passwordWindow = null; });
  passwordWindow.webContents.on('will-navigate', (e, url) => {
    e.preventDefault();
    if (url === 'cerne-action://copy') {
      clipboard.writeText(password);
    } else if (url === 'cerne-action://close' && passwordWindow && !passwordWindow.isDestroyed()) {
      passwordWindow.close();
    }
  });
  void passwordWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function rebuildTrayMenu() {
  if (!tray) return;

  let tunnelItems;
  if (tunnelStatus === 'starting') {
    tunnelItems = [
      { label: 'Starting Public Link...', enabled: false },
      { label: 'Cancel', click: () => stopTunnel() },
    ];
  } else if (tunnelStatus === 'running') {
    tunnelItems = [
      { label: '🟢 Public Link Active', enabled: false },
      {
        label: 'Stop Public Workshop Link',
        click: () => stopTunnel(),
      },
    ];
  } else {
    tunnelItems = [
      {
        label: 'Start Public Workshop Link',
        click: () => { void startTunnel(); },
      },
    ];
  }

  const contextMenu = Menu.buildFromTemplate([
    { label: `Running on port ${activePort}`, enabled: false },
    { type: 'separator' },
    {
      label: 'Open Cerne OSS in Browser',
      click: () => shell.openExternal(`http://localhost:${activePort}`),
    },
    { type: 'separator' },
    ...tunnelItems,
    { type: 'separator' },
    {
      label: 'Copy Admin Password',
      click: () => {
        if (!adminPassword) return;
        clipboard.writeText(adminPassword);
        if (process.platform === 'linux') {
          showLinuxPasswordWindow(adminPassword);
        }
      },
    },
    {
      label: 'Open Data Folder',
      click: () => {
        if (serverDataDir) shell.openPath(serverDataDir);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Cerne OSS',
      click: () => app.quit(),
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray(dataDir) {
  serverDataDir = dataDir;

  const iconFile =
    process.platform === 'darwin'
      ? 'iconTemplate.png'
      : process.platform === 'win32'
        ? 'icon.ico'
        : 'icon.png';
  const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', iconFile));
  if (process.platform === 'darwin') {
    icon.setTemplateImage(true);
  }

  tray = new Tray(icon);
  tray.setToolTip('Cerne OSS');
  rebuildTrayMenu();
}
