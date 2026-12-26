// @vitest-environment node
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { startServer } from "../index.ts";

describe("startServer", () => {
  it("starts, responds on /api/health, serves distDir, and closes cleanly", async () => {
    const tmpDataDir = mkdtempSync(path.join(os.tmpdir(), "cerne-start-data-"));
    const tmpDistDir = mkdtempSync(path.join(os.tmpdir(), "cerne-start-dist-"));
    writeFileSync(path.join(tmpDistDir, "index.html"), "<!doctype html><h1>ok</h1>");

    const port = 34568;
    const running = await startServer({
      port,
      dataDir: tmpDataDir,
      distDir: tmpDistDir,
      seedSampleProject: false,
    });

    try {
      expect(running.dataDir).toBe(path.resolve(tmpDataDir));
      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: "ok", database: "pglite" });

      const page = await fetch(`http://127.0.0.1:${port}/`);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("<h1>ok</h1>");

      const initialUrl = await fetch(`http://127.0.0.1:${port}/api/config/public-url`);
      expect(initialUrl.status).toBe(200);
      expect(await initialUrl.json()).toEqual({ publicUrl: null });

      running.setPublicUrl("https://demo-room.trycloudflare.com/");
      const activeUrl = await fetch(`http://127.0.0.1:${port}/api/config/public-url`);
      expect(activeUrl.status).toBe(200);
      expect(await activeUrl.json()).toEqual({ publicUrl: "https://demo-room.trycloudflare.com" });

      running.setPublicUrl(null);
      const clearedUrl = await fetch(`http://127.0.0.1:${port}/api/config/public-url`);
      expect(clearedUrl.status).toBe(200);
      expect(await clearedUrl.json()).toEqual({ publicUrl: null });
    } finally {
      await running.close();
      rmSync(tmpDataDir, { recursive: true, force: true });
      rmSync(tmpDistDir, { recursive: true, force: true });
    }
  }, 15_000);

  it("supports port 0 and returns the OS-assigned bound port", async () => {
    const tmpDataDir = mkdtempSync(path.join(os.tmpdir(), "cerne-port0-data-"));
    const running = await startServer({
      port: 0,
      dataDir: tmpDataDir,
      seedSampleProject: false,
    });

    try {
      expect(running.port).toBeGreaterThan(0);
      const health = await fetch(`http://127.0.0.1:${running.port}/api/health`);
      expect(health.status).toBe(200);
    } finally {
      await running.close();
      rmSync(tmpDataDir, { recursive: true, force: true });
    }
  }, 15_000);

  it("rejects cleanly with EADDRINUSE and closes PGlite when port is already occupied", async () => {
    const tmpDataDir = mkdtempSync(path.join(os.tmpdir(), "cerne-busy-data-"));
    const blocker = net.createServer();
    await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", () => resolve()));
    const busyPort = (blocker.address() as net.AddressInfo).port;

    let recoveryServer: Awaited<ReturnType<typeof startServer>> | null = null;
    try {
      await expect(
        startServer({
          port: busyPort,
          dataDir: tmpDataDir,
          seedSampleProject: false,
        })
      ).rejects.toMatchObject({ code: "EADDRINUSE" });

      // Verify PGlite was cleanly closed on failure by reopening the same dataDir on a free port
      recoveryServer = await startServer({
        port: 0,
        dataDir: tmpDataDir,
        seedSampleProject: false,
      });
      const health = await fetch(`http://127.0.0.1:${recoveryServer.port}/api/health`);
      expect(health.status).toBe(200);
    } finally {
      if (recoveryServer) await recoveryServer.close();
      await new Promise<void>((resolve) => blocker.close(() => resolve()));
      rmSync(tmpDataDir, { recursive: true, force: true });
    }
  }, 15_000);
});

describe("CLI entrypoint", () => {
  it("prints help and boots from another working directory", async () => {
    const cliPath = path.resolve(process.cwd(), "bin", "cerne.js");
    const helpOut = execFileSync(process.execPath, [cliPath, "--help"], { encoding: "utf8" });
    expect(helpOut).toContain("Usage: npx @cerne-io/platform");

    if (!existsSync(path.resolve(process.cwd(), "dist-server", "index.js"))) return;

    const tmpDataDir = mkdtempSync(path.join(os.tmpdir(), "cerne-cli-data-"));
    const port = 34567;
    const child = spawn(process.execPath, [cliPath, "--port", String(port), "--data-dir", tmpDataDir], {
      cwd: os.tmpdir(),
      env: { ...process.env, SEED_SAMPLE_PROJECT: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("CLI did not start listening in time")), 12_000);
        let output = "";
        const onData = (chunk: Buffer) => {
          output += chunk.toString("utf8");
          if (output.includes(`Listening on http://127.0.0.1:${port}`)) {
            clearTimeout(timer);
            resolve();
          }
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.once("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`CLI exited early with code ${code}: ${output}`));
        });
      });
    } finally {
      child.kill("SIGTERM");
      await new Promise((resolve) => child.once("exit", resolve));
      rmSync(tmpDataDir, { recursive: true, force: true });
    }
  }, 15_000);
});
