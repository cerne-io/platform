import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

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
          if (output.includes(`Listening on http://0.0.0.0:${port}`)) {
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
