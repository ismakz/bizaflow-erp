import fr from '../locales/fr.json';
import en from '../locales/en.json';

export const translations = {
    fr,
    en
} as const;

export type Language = 'fr' | 'en';
export type TranslationKey = keyof typeof fr | (string & {});
