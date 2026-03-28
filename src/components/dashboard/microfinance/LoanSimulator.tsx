'use client';

import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { Calculator, FileDown, Loader2, Send } from 'lucide-react';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { generateLoanSimulationSchedule } from '@/lib/microfinance-loan-application';
import { useTranslation } from '@/lib/i18n-context';
import type { MFAmortizationEntry, MFLoanApplicationScheduleRow } from '@/lib/microfinance-types';
import {
    buildMfInstitutionBranding,
    brandingProfileForMicrofinanceStaff,
    downloadSimulationAmortizationPDF,
} from '@/lib/microfinance-print';

export interface LoanSimulatorProps {
    institutionId: string;
    createdByUid: string;
    createdByName: string;
    className?: string;
}

function fmtUsd(n: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

export function LoanSimulator({ institutionId, createdByUid, createdByName, className = '' }: LoanSimulatorProps) {
    const { t } = useTranslation();
    const { user, profile } = useAuth();
    const [amountStr, setAmountStr] = useState('5000');
    const [rateStr, setRateStr] = useState('12');
    const [monthsStr, setMonthsStr] = useState('12');
    const [submitting, setSubmitting] = useState(false);
    const [pdfBusy, setPdfBusy] = useState(false);
    const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [institutionMerchant, setInstitutionMerchant] = useState<Record<string, unknown> | null>(null);

    useEffect(() => {
        if (!institutionId) return;
        return onSnapshot(doc(db, 'users', institutionId), (snap) => {
            setInstitutionMerchant(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
        });
    }, [institutionId]);

    const principal = Math.max(0, parseFloat(amountStr) || 0);
    const annualRate = Math.max(0, parseFloat(rateStr) || 0);
    const durationMonths = Math.max(1, Math.min(360, parseInt(monthsStr, 10) || 1));

    const scheduleRows: MFLoanApplicationScheduleRow[] = useMemo(() => {
        if (principal <= 0 || durationMonths < 1) return [];
        const raw = generateLoanSimulationSchedule(
            principal,
            annualRate,
            durationMonths,
            0,
            new Date(),
            'monthly',
            0,
        );
        return raw.map((row) => ({
            month: row.period,
            principalPaid: row.principal,
            interest: row.interest,
            remainingBalance: row.remainingBalance,
        }));
    }, [principal, annualRate, durationMonths]);

    const fullSchedulePdf: MFAmortizationEntry[] = useMemo(() => {
        if (principal <= 0 || durationMonths < 1) return [];
        return generateLoanSimulationSchedule(
            principal,
            annualRate,
            durationMonths,
            0,
            new Date(),
            'monthly',
            0,
        );
    }, [principal, annualRate, durationMonths]);

    const loanLabel = t('banking_glossary_loan');

    const handlePdf = async () => {
        if (fullSchedulePdf.length === 0) return;
        setPdfBusy(true);
        try {
            const brandSource =
                brandingProfileForMicrofinanceStaff(
                    profile ?? undefined,
                    institutionMerchant as Parameters<typeof brandingProfileForMicrofinanceStaff>[1],
                ) ?? profile;
            const branding = buildMfInstitutionBranding(brandSource ?? undefined, user, '');
            await downloadSimulationAmortizationPDF({
                branding,
                principal,
                annualRatePercent: annualRate,
                durationMonths,
                schedule: fullSchedulePdf,
            });
        } finally {
            setPdfBusy(false);
        }
    };

    const handleSubmit = async () => {
        setMessage(null);
        if (!institutionId || !createdByUid) {
            setMessage({ type: 'err', text: t('mf_loan_sim_error') });
            return;
        }
        if (principal <= 0 || scheduleRows.length === 0) {
            setMessage({ type: 'err', text: t('mf_loan_sim_need_positive') });
            return;
        }
        setSubmitting(true);
        try {
            await addDoc(collection(db, 'loan_applications'), {
                institutionId,
                status: 'PENDING',
                principalAmount: principal,
                annualInterestRatePercent: annualRate,
                durationMonths,
                schedule: scheduleRows,
                createdByUid,
                createdByName,
                source: 'loan_simulator',
                createdAt: serverTimestamp(),
            });
            setMessage({ type: 'ok', text: t('mf_loan_sim_success') });
        } catch {
            setMessage({ type: 'err', text: t('mf_loan_sim_error') });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div
            className={`rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden ${className}`}
        >
            <div className="px-4 py-3 border-b border-white/10 bg-violet-500/10 flex items-center gap-2">
                <Calculator className="h-5 w-5 text-violet-400 shrink-0" />
                <div>
                    <h2 className="text-sm font-semibold text-white">{t('mf_loan_sim_title', { loan: loanLabel })}</h2>
                    <p className="text-[11px] text-gray-400">{t('mf_loan_sim_subtitle', { loan: loanLabel })}</p>
                </div>
            </div>

            <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-3">
                    <label className="block text-xs text-gray-400">
                        {t('mf_loan_sim_amount_label')} ({loanLabel})
                        <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={amountStr}
                            onChange={(e) => setAmountStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-400">
                        {t('mf_loan_sim_rate_label')}
                        <input
                            type="number"
                            min={0}
                            step="0.1"
                            value={rateStr}
                            onChange={(e) => setRateStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-400">
                        {t('mf_loan_sim_duration_label')}
                        <input
                            type="number"
                            min={1}
                            max={360}
                            step={1}
                            value={monthsStr}
                            onChange={(e) => setMonthsStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>

                    <div className="flex flex-col gap-2">
                        <button
                            type="button"
                            onClick={handlePdf}
                            disabled={pdfBusy || fullSchedulePdf.length === 0}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white text-sm font-medium"
                        >
                            {pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                            PDF échéancier
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={submitting || principal <= 0}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 disabled:pointer-events-none text-white text-sm font-medium"
                        >
                            {submitting ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <Send className="h-4 w-4" />
                            )}
                            {submitting ? t('mf_loan_sim_submitting') : t('mf_loan_sim_submit')}
                        </button>
                    </div>

                    {message && (
                        <p
                            className={`text-xs rounded-lg px-3 py-2 ${
                                message.type === 'ok' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                            }`}
                        >
                            {message.text}
                        </p>
                    )}
                </div>

                <div className="lg:col-span-8 rounded-lg border border-white/10 overflow-hidden">
                    <div className="px-3 py-2 bg-white/[0.04] border-b border-white/10">
                        <h3 className="text-xs font-semibold text-gray-300">
                            {t('banking_glossary_amortization_schedule')} — {t('mf_loan_sim_monthly')}
                        </h3>
                    </div>
                    <div className="overflow-x-auto max-h-[min(55vh,420px)] overflow-y-auto">
                        <table className="w-full text-left text-xs text-gray-300">
                            <thead className="sticky top-0 bg-[#0f172a] z-[1] text-[10px] uppercase tracking-wider text-gray-500 border-b border-white/10">
                                <tr>
                                    <th className="p-2 pl-3">{t('mf_loan_sim_month_col')}</th>
                                    <th className="p-2 text-right">{t('banking_glossary_principal_repaid')}</th>
                                    <th className="p-2 text-right">{t('banking_glossary_interest')}</th>
                                    <th className="p-2 pr-3 text-right">{t('banking_glossary_remaining_balance')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {scheduleRows.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="p-8 text-center text-gray-500">
                                            {t('mf_loan_sim_need_positive')}
                                        </td>
                                    </tr>
                                ) : (
                                    scheduleRows.map((row) => (
                                        <tr key={row.month} className="border-t border-white/5 hover:bg-white/[0.02]">
                                            <td className="p-2 pl-3 font-mono text-violet-300">{row.month}</td>
                                            <td className="p-2 text-right">{fmtUsd(row.principalPaid)}</td>
                                            <td className="p-2 text-right text-amber-300/90">{fmtUsd(row.interest)}</td>
                                            <td className="p-2 pr-3 text-right text-gray-400">{fmtUsd(row.remainingBalance)}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
