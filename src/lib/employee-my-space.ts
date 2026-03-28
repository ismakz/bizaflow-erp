/**
 * Portail employé — actualités, documents, notifications (filtrage `companyId`).
 */

import {
    collection,
    doc,
    onSnapshot,
    orderBy,
    query,
    updateDoc,
    where,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { CompanyAnnouncement, EmployeeDocumentMeta } from '@/lib/hr-types';
import type { InstitutionPromotion } from '@/lib/promotions-types';

const ANN = 'company_announcements';
const DOCS = 'employee_documents';

export interface InAppNotificationRow {
    id?: string;
    userId: string;
    type?: string;
    title?: string;
    message?: string;
    read?: boolean;
    timestamp?: unknown;
    senderId?: string;
    senderName?: string;
}

export function subscribeCompanyAnnouncements(
    companyId: string,
    cb: (rows: CompanyAnnouncement[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, ANN),
        where('companyId', '==', companyId),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<CompanyAnnouncement>(snap)),
        (e) => onErr?.(e)
    );
}

export function subscribePromotionsForCompany(
    companyId: string,
    cb: (rows: InstitutionPromotion[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(collection(db, 'promotions'), where('institutionId', '==', companyId));
    return onSnapshot(
        q,
        (snap) => {
            const rows = mapQueryDocs<InstitutionPromotion>(snap);
            rows.sort((a, b) => {
                const pa = (a.priority ?? 0) - (b.priority ?? 0);
                if (pa !== 0) return pa;
                const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                return tb - ta;
            });
            cb(rows);
        },
        (e) => onErr?.(e)
    );
}

export function subscribeEmployeeDocuments(
    companyId: string,
    employeeId: string,
    cb: (rows: EmployeeDocumentMeta[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, DOCS),
        where('companyId', '==', companyId),
        where('employeeId', '==', employeeId)
    );
    return onSnapshot(
        q,
        (snap) => {
            const rows = mapQueryDocs<EmployeeDocumentMeta>(snap);
            rows.sort((a, b) => {
                const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                return tb - ta;
            });
            cb(rows);
        },
        (e) => onErr?.(e)
    );
}

export function subscribeInAppNotifications(
    userUid: string,
    cb: (rows: InAppNotificationRow[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, 'notifications'),
        where('userId', '==', userUid),
        orderBy('timestamp', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<InAppNotificationRow>(snap)),
        (e) => onErr?.(e)
    );
}

export async function markInAppNotificationRead(notifId: string): Promise<void> {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
}
