'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { translations, Language, TranslationKey, SUPPORTED_LANGUAGES } from './translations';
import { appLocaleTag, formatAppDate, formatAppDateTime, formatAppNumber } from './locale-format';

function isSupportedLanguage(value: string | null): value is Language {
    return value !== null && (SUPPORTED_LANGUAGES as string[]).includes(value);
}

interface LanguageContextType {
    language: Language;
    setLanguage: (lang: Language) => void;
    /** Balise BCP 47 pour `Intl` et `<html lang>`. */
    localeTag: string;
    t: (key: TranslationKey, params?: Record<string, unknown>) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [language, setLanguageState] = useState<Language>('fr');

    useEffect(() => {
        const savedLang = localStorage.getItem('app-language');
        if (isSupportedLanguage(savedLang)) {
            setLanguageState(savedLang);
        }
    }, []);

    useEffect(() => {
        document.documentElement.lang = appLocaleTag(language);
    }, [language]);

    const setLanguage = (lang: Language) => {
        setLanguageState(lang);
        localStorage.setItem('app-language', lang);
    };

    const localeTag = appLocaleTag(language);

    const t = (key: TranslationKey, params?: Record<string, unknown>): string => {
        const frTable = translations.fr as Record<string, string>;
        const locTable = translations[language] as Record<string, string>;
        let translation = locTable[key as string];
        if (translation === undefined || translation === '') {
            translation = frTable[key as string];
        }
        if (translation === undefined) {
            translation = String(key);
        }

        if (params) {
            Object.entries(params).forEach(([k, v]) => {
                if (v === undefined || v === null) return;
                translation = translation.replace(`{{${k}}}`, String(v));
            });
        }

        return translation;
    };

    return (
        <LanguageContext.Provider value={{ language, setLanguage, localeTag, t }}>
            {children}
        </LanguageContext.Provider>
    );
};

export const useTranslation = () => {
    const context = useContext(LanguageContext);
    if (context === undefined) {
        throw new Error('useTranslation must be used within a LanguageProvider');
    }
    return context;
};

/** Formats date / nombre selon la langue d’affichage (USD, CDF, RWF inchangés en libellés `currency_*`). */
export function useLocaleFormat() {
    const { language, localeTag } = useTranslation();
    return {
        localeTag,
        formatDate: (d: Date, options?: Intl.DateTimeFormatOptions) => formatAppDate(language, d, options),
        formatDateTime: (d: Date, options?: Intl.DateTimeFormatOptions) =>
            formatAppDateTime(language, d, options),
        formatNumber: (value: number, options?: Intl.NumberFormatOptions) =>
            formatAppNumber(language, value, options),
    };
}
