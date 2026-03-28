'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import {
    createEmployeePortalLeaveRequest,
    subscribeLeaveRequestsForEmployee,
} from '@/lib/hr-employee-portal';
import type { HrLeaveRequest } from '@/lib/hr-types';
import { Loader2, Plane } from 'lucide-react';

export function MyLeaveRequests({
    companyId,
    employeeId,
    employeeName,
    onError,
}: {
    companyId: string;
    employeeId: string;
    employeeName: string;
    onError?: (msg: string) => void;
}) {
    const { user } = useAuth();
    const { t } = useTranslation();
    const [rows, setRows] = useState<HrLeaveRequest[]>([]);
    const [leaveType, setLeaveType] = useState<HrLeaveRequest['leaveType']>('annual');
    const [start, setStart] = useState('');
    const [end, setEnd] = useState('');
    const [note, setNote] = useState('');
    const [sending, setSending] = useState(false);

    useEffect(() => {
        const u = subscribeLeaveRequestsForEmployee(
            companyId,
            employeeId,
            setRows,
            (e) => onError?.(e.message)
        );
        return () => u();
    }, [companyId, employeeId, onError]);

    const statusLabel = (s: HrLeaveRequest['status']) => {
        if (s === 'pending_manager') return t('hr_leave_pending');
        if (s === 'approved') return t('hr_leave_approved');
        if (s === 'rejected') return t('hr_leave_rejected');
        return s;
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user?.uid) return;
        setSending(true);
        try {
            await createEmployeePortalLeaveRequest({
                institutionId: companyId,
                employeeId,
                employeeName,
                leaveType,
                startDate: start,
                endDate: end,
                note,
                requestedByUid: user.uid,
            });
            setStart('');
            setEnd('');
            setNote('');
        } catch (err: unknown) {
            onError?.(err instanceof Error ? err.message : String(err));
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-4">
            <h2 className="font-bold text-white flex items-center gap-2">
                <Plane className="h-5 w-5 text-sky-400" />
                {t('emp_portal_leave_title')}
            </h2>
            <form onSubmit={submit} className="space-y-3">
                <label className="block text-xs text-gray-500">
                    {t('emp_portal_leave_type')}
                    <select
                        value={leaveType}
                        onChange={(e) => setLeaveType(e.target.value as HrLeaveRequest['leaveType'])}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                    >
                        <option value="annual">{t('hr_leave_type_annual')}</option>
                        <option value="sick">{t('hr_leave_type_sick')}</option>
                        <option value="unpaid">{t('hr_leave_type_unpaid')}</option>
                        <option value="other">{t('hr_leave_type_other')}</option>
                    </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs text-gray-500">
                        {t('emp_portal_leave_start')}
                        <input
                            type="date"
                            required
                            value={start}
                            onChange={(e) => setStart(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                        />
                    </label>
                    <label className="block text-xs text-gray-500">
                        {t('emp_portal_leave_end')}
                        <input
                            type="date"
                            required
                            value={end}
                            onChange={(e) => setEnd(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                        />
                    </label>
                </div>
                <label className="block text-xs text-gray-500">
                    {t('emp_portal_leave_note')}
                    <textarea
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        rows={2}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                    />
                </label>
                <button
                    type="submit"
                    disabled={sending}
                    className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase disabled:opacity-50"
                >
                    {sending ? '…' : t('emp_portal_leave_submit')}
                </button>
            </form>
            <div className="pt-2 border-t border-white/10">
                <p className="text-[11px] text-gray-600 uppercase tracking-wider mb-2">{t('emp_portal_leave_history')}</p>
                <ul className="space-y-2 max-h-48 overflow-y-auto text-xs text-gray-400">
                    {rows.map((l) => (
                        <li key={l.id} className="flex justify-between gap-2 border-b border-white/5 pb-2">
                            <span>
                                {l.startDate} → {l.endDate}
                            </span>
                            <span className="text-amber-200/80 shrink-0 text-right">{statusLabel(l.status)}</span>
                        </li>
                    ))}
                    {rows.length === 0 && <li>{t('emp_portal_none')}</li>}
                </ul>
            </div>
        </div>
    );
}
