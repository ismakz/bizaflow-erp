'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    ClipboardList, Plus, CheckCircle2, X, AlertTriangle,
    Banknote, Clock, TrendingUp, TrendingDown, ArrowLeftRight, Loader2,
} from 'lucide-react';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { useAuth } from '@/lib/auth-context';
import { getMicrofinanceInstitutionId, isMicrofinancePlanUser } from '@/lib/microfinance-rbac';
import {
    openTellerSession, closeTellerSession,
    subscribeActiveTellerSession, fetchTellerSessions,
} from '@/lib/microfinance-logic';
import type { MFTellerSession } from '@/lib/microfinance-types';
import { MF_BILL_DENOMINATIONS } from '@/lib/microfinance-types';

const fmt = (n: number) => `$${n.toFixed(2)}`;

const fmtDate = (ts: unknown) => {
    if (!ts) return '—';
    const d = (ts as { toDate?: () => Date }).toDate
        ? (ts as { toDate: () => Date }).toDate()
        : new Date(ts as string);
    return d.toLocaleString('fr-CD', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// ---------------------------------------------------------------------------
// Bill Counter Component
// ---------------------------------------------------------------------------

function BillCounter({
    denominations,
    onChange,
    label,
}: {
    denominations: Record<string, number>;
    onChange: (d: Record<string, number>) => void;
    label: string;
}) {
    const total = MF_BILL_DENOMINATIONS.reduce(
        (sum, bill) => sum + bill * (denominations[String(bill)] ?? 0),
        0,
    );

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-white">{label}</p>
                <p className="text-lg font-bold text-emerald-400">{fmt(total)}</p>
            </div>
            <div className="space-y-2">
                {MF_BILL_DENOMINATIONS.map(bill => {
                    const qty = denominations[String(bill)] ?? 0;
                    return (
                        <div key={bill} className="flex items-center gap-3">
                            <div className="w-16 text-right">
                                <span className="text-xs font-bold text-amber-300">${bill}</span>
                            </div>
                            <div className="flex items-center gap-2 flex-1">
                                <button
                                    type="button"
                                    onClick={() => onChange({ ...denominations, [bill]: Math.max(0, qty - 1) })}
                                    className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10 text-sm font-bold flex items-center justify-center"
                                >−</button>
                                <input
                                    type="number"
                                    min="0"
                                    value={qty}
                                    onChange={e => onChange({ ...denominations, [bill]: Math.max(0, parseInt(e.target.value) || 0) })}
                                    className="w-16 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-white text-sm text-center focus:outline-none focus:border-violet-400"
                                />
                                <button
                                    type="button"
                                    onClick={() => onChange({ ...denominations, [bill]: qty + 1 })}
                                    className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10 text-sm font-bold flex items-center justify-center"
                                >+</button>
                            </div>
                            <div className="w-20 text-right text-xs text-gray-400">
                                = {fmt(bill * qty)}
                            </div>
                        </div>
                    );
                })}
            </div>
            <div className="flex justify-between pt-2 border-t border-white/10">
                <span className="text-xs text-gray-400 font-medium">Total compté</span>
                <span className="text-emerald-400 font-bold">{fmt(total)}</span>
            </div>
        </div>
    );
}

const emptyDenominations = (): Record<string, number> =>
    Object.fromEntries(MF_BILL_DENOMINATIONS.map(b => [String(b), 0]));

const sumDenominations = (d: Record<string, number>) =>
    MF_BILL_DENOMINATIONS.reduce((s, b) => s + b * (d[String(b)] ?? 0), 0);

// ---------------------------------------------------------------------------
// Open Session Modal
// ---------------------------------------------------------------------------

function OpenSessionModal({ onClose, onOpened, institutionId, cashierId, cashierName }:
    { onClose: () => void; onOpened: () => void; institutionId: string; cashierId: string; cashierName: string }
) {
    const [denoms, setDenoms] = useState<Record<string, number>>(emptyDenominations());
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState('');

    const total = sumDenominations(denoms);

    const handleOpen = async () => {
        setSaving(true);
        setErr('');
        try {
            await openTellerSession(institutionId, cashierId, cashierName, total, denoms);
            onOpened();
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : 'Erreur');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#111827] border border-white/10 rounded-2xl shadow-2xl">
                <div className="sticky top-0 bg-[#111827] border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Banknote className="h-5 w-5 text-emerald-400" />
                        <h2 className="text-white font-semibold">Ouverture de Caisse</h2>
                    </div>
                    <button onClick={onClose}><X className="h-5 w-5 text-gray-400 hover:text-white" /></button>
                </div>
                <div className="p-6 space-y-5">
                    {err && <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3">{err}</p>}
                    <p className="text-sm text-gray-400">Comptez votre fond de caisse en saisissant le nombre de billets par coupure.</p>
                    <BillCounter denominations={denoms} onChange={setDenoms} label="Fond de caisse" />
                    <div className="flex gap-3 pt-2">
                        <button onClick={onClose} className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm hover:bg-white/5">Annuler</button>
                        <button
                            onClick={handleOpen}
                            disabled={saving || total === 0}
                            className="flex-1 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                        >
                            {saving ? 'Ouverture...' : `Ouvrir avec ${fmt(total)}`}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Close Session Modal
// ---------------------------------------------------------------------------

function CloseSessionModal({ session, onClose, onClosed }:
    { session: MFTellerSession; onClose: () => void; onClosed: () => void }
) {
    const [denoms, setDenoms]   = useState<Record<string, number>>(emptyDenominations());
    const [notes, setNotes]     = useState('');
    const [saving, setSaving]   = useState(false);
    const [err, setErr]         = useState('');

    const physicalCash = sumDenominations(denoms);
    // Expected closing = opening + deposits - withdrawals
    const systemBalance = session.openingCash + session.totalDeposits - session.totalWithdrawals;
    const variance      = physicalCash - systemBalance;
    const hasVariance   = Math.abs(variance) > 0.01;

    const handleClose = async () => {
        setSaving(true);
        setErr('');
        try {
            await closeTellerSession(session.id!, physicalCash, denoms, systemBalance, notes || undefined);
            onClosed();
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : 'Erreur');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#111827] border border-white/10 rounded-2xl shadow-2xl">
                <div className="sticky top-0 bg-[#111827] border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-orange-400" />
                        <h2 className="text-white font-semibold">Fermeture de Caisse</h2>
                    </div>
                    <button onClick={onClose}><X className="h-5 w-5 text-gray-400 hover:text-white" /></button>
                </div>
                <div className="p-6 space-y-5">
                    {err && <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3">{err}</p>}

                    {/* Session summary */}
                    <div className="grid grid-cols-3 gap-3 text-xs">
                        {[
                            ['Fond d\'ouverture', fmt(session.openingCash), 'text-white'],
                            ['Total Dépôts', fmt(session.totalDeposits), 'text-emerald-400'],
                            ['Total Retraits', fmt(session.totalWithdrawals), 'text-orange-400'],
                        ].map(([label, value, color]) => (
                            <div key={label as string} className="bg-white/3 border border-white/5 rounded-lg p-3">
                                <p className="text-gray-400">{label}</p>
                                <p className={`font-bold text-sm mt-1 ${color}`}>{value}</p>
                            </div>
                        ))}
                    </div>

                    <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 text-sm">
                        <div className="flex justify-between">
                            <span className="text-gray-400">Solde système attendu</span>
                            <span className="text-blue-400 font-bold">{fmt(systemBalance)}</span>
                        </div>
                    </div>

                    <BillCounter denominations={denoms} onChange={setDenoms} label="Comptage physique de caisse" />

                    {/* Variance */}
                    {physicalCash > 0 && (
                        <div className={`p-3 rounded-lg border text-sm ${
                            !hasVariance ? 'bg-green-500/10 border-green-500/20 text-green-400' :
                            variance > 0  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' :
                            'bg-red-500/10 border-red-500/20 text-red-400'
                        }`}>
                            <div className="flex justify-between font-medium">
                                <span>{!hasVariance ? '✓ Caisse équilibrée' : variance > 0 ? '↑ Excédent' : '↓ Déficit'}</span>
                                <span className="font-bold">{variance > 0 ? '+' : ''}{fmt(variance)}</span>
                            </div>
                            {hasVariance && (
                                <p className="text-xs mt-1 opacity-70">Écart entre physique et système. Saisir un motif ci-dessous.</p>
                            )}
                        </div>
                    )}

                    <div>
                        <label className="block text-xs text-gray-400 mb-1">Notes / Justificatif</label>
                        <textarea
                            value={notes} onChange={e => setNotes(e.target.value)}
                            rows={2} placeholder="Motif d'écart, observations..."
                            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm resize-none focus:outline-none focus:border-violet-400"
                        />
                    </div>

                    <div className="flex gap-3">
                        <button onClick={onClose} className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm hover:bg-white/5">Annuler</button>
                        <button
                            onClick={handleClose}
                            disabled={saving || physicalCash === 0}
                            className="flex-1 py-2 rounded-lg bg-orange-600 text-white text-sm font-medium hover:bg-orange-700 disabled:opacity-50"
                        >
                            {saving ? 'Fermeture...' : 'Clôturer la caisse'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function SessionPage() {
    const { user, profile, loading: authLoading } = useAuth();
    const [activeSession, setActiveSession] = useState<MFTellerSession | null>(null);
    const [sessions, setSessions] = useState<MFTellerSession[]>([]);
    const [showOpen, setShowOpen] = useState(false);
    const [showClose, setShowClose] = useState(false);
    const [loadingHistory, setLoadingHistory] = useState(true);

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const cashierId = user?.uid ?? '';
    const cashierName = profile?.name ?? user?.displayName ?? profile?.businessName ?? 'Guichetier';

    const loadHistory = useCallback(async () => {
        if (!institutionId) return;
        setLoadingHistory(true);
        try {
            const data = await fetchTellerSessions(institutionId, 15);
            setSessions(data);
        } finally {
            setLoadingHistory(false);
        }
    }, [institutionId]);

    useEffect(() => {
        if (!institutionId || !planOk) return;
        const unsub = subscribeActiveTellerSession(institutionId, cashierId, setActiveSession);
        loadHistory();
        return unsub;
    }, [institutionId, planOk, cashierId, loadHistory]);

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    return (
        <div className="space-y-6 p-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <ClipboardList className="h-5 w-5 text-violet-400" />
                    <div>
                        <h1 className="text-lg font-bold text-white">Session de Guichet</h1>
                        <p className="text-xs text-gray-400">Ouverture · Comptage · Clôture de caisse</p>
                    </div>
                </div>
                {!activeSession ? (
                    <button
                        onClick={() => setShowOpen(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm hover:bg-emerald-700"
                    >
                        <Plus className="h-4 w-4" /> Ouvrir la caisse
                    </button>
                ) : (
                    <button
                        onClick={() => setShowClose(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg text-sm hover:bg-orange-700"
                    >
                        <CheckCircle2 className="h-4 w-4" /> Clôturer la caisse
                    </button>
                )}
            </div>

            {/* Active session banner */}
            {activeSession ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                            <h2 className="text-emerald-400 font-semibold text-sm">Session Active</h2>
                        </div>
                        <span className="text-xs text-gray-400">Ouverte à {fmtDate(activeSession.openedAt)}</span>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                        {[
                            { icon: <Banknote className="h-4 w-4 text-white" />, label: 'Fond d\'ouverture', value: fmt(activeSession.openingCash), color: 'text-white' },
                            { icon: <TrendingUp className="h-4 w-4 text-emerald-400" />, label: 'Dépôts', value: fmt(activeSession.totalDeposits), color: 'text-emerald-400' },
                            { icon: <TrendingDown className="h-4 w-4 text-orange-400" />, label: 'Retraits', value: fmt(activeSession.totalWithdrawals), color: 'text-orange-400' },
                            { icon: <ArrowLeftRight className="h-4 w-4 text-blue-400" />, label: 'Virements', value: String(activeSession.totalTransfers ?? 0), color: 'text-blue-400' },
                        ].map(item => (
                            <div key={item.label} className="bg-white/5 border border-white/5 rounded-lg p-3">
                                <div className="flex items-center gap-2 mb-1">
                                    {item.icon}
                                    <p className="text-xs text-gray-400">{item.label}</p>
                                </div>
                                <p className={`font-bold ${item.color}`}>{item.value}</p>
                            </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between text-xs text-gray-400">
                        <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Caissier : {activeSession.cashierName}</span>
                        <span>Solde attendu en caisse : <strong className="text-blue-400">{fmt(activeSession.openingCash + activeSession.totalDeposits - activeSession.totalWithdrawals)}</strong></span>
                    </div>
                </div>
            ) : (
                <div className="rounded-xl border border-white/10 bg-white/3 p-6 text-center space-y-3">
                    <Banknote className="h-10 w-10 text-gray-500 mx-auto" />
                    <p className="text-gray-400 text-sm">Aucune session active. Cliquez "Ouvrir la caisse" pour démarrer.</p>
                </div>
            )}

            {/* Session history */}
            <CollapsibleSection
                title="Historique des Sessions"
                icon={<Clock className="h-4 w-4" />}
                defaultOpen={false}
                badge={
                    sessions.filter(s => s.status === 'closed').length > 0
                        ? <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-gray-300 font-bold">
                            {sessions.filter(s => s.status === 'closed').length}
                          </span>
                        : undefined
                }
            >
                {loadingHistory ? (
                    <p className="text-gray-500 text-sm">Chargement...</p>
                ) : sessions.filter(s => s.status === 'closed').length === 0 ? (
                    <p className="text-gray-500 text-sm">Aucune session clôturée.</p>
                ) : (
                    <div className="rounded-xl border border-white/10 overflow-hidden">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="border-b border-white/10 text-gray-400 text-[10px] uppercase">
                                    <th className="px-4 py-3 text-left">Caissier</th>
                                    <th className="px-4 py-3 text-left">Ouverture</th>
                                    <th className="px-4 py-3 text-left">Fermeture</th>
                                    <th className="px-4 py-3 text-right">Fond ouv.</th>
                                    <th className="px-4 py-3 text-right">Dépôts</th>
                                    <th className="px-4 py-3 text-right">Retraits</th>
                                    <th className="px-4 py-3 text-right">Écart</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sessions.filter(s => s.status === 'closed').map(s => {
                                    const v = s.variance ?? 0;
                                    return (
                                        <tr key={s.id} className="border-b border-white/5 hover:bg-white/3 transition">
                                            <td className="px-4 py-3 text-gray-300">{s.cashierName}</td>
                                            <td className="px-4 py-3 text-gray-400">{fmtDate(s.openedAt)}</td>
                                            <td className="px-4 py-3 text-gray-400">{fmtDate(s.closedAt)}</td>
                                            <td className="px-4 py-3 text-right text-white">{fmt(s.openingCash)}</td>
                                            <td className="px-4 py-3 text-right text-emerald-400">{fmt(s.totalDeposits)}</td>
                                            <td className="px-4 py-3 text-right text-orange-400">{fmt(s.totalWithdrawals)}</td>
                                            <td className={`px-4 py-3 text-right font-bold ${
                                                Math.abs(v) < 0.01 ? 'text-green-400' :
                                                v > 0 ? 'text-emerald-400' : 'text-red-400'
                                            }`}>
                                                {v >= 0 ? '+' : ''}{fmt(v)}
                                                {Math.abs(v) < 0.01 && ' ✓'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </CollapsibleSection>

            {showOpen && (
                <OpenSessionModal
                    onClose={() => setShowOpen(false)}
                    onOpened={() => { setShowOpen(false); loadHistory(); }}
                    institutionId={institutionId}
                    cashierId={cashierId}
                    cashierName={cashierName}
                />
            )}
            {showClose && activeSession && (
                <CloseSessionModal
                    session={activeSession}
                    onClose={() => setShowClose(false)}
                    onClosed={() => { setShowClose(false); loadHistory(); }}
                />
            )}
        </div>
    );
}
