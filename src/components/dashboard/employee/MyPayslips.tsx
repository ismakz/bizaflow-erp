'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import { printHrPayslip } from '@/lib/hr-payslip-print';
import { buildMfInstitutionBranding } from '@/lib/microfinance-print';
import { subscribePaidPayrollRunsForEmployee } from '@/lib/hr-employee-portal';
import { fiscalSnapshotFromRun } from '@/lib/hr-payroll-runs';
import type { HrPayrollRun } from '@/lib/hr-types';
import { FileText, Loader2 } from 'lucide-react';

function brandingFromInst(inst: Record<string, unknown> | null) {
    const b = buildMfInstitutionBranding(inst as Parameters<typeof buildMfInstitutionBranding>[0], null, '');
    return {
        institutionName: b.institutionName,
        address: b.agencyAddress,
        phone: b.institutionPhone,
        logoUrl: b.institutionLogoUrl,
    };
}

export function MyPayslips({
    companyId,
    employeeId,
    instProfile,
    onError,
}: {
    companyId: string;
    employeeId: string;
    instProfile: Record<string, unknown> | null;
    onError?: (msg: string) => void;
}) {
    const { t } = useTranslation();
    const [runs, setRuns] = useState<HrPayrollRun[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!companyId) return;
        const u = subscribePaidPayrollRunsForEmployee(
            companyId,
            (rows) => {
                setRuns(rows);
                setLoading(false);
            },
            (e) => {
                onError?.(e.message);
                setLoading(false);
            }
        );
        return () => u();
    }, [companyId, onError]);

    const onPdf = (run: HrPayrollRun) => {
        const line = run.lines?.find((l) => l.employeeId === employeeId);
        if (!line) return;
        printHrPayslip(
            brandingFromInst(instProfile),
            run.period,
            line,
            'USD',
            fiscalSnapshotFromRun(run)
        );
    };

    return (
        <section className="rounded-2xl border border-white/10 overflow-hidden bg-[#0f172a]/50">
            <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
                <FileText className="h-5 w-5 text-amber-400" />
                <h2 className="font-bold text-white">{t('my_space_payslips_runs')}</h2>
            </div>
            <div className="overflow-x-auto">
                {loading ? (
                    <div className="flex justify-center py-10">
                        <Loader2 className="h-8 w-8 animate-spin text-amber-500/80" />
                    </div>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-gray-500 border-b border-white/5">
                                <th className="p-3">{t('emp_portal_period')}</th>
                                <th className="p-3">{t('emp_portal_net')}</th>
                                <th className="p-3 w-36" />
                            </tr>
                        </thead>
                        <tbody>
                            {runs.length === 0 ? (
                                <tr>
                                    <td colSpan={3} className="p-6 text-center text-gray-500">
                                        {t('my_space_no_paid_runs')}
                                    </td>
                                </tr>
                            ) : (
                                runs.map((run) => {
                                    const line = run.lines?.find((l) => l.employeeId === employeeId);
                                    return (
                                        <tr key={run.id} className="border-b border-white/5 text-gray-200">
                                            <td className="p-3 font-medium">{run.period}</td>
                                            <td className="p-3 tabular-nums">
                                                {line?.netPay != null ? `${line.netPay.toFixed(2)} USD` : '—'}
                                            </td>
                                            <td className="p-3">
                                                {line ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => onPdf(run)}
                                                        className="text-xs font-bold uppercase tracking-wide text-amber-400 hover:text-amber-300"
                                                    >
                                                        {t('emp_portal_pdf')}
                                                    </button>
                                                ) : (
                                                    '—'
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                )}
            </div>
        </section>
    );
}
