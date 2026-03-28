/**
 * writeAccountingEntry — Utilitaire Double Entrée OHADA
 *
 * Chaque transaction génère TOUJOURS deux lignes dans `accounting_entries` :
 *   - Une ligne DÉBIT (actif augmente ou charge constatée)
 *   - Une ligne CRÉDIT (passif augmente ou produit constaté)
 *
 * Règle d'or OHADA : Σ Débits = Σ Crédits pour chaque opération.
 */

import {
    collection,
    addDoc,
    writeBatch,
    doc,
    serverTimestamp,
    Timestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { OHADA_BY_NUMBER } from "@/config/ohada_accounts";

export type AccountingEntryInput = {
    schoolId: string;
    date: Timestamp;
    account_number: string;
    libelle: string;
    debit: number;
    credit: number;
    transaction_id: string;
    type: "payment" | "expense" | "adjustment";
    validated?: boolean;
    createdBy?: string;
};

/**
 * Write a balanced pair of accounting entries (debit + credit) in a single batch.
 * Throws if debit !== credit (broken balance).
 */
export async function writeDoubleEntry(params: {
    schoolId: string;
    date: Timestamp;
    libelle: string;
    debitAccount: string;     // Account number to debit
    creditAccount: string;    // Account number to credit
    amount: number;
    type: "payment" | "expense" | "adjustment";
    transaction_id: string;
    createdBy?: string;
    validated?: boolean;
}): Promise<void> {
    const {
        schoolId, date, libelle,
        debitAccount, creditAccount, amount,
        type, transaction_id, createdBy, validated = false,
    } = params;

    if (amount <= 0) throw new Error("Amount must be positive for a double entry.");

    const debitLabel = OHADA_BY_NUMBER[debitAccount]?.label ?? debitAccount;
    const creditLabel = OHADA_BY_NUMBER[creditAccount]?.label ?? creditAccount;

    const batch = writeBatch(db);
    const entriesRef = collection(db, "accounting_entries");

    // DEBIT line
    batch.set(doc(entriesRef), {
        schoolId,
        date,
        account_number: debitAccount,
        account_label: debitLabel,
        libelle,
        debit: amount,
        credit: 0,
        transaction_id,
        type,
        validated,
        createdBy: createdBy ?? "Système",
        createdAt: serverTimestamp(),
    } satisfies Omit<AccountingEntryInput, "debit" | "credit"> & { debit: number; credit: number; account_label: string; createdAt: any });

    // CREDIT line
    batch.set(doc(entriesRef), {
        schoolId,
        date,
        account_number: creditAccount,
        account_label: creditLabel,
        libelle,
        debit: 0,
        credit: amount,
        transaction_id,
        type,
        validated,
        createdBy: createdBy ?? "Système",
        createdAt: serverTimestamp(),
    } satisfies Omit<AccountingEntryInput, "debit" | "credit"> & { debit: number; credit: number; account_label: string; createdAt: any });

    await batch.commit();
}

/**
 * Convenience: record a school fee payment.
 *   Débit  571 (Caisse)          ← cash received
 *   Crédit 706 (Services scolaires) ← revenue recognized
 */
export async function writePaymentEntry(params: {
    schoolId: string;
    date: Timestamp;
    amount: number;
    studentName: string;
    motifName: string;
    transaction_id: string;
    createdBy?: string;
}): Promise<void> {
    await writeDoubleEntry({
        schoolId: params.schoolId,
        date: params.date,
        libelle: `Frais scolaires – ${params.motifName} – ${params.studentName}`,
        debitAccount: "571",
        creditAccount: "706",
        amount: params.amount,
        type: "payment",
        transaction_id: params.transaction_id,
        createdBy: params.createdBy,
        validated: true, // Payments auto-validated (real cash received)
    });
}

/**
 * Convenience: record a school expense.
 *   Débit  [ohadaAccount]  ← charge constatée (661, 6051, 6045…)
 *   Crédit 571 (Caisse)    ← cash disbursed
 */
export async function writeExpenseEntry(params: {
    schoolId: string;
    date: Timestamp;
    amount: number;
    ohadaAccount: string;
    description: string;
    transaction_id: string;
    createdBy?: string;
    validated?: boolean;
}): Promise<void> {
    await writeDoubleEntry({
        schoolId: params.schoolId,
        date: params.date,
        libelle: params.description,
        debitAccount: params.ohadaAccount,
        creditAccount: "571",
        amount: params.amount,
        type: "expense",
        transaction_id: params.transaction_id,
        createdBy: params.createdBy,
        validated: params.validated ?? false, // Expenses need comptable validation
    });
}
