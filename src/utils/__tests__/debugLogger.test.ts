import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  DEBUG_LOGS_STORAGE_KEY,
  clearDebugOptIn,
  debugError,
  debugInfo,
  debugLog,
  debugWarn,
  isDebugEnabled,
  isDebugOptInEnabled,
  setDebugUserRole,
} from "../debugLogger";
import { devLog, devWarn, safeError, safeWarn } from "../productionLogger";
import { isDevelopmentEnv, sanitizeForLog } from "../logSanitizer";

const SAMPLE_JWT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

describe("debugLogger, productionLogger, and logSanitizer", () => {
  beforeEach(() => {
    setDebugUserRole(false);
    localStorage.clear();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    setDebugUserRole(false);
    localStorage.clear();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("stays silent by default outside development even when user is eligible", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    setDebugUserRole(true);

    expect(isDevelopmentEnv()).toBe(false);
    expect(isDebugEnabled()).toBe(false);

    debugLog("hidden");
    debugWarn("hidden");
    debugError("hidden");
    debugInfo("hidden");
    devLog("hidden");
    devWarn("hidden");

    expect(logSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();

    // safeWarn and safeError always emit sanitized output
    safeWarn("notice", {
      token: "secret-token",
      version: "2.3.0",
      host: "api.cerne.io",
      file: "app.settings.json",
    });
    safeError(
      "Request failed Bearer sk-secret",
      new Error(`Invalid ${SAMPLE_JWT}`)
    );

    expect(warnSpy).toHaveBeenCalledWith("notice", {
      token: "[REDACTED]",
      version: "2.3.0",
      host: "api.cerne.io",
      file: "app.settings.json",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      "Request failed [REDACTED_TOKEN]",
      "Invalid [REDACTED_TOKEN]"
    );
  });

  it("enables debug logging with full sanitization when eligible and opted in", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    setDebugUserRole(true);
    localStorage.setItem(DEBUG_LOGS_STORAGE_KEY, "true");

    expect(isDebugOptInEnabled()).toBe(true);
    expect(isDebugEnabled()).toBe(true);

    const payload = {
      token: "abc",
      email: "user@example.com",
      storyText: "Sensitive story",
      narrative: "Sensitive narrative",
      safeField: "ok",
    };

    const err = new Error("Auth failed: Bearer sk-secret");
    err.stack = "Error: Auth failed\n    at secret.ts:1:1";

    debugLog("msg", payload);
    debugWarn("warn", "Bearer super-secret-token");
    debugError("err", err);
    debugInfo("info", SAMPLE_JWT, `header=${SAMPLE_JWT}`);
    devLog("devlog", payload);
    devWarn("devwarn", payload);

    expect(logSpy).toHaveBeenCalledWith("msg", {
      token: "[REDACTED]",
      email: "[REDACTED]",
      storyText: "[REDACTED]",
      narrative: "[REDACTED]",
      safeField: "ok",
    });
    expect(warnSpy).toHaveBeenCalledWith("warn", "[REDACTED_TOKEN]");
    expect(errorSpy).toHaveBeenCalledWith("err", {
      name: "Error",
      message: "Auth failed: [REDACTED_TOKEN]",
    });
    expect(infoSpy).toHaveBeenCalledWith(
      "info",
      "[REDACTED_TOKEN]",
      "header=[REDACTED_TOKEN]"
    );
    expect(logSpy).toHaveBeenCalledWith("devlog", {
      token: "[REDACTED]",
      email: "[REDACTED]",
      storyText: "[REDACTED]",
      narrative: "[REDACTED]",
      safeField: "ok",
    });
    expect(warnSpy).toHaveBeenCalledWith("devwarn", {
      token: "[REDACTED]",
      email: "[REDACTED]",
      storyText: "[REDACTED]",
      narrative: "[REDACTED]",
      safeField: "ok",
    });
  });

  it("keeps logging disabled when session is not eligible even if opted in", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    localStorage.setItem(DEBUG_LOGS_STORAGE_KEY, "true");
    setDebugUserRole(false);

    expect(isDebugEnabled()).toBe(false);
    debugLog("should not emit");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("requires exact 'true' string and handles localStorage errors gracefully", () => {
    setDebugUserRole(true);

    for (const val of ["false", "1", "", "TRUE"]) {
      localStorage.setItem(DEBUG_LOGS_STORAGE_KEY, val);
      expect(isDebugOptInEnabled()).toBe(false);
      expect(isDebugEnabled()).toBe(false);
    }

    localStorage.setItem(DEBUG_LOGS_STORAGE_KEY, "true");
    expect(isDebugOptInEnabled()).toBe(true);
    clearDebugOptIn();
    expect(localStorage.getItem(DEBUG_LOGS_STORAGE_KEY)).toBeNull();
    expect(isDebugOptInEnabled()).toBe(false);

    vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(window.localStorage, "removeItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(isDebugOptInEnabled()).toBe(false);
    expect(() => clearDebugOptIn()).not.toThrow();
  });

  it("auto-enables unsanitized logging in development and stays disabled in production", () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = new Error("Dev error");
    err.stack = "Error: Dev error\n    at dev.ts:10:2";
    const sensitive = { token: "raw-token", storyText: "raw story" };

    vi.stubEnv("MODE", "development");
    expect(isDevelopmentEnv()).toBe(true);
    expect(isDebugEnabled()).toBe(true);

    debugLog("dev", sensitive, err);
    expect(logSpy).toHaveBeenCalledWith("dev", sensitive, err);
    expect(sanitizeForLog(err)).toEqual({
      name: "Error",
      message: "Dev error",
      stack: err.stack,
    });

    logSpy.mockClear();

    vi.stubEnv("MODE", "production");
    expect(isDevelopmentEnv()).toBe(false);
    setDebugUserRole(true);
    expect(isDebugEnabled()).toBe(false);
    debugLog("prod-hidden");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("keeps standalone dotted values intact while redacting JWTs", () => {
    expect(sanitizeForLog("2.3.0")).toBe("2.3.0");
    expect(sanitizeForLog("api.cerne.io")).toBe("api.cerne.io");
    expect(sanitizeForLog("app.settings.json")).toBe("app.settings.json");
    expect(sanitizeForLog(SAMPLE_JWT)).toBe("[REDACTED_TOKEN]");
  });
});
