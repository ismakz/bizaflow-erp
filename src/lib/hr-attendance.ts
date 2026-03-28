import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDocs,
    onSnapshot,
    query,
    serverTimestamp,
    updateDoc,
    where,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrAttendanceRecord, HrAttendanceStatus } from '@/lib/hr-types';

const COL = 'hr_attendance';

export function subscribeAttendanceMonth(
    institutionId: string,
    periodPrefix: string,
    cb: (rows: HrAttendanceRecord[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId));
    return onSnapshot(
        q,
        (snap) => {
            const rows = mapQueryDocs<HrAttendanceRecord>(snap).filter((r) =>
                r.date.startsWith(periodPrefix)
            );
            cb(rows);
        },
        (e) => onErr?.(e)
    );
}

export async function recordAttendance(payload: {
    institutionId: string;
    employeeId: string;
    date: string;
    status: HrAttendanceStatus;
    note?: string;
    recordedBy: string;
}): Promise<string> {
    const ref = await addDoc(collection(db, COL), {
        institutionId: payload.institutionId,
        employeeId: payload.employeeId,
        date: payload.date,
        status: payload.status,
        note: payload.note?.trim() || '',
        recordedBy: payload.recordedBy,
        createdAt: serverTimestamp(),
    });
    return ref.id;
}

/** Évite les doublons (congés approuvés, resaisie) : une ligne par jour / employé / institution. */
export async function upsertAttendanceForDay(payload: {
    institutionId: string;
    employeeId: string;
    date: string;
    status: HrAttendanceStatus;
    note?: string;
    recordedBy: string;
}): Promise<string> {
    const q = query(
        collection(db, COL),
        where('institutionId', '==', payload.institutionId),
        where('employeeId', '==', payload.employeeId),
        where('date', '==', payload.date)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
        const existing = snap.docs[0];
        await updateDoc(doc(db, COL, existing.id), {
            status: payload.status,
            note: payload.note?.trim() || '',
            recordedBy: payload.recordedBy,
        });
        return existing.id;
    }
    return recordAttendance(payload);
}

export async function deleteAttendanceRecord(id: string): Promise<void> {
    await deleteDoc(doc(db, COL, id));
}

/** Pour KPI : absences dans l’intervalle [start, end] YYYY-MM-DD */
export async function countAbsencesInRange(
    institutionId: string,
    start: string,
    end: string
): Promise<{ absent: number; totalRecords: number }> {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId));
    const snap = await getDocs(q);
    let absent = 0;
    let total = 0;
    snap.forEach((d) => {
        const r = d.data() as HrAttendanceRecord;
        if (r.date >= start && r.date <= end) {
            total++;
            if (r.status === 'absent') absent++;
        }
    });
    return { absent, totalRecords: total };
}
