import {
    addDoc,
    collection,
    doc,
    getDocs,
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
import type { HrEmployeeLoan, HrLoanInstallment, HrPayrollLineDetail } from '@/lib/hr-types';
import { generateLoanSimulationSchedule } from '@/lib/microfinance-loan-application';

const COL = 'hr_employee_loans';

export function addPayrollMonths(ym: string, delta: number): string {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Pour que la 1re ligne MF corresponde à `startPeriod` (AAAA-MM). */
function scheduleAnchorDate(startPeriod: string): Date {
    const [y, m] = startPeriod.split('-').map(Number);
    return new Date(y, m - 2, 1);
}

function buildInstallments(
    startPeriod: string,
    entries: ReturnType<typeof generateLoanSimulationSchedule>
): HrLoanInstallment[] {
    return entries.map((e, idx) => ({
        payrollPeriod: addPayrollMonths(startPeriod, idx),
        totalDue: e.totalPayment,
        principal: e.principal,
        interest: e.interest,
        paid: false,
    }));
}

export function subscribeEmployeeLoans(
    institutionId: string,
    cb: (rows: HrEmployeeLoan[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId), orderBy('createdAt', 'desc'));
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrEmployeeLoan>(snap)),
        (e) => onErr?.(e)
    );
}

export async function createEmployeeLoan(payload: {
    institutionId: string;
    employeeId: string;
    employeeName: string;
    principal: number;
    annualRatePercent: number;
    durationMonths: number;
    startPeriod: string;
    createdBy: string;
}): Promise<string> {
    const principal = Math.max(0, payload.principal);
    const durationMonths = Math.max(1, Math.min(120, Math.round(payload.durationMonths)));
    const annualRatePercent = Math.max(0, payload.annualRatePercent);
    const startPeriod = payload.startPeriod.trim();
    const entries = generateLoanSimulationSchedule(
        principal,
        annualRatePercent,
        durationMonths,
        0,
        scheduleAnchorDate(startPeriod),
        'monthly',
        0
    );
    const installments = buildInstallments(startPeriod, entries);
    const ref = await addDoc(collection(db, COL), {
        institutionId: payload.institutionId,
        employeeId: payload.employeeId,
        employeeName: payload.employeeName,
        principal,
        annualRatePercent,
        durationMonths,
        startPeriod,
        status: 'active',
        installments,
        remainingPrincipal: principal,
        createdBy: payload.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
}

export async function fetchActiveLoansForEmployee(
    institutionId: string,
    employeeId: string
): Promise<(HrEmployeeLoan & { id: string })[]> {
    const q = query(
        collection(db, COL),
        where('institutionId', '==', institutionId),
        where('employeeId', '==', employeeId)
    );
    const snap = await getDocs(q);
    return mapQueryDocs<HrEmployeeLoan>(snap)
        .filter((l) => l.status === 'active')
        .map((l) => ({ ...l, id: l.id! }))
        .sort((a, b) => {
            const ca = (a.createdAt as { seconds?: number })?.seconds ?? 0;
            const cb = (b.createdAt as { seconds?: number })?.seconds ?? 0;
            return ca - cb;
        });
}

export async function sumDueInstallmentsForEmployeeInPeriod(
    institutionId: string,
    employeeId: string,
    payrollPeriod: string
): Promise<number> {
    const loans = await fetchActiveLoansForEmployee(institutionId, employeeId);
    let s = 0;
    for (const loan of loans) {
        for (const i of loan.installments || []) {
            if (i.payrollPeriod === payrollPeriod && !i.paid) s += i.totalDue;
        }
    }
    return Math.round(s * 100) / 100;
}

export async function applyLoanRepaymentsAfterPayroll(
    institutionId: string,
    payrollPeriod: string,
    lines: HrPayrollLineDetail[]
): Promise<void> {
    for (const line of lines) {
        let r = Math.max(0, line.loanRepayment ?? 0);
        if (r <= 0 || !line.employeeId) continue;
        const loans = await fetchActiveLoansForEmployee(institutionId, line.employeeId);
        for (const loan of loans) {
            if (r <= 0) break;
            const idx = (loan.installments || []).findIndex((i) => i.payrollPeriod === payrollPeriod && !i.paid);
            if (idx < 0) continue;
            const inst = loan.installments[idx];
            if (r + 0.005 < inst.totalDue) continue;
            r -= inst.totalDue;
            const next = loan.installments.map((x, j) =>
                j === idx
                    ? { ...x, paid: true, paidAt: new Date().toISOString() }
                    : x
            );
            const remPrin = Math.max(
                0,
                (loan.remainingPrincipal ?? loan.principal) - inst.principal
            );
            const allPaid = next.every((x) => x.paid);
            await updateDoc(doc(db, COL, loan.id), {
                installments: next,
                remainingPrincipal: remPrin,
                status: allPaid ? 'completed' : 'active',
                updatedAt: serverTimestamp(),
            });
        }
    }
}

export async function setEmployeeLoanSuspended(loanId: string, suspended: boolean): Promise<void> {
    await updateDoc(doc(db, COL, loanId), {
        status: suspended ? 'suspended' : 'active',
        updatedAt: serverTimestamp(),
    });
}
