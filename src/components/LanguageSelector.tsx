'use client';

import { useTranslation } from '@/lib/i18n-context';
import { Language, SUPPORTED_LANGUAGES } from '@/lib/translations';
import { Globe, Check, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

type Variant = 'dark' | 'light';

const LANG_UI: Record<
    Language,
    {
        label: string;
        flag: string;
        short: string;
        /** Aide à la recherche (noms alternatifs, pays) */
        searchText: string;
    }
> = {
    fr: { label: 'Français', flag: '🇫🇷', short: 'FR', searchText: 'french france rdc' },
    en: { label: 'English', flag: '🇬🇧', short: 'EN', searchText: 'anglais british' },
    pt: { label: 'Português', flag: '🇦🇴', short: 'PT', searchText: 'portuguese angola mozambique' },
    es: { label: 'Español', flag: '🇬🇶', short: 'ES', searchText: 'spanish español equatorial' },
    sw: { label: 'Kiswahili', flag: '🇨🇩', short: 'SW', searchText: 'swahili congo goma' },
    ln: { label: 'Lingála', flag: '🇨🇩', short: 'LN', searchText: 'lingala kinshasa' },
    rw: { label: 'Ikinyarwanda', flag: '🇷🇼', short: 'RW', searchText: 'kinyarwanda rwanda' },
    wo: { label: 'Wolof', flag: '🇸🇳', short: 'WO', searchText: 'ouolof senegal sénégal' },
    yo: { label: 'Yorùbá', flag: '🇳🇬', short: 'YO', searchText: 'yoruba nigeria' },
    ha: { label: 'Hausa', flag: '🇳🇬', short: 'HA', searchText: 'haoussa niger nigeria' },
    sg: { label: 'Sängö', flag: '🇨🇫', short: 'SG', searchText: 'sango centrafrique car' },
    lu: { label: 'Tshiluba', flag: '🇨🇩', short: 'LU', searchText: 'luba kasai drc tshiluba' },
};

const PRIORITY_FIRST: Language[] = ['fr', 'en'];

function sortLanguagesForUi(codes: Language[]): Language[] {
    return [...codes].sort((a, b) => {
        const ia = PRIORITY_FIRST.indexOf(a);
        const ib = PRIORITY_FIRST.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return LANG_UI[a].label.localeCompare(LANG_UI[b].label, 'fr', { sensitivity: 'base' });
    });
}

export default function LanguageSelector({ variant = 'dark' }: { variant?: Variant }) {
    const { language, setLanguage } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const light = variant === 'light';

    const sortedCodes = useMemo(() => sortLanguagesForUi(SUPPORTED_LANGUAGES), []);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return sortedCodes;
        return sortedCodes.filter((code) => {
            const u = LANG_UI[code];
            return (
                u.label.toLowerCase().includes(q) ||
                u.short.toLowerCase().includes(q) ||
                code.includes(q) ||
                u.searchText.includes(q)
            );
        });
    }, [query, sortedCodes]);

    const btnClass = light
        ? 'flex items-center gap-2 p-2 rounded-xl transition-all border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
        : 'flex items-center gap-2 p-2 hover:bg-white/5 rounded-xl transition-all border border-blue-900/20 text-gray-400 hover:text-white';

    const panelClass = light
        ? 'absolute right-0 mt-2 w-[min(100vw-1.5rem,320px)] bg-white border border-slate-200 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 flex flex-col max-h-[min(70vh,440px)]'
        : 'absolute right-0 mt-2 w-[min(100vw-1.5rem,320px)] bg-[#112240] border border-blue-900/50 rounded-xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200 flex flex-col max-h-[min(70vh,440px)]';

    const searchWrap = light
        ? 'flex items-center gap-2 px-3 py-2 border-b border-slate-200 bg-slate-50 shrink-0'
        : 'flex items-center gap-2 px-3 py-2 border-b border-blue-900/40 bg-[#0d1a2d] shrink-0';

    const searchInput = light
        ? 'flex-1 min-w-0 bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#FF8C00]'
        : 'flex-1 min-w-0 bg-[#0a1628] border border-blue-900/50 rounded-lg px-2 py-1.5 text-sm text-white placeholder:text-gray-500 outline-none focus:border-violet-500';

    const listClass = light ? 'overflow-y-auto overscroll-contain py-1 flex-1 min-h-0' : 'overflow-y-auto overscroll-contain py-1 flex-1 min-h-0';

    const currentShort = LANG_UI[language].short;

    return (
        <div className="relative">
            <button
                type="button"
                onClick={() => {
                    setIsOpen(!isOpen);
                    if (!isOpen) setQuery('');
                }}
                className={btnClass}
                title="Changer de langue / Change language"
                aria-expanded={isOpen}
                aria-haspopup="listbox"
            >
                <Globe size={18} aria-hidden />
                <span className="text-xs font-black uppercase tracking-tighter hidden sm:inline">
                    {currentShort}
                </span>
            </button>

            {isOpen && (
                <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} aria-hidden />
                    <div className={panelClass} role="listbox" aria-label="Langues">
                        <div className={searchWrap}>
                            <Search size={16} className={light ? 'text-slate-400 shrink-0' : 'text-gray-500 shrink-0'} aria-hidden />
                            <input
                                type="search"
                                className={searchInput}
                                placeholder="Rechercher une langue…"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                autoComplete="off"
                                aria-label="Filtrer les langues"
                            />
                        </div>
                        <div className={listClass}>
                            {filtered.length === 0 ? (
                                <p
                                    className={
                                        light ? 'px-4 py-6 text-center text-sm text-slate-500' : 'px-4 py-6 text-center text-sm text-gray-500'
                                    }
                                >
                                    Aucune langue ne correspond.
                                </p>
                            ) : (
                                filtered.map((code) => {
                                    const lang = { code, ...LANG_UI[code] };
                                    return (
                                        <button
                                            key={lang.code}
                                            type="button"
                                            role="option"
                                            aria-selected={language === lang.code}
                                            onClick={() => {
                                                setLanguage(lang.code);
                                                setIsOpen(false);
                                                setQuery('');
                                            }}
                                            className={`w-full flex items-center justify-between px-4 py-2.5 text-sm transition-colors ${
                                                light ? 'hover:bg-slate-100' : 'hover:bg-white/5'
                                            } ${
                                                language === lang.code
                                                    ? 'text-[#FF8C00] font-black'
                                                    : light
                                                      ? 'text-slate-600 font-bold'
                                                      : 'text-gray-400 font-bold'
                                            }`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <span className="shrink-0" aria-hidden>
                                                    {lang.flag}
                                                </span>
                                                <span className="truncate text-left">{lang.label}</span>
                                                <span
                                                    className={`shrink-0 text-[10px] font-black uppercase tracking-wider ${
                                                        language === lang.code
                                                            ? 'text-[#FF8C00]'
                                                            : light
                                                              ? 'text-slate-400'
                                                              : 'text-gray-500'
                                                    }`}
                                                >
                                                    {lang.short}
                                                </span>
                                            </div>
                                            {language === lang.code && (
                                                <Check size={14} className="text-[#FF8C00] shrink-0" aria-hidden />
                                            )}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
