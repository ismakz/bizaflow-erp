import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
    where,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrDepartment } from '@/lib/hr-types';

const COL = 'hr_departments';

export function subscribeDepartments(
    institutionId: string,
    cb: (rows: HrDepartment[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId), orderBy('name'));
    return onSnapshot(
        q,
        (snap) => {
            cb(mapQueryDocs<HrDepartment>(snap));
        },
        (e) => onErr?.(e)
    );
}

export async function addDepartment(institutionId: string, name: string, code?: string): Promise<string> {
    const ref = await addDoc(collection(db, COL), {
        institutionId,
        name: name.trim(),
        code: code?.trim() || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
}

export async function updateDepartment(id: string, name: string, code?: string): Promise<void> {
    await updateDoc(doc(db, COL, id), {
        name: name.trim(),
        code: code?.trim() || '',
        updatedAt: serverTimestamp(),
    });
}

export async function deleteDepartment(id: string): Promise<void> {
    await deleteDoc(doc(db, COL, id));
}
