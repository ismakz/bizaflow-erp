/**
 * Erreurs renvoyées par les API Routes microfinance (Admin SDK).
 * Le code métier utilise `formatMfApiUserMessage` + clés `mf_api_err_*` dans locales.
 */

import type { TranslationKey } from '@/lib/translations';

export class MfApiError extends Error {
    readonly httpStatus: number;
    readonly hint?: string;
    /** Détail serveur (ex. message Firebase après échec verifyIdToken). */
    readonly detail?: string;

    constructor(message: string, httpStatus: number, options?: { hint?: string; detail?: string }) {
        super(message);
        this.name = 'MfApiError';
        this.httpStatus = httpStatus;
        this.hint = options?.hint;
        this.detail = options?.detail;
    }
}

/**
 * Évite d’afficher des messages JSON.parse bruts côté client quand la vérif Admin échoue
 * (souvent mauvais projet / clé service account).
 */
export function sanitizeMicrofinanceAuthErrorDetail(raw: unknown): string {
    const msg = raw instanceof Error ? raw.message : String(raw ?? '');
    if (!msg.trim()) return '';
    if (/not valid JSON|Unexpected token|JSON\.parse|unexpected token/i.test(msg)) {
        return 'Vérification du jeton impossible (configuration ou réponse invalide). Vérifiez que FIREBASE_SERVICE_ACCOUNT_JSON correspond au même projet Firebase que NEXT_PUBLIC_FIREBASE_*, puis déconnectez-vous et reconnectez-vous.';
    }
    return msg;
}

/** Extrait un identifiant stable pour la traduction (ex. KYC_NOT_VERIFIED: … → kyc_not_verified). */
export function mfApiErrorCode(raw: string): string {
    const i = raw.indexOf(':');
    const head = (i > 0 ? raw.slice(0, i) : raw).trim();
    return head.replace(/\s+/g, '_').toLowerCase();
}

/**
 * Message affichable pour l’utilisateur (i18n si clé `mf_api_err_<code>` existe).
 */
export function formatMfApiUserMessage(err: unknown, t: (key: TranslationKey) => string): string {
    if (err instanceof MfApiError) {
        const code = mfApiErrorCode(err.message);
        const key = `mf_api_err_${code}` as TranslationKey;
        const translated = t(key);
        let base: string;
        if (translated !== key) base = translated;
        else if (err.hint) base = err.hint;
        else base = err.message;
        const d = err.detail?.trim();
        if (d && !base.includes(d)) return `${base}\n\n${d}`;
        return base;
    }
    if (err instanceof Error) return err.message;
    return t('mf_api_err_generic');
}
