'use client';

/**
 * BIZAFLOW — Microfinance Admin Dashboard (Niveau Admin / CEO)
 * KPIs bancaires, graphiques Recharts, alertes AML, clôture EOD.
 */

import { useState, useEffect, useCallback } from 'react';
import {
    ResponsiveContainer,
    AreaChart, Area,
    PieChart, Pie, Cell, Tooltip as ReTooltip,
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend,
} from 'recharts';
import {
    Landmark, TrendingUp, TrendingDown, Shield, Banknote,
    Users, FileText, AlertTriangle, Phone, Mail,
    RefreshCw, Clock, CheckCircle2, XCircle,
    Download, Printer, ChevronRight, Eye, BarChart3, CreditCard, ImageIcon,
} from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';

import { doc, getDoc, updateDoc, serverTimestamp, deleteField } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { getMicrofinanceInstitutionId, isMicrofinancePlanUser, isMerchantInstitutionOwnerRole } from '@/lib/microfinance-rbac';
import {
    MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER,
    MF_DEFAULT_LOAN_FILE_FEE_PERCENT,
    type MFLoan,
} from '@/lib/microfinance-types';
import {
    MF_INSTITUTION_SECTOR_LABELS,
    type MFInstitutionSector,
} from '@/lib/microfinance-sector';
import { DualApprovalCodeIssuer } from '@/components/dashboard/microfinance/DualApprovalCodeIssuer';
import { subscribeLoans } from '@/lib/microfinance-logic';
import { secureLoanApproveAndDisburse, secureLoanReject, formatMfApiUserMessage } from '@/lib/microfinance-server';
import { useTranslation } from '@/lib/i18n-context';
import { useExchangeRate } from '@/lib/exchange-rate-context';
import {
    subscribeAdminKPIs, subscribeSuspiciousTxns,
    fetchMonthlyFlows, fetchPortfolioSectors, fetchMemberGrowth,
    fetchTopDelinquents, generateEODReport,
    type MFAdminKPIs, type MFMonthlyFlow, type MFPortfolioSector,
    type MFMemberGrowth, type MFDelinquent, type MFSuspiciousTxn,
} from '@/lib/microfinance-admin-logic';

// ─── Colour Palette ────────────────────────────────────────────────────────
const NAVY    = '#0f172a';
const EMERALD = '#059669';
const AMBER   = '#d97706';
const ROSE    = '#e11d48';
const SLATE   = '#475569';
const CHART_COLORS = ['#0284c7', '#059669', '#d97706', '#7c3aed', '#db2777', '#0f766e'];

// ─── Utility ───────────────────────────────────────────────────────────────
function fmt(n: number, currency: 'USD' | 'CDF', rate: number, fractions = 0): string {
    if (currency === 'CDF') {
        const v = n * rate;
        return new Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'CDF', maximumFractionDigits: 0 }).format(v);
    }
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: fractions }).format(n);
}

// ─── KPI Card ──────────────────────────────────────────────────────────────
interface KPICardProps {
    label: string;
    value: string;
    sub?: string;
    icon: React.ReactNode;
    color: 'emerald' | 'sky' | 'amber' | 'rose' | 'slate';
    trend?: 'up' | 'down' | 'neutral';
}

function KPICard({ label, value, sub, icon, color, trend }: KPICardProps) {
    const bgMap = {
        emerald: 'bg-emerald-900/30 border-emerald-700/40',
        sky:     'bg-sky-900/30 border-sky-700/40',
        amber:   'bg-amber-900/30 border-amber-700/40',
        rose:    'bg-rose-900/30 border-rose-700/40',
        slate:   'bg-slate-800/60 border-slate-600/40',
    };
    const iconBg = {
        emerald: 'bg-emerald-800/60 text-emerald-400',
        sky:     'bg-sky-800/60 text-sky-400',
        amber:   'bg-amber-800/60 text-amber-400',
        rose:    'bg-rose-800/60 text-rose-400',
        slate:   'bg-slate-700/60 text-slate-300',
    };
    const TrendIcon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : null;
    const trendColor = trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-rose-400' : '';

    return (
        <div className={`rounded-xl border p-5 ${bgMap[color]} flex flex-col gap-3`}>
            <div className="flex items-start justify-between">
                <span className="text-slate-400 text-sm font-medium">{label}</span>
                <span className={`p-2 rounded-lg ${iconBg[color]}`}>{icon}</span>
            </div>
            <div>
                <p className="text-2xl font-bold text-white tracking-tight">{value}</p>
                {sub && (
                    <p className={`text-xs mt-1 flex items-center gap-1 ${trendColor || 'text-slate-400'}`}>
                        {TrendIcon && <TrendIcon size={12} />}
                        {sub}
                    </p>
                )}
            </div>
        </div>
    );
}

// ─── Section header ────────────────────────────────────────────────────────
function SectionHeader({ title, children }: { title: string; children?: React.ReactNode }) {
    return (
        <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-200">{title}</h2>
            {children}
        </div>
    );
}

// ─── Custom Pie label ──────────────────────────────────────────────────────
const RADIAN = Math.PI / 180;
interface PieLabelProps {
    cx: number; cy: number; midAngle: number; innerRadius: number;
    outerRadius: number; percent: number; name: string;
}
function renderPieLabel({ cx, cy, midAngle, innerRadius, outerRadius, percent, name }: PieLabelProps) {
    if (percent < 0.05) return null;
    const r = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + r * Math.cos(-midAngle * RADIAN);
    const y = cy + r * Math.sin(-midAngle * RADIAN);
    return (
        <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={600}>
            {`${(percent * 100).toFixed(0)}%`}
        </text>
    );
}

// ─── Main Page ─────────────────────────────────────────────────────────────
export default function MFAdminDashboard() {
    const { t } = useTranslation();
    const { user, profile, loading: authLoading } = useAuth();
    const { localUnitsPerUsd, localCurrencyCode } = useExchangeRate();

    const [currency, setCurrency] = useState<'USD' | 'CDF'>('USD');
    const [kpis, setKpis] = useState<MFAdminKPIs | null>(null);
    const [flows, setFlows] = useState<MFMonthlyFlow[]>([]);
    const [sectors, setSectors] = useState<MFPortfolioSector[]>([]);
    const [growth, setGrowth] = useState<MFMemberGrowth[]>([]);
    const [delinquents, setDelinquents] = useState<MFDelinquent[]>([]);
    const [suspicious, setSuspicious] = useState<MFSuspiciousTxn[]>([]);
    const [loadingCharts, setLoadingCharts] = useState(true);
    const [closingEOD, setClosingEOD] = useState(false);
    const [eodDone, setEodDone] = useState(false);
    const [threshold, setThreshold] = useState(5000);
    const [showSuspicious, setShowSuspicious] = useState(false);
    const [reminderNote, setReminderNote] = useState<string | null>(null);
    const [loanSavingsMult, setLoanSavingsMult] = useState(MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER);
    const [loanFileFeePct, setLoanFileFeePct] = useState(MF_DEFAULT_LOAN_FILE_FEE_PERCENT);
    const [savingLoanPolicy, setSavingLoanPolicy] = useState(false);
    const [mfLogoUrl, setMfLogoUrl] = useState('');
    const [mfSector, setMfSector] = useState<MFInstitutionSector>('market_mfi');
    const [savingMfBranding, setSavingMfBranding] = useState(false);
    const [portfolioLoans, setPortfolioLoans] = useState<MFLoan[]>([]);
    const [rejectTarget, setRejectTarget] = useState<MFLoan | null>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [loanRowBusy, setLoanRowBusy] = useState<string | null>(null);
    const [loanActionErr, setLoanActionErr] = useState<string | null>(null);

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const institutionName = profile?.businessName ?? user?.displayName ?? 'Institution';
    const agencyAddress  = (profile as unknown as Record<string, string>)?.businessAddress ?? '';
    const rate = localUnitsPerUsd > 0 ? localUnitsPerUsd : 2800;
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const isMerchantOwner =
        isMerchantInstitutionOwnerRole(profile?.role) && !!institutionId && profile?.uid === institutionId;

    useEffect(() => {
        if (!isMerchantOwner || !institutionId) return;
        void getDoc(doc(db, 'users', institutionId)).then((s) => {
            const d = s.data();
            if (typeof d?.mfMaxLoanVsSavingsMultiplier === 'number' && d.mfMaxLoanVsSavingsMultiplier > 0) {
                setLoanSavingsMult(d.mfMaxLoanVsSavingsMultiplier);
            }
            if (typeof d?.mfLoanFileFeePercent === 'number' && d.mfLoanFileFeePercent >= 0) {
                setLoanFileFeePct(d.mfLoanFileFeePercent);
            }
            if (typeof d?.mfInstitutionLogoUrl === 'string') {
                setMfLogoUrl(d.mfInstitutionLogoUrl);
            } else {
                setMfLogoUrl('');
            }
            const sec = d?.mfInstitutionSector;
            if (sec === 'agricultural_coop' || sec === 'school_bank' || sec === 'market_mfi') {
                setMfSector(sec);
            }
        });
    }, [isMerchantOwner, institutionId]);

    useEffect(() => {
        if (!institutionId || !planOk || !isMerchantOwner) return;
        return subscribeLoans(institutionId, setPortfolioLoans);
    }, [institutionId, planOk, isMerchantOwner]);

    const pendingCreditStatuses = ['pending_approval', 'pending', 'under_review'] as const;
    const pendingCredits = portfolioLoans.filter((l) =>
        pendingCreditStatuses.includes(l.status as (typeof pendingCreditStatuses)[number]),
    );

    const handleAdminApproveLoan = async (loanId: string) => {
        setLoanActionErr(null);
        setLoanRowBusy(loanId);
        try {
            await secureLoanApproveAndDisburse(loanId);
        } catch (e: unknown) {
            setLoanActionErr(formatMfApiUserMessage(e, t));
        } finally {
            setLoanRowBusy(null);
        }
    };

    const handleAdminRejectSubmit = async () => {
        if (!rejectTarget?.id || !rejectReason.trim()) return;
        setLoanActionErr(null);
        setLoanRowBusy(rejectTarget.id);
        try {
            await secureLoanReject(rejectTarget.id, rejectReason.trim());
            setRejectTarget(null);
            setRejectReason('');
        } catch (e: unknown) {
            setLoanActionErr(formatMfApiUserMessage(e, t));
        } finally {
            setLoanRowBusy(null);
        }
    };

    const saveLoanPolicy = async () => {
        if (!isMerchantOwner || !institutionId) return;
        setSavingLoanPolicy(true);
        try {
            await updateDoc(doc(db, 'users', institutionId), {
                mfMaxLoanVsSavingsMultiplier: Math.max(0.5, Number(loanSavingsMult) || MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER),
                mfLoanFileFeePercent: Math.max(0, Number(loanFileFeePct) || 0),
                mfInstitutionSector: mfSector,
                updatedAt: serverTimestamp(),
            });
        } finally {
            setSavingLoanPolicy(false);
        }
    };

    const saveMfBranding = async () => {
        if (!isMerchantOwner || !institutionId) return;
        setSavingMfBranding(true);
        try {
            const trimmed = mfLogoUrl.trim();
            await updateDoc(doc(db, 'users', institutionId), {
                ...(trimmed ? { mfInstitutionLogoUrl: trimmed } : { mfInstitutionLogoUrl: deleteField() }),
                updatedAt: serverTimestamp(),
            });
        } finally {
            setSavingMfBranding(false);
        }
    };

    // ── Real-time KPIs
    useEffect(() => {
        if (!institutionId || authLoading || !planOk) return;
        return subscribeAdminKPIs(institutionId, (k) => setKpis(k));
    }, [institutionId, authLoading, planOk]);

    // ── Real-time suspicious txns
    useEffect(() => {
        if (!institutionId || authLoading || !planOk) return;
        return subscribeSuspiciousTxns(institutionId, setSuspicious, threshold);
    }, [institutionId, threshold, authLoading, planOk]);

    // ── One-time chart data
    const loadCharts = useCallback(async () => {
        if (!institutionId || authLoading || !planOk) return;
        setLoadingCharts(true);
        const [f, s, g, d] = await Promise.all([
            fetchMonthlyFlows(institutionId),
            fetchPortfolioSectors(institutionId),
            fetchMemberGrowth(institutionId),
            fetchTopDelinquents(institutionId, 10),
        ]);
        setFlows(f);
        setSectors(s);
        setGrowth(g);
        setDelinquents(d);
        setLoadingCharts(false);
    }, [institutionId, authLoading, planOk]);

    useEffect(() => { loadCharts(); }, [loadCharts]);

    // ── EOD
    const handleEOD = async () => {
        if (!kpis) return;
        setClosingEOD(true);
        await generateEODReport(institutionId, institutionName, agencyAddress, kpis, user?.displayName ?? (profile as unknown as Record<string, string>)?.displayName ?? 'Admin');
        setEodDone(true);
        setClosingEOD(false);
    };

    // ── Currency toggle
    const displayCurrency = currency === 'CDF' && localCurrencyCode !== 'USD' ? 'CDF' : 'USD';

    const f = (n: number, fracs = 0) => fmt(n, displayCurrency, rate, fracs);

    // ── Chart y-axis conversion
    const flowData = flows.map(m => ({
        ...m,
        dépôts:        displayCurrency === 'CDF' ? m.deposits      * rate : m.deposits,
        retraits:      displayCurrency === 'CDF' ? m.withdrawals   * rate : m.withdrawals,
        remboursements:displayCurrency === 'CDF' ? m.repayments    * rate : m.repayments,
        décaissements: displayCurrency === 'CDF' ? m.disbursements * rate : m.disbursements,
    }));

    const classColor: Record<string, string> = {
        performing: 'text-emerald-400',
        watch:      'text-amber-400',
        substandard:'text-orange-400',
        doubtful:   'text-rose-400',
        loss:       'text-red-600',
    };

    const par30Color = (kpis?.par30 ?? 0) <= 3 ? 'emerald' : (kpis?.par30 ?? 0) <= 8 ? 'amber' : 'rose';

    if (authLoading) {
        return (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-slate-400">
                <RefreshCw size={32} className="animate-spin opacity-50" />
                <p className="text-sm">Chargement du profil…</p>
            </div>
        );
    }

    if (!planOk) {
        return (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-slate-400">
                <Landmark size={48} className="opacity-30" />
                <p className="text-lg font-semibold">Accès réservé au plan Microfinance.</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#0b1120] text-white px-4 py-6 md:px-8 space-y-10">

            {/* ── TOP HEADER ── */}
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                            <Landmark size={24} className="text-sky-400" />
                            Dashboard Analytique — Microfinance
                        </h1>
                        <p className="text-slate-400 text-sm mt-1">{institutionName} · Accès Admin</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                    {/* Currency selector */}
                    <div className="flex items-center gap-1 bg-slate-800/70 border border-slate-700 rounded-lg p-1">
                        {(['USD', 'CDF'] as const).map(c => (
                            <button
                                key={c}
                                onClick={() => setCurrency(c)}
                                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                                    currency === c
                                        ? 'bg-sky-700 text-white shadow'
                                        : 'text-slate-400 hover:text-white'
                                }`}
                            >
                                {c}
                            </button>
                        ))}
                    </div>

                    <button
                        onClick={loadCharts}
                        className="flex items-center gap-2 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-sm text-slate-300 hover:border-sky-600 transition-colors"
                    >
                        <RefreshCw size={14} className={loadingCharts ? 'animate-spin' : ''} />
                        Actualiser
                    </button>

                    {/* EOD Button */}
                    <button
                        onClick={handleEOD}
                        disabled={closingEOD || eodDone}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                            eodDone
                                ? 'bg-emerald-800/60 text-emerald-300 border border-emerald-700'
                                : 'bg-sky-700 hover:bg-sky-600 text-white shadow-lg shadow-sky-900/40'
                        }`}
                    >
                        {closingEOD ? (
                            <><RefreshCw size={14} className="animate-spin" /> Génération…</>
                        ) : eodDone ? (
                            <><CheckCircle2 size={14} /> EOD téléchargé</>
                        ) : (
                            <><Clock size={14} /> Clôture de Journée (EOD)</>
                        )}
                    </button>
                    </div>
                </div>

                {reminderNote && (
                    <div className="rounded-lg border border-amber-600/40 bg-amber-950/40 px-4 py-2 text-amber-200 text-sm flex items-center justify-between gap-3">
                        <span>{reminderNote}</span>
                        <button type="button" onClick={() => setReminderNote(null)} className="text-amber-400/80 hover:text-amber-300 shrink-0">
                            Fermer
                        </button>
                    </div>
                )}
            </div>

            {/* ── Vue consolidée MF (épargne / crédit / remboursement) ── */}
            {kpis && (
                <div className="rounded-xl border border-violet-500/25 bg-gradient-to-r from-violet-950/35 via-slate-900/50 to-slate-900/40 p-5 md:p-6">
                    <div className="flex items-center gap-2 mb-4">
                        <BarChart3 className="h-5 w-5 text-violet-400 shrink-0" />
                        <h2 className="text-sm font-semibold text-slate-200 tracking-tight">
                            Vue consolidée Microfinance
                        </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                        <div>
                            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1">
                                Total épargne
                            </p>
                            <p className="text-2xl font-bold text-emerald-400 tabular-nums">{f(kpis.totalSavings)}</p>
                            <p className="text-xs text-slate-500 mt-1">Encours collecté (tous comptes épargne)</p>
                        </div>
                        <div>
                            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1">
                                Total crédit en cours
                            </p>
                            <p className="text-2xl font-bold text-sky-400 tabular-nums">{f(kpis.totalCreditPortfolio)}</p>
                            <p className="text-xs text-slate-500 mt-1">
                                {kpis.activeLoans} prêt{kpis.activeLoans !== 1 ? 's' : ''} actif
                                {kpis.activeLoans !== 1 ? 's' : ''}
                            </p>
                        </div>
                        <div>
                            <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium mb-1">
                                Taux de remboursement (portfolio)
                            </p>
                            <p className="text-2xl font-bold text-amber-300 tabular-nums">
                                {kpis.portfolioRepaymentRatePercent.toFixed(1)}%
                            </p>
                            <p className="text-xs text-slate-500 mt-1">
                                Principal remboursé / principal décaissé (prêts suivis)
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* ── KPI CARDS ── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <KPICard
                    label="Encours d'Épargne"
                    value={kpis ? f(kpis.totalSavings) : '—'}
                    sub={kpis ? `${kpis.totalMembers} membres actifs` : undefined}
                    icon={<Banknote size={20} />}
                    color="emerald"
                    trend="up"
                />
                <KPICard
                    label="Portefeuille de Crédit"
                    value={kpis ? f(kpis.totalCreditPortfolio) : '—'}
                    sub={kpis ? `${kpis.activeLoans} crédits actifs` : undefined}
                    icon={<TrendingUp size={20} />}
                    color="sky"
                    trend="neutral"
                />
                <KPICard
                    label={`PAR > 30 jours`}
                    value={kpis ? `${kpis.par30.toFixed(2)}%` : '—'}
                    sub={kpis ? `${f(kpis.par30Amount)} à risque` : undefined}
                    icon={<AlertTriangle size={20} />}
                    color={par30Color}
                    trend={par30Color === 'emerald' ? 'up' : 'down'}
                />
                <KPICard
                    label="Liquidité Disponible"
                    value={kpis ? f(kpis.liquidityCash) : '—'}
                    sub={kpis ? `Ratio ${kpis.liquidityRatio}%` : undefined}
                    icon={<Shield size={20} />}
                    color={kpis && kpis.liquidityRatio >= 100 ? 'emerald' : 'amber'}
                    trend="neutral"
                />
            </div>

            {/* ── ROW 2 : small KPI ── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: 'Membres actifs', value: kpis ? String(kpis.totalMembers) : '—', icon: <Users size={18} />, color: 'slate' as const },
                    { label: 'Dossiers en attente', value: kpis ? String(kpis.pendingApplications) : '—', icon: <FileText size={18} />, color: 'amber' as const },
                    { label: 'Crédits actifs', value: kpis ? String(kpis.activeLoans) : '—', icon: <TrendingUp size={18} />, color: 'sky' as const },
                    { label: 'Retards PAR', value: kpis ? f(kpis.par30Amount) : '—', icon: <AlertTriangle size={18} />, color: 'rose' as const },
                ].map(c => (
                    <KPICard key={c.label} label={c.label} value={c.value} icon={c.icon} color={c.color} />
                ))}
            </div>

            {isMerchantOwner && (
                <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 p-5 space-y-4">
                    <SectionHeader title="Crédits en attente">
                        <span className="text-xs text-slate-500 flex items-center gap-1">
                            <CreditCard size={14} />
                            {pendingCredits.length} dossier{pendingCredits.length !== 1 ? 's' : ''}
                        </span>
                    </SectionHeader>
                    {loanActionErr && (
                        <div className="rounded-lg border border-rose-600/40 bg-rose-950/40 px-3 py-2 text-rose-200 text-sm whitespace-pre-line break-words">
                            {loanActionErr}
                        </div>
                    )}
                    {pendingCredits.length === 0 ? (
                        <p className="text-slate-500 text-sm py-4 text-center">Aucun crédit en attente de validation.</p>
                    ) : (
                        <div className="overflow-x-auto rounded-lg border border-slate-700/50">
                            <table className="w-full text-sm text-left">
                                <thead className="bg-slate-900/60 text-slate-400 text-xs uppercase tracking-wide">
                                    <tr>
                                        <th className="px-3 py-2 font-medium">N° prêt</th>
                                        <th className="px-3 py-2 font-medium">Membre</th>
                                        <th className="px-3 py-2 font-medium">Statut</th>
                                        <th className="px-3 py-2 font-medium text-right">Montant</th>
                                        <th className="px-3 py-2 font-medium text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-700/50">
                                    {pendingCredits.map((loan) => {
                                        const lid = loan.id ?? '';
                                        const busy = loanRowBusy === lid;
                                        return (
                                            <tr key={lid} className="hover:bg-slate-800/40">
                                                <td className="px-3 py-2.5 font-mono text-slate-200">{loan.loanNumber}</td>
                                                <td className="px-3 py-2.5 text-slate-300">{loan.memberName}</td>
                                                <td className="px-3 py-2.5 text-slate-400 capitalize">{loan.status.replace(/_/g, ' ')}</td>
                                                <td className="px-3 py-2.5 text-right text-white font-medium">{f(loan.amount)}</td>
                                                <td className="px-3 py-2.5 text-right">
                                                    <div className="flex flex-wrap justify-end gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={busy || !lid}
                                                            onClick={() => void handleAdminApproveLoan(lid)}
                                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700/80 hover:bg-emerald-600 text-white disabled:opacity-40"
                                                        >
                                                            <CheckCircle2 size={14} />
                                                            APPROUVER
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={busy || !lid}
                                                            onClick={() => { setRejectTarget(loan); setRejectReason(''); setLoanActionErr(null); }}
                                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-700/80 hover:bg-rose-600 text-white disabled:opacity-40"
                                                        >
                                                            <XCircle size={14} />
                                                            REJETER
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {isMerchantOwner && rejectTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
                    <div className="w-full max-w-md rounded-xl border border-slate-600 bg-slate-900 p-5 shadow-xl space-y-4">
                        <h3 className="text-lg font-semibold text-white">Rejeter le crédit</h3>
                        <p className="text-sm text-slate-400">
                            {rejectTarget.loanNumber} — {rejectTarget.memberName} ({f(rejectTarget.amount)})
                        </p>
                        <label className="block text-xs text-slate-500 uppercase tracking-wide">Motif de refus</label>
                        <textarea
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            rows={4}
                            className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-600"
                            placeholder="Indiquez la raison du refus…"
                        />
                        <div className="flex gap-2 justify-end">
                            <button
                                type="button"
                                onClick={() => { setRejectTarget(null); setRejectReason(''); }}
                                className="px-4 py-2 rounded-lg border border-slate-600 text-slate-300 text-sm hover:bg-slate-800"
                            >
                                Annuler
                            </button>
                            <button
                                type="button"
                                disabled={!rejectReason.trim() || loanRowBusy === rejectTarget.id}
                                onClick={() => void handleAdminRejectSubmit()}
                                className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-500 disabled:opacity-40"
                            >
                                {loanRowBusy === rejectTarget.id ? 'Envoi…' : 'Confirmer le rejet'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── CHARTS ROW ── */}
            <CollapsibleSection
                title="Graphiques de Performance"
                icon={<BarChart3 size={16} />}
                defaultOpen={true}
                className="bg-transparent border-slate-700/60"
            >
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* Flux mensuel (2 cols) */}
                <div className="lg:col-span-2 bg-slate-800/50 border border-slate-700/60 rounded-xl p-5">
                    <SectionHeader title="Flux de Trésorerie — 12 Derniers Mois">
                        <span className="text-xs text-slate-500">{displayCurrency}</span>
                    </SectionHeader>
                    {loadingCharts ? (
                        <div className="h-64 flex items-center justify-center text-slate-500 text-sm">Chargement…</div>
                    ) : (
                        <ResponsiveContainer width="100%" height={260}>
                            <AreaChart data={flowData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                                <defs>
                                    <linearGradient id="gDep" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor={EMERALD} stopOpacity={0.4} />
                                        <stop offset="95%" stopColor={EMERALD} stopOpacity={0} />
                                    </linearGradient>
                                    <linearGradient id="gWit" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#e11d48" stopOpacity={0.3} />
                                        <stop offset="95%" stopColor="#e11d48" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                                <ReTooltip
                                    contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
                                    labelStyle={{ color: '#e2e8f0' }}
                                />
                                <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
                                <Area type="monotone" dataKey="dépôts"        stroke={EMERALD}  fill="url(#gDep)" strokeWidth={2} />
                                <Area type="monotone" dataKey="retraits"       stroke="#e11d48" fill="url(#gWit)" strokeWidth={2} />
                                <Area type="monotone" dataKey="remboursements" stroke="#0284c7" fill="none"       strokeWidth={1.5} strokeDasharray="4 2" />
                            </AreaChart>
                        </ResponsiveContainer>
                    )}
                </div>

                {/* Répartition secteurs */}
                <div className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-5">
                    <SectionHeader title="Portefeuille par Secteur" />
                    {loadingCharts || sectors.length === 0 ? (
                        <div className="h-64 flex items-center justify-center text-slate-500 text-sm">
                            {loadingCharts ? 'Chargement…' : 'Aucun crédit actif'}
                        </div>
                    ) : (
                        <>
                            <ResponsiveContainer width="100%" height={200}>
                                <PieChart>
                                    <Pie
                                        data={sectors}
                                        dataKey="amount"
                                        nameKey="sector"
                                        cx="50%" cy="50%"
                                        outerRadius={80}
                                        labelLine={false}
                                        label={renderPieLabel as unknown as boolean}
                                    >
                                        {sectors.map((_, i) => (
                                            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                                        ))}
                                    </Pie>
                                    <ReTooltip
                                        content={({ active, payload }) => {
                                            if (!active || !payload?.length) return null;
                                            const entry = payload[0];
                                            return (
                                                <div style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8, padding: '8px 12px', fontSize: 12 }}>
                                                    <p style={{ color: '#e2e8f0', marginBottom: 2 }}>{entry.name}</p>
                                                    <p style={{ color: '#94a3b8' }}>{f(typeof entry.value === 'number' ? entry.value : 0)}</p>
                                                </div>
                                            );
                                        }}
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className="mt-2 space-y-1">
                                {sectors.slice(0, 5).map((s, i) => (
                                    <div key={s.sector} className="flex items-center justify-between text-xs">
                                        <span className="flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                                            <span className="text-slate-300">{s.sector}</span>
                                        </span>
                                        <span className="text-slate-400">{f(s.amount)}</span>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </div>
            </CollapsibleSection>

            {/* ── MEMBER GROWTH BAR CHART ── */}
            <CollapsibleSection
                title="Croissance des Membres (12 Mois)"
                icon={<Users size={16} />}
                defaultOpen={false}
                className="bg-transparent border-slate-700/60"
            >
            <div className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-5">
                <SectionHeader title="Collecte & Croissance des Membres (12 Mois)" />
                {loadingCharts ? (
                    <div className="h-52 flex items-center justify-center text-slate-500 text-sm">Chargement…</div>
                ) : (
                    <ResponsiveContainer width="100%" height={210}>
                        <BarChart data={growth} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                            <XAxis dataKey="month" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                            <YAxis yAxisId="left" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                            <YAxis yAxisId="right" orientation="right" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                            <ReTooltip
                                contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
                                labelStyle={{ color: '#e2e8f0' }}
                            />
                            <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
                            <Bar yAxisId="left"  dataKey="members"    fill="#0284c7" radius={[4, 4, 0, 0]} name="Nouveaux membres" />
                            <Bar yAxisId="right" dataKey="cumulative" fill="#059669" radius={[4, 4, 0, 0]} name="Total cumulatif" opacity={0.5} />
                        </BarChart>
                    </ResponsiveContainer>
                )}
            </div>
            </CollapsibleSection>

            {/* ── DELINQUENTS TABLE ── */}
            <CollapsibleSection
                title="Surveillance — Top Retards"
                icon={<AlertTriangle size={16} />}
                defaultOpen={true}
                badge={delinquents.length > 0 ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-400 font-bold">
                        {delinquents.length}
                    </span>
                ) : undefined}
                className="bg-transparent border-slate-700/60"
            >
            <div className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-5">
                <SectionHeader title="Top Retards — Surveillance Active">
                    <span className="text-xs text-slate-500">Mis à jour au démarrage</span>
                </SectionHeader>
                {loadingCharts ? (
                    <p className="text-slate-500 text-sm py-6 text-center">Chargement…</p>
                ) : delinquents.length === 0 ? (
                    <p className="text-emerald-400 text-sm py-6 text-center flex items-center justify-center gap-2">
                        <CheckCircle2 size={16} /> Aucun retard significatif — Portefeuille sain
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-700 text-left text-slate-400 text-xs">
                                    <th className="pb-3 pr-4">Membre</th>
                                    <th className="pb-3 pr-4">N° Prêt</th>
                                    <th className="pb-3 pr-4 text-right">Retard (j.)</th>
                                    <th className="pb-3 pr-4 text-right">Capital dû</th>
                                    <th className="pb-3 pr-4 text-right">Montant échu</th>
                                    <th className="pb-3 pr-4">Classification</th>
                                    <th className="pb-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {delinquents.map(d => (
                                    <tr key={d.loanId} className="border-b border-slate-700/40 hover:bg-slate-700/20 transition-colors">
                                        <td className="py-3 pr-4">
                                            <div className="font-medium text-white">{d.memberName}</div>
                                            <div className="text-slate-500 text-xs">{d.phone}</div>
                                        </td>
                                        <td className="py-3 pr-4 text-slate-400">{d.loanNumber}</td>
                                        <td className="py-3 pr-4 text-right">
                                            <span className={`font-semibold ${d.daysPastDue > 90 ? 'text-rose-400' : d.daysPastDue > 30 ? 'text-amber-400' : 'text-orange-400'}`}>
                                                {d.daysPastDue}
                                            </span>
                                        </td>
                                        <td className="py-3 pr-4 text-right text-slate-300">{f(d.remainingBalance)}</td>
                                        <td className="py-3 pr-4 text-right text-rose-300 font-semibold">{f(d.overdueAmount)}</td>
                                        <td className="py-3 pr-4">
                                            <span className={`text-xs font-semibold uppercase tracking-wide ${classColor[d.classification] ?? 'text-slate-400'}`}>
                                                {d.classification}
                                            </span>
                                        </td>
                                        <td className="py-3 text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <a
                                                    href={`tel:${d.phone}`}
                                                    className="p-1.5 rounded-md bg-sky-900/50 text-sky-400 hover:bg-sky-800 transition-colors"
                                                    title="Appeler"
                                                >
                                                    <Phone size={13} />
                                                </a>
                                                <button
                                                    className="p-1.5 rounded-md bg-amber-900/50 text-amber-400 hover:bg-amber-800 transition-colors"
                                                    title="Envoyer sommation"
                                                    onClick={() => setReminderNote(
                                                        `Rappel enregistré pour ${d.memberName} (${d.loanNumber}) — finalisez la sommation depuis votre messagerie ou courrier officiel.`,
                                                    )}
                                                >
                                                    <Mail size={13} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            </CollapsibleSection>

            {/* ── SUSPICIOUS TRANSACTIONS ── */}
            <CollapsibleSection
                title="Transactions Suspectes — Anti-Blanchiment"
                icon={<Shield size={16} />}
                defaultOpen={false}
                badge={suspicious.length > 0 ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-bold">
                        {suspicious.length}
                    </span>
                ) : undefined}
                className="bg-transparent border-slate-700/60"
            >
            <div className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-5">
                <SectionHeader title="Transactions Suspectes (Lutte Anti-Blanchiment)">
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span>Seuil :</span>
                            <input
                                type="number"
                                value={threshold}
                                onChange={e => setThreshold(Number(e.target.value))}
                                className="w-24 bg-slate-700 border border-slate-600 rounded px-2 py-1 text-white text-xs"
                            />
                            <span>USD</span>
                        </div>
                        <button
                            onClick={() => setShowSuspicious(v => !v)}
                            className="flex items-center gap-1 text-xs text-slate-400 hover:text-sky-400 transition-colors"
                        >
                            <Eye size={13} />
                            {showSuspicious ? 'Masquer' : 'Afficher'}
                        </button>
                    </div>
                </SectionHeader>

                {showSuspicious && (
                    suspicious.length === 0 ? (
                        <p className="text-emerald-400 text-sm py-4 text-center flex items-center justify-center gap-2">
                            <CheckCircle2 size={16} /> Aucune transaction dépassant le seuil
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-slate-700 text-left text-slate-400 text-xs">
                                        <th className="pb-3 pr-4">Référence</th>
                                        <th className="pb-3 pr-4">Membre</th>
                                        <th className="pb-3 pr-4">Compte</th>
                                        <th className="pb-3 pr-4">Type</th>
                                        <th className="pb-3 pr-4 text-right">Montant</th>
                                        <th className="pb-3 pr-4">Guichetier</th>
                                        <th className="pb-3 text-right">Date</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {suspicious.map(t => {
                                        const ts = (t.timestamp as { toDate?: () => Date })?.toDate?.() ?? new Date();
                                        return (
                                            <tr key={t.id} className="border-b border-slate-700/40 hover:bg-rose-900/10 transition-colors">
                                                <td className="py-3 pr-4 font-mono text-xs text-rose-400">{t.reference}</td>
                                                <td className="py-3 pr-4 text-white">{t.memberName}</td>
                                                <td className="py-3 pr-4 text-slate-400 text-xs font-mono">{t.accountNumber}</td>
                                                <td className="py-3 pr-4">
                                                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                                        t.type === 'deposit' ? 'bg-emerald-900/40 text-emerald-400'
                                                            : t.type === 'withdrawal' ? 'bg-rose-900/40 text-rose-400'
                                                            : 'bg-sky-900/40 text-sky-400'
                                                    }`}>
                                                        {t.type === 'deposit' ? 'Dépôt' : t.type === 'withdrawal' ? 'Retrait' : t.type}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-4 text-right font-semibold text-rose-300">
                                                    {f(t.amount)}
                                                </td>
                                                <td className="py-3 pr-4 text-slate-400">{t.cashierName}</td>
                                                <td className="py-3 text-right text-slate-500 text-xs">
                                                    {ts.toLocaleDateString('fr-CD')} {ts.toLocaleTimeString('fr-CD', { hour: '2-digit', minute: '2-digit' })}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )
                )}
                {!showSuspicious && (
                    <p className="text-slate-600 text-xs py-2">
                        {suspicious.length} transaction(s) au-dessus de {f(threshold)} détectée(s). Cliquer sur "Afficher" pour voir les détails.
                    </p>
                )}
            </div>
            </CollapsibleSection>

            {isMerchantOwner && (
                <div className="space-y-4">
                    <DualApprovalCodeIssuer />
                    <CollapsibleSection title="Paramètres demandes de crédit" icon={<FileText className="h-4 w-4" />} defaultOpen={false}>
                    <p className="text-xs text-slate-500 mb-4">
                        Plafond de montant par rapport au solde d&apos;épargne du membre (comptes épargne + DAT) et frais de dossier
                        pour l&apos;assistant de demande de prêt. Profil sectoriel (Bizaflow Switch) pour ajuster les règles indicatives.
                    </p>
                    <div className="mb-4 max-w-xl">
                        <label className="block text-xs text-slate-400 mb-1">Profil institution</label>
                        <select
                            value={mfSector}
                            onChange={(e) => setMfSector(e.target.value as MFInstitutionSector)}
                            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white text-sm"
                        >
                            {(Object.keys(MF_INSTITUTION_SECTOR_LABELS) as MFInstitutionSector[]).map((k) => (
                                <option key={k} value={k}>
                                    {MF_INSTITUTION_SECTOR_LABELS[k]}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                        <div>
                            <label className="block text-xs text-slate-400 mb-1">Max demande = × solde épargne</label>
                            <input
                                type="number"
                                step="0.5"
                                min="0.5"
                                value={loanSavingsMult}
                                onChange={(e) => setLoanSavingsMult(parseFloat(e.target.value) || MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER)}
                                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-slate-400 mb-1">Frais dossier (% du capital)</label>
                            <input
                                type="number"
                                step="0.1"
                                min="0"
                                value={loanFileFeePct}
                                onChange={(e) => setLoanFileFeePct(parseFloat(e.target.value) || 0)}
                                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white text-sm"
                            />
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => void saveLoanPolicy()}
                        disabled={savingLoanPolicy}
                        className="mt-4 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50"
                    >
                        {savingLoanPolicy ? 'Enregistrement…' : 'Enregistrer'}
                    </button>
                    </CollapsibleSection>
                </div>
            )}

            {isMerchantOwner && (
                <CollapsibleSection title="Identité visuelle (reçus & PDF)" icon={<ImageIcon className="h-4 w-4" />} defaultOpen={false}>
                    <p className="text-xs text-slate-500 mb-3">
                        URL du logo officiel de votre microfinance (HTTPS). Affiché en tête des reçus guichet, relevés et contrats PDF.
                        Si vide, le logo commerce général ou aucune image est utilisé.
                    </p>
                    <input
                        type="url"
                        value={mfLogoUrl}
                        onChange={(e) => setMfLogoUrl(e.target.value)}
                        placeholder="https://…/logo.png"
                        className="w-full max-w-xl rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white text-sm placeholder:text-slate-600"
                    />
                    <button
                        type="button"
                        onClick={() => void saveMfBranding()}
                        disabled={savingMfBranding}
                        className="mt-3 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-500 disabled:opacity-50"
                    >
                        {savingMfBranding ? 'Enregistrement…' : 'Enregistrer le logo'}
                    </button>
                </CollapsibleSection>
            )}

            {/* ── FOOTER INFO ── */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 text-xs text-slate-600 border-t border-slate-800 pt-4">
                <span>BIZAFLOW Microfinance Admin — Données en temps réel</span>
                <span>Taux de change : 1 USD = {rate.toFixed(2)} {localCurrencyCode}</span>
            </div>
        </div>
    );
}
