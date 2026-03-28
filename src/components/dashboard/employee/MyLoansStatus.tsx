'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import { employeeLoanRemainingDue, subscribeEmployeeLoansScoped } from '@/lib/hr-employee-portal';
import type { HrEmployeeLoan, HrLoanInstallment } from '@/lib/hr-types';
import { Landmark } from 'lucide-react';

function upcomingInstallments(loan: HrEmployeeLoan, limit = 8): HrLoanInstallment[] {
    return loan.installments.filter((i) => !i.paid).slice(0, limit);
}

export function MyLoansStatus({
    companyId,
    employeeId,
    onError,
}: {
    companyId: string;
    employeeId: string;
    onError?: (msg: string) => void;
}) {
    const { t } = useTranslation();
    const [loans, setLoans] = useState<HrEmployeeLoan[]>([]);

    useEffect(() => {
        const u = subscribeEmployeeLoansScoped(companyId, employeeId, setLoans, (e) => onError?.(e.message));
        return () => u();
    }, [companyId, employeeId, onError]);

    const active = useMemo(() => loans.filter((l) => l.status === 'active'), [loans]);

    return (
        <div className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-4">
            <h2 className="font-bold text-white flex items-center gap-2">
                <Landmark className="h-5 w-5 text-emerald-400" />
                {t('my_space_loans_title')}
            </h2>
            {active.length === 0 ? (
                <p className="text-sm text-gray-500">{t('emp_portal_none')}</p>
            ) : (
                <div className="space-y-6">
                    {active.map((loan) => {
                        const remaining = employeeLoanRemainingDue(loan);
                        const next = upcomingInstallments(loan);
                        return (
                            <div key={loan.id} className="rounded-xl border border-white/10 p-4 space-y-3">
                                <div className="flex flex-wrap justify-between gap-2 text-sm">
                                    <span className="text-gray-400">{t('emp_portal_loan_principal')}</span>
                                    <span className="text-white font-bold tabular-nums">{loan.principal}</span>
                                </div>
                                <div className="flex flex-wrap justify-between gap-2 text-sm">
                                    <span className="text-amber-200/90">{t('my_space_remaining_capital')}</span>
                                    <span className="text-amber-300 font-black tabular-nums">{remaining.toFixed(2)}</span>
                                </div>
                                <div>
                                    <p className="text-[11px] text-gray-600 uppercase tracking-wider mb-2">
                                        {t('my_space_next_installments')}
                                    </p>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead>
                                                <tr className="text-gray-500 border-b border-white/10">
                                                    <th className="py-2 pr-2">{t('my_space_period')}</th>
                                                    <th className="py-2 pr-2 text-right">{t('my_space_due')}</th>
                                                    <th className="py-2 text-right">{t('my_space_principal')}</th>
                                                    <th className="py-2 text-right">{t('my_space_interest')}</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {next.map((row, idx) => (
                                                    <tr key={`${loan.id}-${idx}`} className="border-b border-white/5 text-gray-300">
                                                        <td className="py-2 pr-2">{row.payrollPeriod}</td>
                                                        <td className="py-2 pr-2 text-right tabular-nums">
                                                            {row.totalDue.toFixed(2)}
                                                        </td>
                                                        <td className="py-2 text-right tabular-nums">{row.principal.toFixed(2)}</td>
                                                        <td className="py-2 text-right tabular-nums">{row.interest.toFixed(2)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    {next.length === 0 && (
                                        <p className="text-xs text-gray-600">{t('my_space_no_upcoming')}</p>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
