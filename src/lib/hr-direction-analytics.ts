/**
 * KPIs Direction, alertes anti-fraude (heuristiques), ratios RH.
 */

import type { HrAuditLogEntry } from '@/lib/hr-audit-types';
import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';

export function tsToMillis(ts: unknown): number {
    if (ts && typeof (ts as { toDate?: () => Date }).toDate === 'function') {
        return (ts as { toDate: () => Date }).toDate().getTime();
    }
    return 0;
}

export function sumLineGross(lines: HrPayrollRun['lines']): number {
    return lines.reduce((s, l) => s + (l.grossTaxable ?? 0), 0);
}

export function sumLineNet(lines: HrPayrollRun['lines']): number {
    return lines.reduce((s, l) => s + (l.netPay ?? 0), 0);
}

/** `n` derniers mois calendaires (étiquettes YYYY-MM), du plus ancien au plus récent. */
export function lastNMonthKeys(n: number, ref = new Date()): string[] {
    const out: string[] = [];
    for (let i = n - 1; i >= 0; i--) {
        const x = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
        out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`);
    }
    return out;
}

export type PayrollMassMonth = { period: string; grossMass: number; netMass: number };

export function payrollMassByMonth(runs: HrPayrollRun[], monthKeys: string[]): PayrollMassMonth[] {
    const by = new Map<string, { g: number; n: number }>();
    for (const k of monthKeys) by.set(k, { g: 0, n: 0 });
    for (const r of runs) {
        if (r.status !== 'paid' || !by.has(r.period)) continue;
        const cur = by.get(r.period)!;
        cur.g += sumLineGross(r.lines);
        cur.n += sumLineNet(r.lines);
    }
    return monthKeys.map((period) => {
        const v = by.get(period)!;
        return { period, grossMass: v.g, netMass: v.n };
    });
}

export type SalaryJumpAlert = {
    employeeId: string;
    employeeName: string;
    fromPeriod: string;
    toPeriod: string;
    oldBase: number;
    newBase: number;
    increasePercent: number;
    missingJustification: boolean;
};

function hasSalaryJustificationBetweenPayrolls(
    audits: HrAuditLogEntry[],
    employeeId: string,
    afterMs: number,
    beforeMs: number
): boolean {
    return audits.some((a) => {
        if (a.action !== 'employee.salary_updated' || a.targetId !== employeeId) return false;
        const note = String((a.details as { changeNote?: string } | undefined)?.changeNote || '').trim();
        if (!note) return false;
        const ms = tsToMillis(a.createdAt);
        if (ms <= 0) return false;
        return ms >= afterMs && ms <= beforeMs;
    });
}

/**
 * Compare les paies payées consécutives (ordre de période) : hausse de base > `thresholdPercent`
 * sans entrée d’audit `employee.salary_updated` avec note non vide entre les deux dates de paiement.
 */
export function detectSalaryJumpsBetweenPaidRuns(
    runs: HrPayrollRun[],
    audits: HrAuditLogEntry[],
    thresholdPercent: number
): SalaryJumpAlert[] {
    const paid = [...runs].filter((r) => r.status === 'paid').sort((a, b) => a.period.localeCompare(b.period));
    const alerts: SalaryJumpAlert[] = [];
    for (let i = 1; i < paid.length; i++) {
        const prev = paid[i - 1];
        const cur = paid[i];
        const afterMs = tsToMillis(prev.paidAt) || 0;
        const beforeMs = tsToMillis(cur.paidAt) || Date.now();
        const byEmpPrev = new Map(prev.lines.map((l) => [l.employeeId, l]));
        for (const line of cur.lines) {
            const pl = byEmpPrev.get(line.employeeId);
            if (!pl) continue;
            const oldB = pl.baseSalary ?? 0;
            const newB = line.baseSalary ?? 0;
            if (oldB <= 0) continue;
            const pct = ((newB - oldB) / oldB) * 100;
            if (pct <= thresholdPercent) continue;
            const justified = hasSalaryJustificationBetweenPayrolls(audits, line.employeeId, afterMs, beforeMs);
            alerts.push({
                employeeId: line.employeeId,
                employeeName: line.fullName,
                fromPeriod: prev.period,
                toPeriod: cur.period,
                oldBase: oldB,
                newBase: newB,
                increasePercent: Math.round(pct * 10) / 10,
                missingJustification: !justified,
            });
        }
    }
    return alerts;
}

export type DuplicatePaymentAlert = {
    kind: 'mobile_money' | 'iban';
    value: string;
    employeeIds: string[];
    names: string[];
};

function normMm(s: string): string {
    return (s || '').replace(/\D/g, '');
}

function normIban(s: string): string {
    return (s || '').replace(/\s/g, '').toUpperCase();
}

export function detectDuplicatePaymentChannels(employees: HrEmployee[]): DuplicatePaymentAlert[] {
    const mm = new Map<string, HrEmployee[]>();
    const ib = new Map<string, HrEmployee[]>();
    for (const e of employees) {
        const m = normMm(e.mobileMoneyNumber || '');
        if (m.length >= 8) {
            const arr = mm.get(m) || [];
            arr.push(e);
            mm.set(m, arr);
        }
        const iban = normIban(e.iban || '');
        if (iban.length >= 15) {
            const arr2 = ib.get(iban) || [];
            arr2.push(e);
            ib.set(iban, arr2);
        }
    }
    const out: DuplicatePaymentAlert[] = [];
    for (const [value, group] of mm) {
        if (group.length > 1) {
            out.push({
                kind: 'mobile_money',
                value,
                employeeIds: group.map((x) => x.id!).filter(Boolean),
                names: group.map((x) => x.fullName),
            });
        }
    }
    for (const [value, group] of ib) {
        if (group.length > 1) {
            out.push({
                kind: 'iban',
                value,
                employeeIds: group.map((x) => x.id!).filter(Boolean),
                names: group.map((x) => x.fullName),
            });
        }
    }
    return out;
}

/** Ratio structurel : part des fiches « terminé » parmi actifs + terminés (approx. sans dates de sortie). */
export function turnoverStructuralRatio(employees: HrEmployee[]): {
    active: number;
    terminated: number;
    ratioPercent: number | null;
} {
    const active = employees.filter((e) => e.employmentStatus === 'active').length;
    const term = employees.filter((e) => e.employmentStatus === 'terminated').length;
    const denom = active + term;
    if (denom <= 0) return { active: 0, terminated: 0, ratioPercent: null };
    return {
        active,
        terminated: term,
        ratioPercent: Math.round((term / denom) * 1000) / 10,
    };
}

export function totalPaidGrossLastMonths(runs: HrPayrollRun[], monthKeys: string[]): number {
    let s = 0;
    const set = new Set(monthKeys);
    for (const r of runs) {
        if (r.status === 'paid' && set.has(r.period)) s += sumLineGross(r.lines);
    }
    return s;
}
