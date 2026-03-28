/**
 * Exports virement salaires — format tabulaire type SEPA (CSV) ou référence SWIFT.
 * Un vrai fichier SEPA pain.001 est un XML ISO 20022 ; ce CSV sert d’interopérabilité
 * avec les outils bancaires qui acceptent un import tableur avant génération XML.
 */

import type { BankExportFormatId } from '@/lib/payroll-interop-types';
import type { HrEmployee, HrPayrollLineDetail } from '@/lib/hr-types';

const UTF8_BOM = '\uFEFF';

function escCell(v: string): string {
    const s = String(v ?? '');
    if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

export type BankExportRowInput = {
    line: HrPayrollLineDetail;
    employee?: HrEmployee | null;
};

export function buildBankSalaryTransferCsv(
    format: BankExportFormatId,
    rows: BankExportRowInput[],
    meta: {
        institutionId: string;
        runPeriod: string;
        runId: string;
        debtorName?: string;
        executionDate?: string;
        currency?: string;
    }
): { filename: string; content: string; mimeType: string } {
    const currency = meta.currency || 'USD';
    const exec = meta.executionDate || new Date().toISOString().slice(0, 10);
    const debtor = meta.debtorName || 'Employeur';
    const sep = ';';

    const lines: string[][] = [];

    if (format === 'csv_sepa_style') {
        lines.push([
            'DebtorName',
            'ExecutionDate',
            'Currency',
            'BeneficiaryName',
            'IBAN',
            'BIC_SWIFT',
            'Amount',
            'EndToEndId',
            'RemittanceInformation',
        ]);
        for (const { line, employee } of rows) {
            const iban = (employee?.iban || '').replace(/\s/g, '') || 'A_RENSEIGNER';
            const bic = (employee?.swiftBic || '').replace(/\s/g, '') || '';
            const amount = Math.max(0, Math.round(line.netPay * 100) / 100).toFixed(2);
            const e2e = `${meta.runPeriod}-${line.employeeId?.slice(0, 12) || 'x'}`;
            const info = `Salaire ${meta.runPeriod} ${line.fullName}`;
            lines.push([debtor, exec, currency, line.fullName, iban, bic, amount, e2e, info]);
        }
    } else {
        lines.push([
            'OrderingCustomer',
            'ValueDate',
            'Currency',
            'Beneficiary',
            'AccountOrIBAN',
            'BankIdentifier',
            'Amount',
            'PaymentDetails',
            'SWIFT_Reference',
        ]);
        for (const { line, employee } of rows) {
            const account = (employee?.iban || '').replace(/\s/g, '') || 'A_RENSEIGNER';
            const bankId = (employee?.swiftBic || '').replace(/\s/g, '') || '';
            const amount = Math.max(0, Math.round(line.netPay * 100) / 100).toFixed(2);
            const ref = `/ROC/${meta.institutionId.slice(0, 8)}/${meta.runPeriod}/${line.employeeId?.slice(0, 8) || ''}`;
            lines.push([
                debtor,
                exec,
                currency,
                line.fullName,
                account,
                bankId,
                amount,
                `NET SALARY ${meta.runPeriod}`,
                ref,
            ]);
        }
    }

    const content =
        UTF8_BOM + lines.map((r) => r.map((c) => escCell(c)).join(sep)).join('\r\n');
    const filename = `payroll_bank_${format}_${meta.runPeriod}_${meta.runId.slice(0, 8)}.csv`;
    return { filename, content, mimeType: 'text/csv;charset=utf-8' };
}
