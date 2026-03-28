'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { useTranslation } from '@/lib/i18n-context';
import type { HrAuditLogEntry } from '@/lib/hr-audit-types';
import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';
import {
    lastNMonthKeys,
    payrollMassByMonth,
    totalPaidGrossLastMonths,
    turnoverStructuralRatio,
} from '@/lib/hr-direction-analytics';
import { fetchMerchantSalesTotalRolling12m } from '@/lib/hr-revenue-query';
import { generateAnnualEmployeeTaxReport } from '@/lib/hr-annual-tax-report';
import { countAbsencesInRange } from '@/lib/hr-attendance';
import type { Staff } from '@/lib/firebase';
import { Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { HrAntiFraud } from '@/components/dashboard/hr/HrAntiFraud';
import { HrAuditLogsPanel } from '@/components/dashboard/hr/HrAuditLogsPanel';

type Props = {
    institutionId: string;
    institutionName: string;
    runs: HrPayrollRun[];
    employees: HrEmployee[];
    staffList: Staff[];
    ownerUid: string;
    ownerDisplayName: string;
    auditLogs: HrAuditLogEntry[];
    auditErr: string | null;
};

function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

export function HrOwnerIntelligence({
    institutionId,
    institutionName,
    runs,
    employees,
    staffList,
    ownerUid,
    ownerDisplayName,
    auditLogs,
    auditErr,
}: Props) {
    const { t } = useTranslation();
    const [revenue12m, setRevenue12m] = useState<number | null>(null);
    const [revenueLoading, setRevenueLoading] = useState(true);
    const [absenteeism, setAbsenteeism] = useState({ rate: 0 as number, absent: 0, total: 0 });
    const [dasYear, setDasYear] = useState(new Date().getFullYear());
    const [dasEmployeeId, setDasEmployeeId] = useState('');
    const [taxExportLoading, setTaxExportLoading] = useState(false);

    const monthKeys = useMemo(() => lastNMonthKeys(12), []);
    const chartData = useMemo(() => payrollMassByMonth(runs, monthKeys), [runs, monthKeys]);

    const actorLabels = useMemo(() => {
        const m: Record<string, string> = { [ownerUid]: ownerDisplayName };
        staffList.forEach((s) => {
            m[s.id] = s.name;
        });
        return m;
    }, [staffList, ownerUid, ownerDisplayName]);

    useEffect(() => {
        if (!institutionId) return;
        setRevenueLoading(true);
        void fetchMerchantSalesTotalRolling12m(institutionId)
            .then(setRevenue12m)
            .finally(() => setRevenueLoading(false));
    }, [institutionId]);

    useEffect(() => {
        if (!institutionId) return;
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
        const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        const pad = (n: number) => String(n).padStart(2, '0');
        const startStr = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
        const endStr = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
        void countAbsencesInRange(institutionId, startStr, endStr).then(({ absent, totalRecords }) => {
            const rate = totalRecords > 0 ? Math.round((absent / totalRecords) * 1000) / 10 : 0;
            setAbsenteeism({ rate, absent, total: totalRecords });
        });
    }, [institutionId]);

    const turnover = useMemo(() => turnoverStructuralRatio(employees), [employees]);
    const hrCostGross12m = useMemo(() => totalPaidGrossLastMonths(runs, monthKeys), [runs, monthKeys]);
    const productivityRatio = useMemo(() => {
        if (revenue12m == null || revenue12m <= 0) return null;
        return Math.round((hrCostGross12m / revenue12m) * 1000) / 10;
    }, [revenue12m, hrCostGross12m]);

    const dasEmployee = employees.find((e) => e.id === dasEmployeeId);

    const exportTaxReport = async () => {
        if (!dasEmployee?.id) return;
        setTaxExportLoading(true);
        try {
            const { filename, content } = await generateAnnualEmployeeTaxReport(
                dasEmployee.id,
                dasYear,
                institutionName || institutionId,
                dasEmployee.fullName
            );
            downloadTextFile(filename, content);
        } finally {
            setTaxExportLoading(false);
        }
    };

    return (
        <div className="space-y-10">
            <header>
                <h2 className="text-lg font-bold text-white">{t('hr_dir_title')}</h2>
                <p className="text-xs text-gray-500 max-w-3xl mt-1">{t('hr_dir_subtitle')}</p>
            </header>

            <section className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-4">
                <h3 className="text-sm font-black uppercase tracking-wide text-amber-400">{t('hr_dir_kpi_block')}</h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                    <div className="rounded-xl border border-white/10 p-4">
                        <p className="text-[10px] uppercase text-gray-500 font-bold">{t('hr_dir_turnover')}</p>
                        <p className="text-xl font-black text-white mt-1">
                            {turnover.ratioPercent != null ? `${turnover.ratioPercent} %` : '—'}
                        </p>
                        <p className="text-[11px] text-gray-600 mt-1">
                            {t('hr_dir_turnover_hint', { active: turnover.active, term: turnover.terminated })}
                        </p>
                    </div>
                    <div className="rounded-xl border border-white/10 p-4">
                        <p className="text-[10px] uppercase text-gray-500 font-bold">{t('hr_dir_absenteeism')}</p>
                        <p className="text-xl font-black text-white mt-1">{absenteeism.rate} %</p>
                        <p className="text-[11px] text-gray-600 mt-1">
                            {t('hr_dir_absenteeism_hint', { absent: absenteeism.absent, total: absenteeism.total })}
                        </p>
                    </div>
                    <div className="rounded-xl border border-white/10 p-4">
                        <p className="text-[10px] uppercase text-gray-500 font-bold">{t('hr_dir_hr_cost_12m')}</p>
                        <p className="text-xl font-black text-cyan-300 mt-1">{hrCostGross12m.toFixed(0)} $</p>
                        <p className="text-[11px] text-gray-600 mt-1">{t('hr_dir_hr_cost_hint')}</p>
                    </div>
                    <div className="rounded-xl border border-white/10 p-4">
                        <p className="text-[10px] uppercase text-gray-500 font-bold">{t('hr_dir_productivity')}</p>
                        <p className="text-xl font-black text-emerald-300 mt-1">
                            {revenueLoading ? '…' : productivityRatio != null ? `${productivityRatio} %` : t('hr_dir_na')}
                        </p>
                        <p className="text-[11px] text-gray-600 mt-1">
                            {revenue12m != null && revenue12m > 0
                                ? t('hr_dir_productivity_hint', { rev: revenue12m.toFixed(0) })
                                : t('hr_dir_no_revenue')}
                        </p>
                    </div>
                </div>

                <div className="h-72 w-full min-w-0">
                    <p className="text-xs text-gray-400 mb-2">{t('hr_dir_chart_title')}</p>
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                            <XAxis dataKey="period" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                            <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                            <Tooltip
                                contentStyle={{ background: '#0f172a', border: '1px solid #334155' }}
                                labelStyle={{ color: '#e2e8f0' }}
                                formatter={(value: number | undefined) => [
                                    `${(value ?? 0).toFixed(2)} $`,
                                    t('hr_dir_chart_gross'),
                                ]}
                            />
                            <Bar dataKey="grossMass" fill="#f59e0b" radius={[4, 4, 0, 0]} name={t('hr_dir_chart_gross')} />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </section>

            <HrAntiFraud employees={employees} runs={runs} auditLogs={auditLogs} />

            <section className="rounded-2xl border border-emerald-500/20 p-5 bg-emerald-500/5 space-y-4">
                <h3 className="text-sm font-black uppercase tracking-wide text-emerald-300 flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4" />
                    {t('hr_dir_das_title')}
                </h3>
                <p className="text-xs text-gray-500">{t('hr_dir_tax_hint')}</p>
                <div className="flex flex-wrap gap-3 items-end">
                    <label className="text-xs text-gray-500">
                        {t('hr_dir_das_year')}
                        <input
                            type="number"
                            value={dasYear}
                            onChange={(e) => setDasYear(Number(e.target.value) || new Date().getFullYear())}
                            className="block mt-1 rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white w-28"
                        />
                    </label>
                    <label className="text-xs text-gray-500 flex-1 min-w-[200px]">
                        {t('hr_dir_das_employee')}
                        <select
                            value={dasEmployeeId}
                            onChange={(e) => setDasEmployeeId(e.target.value)}
                            className="block mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                        >
                            <option value="">{t('hr_select_employee')}</option>
                            {employees.map((e) => (
                                <option key={e.id} value={e.id}>
                                    {e.fullName}
                                </option>
                            ))}
                        </select>
                    </label>
                    <button
                        type="button"
                        disabled={!dasEmployee || taxExportLoading}
                        onClick={() => void exportTaxReport()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase disabled:opacity-40"
                    >
                        {taxExportLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                            <Download className="h-4 w-4" />
                        )}
                        {t('hr_dir_tax_download')}
                    </button>
                </div>
            </section>

            <HrAuditLogsPanel auditLogs={auditLogs} auditErr={auditErr} actorLabels={actorLabels} />
        </div>
    );
}
