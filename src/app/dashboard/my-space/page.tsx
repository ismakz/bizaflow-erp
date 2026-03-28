'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { doc, getDoc } from 'firebase/firestore';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import { SUPPORTED_LANGUAGES, type Language } from '@/lib/translations';
import { db } from '@/lib/firebase';
import { isHrEmployeePortalUser } from '@/lib/hr-rbac';
import {
    getHrEmployeePortalContext,
    subscribeEmployeeProfileRequests,
    subscribeEmployeeSalaryAdvances,
    submitEmployeeProfileChangeRequest,
} from '@/lib/hr-employee-portal';
import type { HrEmployeeProfileRequest, HrSalaryAdvance } from '@/lib/hr-types';
import { MyPayslips } from '@/components/dashboard/employee/MyPayslips';
import { MyLeaveRequests } from '@/components/dashboard/employee/MyLeaveRequests';
import { MyLoansStatus } from '@/components/dashboard/employee/MyLoansStatus';
import { CompanyAnnouncements } from '@/components/dashboard/employee/CompanyAnnouncements';
import { MyDocuments } from '@/components/dashboard/employee/MyDocuments';
import { EmployeeLanguageSelector } from '@/components/dashboard/employee/EmployeeLanguageSelector';
import { EmployeeNotificationCenter } from '@/components/dashboard/employee/EmployeeNotificationCenter';
import { Loader2, Send, UserCircle } from 'lucide-react';

export default function MySpacePage() {
    const { profile, user, loading } = useAuth();
    const { t, language, setLanguage } = useTranslation();
    const ctx = useMemo(() => getHrEmployeePortalContext(profile), [profile]);

    const [advances, setAdvances] = useState<HrSalaryAdvance[]>([]);
    const [profReqs, setProfReqs] = useState<HrEmployeeProfileRequest[]>([]);
    const [instSnap, setInstSnap] = useState<Record<string, unknown> | null>(null);
    const [portalErr, setPortalErr] = useState<string | null>(null);

    const [propPhone, setPropPhone] = useState('');
    const [propAddr, setPropAddr] = useState('');
    const [propMm, setPropMm] = useState('');
    const [propNote, setPropNote] = useState('');
    const [profSending, setProfSending] = useState(false);

    useEffect(() => {
        const p = profile?.preferredLanguage;
        if (p && SUPPORTED_LANGUAGES.includes(p as Language) && p !== language) {
            setLanguage(p as Language);
        }
    }, [profile?.preferredLanguage, profile?.uid, language, setLanguage]);

    useEffect(() => {
        if (!ctx?.companyId) return;
        let cancelled = false;
        void (async () => {
            try {
                const snap = await getDoc(doc(db, 'users', ctx.companyId));
                if (!cancelled && snap.exists()) setInstSnap(snap.data() as Record<string, unknown>);
            } catch {
                if (!cancelled) setInstSnap(null);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [ctx?.companyId]);

    useEffect(() => {
        if (!ctx) return;
        const unsubs = [
            subscribeEmployeeSalaryAdvances(ctx.companyId, ctx.employeeId, setAdvances, (e) =>
                setPortalErr(e.message)
            ),
            subscribeEmployeeProfileRequests(ctx.companyId, ctx.employeeId, setProfReqs, (e) =>
                setPortalErr(e.message)
            ),
        ];
        return () => unsubs.forEach((u) => u());
    }, [ctx]);

    const employeeName = profile?.name || profile?.email || '—';
    const pendingProf = profReqs.some((r) => r.status === 'pending_hr');

    const submitProf = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!ctx || !user?.uid) return;
        if (!propPhone.trim() && !propAddr.trim() && !propMm.trim() && !propNote.trim()) {
            setPortalErr(t('emp_portal_profile_empty'));
            return;
        }
        setProfSending(true);
        setPortalErr(null);
        try {
            await submitEmployeeProfileChangeRequest({
                institutionId: ctx.companyId,
                employeeId: ctx.employeeId,
                employeeUserUid: user.uid,
                proposedPhone: propPhone,
                proposedAddress: propAddr,
                proposedMobileMoney: propMm,
                note: propNote,
            });
            setPropPhone('');
            setPropAddr('');
            setPropMm('');
            setPropNote('');
        } catch (err: unknown) {
            setPortalErr(err instanceof Error ? err.message : String(err));
        } finally {
            setProfSending(false);
        }
    };

    const bumpErr = useCallback((msg: string) => setPortalErr(msg), []);

    if (loading) {
        return (
            <div className="flex min-h-[40vh] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
            </div>
        );
    }

    if ((profile?.role || '').toLowerCase() !== 'employee') {
        return (
            <div className="max-w-lg mx-auto p-8 text-center text-gray-400">
                {t('my_space_employees_only')}
                <Link href="/dashboard" className="block mt-4 text-amber-500">
                    Dashboard
                </Link>
            </div>
        );
    }

    if (!isHrEmployeePortalUser(profile)) {
        return (
            <div className="max-w-lg mx-auto p-8 rounded-2xl border border-white/10 bg-slate-900/40 text-center">
                <UserCircle className="h-12 w-12 mx-auto text-amber-500/80 mb-4" />
                <p className="text-gray-300">{t('emp_portal_not_linked')}</p>
                <p className="text-xs text-gray-600 mt-2">{t('my_space_company_hint')}</p>
                <Link href="/dashboard/profile" className="inline-block mt-6 text-amber-400 hover:underline text-sm">
                    {t('emp_portal_go_profile')}
                </Link>
            </div>
        );
    }

    if (!ctx) return null;

    return (
        <div className="max-w-5xl mx-auto space-y-8 p-4 md:p-8 animate-in fade-in duration-500">
            <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
                        <UserCircle className="h-8 w-8 text-amber-500" />
                        {t('my_space_title')}
                    </h1>
                    <p className="text-sm text-gray-500 mt-1">{t('my_space_subtitle')}</p>
                </div>
                <Link
                    href="/dashboard/profile"
                    className="text-xs font-bold uppercase tracking-wide text-amber-400/90 hover:text-amber-300"
                >
                    {t('emp_portal_go_profile')} →
                </Link>
            </header>

            {portalErr && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm">{portalErr}</div>
            )}

            <div className="grid lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                    <MyPayslips
                        companyId={ctx.companyId}
                        employeeId={ctx.employeeId}
                        instProfile={instSnap}
                        onError={bumpErr}
                    />

                    <div className="grid md:grid-cols-2 gap-6">
                        <MyLeaveRequests
                            companyId={ctx.companyId}
                            employeeId={ctx.employeeId}
                            employeeName={employeeName}
                            onError={bumpErr}
                        />
                        <div className="space-y-6">
                            <MyLoansStatus companyId={ctx.companyId} employeeId={ctx.employeeId} onError={bumpErr} />
                            <div className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50">
                                <h3 className="font-bold text-white text-sm mb-3">{t('emp_portal_advances')}</h3>
                                <ul className="space-y-2 text-xs text-gray-400">
                                    {advances.length === 0 && <li>{t('emp_portal_none')}</li>}
                                    {advances.map((a) => {
                                        const rem =
                                            a.status === 'disbursed' ? a.remainingBalance ?? a.amount : null;
                                        return (
                                            <li key={a.id} className="flex justify-between gap-2 border-b border-white/5 pb-2">
                                                <span>{a.status}</span>
                                                <span className="text-amber-200/80 tabular-nums">
                                                    {rem != null && rem > 0
                                                        ? `${t('emp_portal_remaining')}: ${rem.toFixed(2)}`
                                                        : a.status === 'disbursed'
                                                          ? t('emp_portal_settled')
                                                          : `${a.amount.toFixed(2)}`}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        </div>
                    </div>

                    <MyDocuments companyId={ctx.companyId} employeeId={ctx.employeeId} onError={bumpErr} />

                    <section className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-4">
                        <h2 className="font-bold text-white flex items-center gap-2">
                            <Send className="h-5 w-5 text-violet-400" />
                            {t('emp_portal_profile_title')}
                        </h2>
                        {pendingProf && (
                            <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
                                {t('emp_portal_profile_pending')}
                            </p>
                        )}
                        <form onSubmit={submitProf} className="grid sm:grid-cols-2 gap-3">
                            <label className="block text-xs text-gray-500">
                                {t('emp_portal_prop_phone')}
                                <input
                                    value={propPhone}
                                    onChange={(e) => setPropPhone(e.target.value)}
                                    className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                                />
                            </label>
                            <label className="block text-xs text-gray-500">
                                {t('emp_portal_prop_mm')}
                                <input
                                    value={propMm}
                                    onChange={(e) => setPropMm(e.target.value)}
                                    className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                                />
                            </label>
                            <label className="block text-xs text-gray-500 sm:col-span-2">
                                {t('emp_portal_prop_addr')}
                                <input
                                    value={propAddr}
                                    onChange={(e) => setPropAddr(e.target.value)}
                                    className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                                />
                            </label>
                            <label className="block text-xs text-gray-500 sm:col-span-2">
                                {t('emp_portal_prop_note')}
                                <textarea
                                    value={propNote}
                                    onChange={(e) => setPropNote(e.target.value)}
                                    rows={2}
                                    className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white"
                                />
                            </label>
                            <button
                                type="submit"
                                disabled={profSending || pendingProf}
                                className="sm:col-span-2 py-2.5 rounded-xl border border-violet-500/40 text-violet-200 font-bold text-xs uppercase disabled:opacity-40"
                            >
                                {profSending ? '…' : t('emp_portal_profile_submit')}
                            </button>
                        </form>
                    </section>
                </div>

                <div className="space-y-6">
                    <EmployeeLanguageSelector />
                    <EmployeeNotificationCenter onError={bumpErr} />
                    <CompanyAnnouncements companyId={ctx.companyId} onError={bumpErr} />
                </div>
            </div>
        </div>
    );
}
