import {
    addDoc,
    collection,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    where,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrAuditLogEntry } from '@/lib/hr-audit-types';

const COL = 'hr_audit_logs';

export async function appendHrAuditLog(entry: Omit<HrAuditLogEntry, 'id' | 'createdAt'>): Promise<void> {
    await addDoc(collection(db, COL), {
        institutionId: entry.institutionId,
        actorUid: entry.actorUid,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        summary: entry.summary,
        details: entry.details ?? {},
        createdAt: serverTimestamp(),
    });
}

/** Propriétaire institution uniquement (règles Firestore). */
export function subscribeHrAuditLogs(
    institutionId: string,
    onData: (rows: HrAuditLogEntry[]) => void,
    onError?: (e: Error) => void,
    maxRows = 2000
): Unsubscribe {
    const q = query(
        collection(db, COL),
        where('institutionId', '==', institutionId),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => {
            const rows = mapQueryDocs<HrAuditLogEntry>(snap);
            onData(rows.slice(0, maxRows));
        },
        (e) => onError?.(e)
    );
}
