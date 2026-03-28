'use client';

import { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import type { HrAuditLogEntry } from '@/lib/hr-audit-types';
import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';
import {
    HR_ANTIFRAUD_SALARY_THRESHOLD_PCT,
    scanHrAntiFraud,
} from '@/lib/hr-anti-fraud';
import { AlertTriangle, Shield } from 'lucide-react';

type Props = {
    employees: HrEmployee[];
    runs: HrPayrollRun[];
    auditLogs: HrAuditLogEntry[];
};

export function HrAntiFraud({ employees, runs, auditLogs }: Props) {
    const { t } = useTranslation();
    const [thresholdPct, setThresholdPct] = useState(HR_ANTIFRAUD_SALARY_THRESHOLD_PCT);

    const { duplicates, salaryAlerts } = useMemo(
        () => scanHrAntiFraud(employees, runs, auditLogs, thresholdPct),
        [employees, runs, auditLogs, thresholdPct]
    );
    const salaryAlertsCritical = salaryAlerts.filter((a) => a.missingJustification);

    return (
        <section className="rounded-2xl border border-rose-500/20 p-5 bg-rose-500/5 space-y-4">
            <h3 className="text-sm font-black uppercase tracking-wide text-rose-300 flex items-center gap-2">
                <Shield className="h-4 w-4" />
                {t('hr_af_title')}
            </h3>
            <p className="text-xs text-gray-500">{t('hr_af_intro')}</p>
            <label className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                {t('hr_dir_threshold')}
                <input
                    type="number"
                    min={5}
                    max={100}
                    value={thresholdPct}
                    onChange={(e) => {
                        setThresholdPct(
                            Math.min(
                                100,
                                Math.max(5, Number(e.target.value) || HR_ANTIFRAUD_SALARY_THRESHOLD_PCT)
                            )
                        );
                    }}
                    className="w-20 rounded-lg bg-slate-950 border border-white/10 px-2 py-1 text-white"
                />
                %
            </label>

            {duplicates.length > 0 && (
                <div className="space-y-2">
                    <p className="text-xs font-bold text-rose-200 flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" /> {t('hr_dir_dup_title')}
                    </p>
                    <ul className="text-xs text-gray-300 space-y-1">
                        {duplicates.map((d, i) => (
                            <li key={`${d.kind}-${d.value}-${i}`} className="border border-white/10 rounded-lg p-2">
                                <span className="text-rose-300 font-mono">{d.kind === 'iban' ? 'IBAN' : 'MM'}</span>{' '}
                                {d.value} — {d.names.join(', ')}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {salaryAlerts.length > 0 && (
                <div className="space-y-2">
                    <p className="text-xs font-bold text-amber-200">{t('hr_dir_salary_jump_title')}</p>
                    <ul className="text-xs space-y-1">
                        {salaryAlerts.map((a, i) => (
                            <li
                                key={`${a.employeeId}-${a.toPeriod}-${i}`}
                                className={`border rounded-lg p-2 ${
                                    a.missingJustification
                                        ? 'border-rose-500/40 bg-rose-500/10'
                                        : 'border-white/10'
                                }`}
                            >
                                <span className="text-white font-medium">{a.employeeName}</span>{' '}
                                <span className="text-gray-500">
                                    {a.fromPeriod} → {a.toPeriod}
                                </span>
                                : +{a.increasePercent}% ({a.oldBase} → {a.newBase}){' '}
                                {a.missingJustification ? (
                                    <span className="text-rose-300">{t('hr_dir_no_note')}</span>
                                ) : (
                                    <span className="text-emerald-400">{t('hr_dir_note_ok')}</span>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {duplicates.length === 0 && salaryAlertsCritical.length === 0 && salaryAlerts.length === 0 && (
                <p className="text-xs text-gray-500">{t('hr_dir_no_alerts')}</p>
            )}
        </section>
    );
}
