import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePublicBaseUrl } from "../usePublicBaseUrl";

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("usePublicBaseUrl", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns publicUrl from /api/config/public-url when set", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ publicUrl: "https://demo-room.trycloudflare.com" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const { result } = renderHook(() => usePublicBaseUrl(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(result.current).toBe("https://demo-room.trycloudflare.com");
    });
  });

  it("falls back to window.location.origin when publicUrl is null", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ publicUrl: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const { result } = renderHook(() => usePublicBaseUrl(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith("/api/config/public-url", { cache: "no-store" });
    });
    expect(result.current).toBe(window.location.origin);
  });

  it("falls back to window.location.origin when fetch fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network error"));

    const { result } = renderHook(() => usePublicBaseUrl(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });
    expect(result.current).toBe(window.location.origin);
  });
});
