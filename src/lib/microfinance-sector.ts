/**
 * Bizaflow Switch — adaptation vocabulaire / multiplicateurs selon le secteur institutionnel.
 */

export type MFInstitutionSector = 'market_mfi' | 'agricultural_coop' | 'school_bank';

export const MF_INSTITUTION_SECTOR_LABELS: Record<MFInstitutionSector, string> = {
    market_mfi: 'Microfinance de marché',
    agricultural_coop: 'Coopérative agricole',
    school_bank: 'Banque scolaire / caisse école',
};

/** Multiplicateur indicatif des frais dossier affichés (1 = référence). */
export function mfSectorFileFeeFactor(sector: MFInstitutionSector | undefined | null): number {
    if (sector === 'agricultural_coop') return 0.85;
    if (sector === 'school_bank') return 0.9;
    return 1;
}

/** Multiplicateur indicatif du plafond crédit / épargne (1 = référence). */
export function mfSectorMaxLoanMultiplierFactor(sector: MFInstitutionSector | undefined | null): number {
    if (sector === 'agricultural_coop') return 1.1;
    if (sector === 'school_bank') return 0.85;
    return 1;
}
