import type { HrEmployee, HrPayrollLineDetail, HrPayrollParams, HrPayrollRun } from '@/lib/hr-types';

export interface LineVariableInput {
    bonuses?: number;
    overtimeAmount?: number;
    absenceDeduction?: number;
    advanceRepayment?: number;
    loanRepayment?: number;
}

function roundMoney(n: number): number {
    return Math.round(n * 100) / 100;
}

/** Paramètres effectifs à partir d’un run (anciennes paies sans champs étendus). */
export function payrollParamsFromRun(
    run: Pick<
        HrPayrollRun,
        'cnssEmployeePercent' | 'iprPercentOnTaxable' | 'cnssEmployerPercent' | 'cnssMaxContributableMonthly'
    >
): HrPayrollParams {
    return {
        cnssEmployeePercent: run.cnssEmployeePercent,
        iprPercentOnTaxable: run.iprPercentOnTaxable,
        cnssEmployerPercent: run.cnssEmployerPercent ?? 0,
        cnssMaxContributableMonthly:
            run.cnssMaxContributableMonthly === undefined ? null : run.cnssMaxContributableMonthly,
    };
}

function contributableBaseForCnss(grossTaxable: number, maxMonthly: number | null | undefined): number {
    const g = Math.max(0, grossTaxable);
    if (maxMonthly == null || !Number.isFinite(maxMonthly) || maxMonthly <= 0) return g;
    return Math.min(g, maxMonthly);
}

/**
 * Brut imposable = base + primes + heures sup − retenues absence − remb. avance − remb. prêt.
 * CNSS salarié sur la base cotisable (plafonnée si paramétré), puis IPR sur (brut − CNSS salarié).
 */
export function computePayrollLineDetail(
    emp: Pick<HrEmployee, 'id' | 'fullName' | 'jobRole' | 'baseSalaryMonthly'>,
    params: HrPayrollParams,
    vars: LineVariableInput = {}
): HrPayrollLineDetail {
    const base = Math.max(0, Number(emp.baseSalaryMonthly) || 0);
    const bonuses = Math.max(0, vars.bonuses ?? 0);
    const overtimeAmount = Math.max(0, vars.overtimeAmount ?? 0);
    const absenceDeduction = Math.max(0, vars.absenceDeduction ?? 0);
    const advanceRepayment = Math.max(0, vars.advanceRepayment ?? 0);
    const loanRepayment = Math.max(0, vars.loanRepayment ?? 0);

    const grossTaxable = Math.max(
        0,
        roundMoney(base + bonuses + overtimeAmount - absenceDeduction - advanceRepayment - loanRepayment)
    );

    const cnssRate = Math.max(0, Math.min(100, params.cnssEmployeePercent));
    const employerRate = Math.max(0, Math.min(100, params.cnssEmployerPercent ?? 0));
    const iprRate = Math.max(0, Math.min(100, params.iprPercentOnTaxable));
    const cnssBase = contributableBaseForCnss(grossTaxable, params.cnssMaxContributableMonthly);
    const cnssEmployee = roundMoney((cnssBase * cnssRate) / 100);
    const cnssEmployerAccrual = roundMoney((cnssBase * employerRate) / 100);
    const taxableAfterCnss = Math.max(0, grossTaxable - cnssEmployee);
    const ipr = roundMoney((taxableAfterCnss * iprRate) / 100);
    const netPay = roundMoney(grossTaxable - cnssEmployee - ipr);

    return {
        employeeId: emp.id ?? '',
        fullName: emp.fullName,
        jobRole: emp.jobRole,
        baseSalary: base,
        bonuses,
        overtimeAmount,
        absenceDeduction,
        advanceRepayment,
        loanRepayment,
        grossTaxable,
        cnssContributableBase: cnssBase,
        cnssEmployee,
        cnssEmployerAccrual: employerRate > 0 ? cnssEmployerAccrual : undefined,
        ipr,
        netPay,
    };
}

export function sumNetPay(lines: HrPayrollLineDetail[]): number {
    return roundMoney(lines.reduce((s, l) => s + l.netPay, 0));
}
