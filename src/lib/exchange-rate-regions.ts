export type RegionOption = {
    code: string;
    label: string;
    currency: string;
    /** Taux indicatif proposé à la sélection du pays (unités locales / 1 USD). */
    suggestedRate: number;
};

export const REGION_OPTIONS: RegionOption[] = [
    { code: "CD", label: "RDC", currency: "CDF", suggestedRate: 2800 },
    { code: "RW", label: "Rwanda", currency: "RWF", suggestedRate: 1300 },
    { code: "BI", label: "Burundi", currency: "BIF", suggestedRate: 2900 },
    { code: "UG", label: "Ouganda", currency: "UGX", suggestedRate: 3700 },
    { code: "TZ", label: "Tanzanie", currency: "TZS", suggestedRate: 2500 },
    { code: "KE", label: "Kenya", currency: "KES", suggestedRate: 130 },
    { code: "CG", label: "Congo-Brazzaville", currency: "XAF", suggestedRate: 600 },
    { code: "GA", label: "Gabon", currency: "XAF", suggestedRate: 600 },
    { code: "CM", label: "Cameroun", currency: "XAF", suggestedRate: 600 },
];

export function findRegionByCode(code: string): RegionOption | undefined {
    return REGION_OPTIONS.find((r) => r.code === code);
}
