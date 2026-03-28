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
    writeBatch,
    type Unsubscribe,
} from 'firebase/firestore';
import { db, recordJournalEntry } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrEmployee, HrPayrollLineDetail, HrPayrollRun, HrPayrollRunStatus } from '@/lib/hr-types';
import { applyAdvanceRepaymentsAfterPayroll } from '@/lib/hr-advances';
import { applyLoanRepaymentsAfterPayroll } from '@/lib/hr-employee-loans';
import { buildPayrollDeductionSuggestions } from '@/lib/hr-payroll-suggestions';
import { fetchPayrollFiscalSnapshot, fiscalSnapshotToPayrollParams } from '@/lib/hr-payroll-settings';
import { computePayrollLineDetail, payrollParamsFromRun, sumNetPay } from '@/lib/hr-payroll-compute';
import { dispatchPayrollPaidWebhookClient } from '@/lib/payroll-webhooks-client';
import { appendHrAuditLog } from '@/lib/hr-audit-log';
import type { LineVariableInput } from '@/lib/hr-payroll-compute';
import type { HrPayrollFiscalSnapshot } from '@/lib/hr-types';

const RUNS = 'hr_payroll_runs';
const EMPLOYEES = 'employees';

export function subscribePayrollRuns(
    institutionId: string,
    cb: (rows: HrPayrollRun[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, RUNS),
        where('institutionId', '==', institutionId),
        orderBy('period', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => {
            cb(mapQueryDocs<HrPayrollRun>(snap));
        },
        (e) => onErr?.(e)
    );
}

async function fetchActivePayrollEmployees(institutionId: string): Promise<HrEmployee[]> {
    const q = query(collection(db, EMPLOYEES), where('institutionId', '==', institutionId));
    const snap = await getDocs(q);
    return mapQueryDocs<HrEmployee>(snap).filter(
        (e) =>
            e.employmentStatus === 'active' &&
            (e.kycStatus === 'verified' || (!e.kycStatus && e.employmentStatus === 'active'))
    );
}

export type CreatePayrollRunDraftOptions = {
    /** Si vrai (défaut), préremplit avances / prêts à partir des soldes et échéances du mois. */
    applyDeductionSuggestions?: boolean;
    /** Prêts employés dans les suggestions (plans éligibles). */
    includeEmployeeLoanSuggestions?: boolean;
};

/** Figé sur le document de paie — pour historique / bulletin. */
export function fiscalSnapshotFromRun(run: HrPayrollRun): HrPayrollFiscalSnapshot {
    return {
        taxRateIpr: run.iprPercentOnTaxable,
        socialRateEmployee: run.cnssEmployeePercent,
        socialRateEmployer: run.cnssEmployerPercent ?? 0,
        cnssMaxContributableMonthly:
            run.cnssMaxContributableMonthly === undefined ? null : run.cnssMaxContributableMonthly,
    };
}

/** Employés actifs avec KYC vérifiée (ou anciens sans kycStatus). Taux lus depuis `hr_payroll_settings` (sinon 0 %). */
export async function createPayrollRunDraft(
    institutionId: string,
    period: string,
    createdBy: string,
    lineVariables?: Record<string, LineVariableInput>,
    options?: CreatePayrollRunDraftOptions
): Promise<string> {
    const emps = await fetchActivePayrollEmployees(institutionId);
    const fiscal = await fetchPayrollFiscalSnapshot(institutionId);
    const params = fiscalSnapshotToPayrollParams(fiscal);
    const applySug = options?.applyDeductionSuggestions !== false;
    const sug = applySug
        ? await buildPayrollDeductionSuggestions(
              institutionId,
              period,
              emps,
              options?.includeEmployeeLoanSuggestions !== false
          )
        : null;
    const lines: HrPayrollLineDetail[] = emps.map((e) => {
        const manual = (e.id && lineVariables?.[e.id]) || {};
        const s = (e.id && sug?.[e.id]) || { advanceRepayment: 0, loanRepayment: 0 };
        const vars: LineVariableInput = {
            bonuses: manual.bonuses,
            overtimeAmount: manual.overtimeAmount,
            absenceDeduction: manual.absenceDeduction,
            advanceRepayment:
                manual.advanceRepayment !== undefined ? manual.advanceRepayment : s.advanceRepayment,
            loanRepayment: manual.loanRepayment !== undefined ? manual.loanRepayment : s.loanRepayment,
        };
        const row = computePayrollLineDetail(e, params, vars);
        const fromSugAdv =
            applySug && manual.advanceRepayment === undefined && s.advanceRepayment > 0.005;
        const fromSugLoan =
            applySug &&
            (options?.includeEmployeeLoanSuggestions !== false) &&
            manual.loanRepayment === undefined &&
            s.loanRepayment > 0.005;
        return {
            ...row,
            ...(fromSugAdv ? { advanceRepaymentAutoSuggested: true } : {}),
            ...(fromSugLoan ? { loanRepaymentAutoSuggested: true } : {}),
        };
    });
    const ref = await addDoc(collection(db, RUNS), {
        institutionId,
        period,
        status: 'draft' as HrPayrollRunStatus,
        cnssEmployeePercent: params.cnssEmployeePercent,
        iprPercentOnTaxable: params.iprPercentOnTaxable,
        cnssEmployerPercent: params.cnssEmployerPercent,
        cnssMaxContributableMonthly: params.cnssMaxContributableMonthly,
        lines,
        totalNetPay: sumNetPay(lines),
        createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
}

export async function updatePayrollRunLines(runId: string, lines: HrPayrollLineDetail[]): Promise<void> {
    await updateDoc(doc(db, RUNS, runId), {
        lines,
        totalNetPay: sumNetPay(lines),
        updatedAt: serverTimestamp(),
    });
}

export async function recalculateRunLines(
    run: HrPayrollRun,
    employeesById: Map<string, HrEmployee>
): Promise<HrPayrollLineDetail[]> {
    const params = payrollParamsFromRun(run);
    return run.lines.map((line) => {
        const emp = employeesById.get(line.employeeId);
        if (!emp) return line;
        const row = computePayrollLineDetail(emp, params, {
            bonuses: line.bonuses,
            overtimeAmount: line.overtimeAmount,
            absenceDeduction: line.absenceDeduction,
            advanceRepayment: line.advanceRepayment,
            loanRepayment: line.loanRepayment ?? 0,
        });
        return {
            ...row,
            advanceRepaymentAutoSuggested: line.advanceRepaymentAutoSuggested,
            loanRepaymentAutoSuggested: line.loanRepaymentAutoSuggested,
        };
    });
}

export async function setPayrollRunStatus(
    runId: string,
    status: HrPayrollRunStatus,
    extra: Record<string, unknown> = {}
): Promise<void> {
    await updateDoc(doc(db, RUNS, runId), {
        status,
        ...extra,
        updatedAt: serverTimestamp(),
    });
}

/** Comptable : approuve (taxes figées dans `lines`). */
export async function accountantApproveRun(runId: string, accountantUid: string): Promise<void> {
    await setPayrollRunStatus(runId, 'accountant_approved', {
        accountantApprovedAt: serverTimestamp(),
        accountantApprovedBy: accountantUid,
    });
}

/** Comptable : marque payé + écriture + historique par employé. */
export async function markPayrollRunPaid(
    run: HrPayrollRun & { id: string },
    paidByUid: string
): Promise<string | null> {
    if (run.status !== 'accountant_approved') {
        throw new Error('La paie doit être approuvée par le comptable avant paiement.');
    }
    const totalNet = sumNetPay(run.lines);
    if (totalNet <= 0) {
        throw new Error('Net à payer nul.');
    }
    const month = run.period;

    await applyAdvanceRepaymentsAfterPayroll(run.institutionId, run.lines);
    await applyLoanRepaymentsAfterPayroll(run.institutionId, run.period, run.lines);

    const journalRef = await recordJournalEntry({
        merchantId: run.institutionId,
        label: `Pilotage capital humain — Paie ${run.period} (décaissement net)`,
        reference: run.id!,
        type: 'expense',
        month,
        lines: [
            {
                accountCode: '641',
                accountLabel: 'Rémunérations du personnel (SYSCOHADA 641)',
                debit: totalNet,
                credit: 0,
            },
            {
                accountCode: '5711',
                accountLabel: 'Caisse siège / Trésorerie (SYSCOHADA 5711)',
                debit: 0,
                credit: totalNet,
            },
        ],
    });
    const jeId = journalRef?.id ?? '';

    const paidAt = serverTimestamp();
    const fiscalApplied = fiscalSnapshotFromRun(run);
    const histPayload = (line: HrPayrollLineDetail) => ({
        runId: run.id,
        period: run.period,
        snapshot: line,
        fiscalSnapshotApplied: fiscalApplied,
        paidAt,
        createdAt: serverTimestamp(),
    });

    const linesWithEmp = run.lines.filter((l) => l.employeeId);
    const chunkSize = 400;
    for (let i = 0; i < linesWithEmp.length; i += chunkSize) {
        const batch = writeBatch(db);
        const slice = linesWithEmp.slice(i, i + chunkSize);
        for (const line of slice) {
            const histCol = collection(db, EMPLOYEES, line.employeeId, 'payroll_history');
            batch.set(doc(histCol), histPayload(line));
        }
        await batch.commit();
    }

    const paidLineEmployeeIds = [...new Set(linesWithEmp.map((l) => l.employeeId).filter(Boolean))];

    await updateDoc(doc(db, RUNS, run.id!), {
        status: 'paid',
        paidAt,
        paidBy: paidByUid,
        journalEntryRef: jeId,
        paidLineEmployeeIds,
        updatedAt: serverTimestamp(),
    });

    try {
        await appendHrAuditLog({
            institutionId: run.institutionId,
            actorUid: paidByUid,
            action: 'payroll.marked_paid',
            targetType: 'payroll_run',
            targetId: run.id!,
            summary: `Paie ${run.period} marquée payée (${paidLineEmployeeIds.length} salariés)`,
            details: {
                period: run.period,
                totalNet,
                employeeCount: paidLineEmployeeIds.length,
                journalEntryRef: jeId,
            },
        });
    } catch (e) {
        console.warn('[hr-payroll-runs] appendHrAuditLog payroll.marked_paid', e);
    }

    void dispatchPayrollPaidWebhookClient({
        event: 'payroll.paid',
        institutionId: run.institutionId,
        runId: run.id!,
        period: run.period,
        paidByUid,
        totals: {
            totalNet: sumNetPay(run.lines),
            employeeCount: paidLineEmployeeIds.length,
        },
        occurredAt: new Date().toISOString(),
    });

    return jeId;
}
