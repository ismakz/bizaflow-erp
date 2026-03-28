import fr from '../locales/fr.json';
import en from '../locales/en.json';
import swPartial from '../locales/sw.json';
import lnPartial from '../locales/ln.json';
import rwPartial from '../locales/rw.json';
import ptPartial from '../locales/pt.json';
import esPartial from '../locales/es.json';
import woPartial from '../locales/wo.json';
import yoPartial from '../locales/yo.json';
import haPartial from '../locales/ha.json';
import sgPartial from '../locales/sg.json';
import luPartial from '../locales/lu.json';

type FrDict = typeof fr;

/** Fusionne le français (référence) avec les surcharges d’une locale : clés absentes → français. */
function mergeWithFr(partial: Partial<Record<string, string>>): FrDict {
    return { ...fr, ...partial } as FrDict;
}

export const translations = {
    fr,
    en: mergeWithFr(en as Partial<Record<string, string>>),
    sw: mergeWithFr(swPartial as Partial<Record<string, string>>),
    ln: mergeWithFr(lnPartial as Partial<Record<string, string>>),
    rw: mergeWithFr(rwPartial as Partial<Record<string, string>>),
    pt: mergeWithFr(ptPartial as Partial<Record<string, string>>),
    es: mergeWithFr(esPartial as Partial<Record<string, string>>),
    wo: mergeWithFr(woPartial as Partial<Record<string, string>>),
    yo: mergeWithFr(yoPartial as Partial<Record<string, string>>),
    ha: mergeWithFr(haPartial as Partial<Record<string, string>>),
    sg: mergeWithFr(sgPartial as Partial<Record<string, string>>),
    lu: mergeWithFr(luPartial as Partial<Record<string, string>>),
} as const;

export type Language = keyof typeof translations;

export const SUPPORTED_LANGUAGES: Language[] = [
    'fr',
    'en',
    'pt',
    'es',
    'sw',
    'ln',
    'rw',
    'wo',
    'yo',
    'ha',
    'sg',
    'lu',
];

export type TranslationKey = keyof typeof fr | (string & {});
