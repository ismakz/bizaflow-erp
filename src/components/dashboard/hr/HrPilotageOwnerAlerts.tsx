'use client';

import { useMemo } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import type { HrAuditLogEntry } from '@/lib/hr-audit-types';
import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';
import { HR_ANTIFRAUD_SALARY_THRESHOLD_PCT, countCriticalAntiFraudAlerts, scanHrAntiFraud } from '@/lib/hr-anti-fraud';
import { AlertTriangle } from 'lucide-react';

type Props = {
    employees: HrEmployee[];
    runs: HrPayrollRun[];
    auditLogs: HrAuditLogEntry[];
    onOpenDirection: () => void;
};

export function HrPilotageOwnerAlerts({ employees, runs, auditLogs, onOpenDirection }: Props) {
    const { t } = useTranslation();
    const criticalCount = useMemo(() => {
        const r = scanHrAntiFraud(employees, runs, auditLogs, HR_ANTIFRAUD_SALARY_THRESHOLD_PCT);
        return countCriticalAntiFraudAlerts(r);
    }, [employees, runs, auditLogs]);

    if (criticalCount <= 0) return null;

    return (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-rose-100">
                <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
                <span>{t('hr_pilot_af_banner', { count: criticalCount })}</span>
            </div>
            <button
                type="button"
                onClick={onOpenDirection}
                className="text-xs font-black uppercase px-4 py-2 rounded-xl bg-rose-500 text-slate-900"
            >
                {t('hr_pilot_af_cta')}
            </button>
        </div>
    );
}
