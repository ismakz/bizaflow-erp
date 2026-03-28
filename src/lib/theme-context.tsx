"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { ThemeSettings, defaultDarkTheme } from "./theme-config";
import { fetchAppearanceSettings } from "./firebase";

type ThemeMode = "dark" | "light" | "contrast";

interface ThemeContextType {
    theme: ThemeMode;
    appearance: ThemeSettings;
    setTheme: (theme: ThemeMode) => void;
    toggleTheme: () => void;
    refreshAppearance: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<ThemeMode>("dark");
    const [appearance, setAppearance] = useState<ThemeSettings>(defaultDarkTheme);

    const refreshAppearance = async () => {
        try {
            const data = await fetchAppearanceSettings();
            setAppearance(data);
        } catch (err) {
            console.error("Failed to fetch appearance settings:", err);
        }
    };

    useEffect(() => {
        // Initial load from localStorage
        const savedTheme = localStorage.getItem("theme-mode") as ThemeMode;
        if (savedTheme && ["dark", "light", "contrast"].includes(savedTheme)) {
            // Keep initial UI in sync (avoid calling `setTheme` before declaration)
            setThemeState(savedTheme);
            localStorage.setItem("theme-mode", savedTheme);

            const root = document.documentElement;
            root.classList.remove("light-mode", "high-contrast-mode");

            if (savedTheme === "light") {
                root.classList.add("light-mode");
            } else if (savedTheme === "contrast") {
                root.classList.add("high-contrast-mode");
            }
        }
        refreshAppearance();
    }, []);

    const setTheme = (newTheme: ThemeMode) => {
        setThemeState(newTheme);
        localStorage.setItem("theme-mode", newTheme);

        // Apply classes to root element
        const root = document.documentElement;
        root.classList.remove("light-mode", "high-contrast-mode");

        if (newTheme === "light") {
            root.classList.add("light-mode");
        } else if (newTheme === "contrast") {
            root.classList.add("high-contrast-mode");
        }
    };

    const toggleTheme = () => {
        const sequence: ThemeMode[] = ["dark", "light", "contrast"];
        const currentIndex = sequence.indexOf(theme);
        const nextIndex = (currentIndex + 1) % sequence.length;
        setTheme(sequence[nextIndex]);
    };

    return (
        <ThemeContext.Provider value={{ theme, appearance, setTheme, toggleTheme, refreshAppearance }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (context === undefined) {
        throw new Error("useTheme must be used within a ThemeProvider");
    }
    return context;
}
