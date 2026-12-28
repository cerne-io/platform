/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from "react"

export type Theme = "dark" | "light" | "system"

type ThemeProviderProps = {
    children: React.ReactNode
    defaultTheme?: Theme
    storageKey?: string
}

type ThemeProviderState = {
    theme: Theme
    setTheme: (theme: Theme) => void
    forcedTheme?: Theme
    setForcedTheme: (theme: Theme | undefined) => void
}

const initialState: ThemeProviderState = {
    theme: "system",
    setTheme: () => null,
    setForcedTheme: () => null,
}

const ThemeProviderContext = createContext<ThemeProviderState>(initialState)

const isValidTheme = (value: unknown): value is Theme =>
    value === "light" || value === "dark" || value === "system"

const readStoredTheme = (storageKey: string, defaultTheme: Theme): Theme => {
    if (typeof window === "undefined") {
        return defaultTheme
    }

    try {
        const stored = window.localStorage.getItem(storageKey)
        return isValidTheme(stored) ? stored : defaultTheme
    } catch {
        return defaultTheme
    }
}

export function ThemeProvider({
    children,
    defaultTheme = "system",
    storageKey = "vite-ui-theme",
}: ThemeProviderProps) {
    const [theme, setTheme] = useState<Theme>(() =>
        readStoredTheme(storageKey, defaultTheme)
    )
    const [forcedTheme, setForcedTheme] = useState<Theme | undefined>()

    useEffect(() => {
        const root = window.document.documentElement
        const applyTheme = (resolved: "light" | "dark") => {
            root.classList.remove("light", "dark")
            root.classList.add(resolved)
        }

        const activeTheme = forcedTheme ?? theme

        if (activeTheme === "system") {
            const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
            const applySystemTheme = () => {
                applyTheme(mediaQuery.matches ? "dark" : "light")
            }

            applySystemTheme()
            mediaQuery.addEventListener("change", applySystemTheme)
            return () => mediaQuery.removeEventListener("change", applySystemTheme)
        }

        applyTheme(activeTheme)
    }, [theme, forcedTheme])

    useEffect(() => {
        // Enable smooth transitions only after the initial render to prevent paint thrashing
        const timer = setTimeout(() => {
            document.body.classList.add('theme-transition');
        }, 100);
        return () => clearTimeout(timer);
    }, []);


    const value = {
        theme,
        setTheme: (nextTheme: Theme) => {
            try {
                window.localStorage.setItem(storageKey, nextTheme)
            } catch {
                // Keep in-memory theme state updated even when storage is unavailable
            }
            setTheme(nextTheme)
        },
        forcedTheme,
        setForcedTheme
    }

    return (
        <ThemeProviderContext.Provider value={value}>
            {children}
        </ThemeProviderContext.Provider>
    )
}

export const useTheme = () => {
    const context = useContext(ThemeProviderContext)

    if (context === undefined)
        throw new Error("useTheme must be used within a ThemeProvider")

    return context
}
