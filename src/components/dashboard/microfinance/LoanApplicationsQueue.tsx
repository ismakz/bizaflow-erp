'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ClipboardList, Check, ChevronDown, ChevronUp, Loader2, Search, X } from 'lucide-react';
import { db } from '@/lib/firebase';
import { subscribeLoanApplications } from '@/lib/microfinance-logic';
import { useTranslation } from '@/lib/i18n-context';
import type { MFLoanApplication, MFLoanApplicationStatus } from '@/lib/microfinance-types';

export interface LoanApplicationsQueueProps {
    institutionId: string;
    actorUid: string;
    actorName: string;
    canAct: boolean;
    className?: string;
}

const fmtMoney = (n: number) => `$${n.toFixed(2)}`;

function formatCreatedAt(ts: unknown): string {
    if (!ts) return '—';
    const d =
        typeof (ts as { toDate?: () => Date }).toDate === 'function'
            ? (ts as { toDate: () => Date }).toDate()
            : new Date(ts as string | number);
    return d.toLocaleString();
}

function isOpenStatus(s: MFLoanApplicationStatus) {
    return s === 'PENDING' || s === 'UNDER_REVIEW';
}

export function LoanApplicationsQueue({
    institutionId,
    actorUid,
    actorName,
    canAct,
    className = '',
}: LoanApplicationsQueueProps) {
    const { t } = useTranslation();
    const [apps, setApps] = useState<MFLoanApplication[]>([]);
    const [tab, setTab] = useState<'open' | 'done'>('open');
    const [search, setSearch] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [rejectTarget, setRejectTarget] = useState<MFLoanApplication | null>(null);
    const [rejectReason, setRejectReason] = useState('');

    useEffect(() => {
        if (!institutionId) return;
        return subscribeLoanApplications(institutionId, setApps);
    }, [institutionId]);

    const filtered = useMemo(() => {
        const inTab = apps.filter((a) => (tab === 'open' ? isOpenStatus(a.status) : !isOpenStatus(a.status)));
        const q = search.trim().toLowerCase();
        if (!q) return inTab;
        return inTab.filter(
            (a) =>
                (a.createdByName || '').toLowerCase().includes(q) ||
                String(a.principalAmount).includes(q) ||
                (a.id || '').toLowerCase().includes(q),
        );
    }, [apps, tab, search]);

    const statusLabel = (s: MFLoanApplicationStatus) => {
        const map: Record<MFLoanApplicationStatus, string> = {
            PENDING: t('mf_loan_app_status_pending'),
            UNDER_REVIEW: t('mf_loan_app_status_review'),
            APPROVED: t('mf_loan_app_status_approved'),
            REJECTED: t('mf_loan_app_status_rejected'),
        };
        return map[s] ?? s;
    };

    const runUpdate = async (app: MFLoanApplication, patch: Record<string, unknown>) => {
        if (!app.id) return;
        setBusyId(app.id);
        try {
            await updateDoc(doc(db, 'loan_applications', app.id), patch);
        } finally {
            setBusyId(null);
        }
    };

    const handleUnderReview = (app: MFLoanApplication) => {
        if (!canAct || app.status !== 'PENDING') return;
        void runUpdate(app, {
            status: 'UNDER_REVIEW',
            reviewedByUid: actorUid,
            reviewedByName: actorName,
            reviewedAt: serverTimestamp(),
        });
    };

    const handleApprove = (app: MFLoanApplication) => {
        if (!canAct) return;
        void runUpdate(app, {
            status: 'APPROVED',
            reviewedByUid: actorUid,
            reviewedByName: actorName,
            reviewedAt: serverTimestamp(),
            rejectionReason: deleteField(),
        });
    };

    const confirmReject = async () => {
        if (!rejectTarget?.id || !canAct) return;
        const reason = rejectReason.trim();
        if (!reason) return;
        await runUpdate(rejectTarget, {
            status: 'REJECTED',
            reviewedByUid: actorUid,
            reviewedByName: actorName,
            reviewedAt: serverTimestamp(),
            rejectionReason: reason,
        });
        setRejectTarget(null);
        setRejectReason('');
    };

    return (
        <div className={`rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden ${className}`}>
            <div className="px-4 py-3 border-b border-white/10 bg-blue-500/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-2">
                    <ClipboardList className="h-5 w-5 text-blue-400 shrink-0" />
                    <div>
                        <h2 className="text-sm font-semibold text-white">{t('mf_loan_app_queue_title')}</h2>
                        <p className="text-[11px] text-gray-400">{t('mf_loan_app_queue_subtitle')}</p>
                    </div>
                </div>
                <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-500" />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t('mf_loan_app_search_ph')}
                        className="w-full sm:w-52 pl-8 pr-2 py-1.5 rounded-lg bg-black/30 border border-white/10 text-white text-xs placeholder:text-gray-600"
                    />
                </div>
            </div>

            <div className="flex gap-1 p-2 border-b border-white/10 bg-black/20">
                <button
                    type="button"
                    onClick={() => setTab('open')}
                    className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        tab === 'open' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-white/5'
                    }`}
                >
                    {t('mf_loan_app_tab_open')}
                </button>
                <button
                    type="button"
                    onClick={() => setTab('done')}
                    className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                        tab === 'done' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-white/5'
                    }`}
                >
                    {t('mf_loan_app_tab_done')}
                </button>
            </div>

            <div className="overflow-x-auto max-h-[min(50vh,420px)] overflow-y-auto">
                <table className="w-full text-left text-xs text-gray-300">
                    <thead className="sticky top-0 bg-[#0f172a] z-[1] text-[10px] uppercase tracking-wider text-gray-500 border-b border-white/10">
                        <tr>
                            <th className="p-2 pl-3 w-8" />
                            <th className="p-2">{t('mf_loan_app_col_date')}</th>
                            <th className="p-2">{t('mf_loan_app_col_agent')}</th>
                            <th className="p-2 text-right">{t('mf_loan_app_col_amount')}</th>
                            <th className="p-2 text-right">{t('mf_loan_app_col_rate')}</th>
                            <th className="p-2 text-right">{t('mf_loan_app_col_months')}</th>
                            <th className="p-2">{t('mf_loan_app_col_status')}</th>
                            <th className="p-2 pr-3">{t('mf_loan_app_col_actions')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 ? (
                            <tr>
                                <td colSpan={8} className="p-8 text-center text-gray-500">
                                    {t('mf_loan_app_empty')}
                                </td>
                            </tr>
                        ) : (
                            filtered.map((app) => {
                                const id = app.id ?? '';
                                const busy = busyId === id;
                                const expanded = expandedId === id;
                                return (
                                    <Fragment key={id}>
                                        <tr className="border-t border-white/5 hover:bg-white/[0.02]">
                                            <td className="p-2 pl-3">
                                                <button
                                                    type="button"
                                                    onClick={() => setExpandedId(expanded ? null : id)}
                                                    className="p-1 rounded text-gray-500 hover:text-white hover:bg-white/10"
                                                    aria-label={t('mf_loan_app_toggle_schedule')}
                                                >
                                                    {expanded ? (
                                                        <ChevronUp className="h-4 w-4" />
                                                    ) : (
                                                        <ChevronDown className="h-4 w-4" />
                                                    )}
                                                </button>
                                            </td>
                                            <td className="p-2 whitespace-nowrap text-gray-400">
                                                {formatCreatedAt(app.createdAt)}
                                            </td>
                                            <td className="p-2 text-white">{app.createdByName}</td>
                                            <td className="p-2 text-right font-mono">{fmtMoney(app.principalAmount)}</td>
                                            <td className="p-2 text-right">{app.annualInterestRatePercent}%</td>
                                            <td className="p-2 text-right">{app.durationMonths}</td>
                                            <td className="p-2">
                                                <span
                                                    className={`inline-flex px-2 py-0.5 rounded-full text-[10px] border ${
                                                        app.status === 'PENDING'
                                                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                                                            : app.status === 'UNDER_REVIEW'
                                                              ? 'bg-sky-500/10 text-sky-300 border-sky-500/25'
                                                              : app.status === 'APPROVED'
                                                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                                                                : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                                                    }`}
                                                >
                                                    {statusLabel(app.status)}
                                                </span>
                                            </td>
                                            <td className="p-2 pr-3">
                                                {canAct && isOpenStatus(app.status) ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {app.status === 'PENDING' && (
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                onClick={() => handleUnderReview(app)}
                                                                className="px-2 py-1 rounded bg-sky-600/80 hover:bg-sky-500 text-white text-[10px] disabled:opacity-50"
                                                            >
                                                                {t('mf_loan_app_action_review')}
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            disabled={busy}
                                                            onClick={() => handleApprove(app)}
                                                            className="px-2 py-1 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white text-[10px] disabled:opacity-50 inline-flex items-center gap-0.5"
                                                        >
                                                            {busy ? (
                                                                <Loader2 className="h-3 w-3 animate-spin" />
                                                            ) : (
                                                                <Check className="h-3 w-3" />
                                                            )}
                                                            {t('mf_loan_app_action_approve')}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={busy}
                                                            onClick={() => {
                                                                setRejectTarget(app);
                                                                setRejectReason('');
                                                            }}
                                                            className="px-2 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white text-[10px] disabled:opacity-50 inline-flex items-center gap-0.5"
                                                        >
                                                            <X className="h-3 w-3" />
                                                            {t('mf_loan_app_action_reject')}
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-[10px] text-gray-600">
                                                        {app.reviewedByName
                                                            ? t('mf_loan_app_by', { name: app.reviewedByName })
                                                            : '—'}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                        {expanded && (
                                            <tr className="bg-black/20">
                                                <td colSpan={8} className="p-3 pl-10">
                                                    <p className="text-[10px] text-gray-500 mb-2">
                                                        {t('banking_glossary_amortization_schedule')} (
                                                        {app.schedule?.length ?? 0} {t('mf_loan_app_lines')})
                                                    </p>
                                                    <div className="max-h-40 overflow-y-auto rounded-lg border border-white/10">
                                                        <table className="w-full text-[10px]">
                                                            <thead className="text-gray-500 border-b border-white/10">
                                                                <tr>
                                                                    <th className="p-1.5 text-left">#</th>
                                                                    <th className="p-1.5 text-right">
                                                                        {t('banking_glossary_principal_repaid')}
                                                                    </th>
                                                                    <th className="p-1.5 text-right">
                                                                        {t('banking_glossary_interest')}
                                                                    </th>
                                                                    <th className="p-1.5 text-right">
                                                                        {t('banking_glossary_remaining_balance')}
                                                                    </th>
                                                                </tr>
                                                            </thead>
                                                            <tbody>
                                                                {(app.schedule ?? []).slice(0, 24).map((row) => (
                                                                    <tr key={row.month} className="border-t border-white/5">
                                                                        <td className="p-1.5 text-violet-300">{row.month}</td>
                                                                        <td className="p-1.5 text-right">{fmtMoney(row.principalPaid)}</td>
                                                                        <td className="p-1.5 text-right text-amber-200/80">
                                                                            {fmtMoney(row.interest)}
                                                                        </td>
                                                                        <td className="p-1.5 text-right text-gray-400">
                                                                            {fmtMoney(row.remainingBalance)}
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                    {(app.schedule?.length ?? 0) > 24 && (
                                                        <p className="text-[10px] text-gray-600 mt-1">
                                                            {t('mf_loan_app_truncated')}
                                                        </p>
                                                    )}
                                                    {app.status === 'REJECTED' && app.rejectionReason && (
                                                        <p className="text-[10px] text-rose-300/90 mt-2">
                                                            {t('mf_loan_app_reject_reason')}: {app.rejectionReason}
                                                        </p>
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {rejectTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
                    <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#111827] p-4 shadow-xl">
                        <h3 className="text-sm font-semibold text-white mb-2">{t('mf_loan_app_reject_title')}</h3>
                        <p className="text-xs text-gray-400 mb-3">
                            {fmtMoney(rejectTarget.principalAmount)} · {rejectTarget.durationMonths}{' '}
                            {t('mf_loan_app_months_unit')}
                        </p>
                        <textarea
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            rows={3}
                            className="w-full rounded-lg bg-black/40 border border-white/10 px-3 py-2 text-white text-sm mb-3"
                            placeholder={t('mf_loan_app_reject_ph')}
                        />
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setRejectTarget(null);
                                    setRejectReason('');
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs text-gray-300 hover:bg-white/10"
                            >
                                {t('mf_loan_app_cancel')}
                            </button>
                            <button
                                type="button"
                                disabled={!rejectReason.trim() || busyId === rejectTarget.id}
                                onClick={confirmReject}
                                className="px-3 py-1.5 rounded-lg text-xs bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 inline-flex items-center gap-1"
                            >
                                {busyId === rejectTarget.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : null}
                                {t('mf_loan_app_confirm_reject')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
