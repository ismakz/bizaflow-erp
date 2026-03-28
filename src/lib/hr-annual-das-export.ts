/**
 * Export annuel type DAS / récapitulatif fiscal employé (données issues des paies payées).
 */

import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';

const BOM = '\uFEFF';

function esc(v: string): string {
    const s = String(v ?? '');
    if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

export function buildAnnualEmployeePayrollDasCsv(
    runs: HrPayrollRun[],
    employee: HrEmployee,
    calendarYear: number,
    institutionLabel: string
): { filename: string; content: string } {
    const y = String(calendarYear);
    const prefix = `${y}-`;
    const paid = [...runs]
        .filter((r) => r.status === 'paid' && r.period.startsWith(prefix))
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
    ];
    const body: string[] = [];
    for (const r of paid) {
        const line = r.lines.find((l) => l.employeeId === employee.id);
        if (!line) continue;
        body.push(
            [
                esc(institutionLabel),
                y,
                esc(r.period),
                esc(employee.id || ''),
                esc(line.fullName),
                line.baseSalary.toFixed(2),
                line.bonuses.toFixed(2),
                line.overtimeAmount.toFixed(2),
                line.absenceDeduction.toFixed(2),
                line.grossTaxable.toFixed(2),
                line.cnssEmployee.toFixed(2),
                line.ipr.toFixed(2),
                line.netPay.toFixed(2),
            ].join(';')
        );
    }

    const csv = BOM + [head.join(';'), ...body].join('\n');
    const safeName = (employee.fullName || 'employe').replace(/[^\w\-\s]/g, '').slice(0, 40).trim() || 'employe';
    return {
        filename: `DAS_paie_${calendarYear}_${safeName.replace(/\s+/g, '_')}.csv`,
        content: csv,
    };
}
