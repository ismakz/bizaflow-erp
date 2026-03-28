/**
 * Formulaire demande de crédit (Plan Microfinance) — constantes & simulation d’échéancier.
 */

import type { MFAmortizationEntry } from '@/lib/microfinance-types';

export const MF_LOAN_PURPOSE_CATEGORIES = [
    { value: 'commerce', label: 'Commerce' },
    { value: 'agriculture', label: 'Agriculture' },
    { value: 'school_fees', label: 'Frais scolaires' },
    { value: 'construction', label: 'Construction' },
    { value: 'urgent', label: 'Urgent' },
] as const;

export type MFLoanPurposeCategory = (typeof MF_LOAN_PURPOSE_CATEGORIES)[number]['value'];

export const MF_REPAYMENT_FREQUENCIES = [
    { value: 'weekly' as const, label: 'Hebdomadaire' },
    { value: 'biweekly' as const, label: 'Bimensuel' },
    { value: 'monthly' as const, label: 'Mensuel' },
];

export type MFRepaymentFrequency = (typeof MF_REPAYMENT_FREQUENCIES)[number]['value'];

function round2(n: number) {
    return Math.round(n * 100) / 100;
}

function periodsPerYear(freq: MFRepaymentFrequency): number {
    if (freq === 'monthly') return 12;
    if (freq === 'biweekly') return 26;
    return 52;
}

/** Nombre d’échéances à partir d’une durée en mois. */
export function repaymentPeriodCount(durationMonths: number, freq: MFRepaymentFrequency): number {
    if (freq === 'monthly') return Math.max(1, Math.round(durationMonths));
    const py = periodsPerYear(freq);
    return Math.max(1, Math.round((durationMonths / 12) * py));
}

function ratePerPeriod(annualPercent: number, freq: MFRepaymentFrequency): number {
    return annualPercent / 100 / periodsPerYear(freq);
}

export function calcPeriodicInstallment(
    principal: number,
    annualPercent: number,
    nPeriods: number,
    freq: MFRepaymentFrequency,
): number {
    const r = ratePerPeriod(annualPercent, freq);
    if (nPeriods <= 0) return 0;
    if (r === 0) return principal / nPeriods;
    return principal * (r / (1 - Math.pow(1 + r, -nPeriods)));
}

/**
 * Tableau d’amortissement simulé (capital + intérêts + assurance répartie + frais dossier sur la 1re ligne).
 */
export function generateLoanSimulationSchedule(
    principal: number,
    annualRate: number,
    durationMonths: number,
    insuranceRateAnnual: number,
    startDate: Date,
    freq: MFRepaymentFrequency,
    fileFeeAmount: number,
): MFAmortizationEntry[] {
    const n = repaymentPeriodCount(durationMonths, freq);
    const r = ratePerPeriod(annualRate, freq);
    const pmt = calcPeriodicInstallment(principal, annualRate, n, freq);
    const py = periodsPerYear(freq);
    const insurancePerPeriod = principal * (insuranceRateAnnual / 100) / py;

    const schedule: MFAmortizationEntry[] = [];
    let remaining = principal;

    for (let i = 1; i <= n; i++) {
        const interestCharge = remaining * r;
        const principalCharge = Math.min(pmt - interestCharge, remaining);
        const dossierFee = i === 1 ? round2(fileFeeAmount) : 0;
        const total = principalCharge + interestCharge + insurancePerPeriod + dossierFee;
        remaining = Math.max(0, remaining - principalCharge);

        const paymentDate = new Date(startDate);
        if (freq === 'monthly') {
            paymentDate.setMonth(paymentDate.getMonth() + i);
        } else if (freq === 'biweekly') {
            paymentDate.setDate(paymentDate.getDate() + 14 * i);
        } else {
            paymentDate.setDate(paymentDate.getDate() + 7 * i);
        }

        schedule.push({
            period: i,
            paymentDate: paymentDate.toISOString().split('T')[0],
            principal: round2(principalCharge),
            interest: round2(interestCharge),
            insurance: round2(insurancePerPeriod),
            dossierFee: dossierFee > 0 ? dossierFee : undefined,
            penalty: 0,
            totalPayment: round2(total),
            remainingBalance: round2(remaining),
            status: 'pending',
        });
    }
    return schedule;
}

export function computeMaxLoanFromSavings(savingsBalance: number, multiplier: number): number {
    return round2(Math.max(0, savingsBalance) * Math.max(0.1, multiplier));
}

/** Ratio mensualité de référence / solde épargne (%) — indicateur pour le gérant. */
export function computeDebtToSavingsRatioPercent(monthlyInstallment: number, savingsBalance: number): number {
    if (savingsBalance <= 0) return monthlyInstallment > 0 ? 100 : 0;
    return round2((monthlyInstallment / savingsBalance) * 100);
}

export function computeFileFeeAmount(principal: number, fileFeePercent: number): number {
    return round2(principal * (Math.max(0, fileFeePercent) / 100));
}
