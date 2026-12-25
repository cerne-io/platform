// @vitest-environment node
import net from "node:net";
import { describe, expect, it } from "vitest";

import { findAvailablePort, formatStartupError } from "../../desktop/startupHelpers.js";

function occupyPort(port: number, host?: string): Promise<net.Server> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    if (host) {
      server.listen(port, host, () => resolve(server));
    } else {
      server.listen(port, () => resolve(server));
    }
  });
}

function closeServer(server: net.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

describe("desktop startupHelpers", () => {
  it("returns the preferred port when available", async () => {
    const probe = await occupyPort(0);
    const freePort = (probe.address() as net.AddressInfo).port;
    await closeServer(probe);

    const chosen = await findAvailablePort(freePort, 3);
    expect(chosen).toBe(freePort);
  });

  it("falls back to the next free port when the preferred port is occupied", async () => {
    const blocker = await occupyPort(0);
    const busyPort = (blocker.address() as net.AddressInfo).port;

    try {
      const chosen = await findAvailablePort(busyPort, 5);
      expect(chosen).toBeGreaterThan(busyPort);
      expect(chosen).toBeLessThanOrEqual(busyPort + 5);
    } finally {
      await closeServer(blocker);
    }
  });

  it("falls back when the preferred port is occupied on IPv4 127.0.0.1 only", async () => {
    const blocker = await occupyPort(0, "127.0.0.1");
    const busyPort = (blocker.address() as net.AddressInfo).port;

    try {
      const chosen = await findAvailablePort(busyPort, 5);
      expect(chosen).not.toBe(busyPort);
    } finally {
      await closeServer(blocker);
    }
  });

  it("falls back to 0 when all candidate ports in the range are occupied", async () => {
    const blockers: net.Server[] = [];
    const baseServer = await occupyPort(0);
    const basePort = (baseServer.address() as net.AddressInfo).port;
    blockers.push(baseServer);

    try {
      // Occupy basePort + 1 as well; if already busy, findAvailablePort will still skip it
      try {
        blockers.push(await occupyPort(basePort + 1));
      } catch {
        // Already busy in environment
      }
      const chosen = await findAvailablePort(basePort, 1);
      expect(chosen).toBe(0);
    } finally {
      await Promise.all(blockers.map(closeServer));
    }
  });

  it("formats startup errors in plain English without terminal commands", () => {
    const busyErr = Object.assign(new Error("listen EADDRINUSE :::3000"), {
      code: "EADDRINUSE",
    });
    const busyFormatted = formatStartupError(busyErr, {
      appVersion: "2.2.0",
      platform: "darwin",
      arch: "arm64",
    });
    expect(busyFormatted.title).toBe("Cerne Couldn’t Start");
    expect(busyFormatted.detail).not.toMatch(/lsof|kill|terminal|EADDRINUSE/i);
    expect(busyFormatted.technicalDetails).toContain("Code: EADDRINUSE");
    expect(busyFormatted.technicalDetails).toContain("Cerne Desktop: 2.2.0");

    const diskErr = Object.assign(new Error("ENOSPC: no space left on device"), {
      code: "ENOSPC",
    });
    expect(formatStartupError(diskErr).detail).toContain("disk space");

    const permErr = Object.assign(new Error("EACCES: permission denied"), {
      code: "EACCES",
    });
    expect(formatStartupError(permErr).detail).toContain("local data folder");

    const genericErr = new Error("Something weird happened");
    expect(formatStartupError(genericErr).detail).toContain("Something unexpected");
  });
});
