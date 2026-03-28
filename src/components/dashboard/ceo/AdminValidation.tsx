"use client";

import { useEffect, useState } from "react";
import {
    collection,
    query,
    orderBy,
    onSnapshot,
    doc,
    getDoc,
    getDocs,
    where,
    limit,
    runTransaction,
    serverTimestamp,
} from "firebase/firestore";
import {
    db,
    distributeGains,
    getSubscriptionDiscounts,
    saveSubscriptionDiscounts,
    DEFAULT_DISCOUNT_TIERS,
    type SubscriptionDiscountTier,
} from "@/lib/firebase";
import {
    CheckCircle,
    Clock,
    ShieldCheck,
    User as UserIcon,
    Loader2,
    DollarSign,
    Tag,
    Save,
    RotateCcw,
    TrendingUp,
    Coins,
} from "lucide-react";

interface PaymentRequest {
    id: string;
    userId: string;
    businessName: string;
    amount: number;
    durationMonths?: number;
    businessType?: string;
    /** 'upgrade' for plan upgrades, undefined/absent for regular subscriptions */
    requestType?: 'upgrade';
    newPlan?: string;
    creditAmount?: number;
    grossAmount?: number;
    discountPercent?: number;
    status: 'pending' | 'completed' | 'rejected';
    timestamp: any;
    validatedAt?: any;
    agentId?: string;
    agentName?: string;
}

export default function AdminValidation() {
    const [requests,    setRequests]    = useState<PaymentRequest[]>([]);
    const [loading,     setLoading]     = useState(true);
    const [validatingId, setValidatingId] = useState<string | null>(null);

    // ── Discount config state ──
    const [discounts,        setDiscounts]        = useState<SubscriptionDiscountTier[]>(DEFAULT_DISCOUNT_TIERS);
    const [discountDraft,    setDiscountDraft]    = useState<SubscriptionDiscountTier[]>(DEFAULT_DISCOUNT_TIERS);
    const [savingDiscounts,  setSavingDiscounts]  = useState(false);
    const [discountSaved,    setDiscountSaved]    = useState(false);

    // Load payment requests
    useEffect(() => {
        const q = query(collection(db, "payment_requests"), orderBy("timestamp", "desc"));
        const unsubscribe = onSnapshot(q, async (snapshot) => {
            const rawRequests = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as PaymentRequest));
            const enriched = await Promise.all(rawRequests.map(async (req) => {
                if (req.status === 'pending') {
                    try {
                        const userSnap = await getDoc(doc(db, "users", req.userId));
                        if (userSnap.exists()) {
                            const recruitedBy = userSnap.data()?.recruitedBy;
                            if (recruitedBy) {
                                const agentSnap = await getDoc(doc(db, "users", recruitedBy));
                                if (agentSnap.exists()) {
                                    return { ...req, agentId: recruitedBy, agentName: agentSnap.data()?.name || 'Agent Inconnu' };
                                }
                            }
                        }
                    } catch { /* ignore */ }
                }
                return req;
            }));
            setRequests(enriched);
            setLoading(false);
        });
        return () => unsubscribe();
    }, []);

    // Load discount config
    useEffect(() => {
        getSubscriptionDiscounts().then(tiers => {
            setDiscounts(tiers);
            setDiscountDraft(tiers);
        }).catch(() => {});
    }, []);

    const handleValidate = async (req: PaymentRequest) => {
        const label = req.requestType === 'upgrade'
            ? `Confirmer l'UPGRADE de ${req.businessType?.toUpperCase()} → ${req.newPlan?.toUpperCase()} pour ${req.businessName} (${req.amount}$) ?`
            : `Confirmer le paiement de ${req.amount}$ pour ${req.businessName} ?`;
        if (!confirm(label)) return;

        setValidatingId(req.id);
        try {
            await runTransaction(db, async (transaction) => {
                const reqRef  = doc(db, "payment_requests", req.id);
                const userRef = doc(db, "users", req.userId);

                const userSnap = await transaction.get(userRef);
                if (!userSnap.exists()) throw new Error("Client introuvable");
                const userData = userSnap.data();

                const months = req.durationMonths || 1;

                let newExpires: Date;
                const userUpdate: Record<string, unknown> = {
                    status: 'ABONNEMENT ACTIF',
                    isApproved: true,
                    subscriptionStatus: 'active',
                    isPaid: true,
                    paymentStatus: 'paid',
                };

                if (req.requestType === 'upgrade') {
                    // Upgrade: new plan starts today, expiry = today + months
                    newExpires = new Date();
                    newExpires.setMonth(newExpires.getMonth() + months);
                    userUpdate.plan_type          = req.newPlan;
                    userUpdate.selectedPlan       = req.newPlan;
                    userUpdate.pendingUpgradePlan = null;
                } else {
                    // Regular renewal: extend from current expiry if still active
                    const currentExpires = userData.subscriptionExpiresAt?.toDate() || new Date();
                    newExpires = new Date(Math.max(currentExpires.getTime(), new Date().getTime()));
                    newExpires.setMonth(newExpires.getMonth() + months);
                }

                userUpdate.subscriptionExpiresAt = newExpires;
                transaction.update(userRef, userUpdate);

                transaction.update(reqRef, {
                    status: 'completed',
                    validatedAt: serverTimestamp(),
                });
            });

            const userRefAfter  = doc(db, "users", req.userId);
            const userSnapAfter = await getDoc(userRefAfter);
            const ud = userSnapAfter.exists() ? userSnapAfter.data() : {};
            const agentUid  = (req.agentId || ud.recruitedBy) as string | undefined;
            const city      = (ud.city as string) || "Unknown";

            // Réabonnement = client déjà approuvé ET abonnement déjà expiré ou actif
            // (toute validation après la première est un réabonnement)
            const isRenewal = !!(ud.isPaid === true || ud.isApproved === true);

            const directorsSnap = await getDocs(query(
                collection(db, "users"),
                where("role", "==", "director"),
                where("assignedCity", "==", city),
                limit(1)
            ));
            const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

            await distributeGains(agentUid || null, directorId || null, req.userId, req.businessName, city, req.amount, isRenewal);
            alert("Paiement validé avec succès !");
        } catch (error: any) {
            console.error("Validation error:", error);
            alert("Erreur: " + error.message);
        } finally {
            setValidatingId(null);
        }
    };

    const handleSaveDiscounts = async () => {
        setSavingDiscounts(true);
        try {
            await saveSubscriptionDiscounts(discountDraft);
            setDiscounts(discountDraft);
            setDiscountSaved(true);
            setTimeout(() => setDiscountSaved(false), 3000);
        } catch (e: any) {
            alert("Erreur: " + e.message);
        } finally {
            setSavingDiscounts(false);
        }
    };

    const handleResetDiscounts = () => {
        setDiscountDraft(DEFAULT_DISCOUNT_TIERS);
    };

    const updateDraftPercent = (months: number, value: string) => {
        const pct = Math.min(100, Math.max(0, parseFloat(value) || 0));
        setDiscountDraft(prev => prev.map(t => t.months === months ? { ...t, discountPercent: pct } : t));
    };

    const isDirty = JSON.stringify(discountDraft) !== JSON.stringify(discounts);

    if (loading) return <div className="flex justify-center p-12"><Loader2 className="animate-spin text-blue-500 w-8 h-8" /></div>;

    const pending   = requests.filter(r => r.status === 'pending');
    const completed = requests.filter(r => r.status === 'completed');

    return (
        <div className="space-y-12">

            {/* ── Panneau CEO : configuration des remises ── */}
            <section className="bg-[#112240] rounded-[2rem] p-8 border border-[#F59E0B]/30 shadow-xl">
                <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
                    <h2 className="text-xl font-black text-white flex items-center gap-3">
                        <Tag className="text-[#F59E0B]" />
                        Remises Multi-Mois (CEO)
                    </h2>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={handleResetDiscounts}
                            className="flex items-center gap-2 text-xs font-black text-gray-400 uppercase tracking-widest hover:text-white transition-colors"
                        >
                            <RotateCcw size={14} /> Réinitialiser
                        </button>
                        <button
                            onClick={handleSaveDiscounts}
                            disabled={savingDiscounts || !isDirty}
                            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${discountSaved ? 'bg-green-500 text-white' : isDirty ? 'bg-[#F59E0B] text-black hover:bg-[#E67E00]' : 'bg-blue-900/20 text-gray-500 cursor-not-allowed'}`}
                        >
                            {savingDiscounts ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            {discountSaved ? 'Sauvegardé !' : 'Sauvegarder'}
                        </button>
                    </div>
                </div>

                <p className="text-gray-400 text-xs font-medium mb-6 max-w-xl">
                    Fixez le pourcentage de réduction appliqué automatiquement lorsqu'un client paie plusieurs mois d'un coup.
                    La remise s'applique à tous les plans (Standard, Business, Industry, École, AVEC).
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {discountDraft.map(tier => (
                        <div key={tier.months} className="bg-[#0A192F] rounded-2xl p-5 border border-blue-900/20">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-3">
                                {tier.months === 1 ? '1 Mois' : tier.months === 3 ? '3 Mois' : tier.months === 6 ? '6 Mois' : '12 Mois'}
                            </p>
                            <div className="flex items-center gap-2">
                                <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={1}
                                    value={tier.discountPercent}
                                    onChange={e => updateDraftPercent(tier.months, e.target.value)}
                                    className="w-full bg-[#112240] border-2 border-blue-900/30 rounded-xl px-3 py-2 text-white font-black text-lg focus:border-[#F59E0B] focus:outline-none transition-all text-center"
                                />
                                <span className="text-[#F59E0B] font-black text-lg">%</span>
                            </div>
                            {tier.discountPercent === 0 && (
                                <p className="text-[10px] text-gray-600 font-bold mt-2 text-center">Aucune remise</p>
                            )}
                            {tier.discountPercent > 0 && (
                                <p className="text-[10px] text-green-400 font-bold mt-2 text-center">-{tier.discountPercent}% appliqué</p>
                            )}
                        </div>
                    ))}
                </div>
            </section>

            {/* ── Demandes en attente ── */}
            <section className="bg-[#112240] rounded-[2rem] p-8 border border-blue-900/40 shadow-xl">
                <h2 className="text-xl font-black text-white flex items-center gap-3 mb-6">
                    <Clock className="text-[#F59E0B]" />
                    En Attente de Validation ({pending.length})
                </h2>

                {pending.length === 0 ? (
                    <div className="text-center p-8 bg-[#0A192F] rounded-2xl border border-blue-900/20 text-gray-500">
                        Aucune demande en attente.
                    </div>
                ) : (
                    <div className="grid gap-4">
                        {pending.map(req => (
                            <div key={req.id} className={`bg-[#0A192F] p-6 rounded-2xl border flex flex-col md:flex-row gap-6 justify-between items-center group transition-all ${req.requestType === 'upgrade' ? 'border-violet-500/30 hover:border-violet-500/60' : 'border-[#F59E0B]/20 hover:border-[#F59E0B]/50'}`}>
                                <div className="flex-1">
                                    <div className="flex items-center gap-3 mb-2 flex-wrap">
                                        <h3 className="text-lg font-black text-white uppercase tracking-tight">{req.businessName}</h3>
                                        {req.requestType === 'upgrade' ? (
                                            <span className="bg-violet-500/10 text-violet-400 text-[10px] font-black uppercase px-2 py-1 rounded-md tracking-widest border border-violet-500/20 flex items-center gap-1">
                                                <TrendingUp size={10} /> Upgrade {req.businessType?.toUpperCase()} → {req.newPlan?.toUpperCase()}
                                            </span>
                                        ) : (
                                            <span className="bg-[#F59E0B]/10 text-[#F59E0B] text-[10px] font-black uppercase px-2 py-1 rounded-md tracking-widest border border-[#F59E0B]/20">
                                                {req.businessType || 'Standard'}
                                            </span>
                                        )}
                                        {req.durationMonths && (
                                            <span className="bg-blue-500/10 text-blue-400 text-[10px] font-black uppercase px-2 py-1 rounded-md tracking-widest border border-blue-500/20">
                                                {req.durationMonths} mois
                                            </span>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-6 text-sm flex-wrap">
                                        <div className="flex items-center gap-2 text-gray-400">
                                            <Clock size={16} /> {req.timestamp?.toDate().toLocaleString()}
                                        </div>
                                        {req.agentName && (
                                            <div className="flex items-center gap-2 text-blue-400">
                                                <UserIcon size={16} /> Par : {req.agentName}
                                            </div>
                                        )}
                                    </div>
                                    {req.requestType === 'upgrade' && (req.creditAmount ?? 0) > 0 && (
                                        <div className="mt-3 flex items-center gap-3 text-[11px] flex-wrap">
                                            <span className="text-gray-400 flex items-center gap-1">
                                                Brut : <span className="font-black text-gray-300">${req.grossAmount}</span>
                                            </span>
                                            <span className="text-green-400 flex items-center gap-1">
                                                <Coins size={11} /> Crédit prorata : -${req.creditAmount}
                                            </span>
                                            {(req.discountPercent ?? 0) > 0 && (
                                                <span className="text-[#F59E0B] font-bold">Remise {req.discountPercent}% incluse</span>
                                            )}
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-6 w-full md:w-auto">
                                    <div className="text-right flex-1 md:flex-none">
                                        <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">À encaisser</p>
                                        <p className="text-2xl font-black text-white flex items-center gap-1 justify-end">
                                            {req.amount}<DollarSign size={20} className="text-[#F59E0B]" />
                                        </p>
                                        {req.durationMonths && req.durationMonths > 1 && (
                                            <p className="text-[10px] text-gray-500 font-bold">
                                                ≈ ${(req.amount / req.durationMonths).toFixed(2)}/mois
                                            </p>
                                        )}
                                    </div>
                                    <button
                                        onClick={() => handleValidate(req)}
                                        disabled={validatingId === req.id}
                                        className="bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black px-6 py-4 rounded-xl transition-all shadow-lg shadow-teal-900/20 flex items-center gap-2 uppercase tracking-widest text-xs disabled:opacity-50"
                                    >
                                        {validatingId === req.id ? <Loader2 className="animate-spin w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
                                        Valider
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* ── Historique ── */}
            <section className="bg-[#112240]/40 rounded-[2rem] p-8 border border-blue-900/20">
                <h2 className="text-xl font-black text-white flex items-center gap-3 mb-6">
                    <CheckCircle className="text-green-500" />
                    Historique des Validations
                </h2>

                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="border-b border-blue-900/20 text-gray-500 text-[10px] uppercase font-black tracking-widest">
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3">Client</th>
                                <th className="px-4 py-3">Pack</th>
                                <th className="px-4 py-3">Durée</th>
                                <th className="px-4 py-3">Montant</th>
                                <th className="px-4 py-3 text-right">Statut</th>
                            </tr>
                        </thead>
                        <tbody>
                            {completed.map(req => (
                                <tr key={req.id} className="border-b border-blue-900/10 hover:bg-white/5 transition-colors">
                                    <td className="px-4 py-3 text-sm text-gray-400 font-medium">
                                        {req.validatedAt?.toDate().toLocaleDateString() || req.timestamp?.toDate().toLocaleDateString()}
                                    </td>
                                    <td className="px-4 py-3 text-sm font-bold text-white uppercase tracking-tight">{req.businessName}</td>
                                    <td className="px-4 py-3">
                                        {req.requestType === 'upgrade' ? (
                                            <span className="text-[10px] bg-violet-500/10 text-violet-400 px-2 py-1 rounded uppercase tracking-widest font-black flex items-center gap-1 w-fit">
                                                <TrendingUp size={10} /> {req.businessType} → {req.newPlan}
                                            </span>
                                        ) : (
                                            <span className="text-[10px] bg-blue-500/10 text-blue-400 px-2 py-1 rounded uppercase tracking-widest font-black">
                                                {req.businessType || 'N/A'}
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-sm text-gray-300 font-bold">
                                        {req.durationMonths ? `${req.durationMonths} mois` : '1 mois'}
                                    </td>
                                    <td className="px-4 py-3 font-black text-white">{req.amount}$</td>
                                    <td className="px-4 py-3 text-right">
                                        <span className="text-[10px] bg-green-500/10 text-green-400 px-2 py-1 rounded uppercase tracking-widest font-black border border-green-500/20">
                                            Validé
                                        </span>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}
