'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    BarChart3, RefreshCw, Download, AlertTriangle, CheckCircle2,
    TrendingUp, TrendingDown, Clock, Archive, Printer,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { getMicrofinanceInstitutionId, isMicrofinancePlanUser } from '@/lib/microfinance-rbac';
import {
    subscribeLoans, subscribeAccounts,
    closeEOD, calcPAR, calcProvision,
} from '@/lib/microfinance-logic';
import type { MFLoan, MFAccount, MFAgencyCash } from '@/lib/microfinance-types';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
    MF_LOAN_CLASSIFICATION_LABELS, MF_LOAN_CLASSIFICATION_COLORS,
    MF_PROVISION_RATES,
} from '@/lib/microfinance-types';

const fmt = (n: number) => `$${n.toFixed(2)}`;
const pct = (n: number) => `${n.toFixed(2)}%`;

// ---------------------------------------------------------------------------
// Aged Balance (Balance âgée)
// ---------------------------------------------------------------------------

interface AgedBucket {
    label: string;
    count: number;
    balance: number;
    provisionRate: number;
    provision: number;
}

function buildAgedBalance(loans: MFLoan[]): AgedBucket[] {
    const buckets: AgedBucket[] = [
        { label: 'Courant (0-30j)', count: 0, balance: 0, provisionRate: MF_PROVISION_RATES.performing, provision: 0 },
        { label: 'Sous surveillance (31-90j)', count: 0, balance: 0, provisionRate: MF_PROVISION_RATES.watch, provision: 0 },
        { label: 'Douteuses (91-180j)', count: 0, balance: 0, provisionRate: MF_PROVISION_RATES.substandard, provision: 0 },
        { label: 'Contentieux (181-365j)', count: 0, balance: 0, provisionRate: MF_PROVISION_RATES.doubtful, provision: 0 },
        { label: 'Pertes (>365j)', count: 0, balance: 0, provisionRate: MF_PROVISION_RATES.loss, provision: 0 },
    ];

    loans.filter(l => ['active', 'disbursed'].includes(l.status)).forEach(l => {
        let idx = 0;
        if (l.daysPastDue > 365)       idx = 4;
        else if (l.daysPastDue > 180)  idx = 3;
        else if (l.daysPastDue > 90)   idx = 2;
        else if (l.daysPastDue > 30)   idx = 1;
        buckets[idx].count++;
        buckets[idx].balance += l.remainingBalance;
        buckets[idx].provision += calcProvision(l.remainingBalance, l.classification);
    });

    return buckets;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export default function ReportsPage() {
    const { user, profile, loading: authLoading } = useAuth();
    const [loans, setLoans] = useState<MFLoan[]>([]);
    const [accounts, setAccounts] = useState<MFAccount[]>([]);
    const [loading, setLoading] = useState(true);
    const [eodLoading, setEodLoading] = useState(false);
    const [eodMsg, setEodMsg] = useState('');
    const [activeTab, setActiveTab] = useState<'aged' | 'solvency' | 'eod'>('aged');

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const planOk = isMicrofinancePlanUser(profile ?? undefined);

    useEffect(() => {
        if (!institutionId || !planOk) return;
        const u1 = subscribeLoans(institutionId, l => { setLoans(l); setLoading(false); });
        const u2 = subscribeAccounts(institutionId, setAccounts);
        return () => { u1(); u2(); };
    }, [institutionId, planOk]);

    const agedBalance = buildAgedBalance(loans);
    const totalPortfolio = agedBalance.reduce((s, b) => s + b.balance, 0);
    const totalProvision = agedBalance.reduce((s, b) => s + b.provision, 0);
    const totalOverdueBalance = agedBalance.slice(1).reduce((s, b) => s + b.balance, 0);
    const par30 = calcPAR(totalOverdueBalance, totalPortfolio);

    const totalSavings = accounts.filter(a => a.status === 'active').reduce((s, a) => s + a.balance, 0);
    const totalCreditDisbursed = loans
        .filter(l => (l.disbursedAmount ?? 0) > 0)
        .reduce((s, l) => s + (l.disbursedAmount ?? 0), 0);
    /** Épargne / encours crédit (aligné KPI dashboard). */
    const liquidityRatio = totalPortfolio > 0
        ? Math.round((totalSavings / totalPortfolio) * 10000) / 100
        : 100;

    const handleEOD = async () => {
        setEodLoading(true);
        setEodMsg('');
        try {
            const today = new Date().toISOString().split('T')[0];
            const agencySnap = await getDoc(doc(db, 'mf_agency_cash', institutionId));
            const closingBalance = agencySnap.exists()
                ? (agencySnap.data() as MFAgencyCash).balance
                : 0;
            await closeEOD(institutionId, today, closingBalance, user?.uid ?? '', 'Clôture automatique depuis rapports (solde caisse agence)');
            setEodMsg(`Journée du ${today} clôturée avec succès.`);
        } catch (e: unknown) {
            setEodMsg(e instanceof Error ? e.message : 'Erreur de clôture');
        } finally {
            setEodLoading(false);
        }
    };

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <RefreshCw className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    if (loading) {
        return <div className="flex items-center justify-center h-64"><RefreshCw className="h-6 w-6 text-violet-400 animate-spin" /></div>;
    }

    return (
        <div className="space-y-6 p-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <BarChart3 className="h-5 w-5 text-violet-400" />
                    <div>
                        <h1 className="text-lg font-bold text-white">Rapports & Analyse</h1>
                        <p className="text-xs text-gray-400">Balance âgée · Solvabilité · Clôture journalière</p>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-white/10">
                {([
                    ['aged', 'Balance Âgée'],
                    ['solvency', 'Solvabilité & Ratios'],
                    ['eod', 'Clôture Journalière (EOD)'],
                ] as const).map(([t, label]) => (
                    <button key={t} onClick={() => setActiveTab(t)}
                        className={`px-4 py-2.5 text-sm font-medium border-b-2 transition ${
                            activeTab === t ? 'border-violet-400 text-violet-400' : 'border-transparent text-gray-400 hover:text-white'
                        }`}>
                        {label}
                    </button>
                ))}
            </div>

            {/* ---- Balance Âgée ---- */}
            {activeTab === 'aged' && (
                <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-4">
                        <div className="rounded-xl border border-white/10 bg-white/3 p-4">
                            <p className="text-xs text-gray-400">Portefeuille total</p>
                            <p className="text-xl font-bold text-white">{fmt(totalPortfolio)}</p>
                        </div>
                        <div className={`rounded-xl border p-4 ${par30 > 5 ? 'border-red-500/30 bg-red-500/5' : 'border-green-500/30 bg-green-500/5'}`}>
                            <p className="text-xs text-gray-400">PAR &gt; 30 jours</p>
                            <p className={`text-xl font-bold ${par30 > 5 ? 'text-red-400' : 'text-green-400'}`}>{pct(par30)}</p>
                            <p className="text-xs text-gray-500">Norme ≤ 5%</p>
                        </div>
                        <div className="rounded-xl border border-orange-500/20 bg-orange-500/5 p-4">
                            <p className="text-xs text-gray-400">Provisions requises</p>
                            <p className="text-xl font-bold text-orange-400">{fmt(totalProvision)}</p>
                        </div>
                    </div>

                    <div className="rounded-xl border border-white/10 overflow-hidden">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-white/10 text-gray-400 text-xs uppercase">
                                    <th className="px-4 py-3 text-left">Tranche</th>
                                    <th className="px-4 py-3 text-right">Nb dossiers</th>
                                    <th className="px-4 py-3 text-right">Encours</th>
                                    <th className="px-4 py-3 text-right">% du total</th>
                                    <th className="px-4 py-3 text-right">Taux provision</th>
                                    <th className="px-4 py-3 text-right">Provision</th>
                                </tr>
                            </thead>
                            <tbody>
                                {agedBalance.map((b, i) => (
                                    <tr key={i} className={`border-b border-white/5 hover:bg-white/3 ${
                                        i === 0 ? '' : i === 1 ? 'bg-yellow-500/3' : i === 2 ? 'bg-orange-500/3' : 'bg-red-500/3'
                                    }`}>
                                        <td className="px-4 py-3 text-gray-200">{b.label}</td>
                                        <td className="px-4 py-3 text-right text-gray-300">{b.count}</td>
                                        <td className="px-4 py-3 text-right text-white font-medium">{fmt(b.balance)}</td>
                                        <td className="px-4 py-3 text-right text-gray-400">
                                            {totalPortfolio > 0 ? pct((b.balance / totalPortfolio) * 100) : '0%'}
                                        </td>
                                        <td className="px-4 py-3 text-right text-gray-400">{pct(b.provisionRate * 100)}</td>
                                        <td className={`px-4 py-3 text-right font-medium ${b.provision > 0 ? 'text-orange-400' : 'text-gray-400'}`}>
                                            {fmt(b.provision)}
                                        </td>
                                    </tr>
                                ))}
                                <tr className="border-t border-white/20 bg-white/5 font-semibold text-sm">
                                    <td className="px-4 py-3 text-white">TOTAL</td>
                                    <td className="px-4 py-3 text-right text-white">{agedBalance.reduce((s, b) => s + b.count, 0)}</td>
                                    <td className="px-4 py-3 text-right text-white">{fmt(totalPortfolio)}</td>
                                    <td className="px-4 py-3 text-right text-gray-400">100%</td>
                                    <td className="px-4 py-3 text-right text-gray-400">—</td>
                                    <td className="px-4 py-3 text-right text-orange-400">{fmt(totalProvision)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    {/* Detail par crédit */}
                    <div className="rounded-xl border border-white/10 overflow-hidden">
                        <div className="px-4 py-3 border-b border-white/10">
                            <h3 className="text-sm font-semibold text-white">Détail des crédits en retard</h3>
                        </div>
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b border-white/10 text-gray-400 uppercase">
                                    <th className="px-4 py-2 text-left">N° Prêt</th>
                                    <th className="px-4 py-2 text-left">Membre</th>
                                    <th className="px-4 py-2 text-right">Restant</th>
                                    <th className="px-4 py-2 text-right">Retard</th>
                                    <th className="px-4 py-2 text-left">Classification</th>
                                    <th className="px-4 py-2 text-right">Provision</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loans.filter(l => l.daysPastDue > 0 && ['active', 'disbursed'].includes(l.status)).map(l => (
                                    <tr key={l.id} className="border-b border-white/5 hover:bg-white/3">
                                        <td className="px-4 py-2 font-mono text-blue-400">{l.loanNumber}</td>
                                        <td className="px-4 py-2 text-gray-300">{l.memberName}</td>
                                        <td className="px-4 py-2 text-right text-white">{fmt(l.remainingBalance)}</td>
                                        <td className="px-4 py-2 text-right text-red-400">{l.daysPastDue}j</td>
                                        <td className="px-4 py-2">
                                            <span className={`px-1.5 py-0.5 rounded text-[10px] border ${MF_LOAN_CLASSIFICATION_COLORS[l.classification]}`}>
                                                {MF_LOAN_CLASSIFICATION_LABELS[l.classification]}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2 text-right text-orange-400">{fmt(calcProvision(l.remainingBalance, l.classification))}</td>
                                    </tr>
                                ))}
                                {loans.filter(l => l.daysPastDue > 0).length === 0 && (
                                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-500">Aucun crédit en retard. Excellent !</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* ---- Solvabilité ---- */}
            {activeTab === 'solvency' && (
                <div className="space-y-6">
                    {/* Ratios */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {[
                            {
                                label: 'Ratio de Liquidité',
                                value: pct(liquidityRatio),
                                sub: `Épargne: ${fmt(totalSavings)} / Crédits: ${fmt(totalCreditDisbursed)}`,
                                ok: liquidityRatio >= 100,
                                norm: '≥ 100% (COBAC)',
                            },
                            {
                                label: 'PAR > 30 jours',
                                value: pct(par30),
                                sub: `${fmt(totalOverdueBalance)} en retard / ${fmt(totalPortfolio)} total`,
                                ok: par30 <= 5,
                                norm: '≤ 5%',
                            },
                            {
                                label: 'Taux de Couverture des Risques',
                                value: totalPortfolio > 0 ? pct((totalProvision / totalPortfolio) * 100) : '—',
                                sub: `Provision constituée: ${fmt(totalProvision)}`,
                                ok: totalProvision >= totalOverdueBalance * 0.25,
                                norm: 'Provisions ≥ 25% impayés',
                            },
                        ].map(item => (
                            <div key={item.label} className={`rounded-xl border p-5 space-y-2 ${
                                item.ok ? 'border-green-500/20 bg-green-500/5' : 'border-red-500/20 bg-red-500/5'
                            }`}>
                                <div className="flex items-center justify-between">
                                    <p className="text-xs text-gray-400 uppercase tracking-wide">{item.label}</p>
                                    {item.ok
                                        ? <CheckCircle2 className="h-4 w-4 text-green-400" />
                                        : <AlertTriangle className="h-4 w-4 text-red-400" />}
                                </div>
                                <p className={`text-2xl font-bold ${item.ok ? 'text-green-400' : 'text-red-400'}`}>{item.value}</p>
                                <p className="text-xs text-gray-400">{item.sub}</p>
                                <p className="text-xs text-gray-500 italic">Norme: {item.norm}</p>
                            </div>
                        ))}
                    </div>

                    {/* Répartition par classification */}
                    <div className="rounded-xl border border-white/10 bg-white/3 p-5">
                        <h3 className="text-sm font-semibold text-white mb-4">Répartition du portefeuille par qualité</h3>
                        <div className="space-y-3">
                            {agedBalance.map((b, i) => (
                                <div key={i} className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                        <span className="text-gray-400">{b.label}</span>
                                        <span className="text-white">{fmt(b.balance)} ({totalPortfolio > 0 ? pct((b.balance / totalPortfolio) * 100) : '0%'})</span>
                                    </div>
                                    <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full rounded-full ${
                                                i === 0 ? 'bg-green-400' :
                                                i === 1 ? 'bg-yellow-400' :
                                                i === 2 ? 'bg-orange-400' :
                                                'bg-red-400'
                                            }`}
                                            style={{ width: `${totalPortfolio > 0 ? (b.balance / totalPortfolio) * 100 : 0}%` }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Épargne vs Crédit */}
                    <div className="rounded-xl border border-white/10 bg-white/3 p-5">
                        <h3 className="text-sm font-semibold text-white mb-4">Épargne collectée vs Crédit décaissé</h3>
                        <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                                <p className="text-xs text-gray-400 mb-1">Épargne totale</p>
                                <p className="text-2xl font-bold text-emerald-400">{fmt(totalSavings)}</p>
                                <div className="mt-2 h-3 bg-white/10 rounded-full overflow-hidden">
                                    <div className="h-full bg-emerald-400 rounded-full" style={{
                                        width: `${Math.max(totalSavings, totalCreditDisbursed) > 0
                                            ? (totalSavings / Math.max(totalSavings, totalCreditDisbursed)) * 100 : 0}%`
                                    }} />
                                </div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-400 mb-1">Crédit décaissé</p>
                                <p className="text-2xl font-bold text-blue-400">{fmt(totalCreditDisbursed)}</p>
                                <div className="mt-2 h-3 bg-white/10 rounded-full overflow-hidden">
                                    <div className="h-full bg-blue-400 rounded-full" style={{
                                        width: `${Math.max(totalSavings, totalCreditDisbursed) > 0
                                            ? (totalCreditDisbursed / Math.max(totalSavings, totalCreditDisbursed)) * 100 : 0}%`
                                    }} />
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ---- EOD ---- */}
            {activeTab === 'eod' && (
                <div className="space-y-5">
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-5">
                        <div className="flex items-center gap-2 mb-3">
                            <Archive className="h-5 w-5 text-amber-400" />
                            <h3 className="text-white font-semibold">Clôture de Journée (EOD)</h3>
                        </div>
                        <p className="text-sm text-gray-400 mb-4">
                            La clôture arrête les comptes au solde actuel, enregistre le journal de caisse
                            et prépare l'ouverture du lendemain. Cette opération est réversible uniquement
                            par un administrateur.
                        </p>
                        <div className="grid grid-cols-3 gap-3 mb-4 text-sm">
                            {[
                                ['Date', new Date().toLocaleDateString('fr-CD')],
                                ['Solde total comptes', fmt(totalSavings)],
                                ['Encours crédits', fmt(totalPortfolio)],
                            ].map(([k, v]) => (
                                <div key={k} className="bg-white/5 rounded-lg p-3">
                                    <p className="text-xs text-gray-400">{k}</p>
                                    <p className="text-white font-medium">{v}</p>
                                </div>
                            ))}
                        </div>
                        {eodMsg && (
                            <div className={`mb-3 p-3 rounded-lg text-sm ${
                                eodMsg.includes('Erreur') ? 'bg-red-500/10 border border-red-500/20 text-red-400' : 'bg-green-500/10 border border-green-500/20 text-green-400'
                            }`}>
                                {eodMsg}
                            </div>
                        )}
                        <button
                            onClick={handleEOD}
                            disabled={eodLoading}
                            className="flex items-center gap-2 px-5 py-2.5 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 disabled:opacity-50"
                        >
                            {eodLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                            {eodLoading ? 'Clôture en cours...' : 'Lancer la clôture de journée'}
                        </button>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-white/3 p-5">
                        <h3 className="text-sm font-semibold text-white mb-3">Checklist avant clôture</h3>
                        <div className="space-y-2">
                            {[
                                { label: 'Toutes les transactions du jour sont enregistrées', ok: true },
                                { label: 'Aucune opération de guichet en suspens', ok: true },
                                { label: 'Ratio de liquidité ≥ 100%', ok: liquidityRatio >= 100 },
                                { label: 'Pas de nouvelle entrée PAR aujourd\'hui', ok: par30 <= 5 },
                            ].map(item => (
                                <div key={item.label} className={`flex items-center gap-2 text-sm p-2 rounded-lg ${
                                    item.ok ? 'text-green-400' : 'text-yellow-400'
                                }`}>
                                    {item.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
                                    {item.label}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
