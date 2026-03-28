import {
    addDoc,
    collection,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
    where,
    writeBatch,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrPayrollLineDetail, HrSalaryAdvance, HrSalaryAdvanceStatus } from '@/lib/hr-types';

const COL = 'hr_salary_advances';

export function subscribeSalaryAdvances(
    institutionId: string,
    cb: (rows: HrSalaryAdvance[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId), orderBy('createdAt', 'desc'));
    return onSnapshot(
        q,
        (snap) => {
            cb(mapQueryDocs<HrSalaryAdvance>(snap));
        },
        (e) => onErr?.(e)
    );
}

export async function requestSalaryAdvance(payload: {
    institutionId: string;
    employeeId: string;
    employeeName: string;
    amount: number;
    reason?: string;
    requestedBy: string;
}): Promise<string> {
    const ref = await addDoc(collection(db, COL), {
        institutionId: payload.institutionId,
        employeeId: payload.employeeId,
        employeeName: payload.employeeName,
        amount: Math.max(0, payload.amount),
        reason: payload.reason?.trim() || '',
        status: 'pending_accountant' as HrSalaryAdvanceStatus,
        requestedBy: payload.requestedBy,
        requestedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
}

export async function accountantValidateAdvance(
    advanceId: string,
    accountantUid: string,
    approve: boolean,
    rejectedReason?: string
): Promise<void> {
    const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
        validatedBy: accountantUid,
        validatedAt: serverTimestamp(),
    };
    if (approve) {
        patch.status = 'approved';
    } else {
        patch.status = 'rejected';
        patch.rejectedReason = rejectedReason || '';
    }
    await updateDoc(doc(db, COL, advanceId), patch);
}

export async function markAdvanceDisbursed(advanceId: string): Promise<void> {
    const ref = doc(db, COL, advanceId);
    const snap = await getDoc(ref);
    const raw = snap.exists() ? (snap.data() as HrSalaryAdvance) : undefined;
    const amount = Math.max(0, Number(raw?.amount) || 0);
    await updateDoc(ref, {
        status: 'disbursed',
        disbursedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        remainingBalance: amount,
    });
}

function remainingOnAdvance(a: HrSalaryAdvance): number {
    if (a.status !== 'disbursed') return 0;
    if (a.remainingBalance != null && !Number.isNaN(a.remainingBalance)) {
        return Math.max(0, a.remainingBalance);
    }
    return Math.max(0, a.amount);
}

/**
 * À l’enregistrement d’une paie payée : diminue les soldes d’avance (FIFO sur `createdAt`).
 */
export async function applyAdvanceRepaymentsAfterPayroll(
    institutionId: string,
    lines: HrPayrollLineDetail[]
): Promise<void> {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId), orderBy('createdAt', 'asc'));
    const snap = await getDocs(q);
    const all = mapQueryDocs<HrSalaryAdvance>(snap).filter((a) => a.status === 'disbursed' && a.id);

    const originals = new Map<string, number>();
    for (const adv of all) {
        originals.set(adv.id!, remainingOnAdvance(adv));
    }
    const working = new Map(originals);

    for (const line of lines) {
        let left = Math.max(0, line.advanceRepayment ?? 0);
        if (left <= 0 || !line.employeeId) continue;
        const mine = all.filter((a) => a.employeeId === line.employeeId);
        for (const adv of mine) {
            if (left <= 0) break;
            const id = adv.id!;
            const rem = working.get(id) ?? 0;
            if (rem <= 0) continue;
            const take = Math.min(left, rem);
            working.set(id, Math.round((rem - take) * 100) / 100);
            left = Math.round((left - take) * 100) / 100;
        }
    }

    let batch = writeBatch(db);
    let ops = 0;
    for (const [id, finalBal] of working) {
        const orig = originals.get(id);
        if (orig === undefined || finalBal === orig) continue;
        batch.update(doc(db, COL, id), {
            remainingBalance: finalBal,
            updatedAt: serverTimestamp(),
        });
        ops++;
        if (ops >= 450) {
            await batch.commit();
            batch = writeBatch(db);
            ops = 0;
        }
    }
    if (ops > 0) await batch.commit();
}
