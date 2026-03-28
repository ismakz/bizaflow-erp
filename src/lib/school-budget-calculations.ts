/**
 * Calculs budgétaires école — logique pure (sans Firestore ni React).
 * @see school-budget-types.ts pour le mapping collections / champs.
 */

import type { SchoolStudentFeeRow } from "@/lib/school-budget-types";

/** Santé financière synthétique (UI : vert / orange / rouge). */
export type SchoolBudgetHealth = "good" | "warning" | "danger";

export type SchoolBudgetMetricsInput = {
    /** Recettes attendues (brut) — somme amountExpected / totalFees. */
    recettesAttenduesBrut: number;
    /** Taux d’insolvabilité en pourcentage (0–100). */
    insolvencyRatePercent: number;
    recettesEncaissées: number;
    dépensesTotales: number;
};

export type SchoolBudgetMetrics = {
    recettesAttenduesBrut: number;
    insolvencyRatePercent: number;
    recettesAjustées: number;
    recettesEncaissées: number;
    dépensesTotales: number;
    résultatRéel: number;
    résultatPrévisionnel: number;
    tauxRecouvrementRéelPercent: number;
    health: SchoolBudgetHealth;
};

/** Borne le taux d’insolvabilité entre 0 et 100 %. */
export function clampInsolvencyRatePercent(rate: number): number {
    if (!Number.isFinite(rate)) return 0;
    return Math.max(0, Math.min(100, rate));
}

/**
 * Somme des montants attendus par élève.
 * `amountExpected` prime sur `totalFees` si présent et numérique.
 */
export function sumStudentsAmountExpected(students: SchoolStudentFeeRow[]): number {
    return students.reduce((sum, s) => {
        const explicit = s.amountExpected;
        if (explicit != null && Number.isFinite(Number(explicit))) {
            return sum + Math.max(0, Number(explicit));
        }
        return sum + Math.max(0, Number(s.totalFees) || 0);
    }, 0);
}

/**
 * Recettes ajustées (prévision réaliste) :
 * brut − (brut × insolvencyRate).
 */
export function computeRecettesAjustées(
    recettesAttenduesBrut: number,
    insolvencyRatePercent: number
): number {
    const brut = Math.max(0, Number(recettesAttenduesBrut) || 0);
    const r = clampInsolvencyRatePercent(insolvencyRatePercent) / 100;
    return brut * (1 - r);
}

export function computeRésultatRéel(recettesEncaissées: number, dépensesTotales: number): number {
    return (Number(recettesEncaissées) || 0) - (Number(dépensesTotales) || 0);
}

export function computeRésultatPrévisionnel(
    recettesAjustées: number,
    dépensesTotales: number
): number {
    return (Number(recettesAjustées) || 0) - (Number(dépensesTotales) || 0);
}

/** Taux de recouvrement réel = encaissé / brut × 100 (0 si brut = 0). */
export function computeTauxRecouvrementRéelPercent(
    recettesEncaissées: number,
    recettesAttenduesBrut: number
): number {
    const brut = Math.max(0, Number(recettesAttenduesBrut) || 0);
    if (brut <= 0) return 0;
    const enc = Math.max(0, Number(recettesEncaissées) || 0);
    return Math.max(0, Math.min(100, Math.round((enc / brut) * 100)));
}

/**
 * Indicateur synthétique (prévision + recouvrement réel) :
 * - danger : résultat prévisionnel < 0 OU recouvrement < 50 %
 * - warning : recouvrement < 80 % OU résultat prévisionnel nul
 * - good : sinon
 */
export function computeSchoolBudgetHealth(
    résultatPrévisionnel: number,
    tauxRecouvrementRéelPercent: number,
    recettesAttenduesBrut = 0
): SchoolBudgetHealth {
    const brut = Math.max(0, Number(recettesAttenduesBrut) || 0);
    if (brut <= 0) return "warning";
    const rec = clampInsolvencyRatePercent(tauxRecouvrementRéelPercent);
    if (résultatPrévisionnel < 0) return "danger";
    if (rec < 50) return "danger";
    if (résultatPrévisionnel === 0 || rec < 80) return "warning";
    return "good";
}

export function computeSchoolBudgetMetrics(input: SchoolBudgetMetricsInput): SchoolBudgetMetrics {
    const brut = Math.max(0, Number(input.recettesAttenduesBrut) || 0);
    const rate = clampInsolvencyRatePercent(input.insolvencyRatePercent);
    const enc = Math.max(0, Number(input.recettesEncaissées) || 0);
    const dep = Math.max(0, Number(input.dépensesTotales) || 0);

    const recettesAjustées = computeRecettesAjustées(brut, rate);
    const résultatRéel = computeRésultatRéel(enc, dep);
    const résultatPrévisionnel = computeRésultatPrévisionnel(recettesAjustées, dep);
    const tauxRecouvrementRéelPercent = computeTauxRecouvrementRéelPercent(enc, brut);
    const health = computeSchoolBudgetHealth(
        résultatPrévisionnel,
        tauxRecouvrementRéelPercent,
        brut
    );

    return {
        recettesAttenduesBrut: brut,
        insolvencyRatePercent: rate,
        recettesAjustées,
        recettesEncaissées: enc,
        dépensesTotales: dep,
        résultatRéel,
        résultatPrévisionnel,
        tauxRecouvrementRéelPercent,
        health,
    };
}
