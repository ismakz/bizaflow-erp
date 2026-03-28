/**
 * Codes à usage unique pour double validation (guichet / décaissement agent crédit).
 * Écriture consommation dans la même transaction Firestore Admin que l’opération financière.
 */

import { FieldValue, Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';

export type MfDualApprovalPurpose = 'withdrawal' | 'loan_disburse' | 'any';

export interface MfDualApprovalCodeDoc {
    institutionId: string;
    code: string;
    purpose: MfDualApprovalPurpose;
    minAmount: number;
    maxAmount: number;
    createdByUid: string;
    createdByName: string;
    createdAt: unknown;
    expiresAt: Timestamp;
    used: boolean;
    usedAt?: unknown;
    usedByUid?: string;
    usedForPurpose?: string;
    usedAmount?: number;
}

function randomSixDigits(): string {
    return String(Math.floor(100_000 + Math.random() * 900_000));
}

export async function createMfDualApprovalCode(
    db: Firestore,
    params: {
        institutionId: string;
        createdByUid: string;
        createdByName: string;
        purpose: MfDualApprovalPurpose;
        minAmount?: number;
        maxAmount?: number;
        ttlMs?: number;
    },
): Promise<{ code: string; expiresAtIso: string; docId: string }> {
    const ttl = params.ttlMs ?? 600_000;
    const expires = new Date(Date.now() + ttl);
    const code = randomSixDigits();
    const ref = db.collection('mf_dual_approval_codes').doc();
    const payload: MfDualApprovalCodeDoc = {
        institutionId: params.institutionId,
        code,
        purpose: params.purpose,
        minAmount: params.minAmount ?? 0,
        maxAmount: params.maxAmount ?? 1e12,
        createdByUid: params.createdByUid,
        createdByName: params.createdByName,
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromDate(expires),
        used: false,
    };
    await ref.set(payload);
    return { code, expiresAtIso: expires.toISOString(), docId: ref.id };
}

export async function consumeMfDualApprovalCodeInTransaction(
    tx: Transaction,
    db: Firestore,
    input: {
        institutionId: string;
        code: string;
        purpose: 'withdrawal' | 'loan_disburse';
        amount: number;
        actorUid: string;
    },
): Promise<{ issuerUid: string; issuerName: string }> {
    const trimmed = input.code.replace(/\s/g, '');
    if (!/^\d{6}$/.test(trimmed)) {
        throw new Error('DUAL_CODE_FORMAT: le code doit comporter 6 chiffres.');
    }
    const q = db
        .collection('mf_dual_approval_codes')
        .where('institutionId', '==', input.institutionId)
        .where('code', '==', trimmed)
        .where('used', '==', false)
        .limit(1);
    const snap = await tx.get(q);
    if (snap.empty) throw new Error('DUAL_CODE_INVALID: code invalide ou déjà utilisé.');
    const doc = snap.docs[0];
    const data = doc.data() as MfDualApprovalCodeDoc;
    const exp = data.expiresAt as Timestamp;
    if (exp.toMillis() < Date.now()) throw new Error('DUAL_CODE_EXPIRED');
    const minA = Number(data.minAmount ?? 0);
    const maxA = Number(data.maxAmount ?? 1e15);
    if (input.amount < minA || input.amount > maxA) {
        throw new Error('DUAL_CODE_AMOUNT_MISMATCH: montant hors plage du code.');
    }
    const purp = data.purpose;
    if (purp !== 'any' && purp !== input.purpose) {
        throw new Error('DUAL_CODE_PURPOSE_MISMATCH');
    }
    if (data.createdByUid === input.actorUid) {
        throw new Error('DUAL_CODE_SAME_ACTOR: un autre collaborateur doit émettre le code.');
    }
    tx.update(doc.ref, {
        used: true,
        usedAt: FieldValue.serverTimestamp(),
        usedByUid: input.actorUid,
        usedForPurpose: input.purpose,
        usedAmount: input.amount,
    });
    return { issuerUid: data.createdByUid, issuerName: data.createdByName ?? '' };
}
