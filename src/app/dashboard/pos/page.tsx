"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import {
    POSSession,
    subscribeActivePOSSessions,
    fetchPOSSessions,
    openPOSSession,
    closePOSSession,
    getMerchantPlan,
} from "@/lib/firebase";
import {
    Monitor,
    Plus,
    CheckCircle2,
    Clock,
    DollarSign,
    ShoppingBag,
    X,
    Loader2,
    Lock,
    Unlock,
    BarChart3,
    AlertCircle,
} from "lucide-react";
import NewSaleModal from "@/components/dashboard/NewSaleModal";

// ─── Open POS Modal ────────────────────────────────────────────────────────────
function OpenPOSModal({
    merchantId,
    cashierId,
    cashierName,
    onClose,
    onOpened,
}: {
    merchantId: string;
    cashierId: string;
    cashierName: string;
    onClose: () => void;
    onOpened: (id: string) => void;
}) {
    const [posLabel, setPosLabel] = useState("");
    const [openingFloat, setOpeningFloat] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleOpen = async () => {
        if (!posLabel.trim()) { setError("Donnez un nom à cette caisse (ex: Caisse 1)."); return; }
        const float = parseFloat(openingFloat) || 0;
        setLoading(true);
        try {
            const id = await openPOSSession(merchantId, cashierId, cashierName, posLabel.trim(), float);
            onOpened(id);
        } catch (e: any) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
            <div className="bg-[#0D1B2E] border border-emerald-500/20 rounded-[2rem] p-8 w-full max-w-md space-y-6 shadow-2xl animate-in zoom-in duration-300">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center border border-emerald-500/20">
                            <Unlock className="text-emerald-400" size={20} />
                        </div>
                        <h2 className="text-xl font-black text-white uppercase tracking-tight">Ouvrir une Caisse</h2>
                    </div>
                    <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors"><X size={20} /></button>
                </div>

                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 flex items-center gap-2 text-red-400 text-sm font-bold">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}

                <div className="space-y-4">
                    <div>
                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Nom / Numéro de Caisse</label>
                        <input
                            type="text"
                            autoFocus
                            placeholder="Ex: Caisse 1, Caisse Entrée..."
                            value={posLabel}
                            onChange={e => setPosLabel(e.target.value)}
                            className="w-full bg-[#112240] border-2 border-blue-900/30 rounded-xl px-4 py-3 text-white font-bold focus:border-emerald-500 focus:outline-none transition-all"
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Fond de Caisse (USD)</label>
                        <input
                            type="number"
                            min={0}
                            placeholder="0.00"
                            value={openingFloat}
                            onChange={e => setOpeningFloat(e.target.value)}
                            className="w-full bg-[#112240] border-2 border-blue-900/30 rounded-xl px-4 py-3 text-white font-bold focus:border-emerald-500 focus:outline-none transition-all"
                        />
                    </div>
                    <div className="bg-[#112240] rounded-xl p-4 border border-blue-900/20">
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Caissier</p>
                        <p className="text-white font-black text-sm">{cashierName}</p>
                    </div>
                </div>

                <button
                    onClick={handleOpen}
                    disabled={loading}
                    className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-black py-4 rounded-2xl flex items-center justify-center gap-2 uppercase tracking-widest text-sm transition-all disabled:opacity-50"
                >
                    {loading ? <Loader2 className="animate-spin" size={20} /> : <Unlock size={20} />}
                    Ouvrir la Session
                </button>
            </div>
        </div>
    );
}

// ─── Close POS Modal ───────────────────────────────────────────────────────────
function ClosePOSModal({
    session,
    onClose,
    onClosed,
}: {
    session: POSSession;
    onClose: () => void;
    onClosed: () => void;
}) {
    const [closingFloat, setClosingFloat] = useState("");
    const [notes, setNotes] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const expectedCash = (session.openingFloat ?? 0) + (session.totalCash ?? session.totalSales ?? 0);
    const closing = parseFloat(closingFloat) || 0;
    const diff = closing - expectedCash;

    const handleClose = async () => {
        setLoading(true);
        try {
            await closePOSSession(session.id!, closing, notes);
            onClosed();
        } catch (e: any) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4">
            <div className="bg-[#0D1B2E] border border-red-500/20 rounded-[2rem] p-8 w-full max-w-md space-y-6 shadow-2xl animate-in zoom-in duration-300">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-red-500/10 rounded-xl flex items-center justify-center border border-red-500/20">
                            <Lock className="text-red-400" size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-white uppercase tracking-tight">Fermer la Caisse</h2>
                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">{session.posLabel}</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors"><X size={20} /></button>
                </div>

                {/* Session summary */}
                <div className="bg-[#112240] rounded-2xl p-5 border border-blue-900/20 grid grid-cols-3 gap-4 text-center">
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Fond Initial</p>
                        <p className="text-lg font-black text-white">${session.openingFloat?.toFixed(2)}</p>
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Ventes</p>
                        <p className="text-lg font-black text-emerald-400">${(session.totalSales ?? 0).toFixed(2)}</p>
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Transactions</p>
                        <p className="text-lg font-black text-white">{session.salesCount ?? 0}</p>
                    </div>
                </div>

                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 flex items-center gap-2 text-red-400 text-sm font-bold">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}

                <div className="space-y-4">
                    <div>
                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Espèces en Caisse (USD)</label>
                        <input
                            type="number"
                            autoFocus
                            min={0}
                            placeholder="0.00"
                            value={closingFloat}
                            onChange={e => setClosingFloat(e.target.value)}
                            className="w-full bg-[#112240] border-2 border-blue-900/30 rounded-xl px-4 py-3 text-white font-bold focus:border-red-400 focus:outline-none transition-all"
                        />
                        {closingFloat && (
                            <p className={`text-xs font-bold mt-2 ${diff >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                {diff >= 0 ? `Excédent : +$${diff.toFixed(2)}` : `Manque : -$${Math.abs(diff).toFixed(2)}`}
                                <span className="text-gray-500 ml-2">(attendu : ${expectedCash.toFixed(2)})</span>
                            </p>
                        )}
                    </div>
                    <div>
                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Notes (optionnel)</label>
                        <textarea
                            rows={2}
                            placeholder="Observations, incidents..."
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            className="w-full bg-[#112240] border-2 border-blue-900/30 rounded-xl px-4 py-3 text-white font-medium resize-none focus:border-red-400 focus:outline-none transition-all text-sm"
                        />
                    </div>
                </div>

                <button
                    onClick={handleClose}
                    disabled={loading || !closingFloat}
                    className="w-full bg-red-500 hover:bg-red-400 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 uppercase tracking-widest text-sm transition-all disabled:opacity-50"
                >
                    {loading ? <Loader2 className="animate-spin" size={20} /> : <Lock size={20} />}
                    Fermer & Générer Rapport
                </button>
            </div>
        </div>
    );
}

// ─── Main POS Page ─────────────────────────────────────────────────────────────
export default function POSPage() {
    const { profile } = useAuth();
    const merchantId = profile?.uid ?? "";
    const plan = profile ? getMerchantPlan(profile) : "standard";

    const [activeSessions, setActiveSessions] = useState<POSSession[]>([]);
    const [history, setHistory] = useState<POSSession[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(true);
    const [showOpenModal, setShowOpenModal] = useState(false);
    const [closingSession, setClosingSession] = useState<POSSession | null>(null);
    const [saleSession, setSaleSession] = useState<POSSession | null>(null);
    const [tab, setTab] = useState<'active' | 'history'>('active');

    useEffect(() => {
        if (!merchantId) return;
        const unsub = subscribeActivePOSSessions(merchantId, setActiveSessions);
        return () => unsub();
    }, [merchantId]);

    const loadHistory = useCallback(async () => {
        if (!merchantId) return;
        setLoadingHistory(true);
        try {
            const all = await fetchPOSSessions(merchantId, 30);
            setHistory(all.filter(s => s.status === 'closed'));
        } finally {
            setLoadingHistory(false);
        }
    }, [merchantId]);

    useEffect(() => { if (tab === 'history') loadHistory(); }, [tab, loadHistory]);

    if (plan !== 'supermarket' && profile?.businessType !== 'supermarket') {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 text-center">
                <div className="w-20 h-20 bg-emerald-500/10 rounded-3xl flex items-center justify-center border border-emerald-500/20">
                    <Monitor className="text-emerald-400" size={36} />
                </div>
                <div>
                    <h2 className="text-2xl font-black text-white uppercase">Module Multi-Caisses</h2>
                    <p className="text-gray-400 text-sm mt-2">Disponible avec le <span className="text-emerald-400 font-black">Pack Supermarket ($30/mois)</span></p>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-4xl font-black text-white tracking-tighter uppercase italic flex items-center gap-3">
                        <Monitor className="text-emerald-400" size={32} />
                        Multi-<span className="text-emerald-400">Caisses</span>
                    </h1>
                    <p className="text-gray-400 text-sm mt-1 font-medium">Gérez plusieurs points de vente simultanément</p>
                </div>
                <button
                    onClick={() => setShowOpenModal(true)}
                    className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-black px-6 py-3 rounded-2xl uppercase tracking-widest text-xs transition-all active:scale-95 shadow-lg shadow-emerald-900/20"
                >
                    <Plus size={16} /> Ouvrir une Caisse
                </button>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-2 bg-[#112240] rounded-2xl p-1.5 w-fit border border-blue-900/30">
                {(['active', 'history'] as const).map(t => (
                    <button
                        key={t}
                        onClick={() => setTab(t)}
                        className={`px-5 py-2 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${tab === t ? 'bg-emerald-500 text-black' : 'text-gray-400 hover:text-white'}`}
                    >
                        {t === 'active' ? `Caisses Ouvertes (${activeSessions.length})` : 'Historique'}
                    </button>
                ))}
            </div>

            {/* Active sessions */}
            {tab === 'active' && (
                <div className="space-y-4">
                    {activeSessions.length === 0 ? (
                        <div className="bg-[#112240] border border-blue-900/20 rounded-[2rem] p-12 text-center space-y-4">
                            <Monitor className="mx-auto text-gray-600" size={48} />
                            <p className="text-gray-500 font-black uppercase tracking-widest text-sm">Aucune caisse ouverte</p>
                            <p className="text-gray-600 text-xs font-medium">Cliquez sur "Ouvrir une Caisse" pour démarrer une session.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                            {activeSessions.map(session => (
                                <div key={session.id} className="bg-[#112240] border border-emerald-500/20 rounded-[2rem] p-6 space-y-5 hover:border-emerald-500/40 transition-all shadow-lg shadow-emerald-900/10">
                                    {/* Session header */}
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center border border-emerald-500/20">
                                                <Monitor className="text-emerald-400" size={18} />
                                            </div>
                                            <div>
                                                <p className="font-black text-white text-sm uppercase tracking-tight">{session.posLabel}</p>
                                                <p className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                                                    <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full inline-block animate-pulse" />
                                                    En cours
                                                </p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <span className="text-[10px] bg-emerald-500/10 text-emerald-400 px-2 py-1 rounded-lg font-black uppercase border border-emerald-500/20">
                                                Ouverte
                                            </span>
                                        </div>
                                    </div>

                                    {/* Stats */}
                                    <div className="grid grid-cols-3 gap-3">
                                        <div className="bg-[#0A192F] rounded-xl p-3 text-center border border-blue-900/20">
                                            <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mb-1">Fond</p>
                                            <p className="text-sm font-black text-white">${session.openingFloat?.toFixed(0)}</p>
                                        </div>
                                        <div className="bg-[#0A192F] rounded-xl p-3 text-center border border-blue-900/20">
                                            <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mb-1">Ventes</p>
                                            <p className="text-sm font-black text-emerald-400">${(session.totalSales ?? 0).toFixed(0)}</p>
                                        </div>
                                        <div className="bg-[#0A192F] rounded-xl p-3 text-center border border-blue-900/20">
                                            <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mb-1">Txns</p>
                                            <p className="text-sm font-black text-white">{session.salesCount ?? 0}</p>
                                        </div>
                                    </div>

                                    {/* Caissier */}
                                    <div className="flex items-center gap-2 text-xs text-gray-400">
                                        <Clock size={12} /> Caissier : <span className="font-black text-gray-300">{session.cashierName}</span>
                                    </div>

                                    {/* Actions */}
                                    <div className="flex gap-3">
                                        <button
                                            onClick={() => setSaleSession(session)}
                                            className="flex-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-black py-2.5 rounded-xl text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all border border-emerald-500/20"
                                        >
                                            <ShoppingBag size={14} /> Vendre
                                        </button>
                                        <button
                                            onClick={() => setClosingSession(session)}
                                            className="flex-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 font-black py-2.5 rounded-xl text-xs uppercase tracking-widest flex items-center justify-center gap-2 transition-all border border-red-500/20"
                                        >
                                            <Lock size={14} /> Fermer
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* History */}
            {tab === 'history' && (
                <div className="bg-[#112240] rounded-[2rem] border border-blue-900/20 overflow-hidden">
                    {loadingHistory ? (
                        <div className="flex justify-center p-12"><Loader2 className="animate-spin text-emerald-400" size={32} /></div>
                    ) : history.length === 0 ? (
                        <div className="p-12 text-center">
                            <BarChart3 className="mx-auto text-gray-600 mb-4" size={40} />
                            <p className="text-gray-500 font-black uppercase tracking-widest text-sm">Aucune session fermée</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-blue-900/20 text-gray-500 text-[10px] uppercase font-black tracking-widest">
                                        <th className="px-5 py-4">Caisse</th>
                                        <th className="px-5 py-4">Caissier</th>
                                        <th className="px-5 py-4">Ouverture</th>
                                        <th className="px-5 py-4">Fermeture</th>
                                        <th className="px-5 py-4">Fond Init.</th>
                                        <th className="px-5 py-4">Ventes</th>
                                        <th className="px-5 py-4">Txns</th>
                                        <th className="px-5 py-4">Fond Clôt.</th>
                                        <th className="px-5 py-4">Écart</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.map(s => {
                                        const expected = (s.openingFloat ?? 0) + (s.totalCash ?? s.totalSales ?? 0);
                                        const ecart = (s.closingFloat ?? 0) - expected;
                                        return (
                                            <tr key={s.id} className="border-b border-blue-900/10 hover:bg-white/5 transition-colors text-sm">
                                                <td className="px-5 py-3 font-black text-white uppercase">{s.posLabel}</td>
                                                <td className="px-5 py-3 text-gray-300 font-medium">{s.cashierName}</td>
                                                <td className="px-5 py-3 text-gray-400 font-medium text-xs">{s.openedAt?.toDate?.()?.toLocaleString('fr-FR') ?? '-'}</td>
                                                <td className="px-5 py-3 text-gray-400 font-medium text-xs">{s.closedAt?.toDate?.()?.toLocaleString('fr-FR') ?? '-'}</td>
                                                <td className="px-5 py-3 font-black text-white">${(s.openingFloat ?? 0).toFixed(2)}</td>
                                                <td className="px-5 py-3 font-black text-emerald-400">${(s.totalSales ?? 0).toFixed(2)}</td>
                                                <td className="px-5 py-3 font-black text-white">{s.salesCount ?? 0}</td>
                                                <td className="px-5 py-3 font-black text-white">${(s.closingFloat ?? 0).toFixed(2)}</td>
                                                <td className="px-5 py-3">
                                                    <span className={`text-xs font-black px-2 py-1 rounded-lg ${ecart >= 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                                                        {ecart >= 0 ? '+' : ''}{ecart.toFixed(2)}
                                                    </span>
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

            {/* Modals */}
            {showOpenModal && profile && (
                <OpenPOSModal
                    merchantId={merchantId}
                    cashierId={profile.uid}
                    cashierName={profile.businessName || profile.name || 'Caissier'}
                    onClose={() => setShowOpenModal(false)}
                    onOpened={() => setShowOpenModal(false)}
                />
            )}

            {closingSession && (
                <ClosePOSModal
                    session={closingSession}
                    onClose={() => setClosingSession(null)}
                    onClosed={() => setClosingSession(null)}
                />
            )}

            {saleSession && (
                <NewSaleModal
                    merchantId={merchantId}
                    onClose={() => setSaleSession(null)}
                    onSuccess={() => setSaleSession(null)}
                />
            )}
        </div>
    );
}
