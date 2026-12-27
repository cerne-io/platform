import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { isPublicPathname, useAuth } from "@/contexts/AuthContext";
import { setDebugUserRole } from "@/utils/debugLogger";

/**
 * Syncs whether the current session is eligible to opt in to production debug logs.
 * Authenticated workspace sessions (excluding public routes) can opt in via localStorage.
 */
export const DebugLoggerInitializer = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const canEnableDebug = Boolean(user) && !isPublicPathname(pathname);

  useEffect(() => {
    setDebugUserRole(canEnableDebug);
    return () => {
      setDebugUserRole(false);
    };
  }, [canEnableDebug]);

  return null;
};
