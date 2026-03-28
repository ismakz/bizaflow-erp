/**
 * Rapport fiscal annuel employé à partir de la sous-collection `payroll_history` (paies réellement enregistrées).
 */

import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { HrPayrollLineDetail } from '@/lib/hr-types';

const BOM = '\uFEFF';

export interface HrPayrollHistoryDoc {
    id?: string;
    runId?: string;
    period: string;
    snapshot: HrPayrollLineDetail;
    fiscalSnapshotApplied?: Record<string, unknown>;
    paidAt?: unknown;
    createdAt?: unknown;
}

function esc(v: string): string {
    const s = String(v ?? '');
    if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

/**
 * Lit toutes les entrées `payroll_history` d’un employé pour une année civile (périodes YYYY-MM).
 * Retourne un CSV prêt à l’export (DAS / liasse).
 */
export async function generateAnnualEmployeeTaxReport(
    employeeId: string,
    calendarYear: number,
    institutionLabel: string,
    employeeDisplayName: string
): Promise<{ filename: string; content: string; rowCount: number }> {
    const y = String(calendarYear);
    const col = collection(db, 'employees', employeeId, 'payroll_history');
    const snap = await getDocs(col);
    const rows: HrPayrollHistoryDoc[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<HrPayrollHistoryDoc, 'id'>) }))
        .filter((r) => r.period >= `${y}-01` && r.period <= `${y}-12`)
        .sort((a, b) => a.period.localeCompare(b.period));

    const head = [
        'institution',
        'annee',
        'periode',
        'employe_id',
        'nom',
        'base',
        'primes',
        'heures_sup',
        'absences',
        'brut_imposable',
        'cnss_salarie',
        'ipr',
        'net',
        'run_id',
    ];
    const body: string[] = [];
    for (const row of rows) {
        const line = row.snapshot;
        if (!line) continue;
        body.push(
            [
                esc(institutionLabel),
                y,
                esc(row.period),
                esc(employeeId),
                esc(employeeDisplayName || line.fullName),
                line.baseSalary.toFixed(2),
                line.bonuses.toFixed(2),
                line.overtimeAmount.toFixed(2),
                line.absenceDeduction.toFixed(2),
                line.grossTaxable.toFixed(2),
                line.cnssEmployee.toFixed(2),
                line.ipr.toFixed(2),
                line.netPay.toFixed(2),
                esc(row.runId || ''),
            ].join(';')
        );
    }

    const csv = BOM + [head.join(';'), ...body].join('\n');
    const safeName = (employeeDisplayName || 'employe').replace(/[^\w\-\s]/g, '').slice(0, 40).trim() || 'employe';
    return {
        filename: `rapport_fiscal_${y}_${safeName.replace(/\s+/g, '_')}.csv`,
        content: csv,
        rowCount: body.length,
    };
}
