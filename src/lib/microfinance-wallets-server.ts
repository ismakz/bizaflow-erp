/**
 * Portefeuilles multi-devises par membre : mf_members/{memberId}/wallets/{USD|CDF|RWF}
 * Écriture Admin SDK uniquement (transactions).
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';

export const MF_WALLET_CURRENCIES = ['USD', 'CDF', 'RWF'] as const;
export type MFWalletCurrencyCode = (typeof MF_WALLET_CURRENCIES)[number];

export function mfWalletRef(db: Firestore, memberId: string, code: MFWalletCurrencyCode) {
    return db.collection('mf_members').doc(memberId).collection('wallets').doc(code);
}

/** Incrémente le solde d’un portefeuille (crée le document si absent). */
export function incrementMfMemberWalletInTransaction(
    tx: Transaction,
    db: Firestore,
    p: {
        institutionId: string;
        memberId: string;
        currencyCode: MFWalletCurrencyCode;
        delta: number;
    },
): void {
    const ref = mfWalletRef(db, p.memberId, p.currencyCode);
    tx.set(
        ref,
        {
            institutionId: p.institutionId,
            memberId: p.memberId,
            currencyCode: p.currencyCode,
            balance: FieldValue.increment(p.delta),
            updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
    );
}

/** Recalcule le portefeuille USD à partir de la somme des comptes actifs (hors portefeuilles CDF/RWF). */
export async function reconcileMemberUsdWalletFromAccounts(
    db: Firestore,
    institutionId: string,
    memberId: string,
): Promise<number> {
    const snap = await db
        .collection('mf_accounts')
        .where('memberId', '==', memberId)
        .where('institutionId', '==', institutionId)
        .get();
    let sum = 0;
    snap.forEach((d) => {
        const a = d.data() as { status?: string; balance?: number };
        if (a.status === 'active') sum += Number(a.balance) || 0;
    });
    const ref = mfWalletRef(db, memberId, 'USD');
    await ref.set(
        {
            institutionId,
            memberId,
            currencyCode: 'USD',
            balance: Math.round(sum * 100) / 100,
            updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
    );
    return sum;
}

/** Crée CDF et RWF à 0 si absents (USD géré par reconcile / incréments). */
export async function ensureSecondaryWalletsZero(
    db: Firestore,
    institutionId: string,
    memberId: string,
): Promise<void> {
    for (const code of ['CDF', 'RWF'] as const) {
        const ref = mfWalletRef(db, memberId, code);
        const snap = await ref.get();
        if (!snap.exists) {
            await ref.set({
                institutionId,
                memberId,
                currencyCode: code,
                balance: 0,
                updatedAt: FieldValue.serverTimestamp(),
            });
        }
    }
}
