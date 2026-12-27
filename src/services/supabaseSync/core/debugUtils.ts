import { debugLog } from "@/utils/debugLogger";

export const debugSupabaseQuery = (message: string): void => {
  debugLog("[SupabaseDebug]", message);
};
