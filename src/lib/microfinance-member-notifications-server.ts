/**
 * Alertes in-app portail membre — écriture dans `mf_member_notifications` (transaction Admin).
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import type { MFMemberNotification } from '@/lib/microfinance-types';

export function writeMfMemberNotificationInTransaction(
    tx: Transaction,
    db: Firestore,
    payload: {
        institutionId: string;
        memberId: string;
        type: MFMemberNotification['type'];
        title: string;
        body: string;
        reference?: string;
        transactionId?: string;
    },
): void {
    tx.set(db.collection('mf_member_notifications').doc(), {
        institutionId: payload.institutionId,
        memberId: payload.memberId,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        read: false,
        reference: payload.reference ?? null,
        transactionId: payload.transactionId ?? null,
        createdAt: FieldValue.serverTimestamp(),
    });
}
