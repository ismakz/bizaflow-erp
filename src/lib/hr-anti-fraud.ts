/**
 * Scan anti-fraude RH : doublons de paiement, hausses de salaire de base entre paies payées.
 */

import type { HrAuditLogEntry } from '@/lib/hr-audit-types';
import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';
import {
    detectDuplicatePaymentChannels,
    detectSalaryJumpsBetweenPaidRuns,
    type DuplicatePaymentAlert,
    type SalaryJumpAlert,
} from '@/lib/hr-direction-analytics';

/** Seuil par défaut : hausse de salaire de base > 15 % entre deux cycles payés. */
export const HR_ANTIFRAUD_SALARY_THRESHOLD_PCT = 15;

export type HrAntiFraudScanResult = {
    duplicates: DuplicatePaymentAlert[];
    salaryAlerts: SalaryJumpAlert[];
};

/**
 * Analyse l’effectif et les paies payées (avec journal d’audit pour les motifs de salaire).
 */
export function scanHrAntiFraud(
    employees: HrEmployee[],
    paidRuns: HrPayrollRun[],
    auditLogs: HrAuditLogEntry[],
    salaryThresholdPercent: number = HR_ANTIFRAUD_SALARY_THRESHOLD_PCT
): HrAntiFraudScanResult {
    return {
        duplicates: detectDuplicatePaymentChannels(employees),
        salaryAlerts: detectSalaryJumpsBetweenPaidRuns(paidRuns, auditLogs, salaryThresholdPercent),
    };
}

export function countCriticalAntiFraudAlerts(result: HrAntiFraudScanResult): number {
    const dup = result.duplicates.length;
    const badSalary = result.salaryAlerts.filter((a) => a.missingJustification).length;
    return dup + badSalary;
}
