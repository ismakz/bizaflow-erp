'use client';

import { useMemo } from 'react';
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
import type { HrPayrollRun } from '@/lib/hr-types';
import { lastNMonthKeys, payrollMassByMonth } from '@/lib/hr-direction-analytics';

type Props = {
    runs: HrPayrollRun[];
};

export function HrPilotagePayrollChart({ runs }: Props) {
    const { t } = useTranslation();
    const monthKeys = useMemo(() => lastNMonthKeys(12), []);
    const chartData = useMemo(() => payrollMassByMonth(runs, monthKeys), [runs, monthKeys]);

    return (
        <section className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-3">
            <h3 className="text-sm font-black uppercase tracking-wide text-amber-400">{t('hr_pilot_chart_title')}</h3>
            <p className="text-xs text-gray-500">{t('hr_pilot_chart_hint')}</p>
            <div className="h-64 w-full min-w-0">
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
                                t('hr_pilot_chart_series'),
                            ]}
                        />
                        <Bar dataKey="grossMass" fill="#f59e0b" radius={[4, 4, 0, 0]} name={t('hr_pilot_chart_series')} />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </section>
    );
}
