/** Document `app_settings/global_finance` — taux et devise locale pour tout le dashboard. */
export type GlobalFinanceSettings = {
    countryCode: string;
    countryLabel: string;
    localCurrencyCode: string;
    /** Nombre d’unités de la devise locale pour 1 USD (ex. 2800 CDF = 1 $). */
    localUnitsPerUsd: number;
    updatedAt?: unknown;
    updatedByUid?: string;
};

export const APP_SETTINGS_COLLECTION = "app_settings";
export const GLOBAL_FINANCE_DOC_ID = "global_finance";

export const DEFAULT_GLOBAL_FINANCE: GlobalFinanceSettings = {
    countryCode: "CD",
    countryLabel: "RDC",
    localCurrencyCode: "CDF",
    localUnitsPerUsd: 2800,
};
