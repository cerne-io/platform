import React from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider, useTheme } from "../theme-provider";

type ChangeListener = (event: MediaQueryListEvent) => void;

const createMatchMediaController = (initialMatches: boolean) => {
  let matches = initialMatches;
  const listeners = new Set<ChangeListener>();

  const mediaQuery = {
    get matches() {
      return matches;
    },
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addListener: vi.fn((cb: ChangeListener) => {
      listeners.add(cb);
    }),
    removeListener: vi.fn((cb: ChangeListener) => {
      listeners.delete(cb);
    }),
    addEventListener: vi.fn((event: string, cb: ChangeListener) => {
      if (event === "change") listeners.add(cb);
    }),
    removeEventListener: vi.fn((event: string, cb: ChangeListener) => {
      if (event === "change") listeners.delete(cb);
    }),
    dispatchEvent: vi.fn(),
  };

  return {
    mediaQuery,
    setMatches(next: boolean) {
      matches = next;
      const event = { matches: next, media: mediaQuery.media } as MediaQueryListEvent;
      listeners.forEach((cb) => cb(event));
    },
    listenerCount() {
      return listeners.size;
    },
  };
};

const ThemeConsumer = () => {
  const { theme, setTheme, forcedTheme, setForcedTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <span data-testid="forced-theme">{forcedTheme ?? "none"}</span>
      <button type="button" onClick={() => setTheme("light")}>
        Set Light
      </button>
      <button type="button" onClick={() => setTheme("dark")}>
        Set Dark
      </button>
      <button type="button" onClick={() => setTheme("system")}>
        Set System
      </button>
      <button type="button" onClick={() => setForcedTheme("light")}>
        Force Light
      </button>
      <button type="button" onClick={() => setForcedTheme(undefined)}>
        Clear Forced
      </button>
    </div>
  );
};

describe("ThemeProvider", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("light", "dark", "sepia");
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: originalMatchMedia,
    });
    window.localStorage.clear();
    document.documentElement.classList.remove("light", "dark", "sepia");
    window.history.replaceState({}, "", "/");
  });

  it("loads a valid stored theme and applies its class", () => {
    window.localStorage.setItem("vite-ui-theme", "dark");

    render(
      <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
        <ThemeConsumer />
      </ThemeProvider>
    );

    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("light");
  });

  it("falls back to defaultTheme when stored value is invalid", () => {
    window.localStorage.setItem("vite-ui-theme", "sepia");

    render(
      <ThemeProvider defaultTheme="light" storageKey="vite-ui-theme">
        <ThemeConsumer />
      </ThemeProvider>
    );

    expect(screen.getByTestId("theme")).toHaveTextContent("light");
    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).not.toHaveClass("sepia");
  });

  it("persists explicit theme changes and toggles documentElement classes", () => {
    render(
      <ThemeProvider defaultTheme="light" storageKey="vite-ui-theme">
        <ThemeConsumer />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Set Dark" }));
    expect(window.localStorage.getItem("vite-ui-theme")).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("light");

    fireEvent.click(screen.getByRole("button", { name: "Set Light" }));
    expect(window.localStorage.getItem("vite-ui-theme")).toBe("light");
    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("tracks live matchMedia changes while on system and stops when explicit", () => {
    const controller = createMatchMediaController(false);
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn(() => controller.mediaQuery),
    });

    render(
      <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
        <ThemeConsumer />
      </ThemeProvider>
    );

    expect(document.documentElement).toHaveClass("light");
    expect(controller.listenerCount()).toBe(1);

    act(() => {
      controller.setMatches(true);
    });
    expect(document.documentElement).toHaveClass("dark");

    fireEvent.click(screen.getByRole("button", { name: "Set Light" }));
    expect(controller.listenerCount()).toBe(0);
    expect(document.documentElement).toHaveClass("light");

    act(() => {
      controller.setMatches(true);
    });
    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("applies forcedTheme over active theme and restores active theme when cleared", () => {
    window.localStorage.setItem("vite-ui-theme", "dark");

    render(
      <ThemeProvider defaultTheme="system" storageKey="vite-ui-theme">
        <ThemeConsumer />
      </ThemeProvider>
    );

    expect(document.documentElement).toHaveClass("dark");

    fireEvent.click(screen.getByRole("button", { name: "Force Light" }));
    expect(screen.getByTestId("forced-theme")).toHaveTextContent("light");
    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).not.toHaveClass("dark");

    fireEvent.click(screen.getByRole("button", { name: "Clear Forced" }));
    expect(screen.getByTestId("forced-theme")).toHaveTextContent("none");
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("light");
  });

  it("public/theme-init.js applies stored dark theme on workspace routes and forces light on public routes", () => {
    const script = readFileSync(
      path.resolve(process.cwd(), "public/theme-init.js"),
      "utf8"
    );
    const runInit = () => {
      new Function(script)();
    };

    window.localStorage.setItem("vite-ui-theme", "dark");
    window.history.replaceState({}, "", "/settings");
    runInit();
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("light");

    window.history.replaceState({}, "", "/submit-story/demo");
    runInit();
    expect(document.documentElement).toHaveClass("light");
    expect(document.documentElement).not.toHaveClass("dark");
  });
});
