import type { Timestamp } from "firebase/firestore";

/**
 * =============================================================================
 * Module Budget École — architecture données (Firestore)
 * =============================================================================
 *
 * Le module **ne duplique pas** les encaissements ni les dépenses : il s’appuie
 * sur les collections déjà utilisées par le module école, et ajoute une collection
 * dédiée aux enveloppes budgétaires prévisionnelles.
 *
 * | Concept métier (demande) | Collection Firestore | Remarque |
 * |-------------------------|----------------------|----------|
 * | school_fees (barèmes)   | `fee_types`          | Motifs / montants par école |
 * | school_payments         | `payments`           | Encaissements (module Encaissements) |
 * | school_expenses         | `expenses`           | Dépenses (page Dépenses) |
 * | school_budget           | `school_budgets`     | Budget prévisionnel par période |
 * | (paramètres)            | `school_budget_settings/{schoolId}` | Taux d’insolvabilité global |
 *
 * Données dérivées (non stockées dans ce module) :
 * - **Recettes attendues (brut)** : somme des montants attendus par élève. Champ Firestore
 *   usuel : `totalFees` sur `students`. Si `amountExpected` est présent sur un document, il est
 *   prioritaire (évolution future / alias métier « school_students »).
 * - **Recettes encaissées** : somme des `amount` sur `payments` pour `schoolId`.
 * - **Dépenses totales** : somme des `amount` sur `expenses` pour `schoolId`.
 * - **Solde (trésorerie simple)** : encaissé − dépenses (indicateur de gestion, pas bilan comptable).
 * - **Taux d’insolvabilité** : `insolvencyRate` (%), configurable — document
 *   `school_budget_settings/{schoolId}` (recommandé) et/ou champ optionnel sur `school_budgets`.
 * - **Recettes ajustées** : brut × (1 − insolvencyRate/100).
 * - **Taux de recouvrement réel** : encaissé / attendu brut × 100 (0 si brut = 0).
 *
 * Index : aucun index composite obligatoire si les requêtes utilisent uniquement
 * `where("schoolId", "==", id)` et le tri se fait côté client (comme ailleurs dans le module).
 * =============================================================================
 */

/** Firestore `fee_types` — catalogue des frais / motifs (montant unitaire). */
export type SchoolFeeType = {
    schoolId: string;
    name: string;
    amount: number;
    createdBy?: string;
    createdAt?: Timestamp | null;
    updatedAt?: Timestamp | null;
};

export type SchoolFeeTypeDoc = SchoolFeeType & { id: string };

/** Document `students` — montant total de frais attendus pour l’élève. */
export type SchoolStudentFeeRow = {
    totalFees?: number;
    /** Si défini, prioritaire sur `totalFees` pour l’agrégat « recettes attendues ». */
    amountExpected?: number;
};

/** Firestore `payments` — encaissement lié à un élève (recette). */
export type SchoolPayment = {
    schoolId: string;
    studentId: string;
    studentName?: string;
    className?: string;
    amount: number;
    category: string;
    /** Motif (aligné module encaissements). */
    motif_id?: string;
    motif_name?: string;
    montant_attendu?: number;
    reste_a_payer?: number;
    date: Timestamp;
    recordedBy: string;
};

export type SchoolPaymentDoc = SchoolPayment & { id: string };

/** Firestore `expenses` — dépense d’établissement. */
export type SchoolExpense = {
    schoolId: string;
    amount: number;
    category: string;
    description?: string;
    date: Timestamp;
    createdAt?: Timestamp | null;
};

export type SchoolExpenseDoc = SchoolExpense & { id: string };

/** Ligne optionnelle de détail dans un budget prévisionnel. */
export type SchoolBudgetLine = {
    label: string;
    kind: "revenue" | "expense";
    plannedAmount: number;
    notes?: string;
};

/**
 * Firestore `school_budgets` — enveloppe budgétaire pour une période (ex. année scolaire).
 * Les totaux `revenuePlannedTotal` / `expensePlannedTotal` peuvent être dénormalisés
 * pour affichage rapide ; sinon ils peuvent être recalculés depuis `lines`.
 */
/**
 * Paramètres financiers budgétaires par établissement (1 doc / école).
 * Firestore : `school_budget_settings/{schoolId}` (id = schoolId).
 */
export type SchoolBudgetFinanceSettings = {
    schoolId: string;
    /**
     * Part des frais attendus non perçue (ex. 10 = 10 %).
     * Utilisé pour les recettes ajustées et le résultat prévisionnel.
     */
    insolvencyRate: number;
    updatedAt?: Timestamp | null;
    updatedBy?: string;
};

export type SchoolBudget = {
    schoolId: string;
    label: string;
    periodStart: Timestamp;
    periodEnd: Timestamp;
    currency?: string;
    /**
     * Taux d’insolvabilité (%) pour cette période — optionnel.
     * Si absent, utiliser `school_budget_settings` pour les KPI globaux.
     */
    insolvencyRate?: number;
    /** Total prévisionnel recettes (optionnel, denormalized). */
    revenuePlannedTotal?: number;
    /** Total prévisionnel dépenses (optionnel, denormalized). */
    expensePlannedTotal?: number;
    lines?: SchoolBudgetLine[];
    createdAt?: Timestamp | null;
    updatedAt?: Timestamp | null;
    createdBy?: string;
};

export type SchoolBudgetDoc = SchoolBudget & { id: string };

/** Agrège les montants des lignes (recettes / dépenses prévisionnelles). */
export function totalsFromSchoolBudgetLines(
    lines: SchoolBudgetLine[] | undefined | null
): { revenue: number; expense: number } {
    if (!lines?.length) return { revenue: 0, expense: 0 };
    let revenue = 0;
    let expense = 0;
    for (const ln of lines) {
        const a = Number(ln.plannedAmount) || 0;
        if (ln.kind === "revenue") revenue += a;
        else expense += a;
    }
    return { revenue, expense };
}
