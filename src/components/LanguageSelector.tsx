'use client';

import { useTranslation } from "@/lib/i18n-context";
import { Language } from "@/lib/translations";
import { Globe, Check } from "lucide-react";
import { useState } from "react";

export default function LanguageSelector() {
    const { language, setLanguage } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);

    const languages: { code: Language; label: string; flag: string }[] = [
        { code: 'fr', label: 'Français', flag: '🇫🇷' },
        { code: 'en', label: 'English', flag: '🇬🇧' }
    ];

    return (
        <div className="relative">
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center gap-2 p-2 hover:bg-white/5 rounded-xl transition-all border border-blue-900/20 text-gray-400 hover:text-white"
                title="Changer de langue / Change language"
            >
                <Globe size={18} />
                <span className="text-xs font-black uppercase tracking-tighter hidden sm:inline">
                    {language.toUpperCase()}
                </span>
            </button>

            {isOpen && (
                <>
                    <div
                        className="fixed inset-0 z-40"
                        onClick={() => setIsOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-40 bg-[#112240] border border-blue-900/50 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                        {languages.map((lang) => (
                            <button
                                key={lang.code}
                                onClick={() => {
                                    setLanguage(lang.code);
                                    setIsOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-4 py-3 text-sm transition-colors hover:bg-white/5 ${language === lang.code ? 'text-[#FF8C00] font-black' : 'text-gray-400 font-bold'
                                    }`}
                            >
                                <div className="flex items-center gap-3">
                                    <span>{lang.flag}</span>
                                    <span>{lang.label}</span>
                                </div>
                                {language === lang.code && <Check size={14} className="text-[#FF8C00]" />}
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
