import net from 'node:net';

export const DEFAULT_FALLBACK_RANGE = 10;

function canBind(port, host) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.unref();
    tester.once('error', () => {
      resolve(false);
    });
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    if (host) {
      tester.listen(port, host);
    } else {
      tester.listen(port);
    }
  });
}

export async function isPortAvailable(port) {
  // Check both wildcard and IPv4 loopback: on macOS/Windows, wildcard :: can succeed even when 127.0.0.1 is busy
  return (await canBind(port)) && (await canBind(port, '127.0.0.1'));
}

/**
 * Finds the first available port starting at `preferredPort` through
 * `preferredPort + maxFallbackSteps`, falling back to `0` (OS-assigned ephemeral port).
 */
export async function findAvailablePort(
  preferredPort = 3000,
  maxFallbackSteps = DEFAULT_FALLBACK_RANGE
) {
  const startPort = Number.isInteger(preferredPort) && preferredPort > 0 ? preferredPort : 3000;
  for (let offset = 0; offset <= maxFallbackSteps; offset += 1) {
    const candidate = startPort + offset;
    if (candidate > 65535) break;
    if (await isPortAvailable(candidate)) {
      return candidate;
    }
  }
  return 0;
}

/**
 * Formats a startup error into plain-English copy suitable for non-technical desktop users,
 * plus a concise diagnostic string for optional clipboard copy.
 */
export function formatStartupError(err, meta = {}) {
  const code = err?.code || err?.cause?.code || '';
  const rawMessage = err?.message || String(err || 'Unknown error');
  const lowerMessage = rawMessage.toLowerCase();

  let detail;
  if (code === 'EADDRINUSE' || lowerMessage.includes('eaddrinuse')) {
    detail =
      'Cerne couldn’t open a local connection on your computer because its network ports are busy. Please close other apps or restart your computer, then try opening Cerne again.';
  } else if (code === 'ENOSPC' || lowerMessage.includes('no space left')) {
    detail =
      'Your computer appears to be out of free disk space. Free up some space and try opening Cerne again.';
  } else if (
    code === 'EACCES' ||
    code === 'EPERM' ||
    code === 'EBUSY' ||
    lowerMessage.includes('pglite') ||
    lowerMessage.includes('pgdata') ||
    lowerMessage.includes('lock')
  ) {
    detail =
      'Cerne couldn’t access its local data folder. Make sure another copy of Cerne isn’t running and that Cerne has permission to save files, then try again.';
  } else {
    detail =
      'Something unexpected prevented Cerne from starting. Try quitting and opening Cerne again, or restart your computer.';
  }

  const lines = [
    `Cerne Desktop: ${meta.appVersion || 'unknown'}`,
    `Platform: ${meta.platform || process.platform} (${meta.arch || process.arch})`,
    code ? `Code: ${code}` : null,
    `Message: ${rawMessage}`,
    err?.stack ? `\n${err.stack}` : null,
  ].filter(Boolean);

  return {
    title: 'Cerne Couldn’t Start',
    message: 'Cerne couldn’t start on your computer.',
    detail,
    technicalDetails: lines.join('\n'),
  };
}
