"use client";

import { useTheme } from "@/lib/theme-context";
import { Sun, Moon, Zap, ChevronDown } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { useTranslation } from "@/lib/i18n-context";

export default function ThemeSwitcher() {
    const { theme, setTheme } = useTheme();
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const themes = [
        { id: "dark", name: "Sombre", icon: <Moon size={16} />, color: "bg-[#0A192F]" },
        { id: "light", name: "Clair", icon: <Sun size={16} />, color: "bg-white" },
        { id: "contrast", name: "Contraste", icon: <Zap size={16} />, color: "bg-black" }
    ];

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const currentTheme = themes.find(t => t.id === theme) || themes[0];

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center gap-2 p-2 hover:bg-white/5 rounded-xl transition-all border border-blue-900/10 group"
                title="Changer le thème"
            >
                <div className={`${currentTheme.id === 'contrast' ? 'text-yellow-400' : 'text-[#FF8C00]'} transition-colors`}>
                    {currentTheme.icon}
                </div>
                <span className="text-xs font-bold text-gray-400 group-hover:text-white hidden lg:block uppercase tracking-widest">
                    {currentTheme.name}
                </span>
                <ChevronDown size={14} className={`text-gray-500 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-[#112240] border border-blue-900/30 rounded-2xl shadow-2xl z-[100] overflow-hidden animate-in zoom-in-95 duration-200">
                    <div className="p-2 space-y-1">
                        {themes.map((t) => (
                            <button
                                key={t.id}
                                onClick={() => {
                                    setTheme(t.id as any);
                                    setIsOpen(false);
                                }}
                                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all text-xs font-black uppercase tracking-widest ${theme === t.id
                                        ? "bg-[#FF8C00] text-white"
                                        : "text-gray-400 hover:bg-white/5 hover:text-white"
                                    }`}
                            >
                                <div className={`${theme === t.id ? "text-white" : "text-[#FF8C00]"}`}>
                                    {t.icon}
                                </div>
                                {t.name}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
