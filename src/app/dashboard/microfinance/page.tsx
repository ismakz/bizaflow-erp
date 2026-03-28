'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    Landmark, Users, Wallet, TrendingUp,
    AlertTriangle, CheckCircle2, RefreshCw, ArrowUpRight,
    ArrowDownRight, Clock, CreditCard, PiggyBank, BarChart3,
    BellRing, CalendarClock, ShieldAlert,
} from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import {
    getMicrofinanceInstitutionId,
    isMicrofinancePlanUser,
    resolveEffectiveMfRole,
} from '@/lib/microfinance-rbac';
import { fetchMFDashboardKPIs, refreshLoanClassifications, fetchUpcomingAndOverdueLoans } from '@/lib/microfinance-logic';
import type { MFDashboardKPIs } from '@/lib/microfinance-types';
import type { LoanAlert } from '@/lib/microfinance-logic';

const fmt = (n: number) =>
    new Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n);

const pct = (n: number) => `${n.toFixed(1)}%`;

interface KPICardProps {
    label: string;
    value: string;
    sub?: string;
    icon: React.ReactNode;
    color: string;
    trend?: 'up' | 'down' | 'neutral';
    href?: string;
}

function KPICard({ label, value, sub, icon, color, trend, href }: KPICardProps) {
    const inner = (
        <div className={`relative overflow-hidden rounded-xl border p-5 transition-all ${color} hover:scale-[1.02]`}>
            <div className="flex items-start justify-between">
                <div className="space-y-1">
                    <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">{label}</p>
                    <p className="text-2xl font-bold text-white">{value}</p>
                    {sub && <p className="text-xs text-gray-400">{sub}</p>}
                </div>
                <div className="p-2 rounded-lg bg-white/5">{icon}</div>
            </div>
            {trend && (
                <div className={`absolute bottom-3 right-4 text-xs font-medium ${trend === 'up' ? 'text-green-400' : trend === 'down' ? 'text-red-400' : 'text-gray-400'}`}>
                    {trend === 'up' ? <ArrowUpRight className="inline h-3 w-3" /> : <ArrowDownRight className="inline h-3 w-3" />}
                </div>
            )}
        </div>
    );
    return href ? <Link href={href}>{inner}</Link> : inner;
}

function RatioMeter({
    label, value, threshold, unit = '%', lowerIsBetter,
}: { label: string; value: number; threshold: number; unit?: string; lowerIsBetter?: boolean }) {
    const good = lowerIsBetter ? value <= threshold : value >= threshold;
    const pctFill = lowerIsBetter
        ? Math.min(100, (1 - Math.min(value, threshold * 2) / (threshold * 2)) * 100)
        : Math.min(100, (value / (threshold * 2)) * 100);
    return (
        <div className="space-y-1">
            <div className="flex justify-between text-xs">
                <span className="text-gray-400">{label}</span>
                <span className={good ? 'text-green-400' : 'text-red-400'}>
                    {value.toFixed(1)}{unit} {good ? '✓' : '⚠'}
                </span>
            </div>
            <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                    className={`h-full rounded-full transition-all ${good ? 'bg-green-400' : 'bg-red-400'}`}
                    style={{ width: `${pctFill}%` }}
                />
            </div>
            <p className="text-[10px] text-gray-500">
                {lowerIsBetter ? `Cible ≤ ${threshold}${unit}` : `Norme ≥ ${threshold}${unit}`}
            </p>
        </div>
    );
}

export default function MicrofinanceDashboard() {
    const { profile, loading: authLoading } = useAuth();
    const [kpis, setKpis] = useState<MFDashboardKPIs | null>(null);
    const [upcoming, setUpcoming] = useState<LoanAlert[]>([]);
    const [overdue, setOverdue]   = useState<LoanAlert[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const isTellerView = resolveEffectiveMfRole(profile ?? undefined) === 'mf_teller';

    const load = useCallback(async () => {
        if (!institutionId) return;
        try {
            setError('');
            const dayKey = new Date().toISOString().slice(0, 10);
            const classKey = `mf_class_refresh_${institutionId}_${dayKey}`;
            if (
                !isTellerView
                && typeof sessionStorage !== 'undefined'
                && !sessionStorage.getItem(classKey)
            ) {
                await refreshLoanClassifications(institutionId);
                sessionStorage.setItem(classKey, '1');
            }
            const [data, alerts] = await Promise.all([
                fetchMFDashboardKPIs(
                    institutionId,
                    isTellerView && profile?.uid ? { tellerCashierId: profile.uid } : undefined,
                ),
                isTellerView
                    ? Promise.resolve({ upcoming: [] as LoanAlert[], overdue: [] as LoanAlert[] })
                    : fetchUpcomingAndOverdueLoans(institutionId),
            ]);
            setKpis(data);
            setUpcoming(alerts.upcoming);
            setOverdue(alerts.overdue);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Erreur de chargement');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [institutionId, isTellerView, profile?.uid]);

    useEffect(() => { load(); }, [load]);

    const handleRefresh = () => {
        if (typeof sessionStorage !== 'undefined' && institutionId) {
            const dayKey = new Date().toISOString().slice(0, 10);
            sessionStorage.removeItem(`mf_class_refresh_${institutionId}_${dayKey}`);
        }
        setRefreshing(true);
        load();
    };

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-80">
                <RefreshCw className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!isMicrofinancePlanUser(profile ?? undefined)) {
        return (
            <div className="flex flex-col items-center justify-center h-96 text-center gap-4">
                <Landmark className="h-16 w-16 text-violet-400 opacity-50" />
                <p className="text-gray-400">Ce module est réservé au plan <span className="text-violet-400 font-bold">Microfinance</span>.</p>
                <Link href="/dashboard/subscription" className="px-4 py-2 bg-violet-600 text-white rounded-lg text-sm hover:bg-violet-700">
                    Passer au plan Microfinance
                </Link>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center h-80">
                <RefreshCw className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-8 p-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-violet-500/20 border border-violet-500/30">
                        <Landmark className="h-6 w-6 text-violet-400" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold text-white">Dashboard Microfinance</h1>
                        <p className="text-xs text-gray-400">Vue temps réel — norme COBAC/BCC</p>
                    </div>
                </div>
                <button
                    onClick={handleRefresh}
                    disabled={refreshing}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-gray-300 border border-white/10 rounded-lg hover:bg-white/5 disabled:opacity-50"
                >
                    <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
                    Actualiser
                </button>
            </div>

            {error && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl p-4 text-sm">
                    {error}
                </div>
            )}

            {kpis && (
                <>
                    {/* KPI Row 1 — Épargne vs Crédit */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <KPICard
                            label="Total Épargne Collectée"
                            value={fmt(kpis.totalSavings)}
                            sub={`${kpis.activeAccounts} comptes actifs`}
                            icon={<PiggyBank className="h-5 w-5 text-emerald-400" />}
                            color="border-emerald-500/20 bg-emerald-500/5"
                            trend="up"
                            href="/dashboard/microfinance/teller"
                        />
                        <KPICard
                            label="Total Crédit Décaissé"
                            value={fmt(kpis.totalCreditDisbursed)}
                            sub={`Encours: ${fmt(kpis.totalOutstanding)}`}
                            icon={<CreditCard className="h-5 w-5 text-blue-400" />}
                            color="border-blue-500/20 bg-blue-500/5"
                            href="/dashboard/microfinance/loans"
                        />
                        <KPICard
                            label="Membres Actifs"
                            value={kpis.totalMembers.toString()}
                            sub={`${kpis.pendingLoanApplications} dossiers en attente`}
                            icon={<Users className="h-5 w-5 text-violet-400" />}
                            color="border-violet-500/20 bg-violet-500/5"
                            href="/dashboard/microfinance/members"
                        />
                        <KPICard
                            label="Impayés (Overdue)"
                            value={fmt(kpis.totalOverdue)}
                            sub={`PAR > 30j: ${pct(kpis.portfolioAtRisk)}`}
                            icon={<AlertTriangle className="h-5 w-5 text-red-400" />}
                            color={kpis.totalOverdue > 0 ? 'border-red-500/20 bg-red-500/5' : 'border-green-500/20 bg-green-500/5'}
                            trend={kpis.totalOverdue > 0 ? 'down' : 'up'}
                            href="/dashboard/microfinance/reports"
                        />
                    </div>

                    {/* KPI Row 2 — Mouvements du jour */}
                    <CollapsibleSection
                        title="Mouvements du jour"
                        icon={<Clock className="h-4 w-4" />}
                        defaultOpen={true}
                    >
                        <div className="grid grid-cols-3 gap-4">
                            <div className="rounded-xl border border-white/5 bg-white/3 p-4 space-y-1">
                                <p className="text-xs text-gray-400 uppercase tracking-wide">Dépôts</p>
                                <p className="text-xl font-bold text-emerald-400">{fmt(kpis.todayDeposits)}</p>
                            </div>
                            <div className="rounded-xl border border-white/5 bg-white/3 p-4 space-y-1">
                                <p className="text-xs text-gray-400 uppercase tracking-wide">Retraits</p>
                                <p className="text-xl font-bold text-orange-400">{fmt(kpis.todayWithdrawals)}</p>
                            </div>
                            <div className="rounded-xl border border-white/5 bg-white/3 p-4 space-y-1">
                                <p className="text-xs text-gray-400 uppercase tracking-wide">Remboursements</p>
                                <p className="text-xl font-bold text-blue-400">{fmt(kpis.todayLoanRepayments)}</p>
                            </div>
                        </div>
                    </CollapsibleSection>

                    {/* Ratios prudentiels + Accès rapides */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <CollapsibleSection
                            title="Ratios Prudentiels (COBAC)"
                            icon={<BarChart3 className="h-4 w-4" />}
                            defaultOpen={true}
                        >
                            <div className="space-y-4">
                                <RatioMeter label="Ratio de liquidité" value={kpis.liquidityRatio} threshold={100} />
                                <RatioMeter label="PAR > 30j (inversé)" value={100 - kpis.portfolioAtRisk} threshold={95} />
                                <div className="grid grid-cols-3 gap-2 text-center text-[10px] text-gray-400 pt-2 border-t border-white/10">
                                    <div>
                                        <p className="text-gray-500 uppercase">PAR ≥1j</p>
                                        <p className="text-white font-semibold">{pct(kpis.portfolioAtRisk1d)}</p>
                                    </div>
                                    <div>
                                        <p className="text-gray-500 uppercase">PAR &gt;30j</p>
                                        <p className="text-white font-semibold">{pct(kpis.portfolioAtRisk30d)}</p>
                                    </div>
                                    <div>
                                        <p className="text-gray-500 uppercase">PAR &gt;90j</p>
                                        <p className="text-rose-300 font-semibold">{pct(kpis.portfolioAtRisk90d)}</p>
                                    </div>
                                </div>
                            </div>
                        </CollapsibleSection>

                        <CollapsibleSection
                            title="Accès Rapides"
                            icon={<TrendingUp className="h-4 w-4" />}
                            defaultOpen={true}
                        >
                            <div className="space-y-2">
                                {[
                                    { href: '/dashboard/microfinance/members', label: 'Enregistrer un membre', icon: <Users className="h-4 w-4" /> },
                                    { href: '/dashboard/microfinance/teller', label: 'Opération de guichet', icon: <Wallet className="h-4 w-4" /> },
                                    { href: '/dashboard/microfinance/loans', label: 'Nouveau dossier crédit', icon: <CreditCard className="h-4 w-4" /> },
                                    { href: '/dashboard/microfinance/reports', label: 'Rapports & Balance âgée', icon: <BarChart3 className="h-4 w-4" /> },
                                ].map(item => (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className="flex items-center gap-3 p-3 rounded-lg border border-white/5 hover:bg-white/5 transition text-sm text-gray-300 hover:text-white"
                                    >
                                        <span className="text-violet-400">{item.icon}</span>
                                        {item.label}
                                        <ArrowUpRight className="h-3 w-3 ml-auto text-gray-500" />
                                    </Link>
                                ))}
                            </div>
                        </CollapsibleSection>
                    </div>

                    {/* Health status */}
                    <CollapsibleSection
                        title="État de Santé de l'Institution"
                        icon={<CheckCircle2 className="h-4 w-4" />}
                        defaultOpen={false}
                        badge={
                            [kpis.liquidityRatio >= 100, kpis.portfolioAtRisk <= 5, kpis.pendingLoanApplications === 0, kpis.totalOverdue === 0].filter(Boolean).length === 4
                                ? <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-green-500/20 text-green-400 font-bold">✓ OK</span>
                                : <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold">⚠ Alerte</span>
                        }
                    >
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            {[
                                { label: 'Liquidité', ok: kpis.liquidityRatio >= 100 },
                                { label: 'Qualité portefeuille', ok: kpis.portfolioAtRisk <= 5 },
                                { label: 'Dossiers en attente', ok: kpis.pendingLoanApplications === 0 },
                                { label: 'Impayés', ok: kpis.totalOverdue === 0 },
                            ].map(item => (
                                <div
                                    key={item.label}
                                    className={`p-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                                        item.ok
                                            ? 'border-green-500/20 bg-green-500/5 text-green-400'
                                            : 'border-red-500/20 bg-red-500/5 text-red-400'
                                    }`}
                                >
                                    {item.ok
                                        ? <CheckCircle2 className="h-3 w-3 shrink-0" />
                                        : <AlertTriangle className="h-3 w-3 shrink-0" />}
                                    {item.label}
                                </div>
                            ))}
                        </div>
                    </CollapsibleSection>

                    {/* ── Alertes Intelligentes ── */}
                    {(upcoming.length > 0 || overdue.length > 0) && (
                        <CollapsibleSection
                            title="Alertes Remboursements"
                            icon={<BellRing className="h-4 w-4 animate-pulse text-amber-400" />}
                            defaultOpen={true}
                            variant="accent"
                            className="border-amber-500/20 bg-amber-500/5"
                            badge={
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">
                                    {upcoming.length + overdue.length}
                                </span>
                            }
                        >
                        <div className="space-y-4">

                            {/* Overdue */}
                            {overdue.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-xs font-bold text-red-400 flex items-center gap-1 uppercase tracking-widest">
                                        <ShieldAlert className="h-3 w-3" /> En retard ({overdue.length})
                                    </p>
                                    {overdue.slice(0, 5).map(({ loan, daysUntilDue }) => (
                                        <Link
                                            key={loan.id}
                                            href="/dashboard/microfinance/loans"
                                            className="flex items-center justify-between px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 hover:bg-red-500/15 transition text-xs"
                                        >
                                            <div className="flex items-center gap-2">
                                                <ArrowDownRight className="h-3.5 w-3.5 text-red-400 shrink-0" />
                                                <div>
                                                    <span className="text-white font-medium">{loan.memberName}</span>
                                                    <span className="text-gray-400 ml-2 font-mono">{loan.loanNumber}</span>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-red-400 font-bold">${loan.installmentAmount.toFixed(2)}</p>
                                                <p className="text-red-400/70">{Math.abs(daysUntilDue)}j de retard</p>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}

                            {/* Upcoming */}
                            {upcoming.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-xs font-bold text-amber-400 flex items-center gap-1 uppercase tracking-widest">
                                        <CalendarClock className="h-3 w-3" /> À venir — 7 jours ({upcoming.length})
                                    </p>
                                    {upcoming.slice(0, 5).map(({ loan, daysUntilDue }) => (
                                        <Link
                                            key={loan.id}
                                            href="/dashboard/microfinance/loans"
                                            className="flex items-center justify-between px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 hover:bg-amber-500/15 transition text-xs"
                                        >
                                            <div className="flex items-center gap-2">
                                                <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                                <div>
                                                    <span className="text-white font-medium">{loan.memberName}</span>
                                                    <span className="text-gray-400 ml-2 font-mono">{loan.loanNumber}</span>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-amber-300 font-bold">${loan.installmentAmount.toFixed(2)}</p>
                                                <p className="text-gray-400">
                                                    {daysUntilDue === 0 ? "Aujourd'hui" : `Dans ${daysUntilDue}j`}
                                                </p>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>
                        </CollapsibleSection>
                    )}
                </>
            )}
        </div>
    );
}
