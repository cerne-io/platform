import { isDevelopmentEnv, sanitizeForLog } from "@/utils/logSanitizer";

export const DEBUG_LOGS_STORAGE_KEY = "cerne_debug_logs";

// True only for an authenticated workspace session on a non-public route.
let IS_SUPER_ADMIN = false;

export const setDebugUserRole = (isSuperAdmin: boolean): void => {
  IS_SUPER_ADMIN = isSuperAdmin;
};

export const isDebugOptInEnabled = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DEBUG_LOGS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

export const clearDebugOptIn = (): void => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DEBUG_LOGS_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
};

/** Auto-enabled in dev; in production requires an eligible session + localStorage opt-in. */
export const isDebugEnabled = (): boolean =>
  isDevelopmentEnv() || (IS_SUPER_ADMIN && isDebugOptInEnabled());

const formatArgs = (args: unknown[]): unknown[] =>
  isDevelopmentEnv() ? args : args.map((arg) => sanitizeForLog(arg));

export const debugLog = (...args: unknown[]): void => {
  if (isDebugEnabled()) {
    console.log(...formatArgs(args));
  }
};

export const debugWarn = (...args: unknown[]): void => {
  if (isDebugEnabled()) {
    console.warn(...formatArgs(args));
  }
};

export const debugError = (...args: unknown[]): void => {
  if (isDebugEnabled()) {
    console.error(...formatArgs(args));
  }
};

export const debugInfo = (...args: unknown[]): void => {
  if (isDebugEnabled()) {
    console.info(...formatArgs(args));
  }
};
