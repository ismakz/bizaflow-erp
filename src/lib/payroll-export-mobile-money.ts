/**
 * Fichiers CSV pour paiements Mobile Money groupés (import outil opérateur / agrégateur).
 * Les en-têtes sont des conventions courantes — à ajuster selon le fichier modèle de votre banque / agrégateur.
 */

import type { MobileMoneyOperatorId } from '@/lib/payroll-interop-types';
import type { HrEmployee, HrPayrollLineDetail } from '@/lib/hr-types';

const UTF8_BOM = '\uFEFF';

function escCell(v: string): string {
    const s = String(v ?? '');
    if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

/** Garde chiffres ; ajoute indicatif si manquant (longueur locale courte). */
export function normalizeMsisdnForExport(raw: string, defaultCountryCode?: string): string {
    const digits = (raw || '').replace(/\D/g, '');
    if (!digits) return '';
    const cc = (defaultCountryCode || '').replace(/\D/g, '');
    if (cc && !digits.startsWith(cc) && digits.length <= 12) {
        return `${cc}${digits}`;
    }
    return digits;
}

export type MmExportRowInput = {
    line: HrPayrollLineDetail;
    employee?: HrEmployee | null;
};

/**
 * Résout le numéro MM : `mobileMoneyNumber` employé, sinon `phone`.
 */
export function resolveEmployeeMsisdn(emp: HrEmployee | null | undefined, fallbackPhone?: string): string {
    const mm = emp?.mobileMoneyNumber?.trim();
    if (mm) return mm;
    return emp?.phone?.trim() || fallbackPhone?.trim() || '';
}

export function buildMobileMoneyPayrollCsv(
    operator: MobileMoneyOperatorId,
    rows: MmExportRowInput[],
    options: {
        institutionId: string;
        runPeriod: string;
        runId: string;
        currency?: string;
        defaultCountryCode?: string;
    }
): { filename: string; content: string; mimeType: string } {
    const currency = options.currency || 'USD';
    const sep = operator === 'orange_money' ? ';' : ',';

    const dataLines: string[][] = [];

    for (const { line, employee } of rows) {
        const raw = resolveEmployeeMsisdn(employee ?? undefined);
        const msisdn = normalizeMsisdnForExport(raw, options.defaultCountryCode);
        const amount = Math.max(0, Math.round(line.netPay * 100) / 100);
        const ref = `${options.institutionId.slice(0, 6)}-${options.runPeriod}-${line.employeeId?.slice(0, 8) || 'x'}`;
        const name = line.fullName || employee?.fullName || '';

        switch (operator) {
            case 'mpesa_bulk':
                dataLines.push([msisdn, amount.toFixed(2), `${name} ${options.runPeriod}`.slice(0, 20)]);
                break;
            case 'orange_money':
                dataLines.push([msisdn, amount.toFixed(2).replace('.', ','), ref, name]);
                break;
            case 'airtel_money':
                dataLines.push([msisdn, amount.toFixed(2), ref, currency]);
                break;
            case 'generic_mm':
            default:
                dataLines.push([msisdn, amount.toFixed(2), currency, ref, name]);
                break;
        }
    }

    let header: string[];
    switch (operator) {
        case 'mpesa_bulk':
            header = ['Recipient_Phone', 'Amount', 'Remarks'];
            break;
        case 'orange_money':
            header = ['MSISDN', 'Amount', 'Reference', 'BeneficiaryName'];
            break;
        case 'airtel_money':
            header = ['MSISDN', 'Amount', 'Reference', 'Currency'];
            break;
        default:
            header = ['MSISDN', 'Amount', 'Currency', 'Reference', 'BeneficiaryName'];
    }

    const lines = [
        header.map((h) => escCell(h)).join(sep),
        ...dataLines.map((r) => r.map((c) => escCell(c)).join(sep)),
    ];
    const content = UTF8_BOM + lines.join('\r\n');
    const filename = `payroll_mm_${operator}_${options.runPeriod}_${options.runId.slice(0, 8)}.csv`;
    return { filename, content, mimeType: 'text/csv;charset=utf-8' };
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}
