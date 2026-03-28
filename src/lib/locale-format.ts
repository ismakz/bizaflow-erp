import type { Language } from '@/lib/translations';

/** Balises BCP 47 pour `Intl` et `<html lang>`. Repli `fr-CD` si le moteur ne connaît pas la locale. */
const LOCALE_BY_LANGUAGE: Record<Language, string> = {
    fr: 'fr-CD',
    en: 'en-GB',
    pt: 'pt-AO',
    es: 'es-419',
    sw: 'sw-CD',
    ln: 'ln-CD',
    rw: 'rw-RW',
    wo: 'wo-SN',
    yo: 'yo-NG',
    ha: 'ha-NG',
    sg: 'sg-CF',
    lu: 'lua-CD',
};

export function appLocaleTag(lang: Language): string {
    return LOCALE_BY_LANGUAGE[lang] ?? 'fr-CD';
}

export function formatAppDate(lang: Language, d: Date, options?: Intl.DateTimeFormatOptions): string {
    const defaults: Intl.DateTimeFormatOptions = {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    };
    const tag = appLocaleTag(lang);
    try {
        return d.toLocaleDateString(tag, options ?? defaults);
    } catch {
        return d.toLocaleDateString('fr-CD', options ?? defaults);
    }
}

export function formatAppDateTime(lang: Language, d: Date, options?: Intl.DateTimeFormatOptions): string {
    const defaults: Intl.DateTimeFormatOptions = {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    };
    const tag = appLocaleTag(lang);
    try {
        return d.toLocaleString(tag, options ?? defaults);
    } catch {
        return d.toLocaleString('fr-CD', options ?? defaults);
    }
}

export function formatAppNumber(lang: Language, value: number, options?: Intl.NumberFormatOptions): string {
    const tag = appLocaleTag(lang);
    try {
        return new Intl.NumberFormat(tag, options).format(value);
    } catch {
        return new Intl.NumberFormat('fr-CD', options).format(value);
    }
}
