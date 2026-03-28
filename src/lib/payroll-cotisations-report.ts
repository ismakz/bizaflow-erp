/**
 * Rapport « État des cotisations » — agrégation des paies marquées payées (IPR, CNSS salarié / employeur).
 */

import type { HrPayrollRun } from '@/lib/hr-types';

export type CotisationPeriodSummary = {
    period: string;
    totalIpr: number;
    totalCnssEmployee: number;
    totalCnssEmployer: number;
    /** Masse brute imposable (somme des lignes). */
    totalGrossTaxable: number;
    payrollRunCount: number;
    lineCount: number;
};

const UTF8_BOM = '\uFEFF';

function escCell(v: string): string {
    const s = String(v ?? '');
    if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

export function aggregateCotisationsFromPaidRuns(runs: HrPayrollRun[]): CotisationPeriodSummary[] {
    const paid = runs.filter((r) => r.status === 'paid');
    const map = new Map<string, CotisationPeriodSummary>();

    for (const r of paid) {
        let row = map.get(r.period);
        if (!row) {
            row = {
                period: r.period,
                totalIpr: 0,
                totalCnssEmployee: 0,
                totalCnssEmployer: 0,
                totalGrossTaxable: 0,
                payrollRunCount: 0,
                lineCount: 0,
            };
            map.set(r.period, row);
        }
        row.payrollRunCount += 1;
        for (const l of r.lines || []) {
            row.lineCount += 1;
            row.totalIpr += Number(l.ipr) || 0;
            row.totalCnssEmployee += Number(l.cnssEmployee) || 0;
            row.totalCnssEmployer += Number(l.cnssEmployerAccrual) || 0;
            row.totalGrossTaxable += Number(l.grossTaxable) || 0;
        }
    }

    return Array.from(map.values()).sort((a, b) => b.period.localeCompare(a.period));
}

export function cotisationsReportToCsv(rows: CotisationPeriodSummary[]): string {
    const sep = ';';
    const header = [
        'Periode',
        'Total_IPR_DGI',
        'Total_CNSS_Salarie',
        'Total_CNSS_Employeur',
        'Masse_Brute_Imposable',
        'Nb_Lignes_Paie',
        'Nb_Cycles_Paie',
    ];
    const lines = [
        header.map(escCell).join(sep),
        ...rows.map((r) =>
            [
                r.period,
                r.totalIpr.toFixed(2),
                r.totalCnssEmployee.toFixed(2),
                r.totalCnssEmployer.toFixed(2),
                r.totalGrossTaxable.toFixed(2),
                String(r.lineCount),
                String(r.payrollRunCount),
            ]
                .map(escCell)
                .join(sep)
        ),
    ];
    return UTF8_BOM + lines.join('\r\n');
}
