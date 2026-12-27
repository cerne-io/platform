/**
 * Production-safe logging utilities.
 * Verbose logs mirror debugLogger; safeWarn/safeError always emit sanitized output outside dev.
 */

import { isDevelopmentEnv, sanitizeForLog } from "@/utils/logSanitizer";

export { debugLog as devLog, debugWarn as devWarn } from "@/utils/debugLogger";
export { sanitizeForLog };

/** Safe warnings - always emitted, arguments sanitized outside development. */
export const safeWarn = (...args: unknown[]): void => {
  if (isDevelopmentEnv()) {
    console.warn(...args);
  } else {
    console.warn(...args.map((arg) => sanitizeForLog(arg)));
  }
};

/** Safe errors - always emitted, message and error sanitized outside development. */
export const safeError = (message: string, error?: unknown): void => {
  if (isDevelopmentEnv()) {
    if (error !== undefined) {
      console.error(message, error);
    } else {
      console.error(message);
    }
    return;
  }

  const safeMessage = String(sanitizeForLog(message));
  if (error instanceof Error) {
    console.error(safeMessage, String(sanitizeForLog(error.message)));
  } else if (error !== undefined) {
    console.error(safeMessage, sanitizeForLog(error));
  } else {
    console.error(safeMessage);
  }
};
