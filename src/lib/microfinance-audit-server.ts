/**
 * Écriture des traces `audit_logs` (guichet MF) depuis les routes API Admin SDK.
 * Les documents sont créés dans la même transaction Firestore que les mouvements.
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';

export type MfTellerAuditAction = 'deposit' | 'withdrawal' | 'internal_transfer' | 'loan_disbursement';

export interface MfTellerAuditPayload {
    institutionId: string;
    action: MfTellerAuditAction;
    agentUid: string;
    agentName: string;
    ip: string;
    reference: string;
    transactionId: string;
    amount: number;
    accountId?: string;
    memberId?: string;
    memberName?: string;
    accountNumber?: string;
    doubleSignatureRequired: boolean;
    approverUid?: string;
    approverName?: string;
    /** Détail libre (ex. virement : compte destination, 2e référence) */
    extra?: Record<string, unknown>;
}

/**
 * Ajoute un document immuable dans `audit_logs` au sein d'une transaction Admin.
 */
export function writeMfTellerAuditLogInTransaction(
    tx: Transaction,
    db: Firestore,
    payload: MfTellerAuditPayload,
): void {
    const docRef = db.collection('audit_logs').doc();
    tx.set(docRef, {
        institutionId: payload.institutionId,
        category: 'microfinance_teller',
        action: payload.action,
        agentUid: payload.agentUid,
        agentName: payload.agentName,
        ip: payload.ip,
        reference: payload.reference,
        transactionId: payload.transactionId,
        amount: payload.amount,
        accountId: payload.accountId ?? null,
        memberId: payload.memberId ?? null,
        memberName: payload.memberName ?? null,
        accountNumber: payload.accountNumber ?? null,
        doubleSignatureRequired: payload.doubleSignatureRequired,
        approverUid: payload.approverUid ?? null,
        approverName: payload.approverName ?? null,
        extra: payload.extra ?? null,
        occurredAt: FieldValue.serverTimestamp(),
    });
}
