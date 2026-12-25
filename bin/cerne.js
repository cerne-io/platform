#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p" },
    "data-dir": { type: "string", short: "d" },
    help: { type: "boolean", short: "h" },
  },
  strict: true,
});

if (values.help) {
  console.log(`
Usage: npx @cerne-io/platform [options]

Options:
  -p, --port <number>      Port to listen on (default: 3000)
  -d, --data-dir <path>    PGlite data directory (default: ~/.cerne/pgdata)
  -h, --help               Show this help message

Environment variables:
  ADMIN_PASSWORD           Admin login password (auto-generated if unset)
  LLM_API_KEY              Optional OpenAI-compatible API key
  LLM_BASE_URL             Optional OpenAI-compatible base URL
`);
  process.exit(0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, "..");

// 1. Configure runtime environment before importing the server
process.env.NODE_ENV ||= "production";
process.env.PORT = values.port || process.env.PORT || "3000";
process.env.DATA_DIR =
  values["data-dir"] ||
  process.env.DATA_DIR ||
  path.join(os.homedir(), ".cerne", "pgdata");

// Resolve static frontend assets relative to the installed package, not process.cwd()
process.env.DIST_DIR ||= path.join(pkgRoot, "dist");

// 2. Ensure the local PGlite data directory exists
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });

// 3. Auto-generate a local ADMIN_PASSWORD if missing so production mode doesn't fail closed
let generatedPassword = null;
if (
  !process.env.ADMIN_PASSWORD &&
  process.env.ALLOW_UNAUTHENTICATED_ADMIN !== "true"
) {
  generatedPassword = crypto.randomBytes(12).toString("base64url");
  process.env.ADMIN_PASSWORD = generatedPassword;
}

// 4. Print startup summary
console.log("\nStarting Cerne OSS...");
console.log(`  URL:       http://127.0.0.1:${process.env.PORT}`);
console.log(`  Data dir:  ${process.env.DATA_DIR}`);
if (generatedPassword) {
  console.log(`  Password:  ${generatedPassword}  (auto-generated for this session)`);
  console.log("  Tip:       Set ADMIN_PASSWORD in your environment to keep a fixed password.");
}
console.log("");

// 5. Dynamically import the compiled Hono server after env vars are set
const serverEntry = path.join(pkgRoot, "dist-server", "index.js");
const { main } = await import(pathToFileURL(serverEntry).href);
await main().catch((err) => {
  if (err?.code === "EADDRINUSE") {
    console.error(
      `[cerne-server] Port ${process.env.PORT} is already in use. Stop the other process or pass --port <number>.`
    );
  } else {
    console.error("[cerne-server] Fatal startup error:", err);
  }
  process.exit(1);
});
