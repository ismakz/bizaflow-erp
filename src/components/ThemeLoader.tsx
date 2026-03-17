"use client";

import { useEffect } from "react";
import { fetchAppearanceSettings } from "@/lib/firebase";

export default function ThemeLoader() {
    useEffect(() => {
        const loadTheme = async () => {
            try {
                const theme = await fetchAppearanceSettings();
                const root = document.documentElement;
                root.style.setProperty("--primary-color", theme.primaryColor);
                root.style.setProperty("--sidebar-bg", theme.sidebarBg);
                root.style.setProperty("--text-main", theme.textColor);
                root.style.setProperty("--bg-color", theme.bgColor);
                root.style.setProperty("--card-bg", theme.cardBg);
                root.style.setProperty("--border-color", theme.borderColor);

                // Also handle light/dark mode logic here if needed
                const savedMode = localStorage.getItem("theme-mode") || "dark";
                if (savedMode === "light") {
                    root.classList.add("light-mode");
                } else {
                    root.classList.remove("light-mode");
                }
            } catch (err) {
                console.error("Failed to load theme:", err);
            }
        };
        loadTheme();
    }, []);

    return null;
}
