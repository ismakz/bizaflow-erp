/**
 * Suggestions de retenues paie : avances (solde restant) et prêts employés (échéance du mois).
 */

import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrEmployee, HrSalaryAdvance } from '@/lib/hr-types';
import { sumDueInstallmentsForEmployeeInPeriod } from '@/lib/hr-employee-loans';

const ADV_COL = 'hr_salary_advances';

function advanceRemaining(a: HrSalaryAdvance): number {
    if (a.status !== 'disbursed') return 0;
    if (a.remainingBalance != null && !Number.isNaN(a.remainingBalance)) {
        return Math.max(0, a.remainingBalance);
    }
    return Math.max(0, a.amount);
}

/** Somme des soldes restants des avances décaissées (FIFO appliqué au moment du paiement de la paie). */
export async function getSuggestedAdvanceRepaymentByEmployee(
    institutionId: string,
    employeeIds: string[]
): Promise<Record<string, number>> {
    const q = query(collection(db, ADV_COL), where('institutionId', '==', institutionId), orderBy('createdAt', 'asc'));
    const snap = await getDocs(q);
    const rows = mapQueryDocs<HrSalaryAdvance>(snap).filter((a) => a.status === 'disbursed');
    const set = new Set(employeeIds);
    const out: Record<string, number> = {};
    for (const id of employeeIds) out[id] = 0;
    for (const a of rows) {
        if (!set.has(a.employeeId)) continue;
        out[a.employeeId] = (out[a.employeeId] ?? 0) + advanceRemaining(a);
    }
    return out;
}

export async function buildPayrollDeductionSuggestions(
    institutionId: string,
    payrollPeriod: string,
    employees: HrEmployee[],
    includeEmployeeLoans = true
): Promise<Record<string, { advanceRepayment: number; loanRepayment: number }>> {
    const ids = employees.map((e) => e.id).filter(Boolean) as string[];
    const advByEmp = await getSuggestedAdvanceRepaymentByEmployee(institutionId, ids);
    const loanByEmp = includeEmployeeLoans
        ? await Promise.all(
              ids.map(
                  async (id) =>
                      [id, await sumDueInstallmentsForEmployeeInPeriod(institutionId, id, payrollPeriod)] as const
              )
          ).then((pairs) => Object.fromEntries(pairs))
        : Object.fromEntries(ids.map((id) => [id, 0] as const));
    const out: Record<string, { advanceRepayment: number; loanRepayment: number }> = {};
    for (const e of employees) {
        if (!e.id) continue;
        out[e.id] = {
            advanceRepayment: Math.round((advByEmp[e.id] ?? 0) * 100) / 100,
            loanRepayment: Math.round((loanByEmp[e.id] ?? 0) * 100) / 100,
        };
    }
    return out;
}
