'use client';

import { useMemo, useState } from 'react';
import { Calculator, RefreshCw, Landmark } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
    getMicrofinanceInstitutionId,
    isMicrofinancePlanUser,
    isMicrofinanceDashboardPathAllowed,
    mfNavKeysForRole,
    resolveEffectiveMfRole,
} from '@/lib/microfinance-rbac';
import { usePathname } from 'next/navigation';
import { LoanSimulator } from '@/components/dashboard/microfinance/LoanSimulator';
import {
    MF_REPAYMENT_FREQUENCIES,
    generateLoanSimulationSchedule,
    calcPeriodicInstallment,
    repaymentPeriodCount,
    computeFileFeeAmount,
    type MFRepaymentFrequency,
} from '@/lib/microfinance-loan-application';
import type { MFAmortizationEntry } from '@/lib/microfinance-types';
import {
    MF_DEFAULT_LOAN_RATE,
    MF_DEFAULT_INSURANCE_RATE,
    MF_DEFAULT_LOAN_FILE_FEE_PERCENT,
} from '@/lib/microfinance-types';

function fmtUsd(n: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

export default function MicrofinanceCreditSimulatorPage() {
    const pathname = usePathname();
    const { user, profile, loading: authLoading } = useAuth();
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const pathAllowed = isMicrofinanceDashboardPathAllowed(profile ?? undefined, pathname ?? '');
    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined) || '';
    const mfRole = resolveEffectiveMfRole(profile ?? undefined);
    const canUseLoanSimulator = mfRole ? mfNavKeysForRole(mfRole).has('credit_simulator') : false;

    const [principalStr, setPrincipalStr] = useState('5000');
    const [rateStr, setRateStr] = useState(String(MF_DEFAULT_LOAN_RATE));
    const [monthsStr, setMonthsStr] = useState('12');
    const [freq, setFreq] = useState<MFRepaymentFrequency>('monthly');
    const [insuranceStr, setInsuranceStr] = useState(String(MF_DEFAULT_INSURANCE_RATE));
    const [fileFeePctStr, setFileFeePctStr] = useState(String(MF_DEFAULT_LOAN_FILE_FEE_PERCENT));

    const principal = Math.max(0, parseFloat(principalStr) || 0);
    const annualRate = Math.max(0, parseFloat(rateStr) || 0);
    const durationMonths = Math.max(1, parseInt(monthsStr, 10) || 12);
    const insuranceAnnual = Math.max(0, parseFloat(insuranceStr) || 0);
    const fileFeePct = Math.max(0, parseFloat(fileFeePctStr) || 0);
    const fileFeeAmount = computeFileFeeAmount(principal, fileFeePct);

    const schedule: MFAmortizationEntry[] = useMemo(() => {
        if (principal <= 0 || durationMonths < 1) return [];
        return generateLoanSimulationSchedule(
            principal,
            annualRate,
            durationMonths,
            insuranceAnnual,
            new Date(),
            freq,
            fileFeeAmount,
        );
    }, [principal, annualRate, durationMonths, insuranceAnnual, freq, fileFeeAmount]);

    const nPeriods = repaymentPeriodCount(durationMonths, freq);
    const installment = principal > 0 && nPeriods > 0
        ? calcPeriodicInstallment(principal, annualRate, nPeriods, freq)
        : 0;
    const totalPayable = schedule.reduce((s, r) => s + r.totalPayment, 0);
    const totalInterest = schedule.reduce((s, r) => s + r.interest, 0);

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <RefreshCw className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk || !pathAllowed) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    return (
        <div className="space-y-8 p-6 max-w-6xl mx-auto">
            <div className="flex items-center gap-3">
                <Calculator className="h-6 w-6 text-violet-400" />
                <div>
                    <h1 className="text-xl font-bold text-white">Simulateur de crédit</h1>
                    <p className="text-xs text-gray-400">
                        Échéancier mensuel aligné sur le moteur des dossiers ; enregistrement des demandes dans{' '}
                        <code className="text-violet-300/90">loan_applications</code> (voir bloc ci-dessous).
                    </p>
                </div>
            </div>

            {canUseLoanSimulator && institutionId && user?.uid ? (
                <LoanSimulator
                    institutionId={institutionId}
                    createdByUid={user.uid}
                    createdByName={profile?.name ?? user.displayName ?? 'Agent'}
                />
            ) : null}

            <div className="rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3">
                <h2 className="text-sm font-semibold text-gray-200">Simulation avancée</h2>
                <p className="text-[11px] text-gray-500 mt-1">
                    Fréquence de remboursement, assurance et frais de dossier — prévisualisation uniquement (aucune
                    écriture Firestore depuis ce tableau).
                </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-1 space-y-4 rounded-xl border border-white/10 bg-white/[0.03] p-5">
                    <h2 className="text-sm font-semibold text-violet-300 flex items-center gap-2">
                        <Landmark className="h-4 w-4" />
                        Paramètres
                    </h2>
                    <label className="block text-xs text-gray-400">
                        Montant principal (USD)
                        <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={principalStr}
                            onChange={(e) => setPrincipalStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-400">
                        Taux d&apos;intérêt annuel (%)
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
                        Durée (mois)
                        <input
                            type="number"
                            min={1}
                            step={1}
                            value={monthsStr}
                            onChange={(e) => setMonthsStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-400">
                        Fréquence de remboursement
                        <select
                            value={freq}
                            onChange={(e) => setFreq(e.target.value as MFRepaymentFrequency)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            {MF_REPAYMENT_FREQUENCIES.map((f) => (
                                <option key={f.value} value={f.value} className="bg-slate-900">
                                    {f.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="block text-xs text-gray-400">
                        Assurance (% annuel du capital)
                        <input
                            type="number"
                            min={0}
                            step="0.1"
                            value={insuranceStr}
                            onChange={(e) => setInsuranceStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-400">
                        Frais de dossier (% du capital)
                        <input
                            type="number"
                            min={0}
                            step="0.1"
                            value={fileFeePctStr}
                            onChange={(e) => setFileFeePctStr(e.target.value)}
                            className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>

                    <div className="rounded-lg border border-violet-500/20 bg-violet-500/5 p-3 text-xs text-gray-300 space-y-1">
                        <p>
                            <span className="text-gray-500">Échéance de référence :</span>{' '}
                            <span className="text-white font-semibold">{fmtUsd(installment)}</span>
                        </p>
                        <p>
                            <span className="text-gray-500">Nombre d&apos;échéances :</span>{' '}
                            <span className="text-white font-semibold">{nPeriods}</span>
                        </p>
                        <p>
                            <span className="text-gray-500">Coût total estimé :</span>{' '}
                            <span className="text-emerald-400 font-semibold">{fmtUsd(totalPayable)}</span>
                        </p>
                        <p>
                            <span className="text-gray-500">Intérêts cumulés :</span>{' '}
                            <span className="text-amber-300">{fmtUsd(totalInterest)}</span>
                        </p>
                    </div>
                </div>

                <div className="lg:col-span-2 rounded-xl border border-white/10 overflow-hidden">
                    <div className="px-4 py-3 border-b border-white/10 bg-white/[0.04]">
                        <h2 className="text-sm font-semibold text-white">Tableau d&apos;amortissement</h2>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                            Capital, intérêts, assurance et frais de dossier (1<sup>ère</sup> ligne si applicable).
                        </p>
                    </div>
                    <div className="overflow-x-auto max-h-[min(70vh,560px)] overflow-y-auto">
                        <table className="w-full text-left text-xs text-gray-300">
                            <thead className="sticky top-0 bg-[#0f172a] z-10 text-[10px] uppercase tracking-wider text-gray-500 border-b border-white/10">
                                <tr>
                                    <th className="p-2 pl-4">#</th>
                                    <th className="p-2">Date</th>
                                    <th className="p-2 text-right">Capital</th>
                                    <th className="p-2 text-right">Intérêts</th>
                                    <th className="p-2 text-right">Assurance</th>
                                    <th className="p-2 text-right">Frais</th>
                                    <th className="p-2 text-right">Total</th>
                                    <th className="p-2 pr-4 text-right">Reste dû</th>
                                </tr>
                            </thead>
                            <tbody>
                                {schedule.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-10 text-center text-gray-500">
                                            Saisissez un montant &gt; 0 pour générer l&apos;échéancier.
                                        </td>
                                    </tr>
                                ) : (
                                    schedule.map((row) => (
                                        <tr key={row.period} className="border-t border-white/5 hover:bg-white/[0.02]">
                                            <td className="p-2 pl-4 font-mono text-violet-300">{row.period}</td>
                                            <td className="p-2 whitespace-nowrap">{row.paymentDate}</td>
                                            <td className="p-2 text-right">{fmtUsd(row.principal)}</td>
                                            <td className="p-2 text-right">{fmtUsd(row.interest)}</td>
                                            <td className="p-2 text-right">{fmtUsd(row.insurance)}</td>
                                            <td className="p-2 text-right">
                                                {row.dossierFee != null ? fmtUsd(row.dossierFee) : '—'}
                                            </td>
                                            <td className="p-2 text-right font-medium text-white">
                                                {fmtUsd(row.totalPayment)}
                                            </td>
                                            <td className="p-2 pr-4 text-right text-gray-400">
                                                {fmtUsd(row.remainingBalance)}
                                            </td>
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
