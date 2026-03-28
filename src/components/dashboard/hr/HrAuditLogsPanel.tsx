'use client';

import { useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import type { HrAuditActionCategory, HrAuditLogEntry } from '@/lib/hr-audit-types';
import { auditActionMatchesCategory } from '@/lib/hr-audit-categories';
import { tsToMillis } from '@/lib/hr-direction-analytics';
import { Search } from 'lucide-react';

type Props = {
    auditLogs: HrAuditLogEntry[];
    auditErr: string | null;
    actorLabels: Record<string, string>;
};

function startOfDayMs(isoDate: string): number {
    if (!isoDate) return 0;
    return new Date(`${isoDate}T00:00:00`).getTime();
}

function endOfDayMs(isoDate: string): number {
    if (!isoDate) return 0;
    return new Date(`${isoDate}T23:59:59.999`).getTime();
}

function formatWhen(ts: unknown): string {
    const ms = tsToMillis(ts);
    if (!ms) return '—';
    return new Date(ms).toLocaleString();
}

export function HrAuditLogsPanel({ auditLogs, auditErr, actorLabels }: Props) {
    const { t } = useTranslation();
    const [filterCategory, setFilterCategory] = useState<HrAuditActionCategory>('');
    const [filterActor, setFilterActor] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [searchAudit, setSearchAudit] = useState('');

    const filteredAudits = useMemo(() => {
        const fromMs = dateFrom ? startOfDayMs(dateFrom) : null;
        const toMs = dateTo ? endOfDayMs(dateTo) : null;
        const fu = filterActor.trim();
        const fs = searchAudit.trim().toLowerCase();
        return auditLogs.filter((a) => {
            if (!auditActionMatchesCategory(a.action, filterCategory)) return false;
            if (fu && a.actorUid !== fu) return false;
            const ms = tsToMillis(a.createdAt);
            if (fromMs != null && ms > 0 && ms < fromMs) return false;
            if (toMs != null && ms > 0 && ms > toMs) return false;
            if (fs) {
                const blob = `${a.action} ${a.summary} ${a.targetId} ${JSON.stringify(a.details || {})}`.toLowerCase();
                if (!blob.includes(fs)) return false;
            }
            return true;
        });
    }, [auditLogs, filterCategory, filterActor, dateFrom, dateTo, searchAudit]);

    const uniqueActors = useMemo(() => [...new Set(auditLogs.map((a) => a.actorUid))], [auditLogs]);

    return (
        <section className="rounded-2xl border border-violet-500/20 p-5 bg-violet-500/5 space-y-4">
            <h3 className="text-sm font-black uppercase tracking-wide text-violet-300">{t('hr_dir_audit_title')}</h3>
            {auditErr && <p className="text-xs text-rose-400">{auditErr}</p>}
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="text-xs text-gray-500">
                    {t('hr_audit_cat_label')}
                    <select
                        value={filterCategory}
                        onChange={(e) => setFilterCategory(e.target.value as HrAuditActionCategory)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                    >
                        <option value="">{t('hr_dir_audit_all')}</option>
                        <option value="salary_change">{t('hr_audit_cat_salary')}</option>
                        <option value="payroll_validation">{t('hr_audit_cat_payroll')}</option>
                        <option value="employee_deletion">{t('hr_audit_cat_delete')}</option>
                    </select>
                </label>
                <label className="text-xs text-gray-500">
                    {t('hr_audit_date_from')}
                    <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                    />
                </label>
                <label className="text-xs text-gray-500">
                    {t('hr_audit_date_to')}
                    <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                    />
                </label>
                <label className="text-xs text-gray-500">
                    {t('hr_dir_audit_user')}
                    <select
                        value={filterActor}
                        onChange={(e) => setFilterActor(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                    >
                        <option value="">{t('hr_dir_audit_all')}</option>
                        {uniqueActors.map((uid) => (
                            <option key={uid} value={uid}>
                                {actorLabels[uid] || uid.slice(0, 8)}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="text-xs text-gray-500 flex items-end gap-2 lg:col-span-2">
                    <Search className="h-4 w-4 text-gray-600 mb-2 shrink-0" />
                    <span className="flex-1">
                        {t('hr_dir_audit_search')}
                        <input
                            value={searchAudit}
                            onChange={(e) => setSearchAudit(e.target.value)}
                            placeholder={t('hr_dir_audit_search_ph')}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </span>
                </label>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-900/95 text-gray-400">
                        <tr>
                            <th className="p-2">{t('hr_dir_audit_when')}</th>
                            <th className="p-2">{t('hr_dir_audit_who')}</th>
                            <th className="p-2">{t('hr_dir_audit_action_col')}</th>
                            <th className="p-2">{t('hr_dir_audit_summary')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredAudits.map((a) => (
                            <tr
                                key={a.id || `${a.actorUid}-${a.action}-${tsToMillis(a.createdAt)}`}
                                className="border-t border-white/5 text-gray-300"
                            >
                                <td className="p-2 whitespace-nowrap font-mono text-[10px]">{formatWhen(a.createdAt)}</td>
                                <td className="p-2">{actorLabels[a.actorUid] || a.actorUid.slice(0, 8)}</td>
                                <td className="p-2 font-mono text-amber-200/90">{a.action}</td>
                                <td className="p-2">{a.summary}</td>
                            </tr>
                        ))}
                        {filteredAudits.length === 0 && (
                            <tr>
                                <td colSpan={4} className="p-6 text-center text-gray-500">
                                    {t('hr_dir_audit_empty')}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
