import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DebugLoggerInitializer } from "../DebugLoggerInitializer";
import {
  DEBUG_LOGS_STORAGE_KEY,
  isDebugEnabled,
  setDebugUserRole,
} from "@/utils/debugLogger";
import type { AuthContextType } from "@/contexts/AuthContext";

const mockUseAuth = vi.fn<() => Partial<AuthContextType>>();

vi.mock("@/contexts/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/AuthContext")>();
  return {
    ...actual,
    useAuth: () => mockUseAuth(),
  };
});

describe("DebugLoggerInitializer", () => {
  beforeEach(() => {
    setDebugUserRole(false);
    localStorage.clear();
    localStorage.setItem(DEBUG_LOGS_STORAGE_KEY, "true");
    vi.clearAllMocks();
  });

  afterEach(() => {
    setDebugUserRole(false);
    localStorage.clear();
  });

  const renderAt = (path: string, authenticated: boolean) => {
    mockUseAuth.mockReturnValue({
      user: authenticated ? { id: "user-1", email: "admin@workspace.local" } : null,
    });
    return render(
      <MemoryRouter initialEntries={[path]}>
        <DebugLoggerInitializer />
      </MemoryRouter>
    );
  };

  it("enables debug eligibility for authenticated users on workspace routes", () => {
    const { unmount } = renderAt("/projects", true);
    expect(isDebugEnabled()).toBe(true);

    unmount();
    expect(isDebugEnabled()).toBe(false);
  });

  it("keeps debug logging disabled when unauthenticated", () => {
    renderAt("/projects", false);
    expect(isDebugEnabled()).toBe(false);
  });

  it.each([
    "/submit-story/form-1",
    "/interview/form-1",
    "/public-dashboard/tok-1",
  ])("always disables debug eligibility on public route %s even when authenticated", (route) => {
    renderAt(route, true);
    expect(isDebugEnabled()).toBe(false);
  });
});
