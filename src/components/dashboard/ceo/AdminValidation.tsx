"use client";

import { useEffect, useState } from "react";
import { collection, query, orderBy, onSnapshot, doc, getDoc, updateDoc, increment, serverTimestamp, runTransaction, addDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CheckCircle, Clock, ShieldCheck, User as UserIcon, Loader2, DollarSign } from "lucide-react";

interface PaymentRequest {
    id: string;
    userId: string;
    businessName: string;
    amount: number;
    durationMonths?: number;
    businessType?: string;
    status: 'pending' | 'completed' | 'rejected';
    timestamp: any;
    validatedAt?: any;
    agentId?: string; // We'll fetch this
    agentName?: string; // We'll fetch this
}

export default function AdminValidation() {
    const [requests, setRequests] = useState<PaymentRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [validatingId, setValidatingId] = useState<string | null>(null);

    useEffect(() => {
        const q = query(
            collection(db, "payment_requests"),
            orderBy("timestamp", "desc")
        );

        const unsubscribe = onSnapshot(q, async (snapshot) => {
            const rawRequests = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as PaymentRequest));
            
            // Enrich with agent info
            const enriched = await Promise.all(rawRequests.map(async (req) => {
                if (req.status === 'pending') {
                    try {
                        const userSnap = await getDoc(doc(db, "users", req.userId));
                        if (userSnap.exists()) {
                            const recruitedBy = userSnap.data()?.recruitedBy;
                            if (recruitedBy) {
                                const agentSnap = await getDoc(doc(db, "users", recruitedBy));
                                if (agentSnap.exists()) {
                                    return { 
                                        ...req, 
                                        agentId: recruitedBy, 
                                        agentName: agentSnap.data()?.name || 'Agent Inconnu' 
                                    };
                                }
                            }
                        }
                    } catch (e) {}
                }
                return req;
            }));

            setRequests(enriched);
            setLoading(false);
        });

        return () => unsubscribe();
    }, []);

    const handleValidate = async (req: PaymentRequest) => {
        if (!confirm(`Confirmer le paiement de ${req.amount}$ pour ${req.businessName} ?`)) return;
        
        setValidatingId(req.id);
        try {
            await runTransaction(db, async (transaction) => {
                const reqRef = doc(db, "payment_requests", req.id);
                const userRef = doc(db, "users", req.userId);
                
                // 1. Get Merchant User to check validity
                const userSnap = await transaction.get(userRef);
                if (!userSnap.exists()) throw new Error("Client introuvable");
                
                const userData = userSnap.data();
                
                // 2. Extend subscription based on businessType
                const updateData: any = {
                    status: 'ABONNEMENT ACTIF',
                    isApproved: true,
                    subscriptionStatus: 'active',
                    isPaid: true,
                    paymentStatus: 'paid'
                };

                if (req.businessType === 'school' && req.durationMonths) {
                    const currentExpires = userData.subscriptionExpiresAt?.toDate() || new Date();
                    const newExpires = new Date(Math.max(currentExpires.getTime(), new Date().getTime()));
                    newExpires.setMonth(newExpires.getMonth() + req.durationMonths);
                    updateData.subscriptionExpiresAt = newExpires;
                } else {
                    // Standard logic (could be 1 month)
                    const newExpires = new Date();
                    newExpires.setMonth(newExpires.getMonth() + (req.durationMonths || 1));
                    updateData.subscriptionExpiresAt = newExpires;
                }

                transaction.update(userRef, updateData);

                // 3. Update the request status
                transaction.update(reqRef, {
                    status: 'completed',
                    validatedAt: serverTimestamp()
                });

                // 4. Handle Agent Commission (5%)
                if (req.agentId || userData.recruitedBy) {
                    const agentUid = req.agentId || userData.recruitedBy;
                    const commission = req.amount * 0.05;
                    const agentRef = doc(db, "users", agentUid);
                    
                    transaction.update(agentRef, {
                        solde_actuel: increment(commission),
                        gains_totaux: increment(commission)
                    });

                    // Log commission transaction
                    const commissionRef = doc(collection(db, "transactions"));
                    transaction.set(commissionRef, {
                        type: 'type_subscription_commission_agent',
                        amount: commission,
                        userId: agentUid,
                        description: `Commission (5%) - Activation ${req.businessName}`,
                        status: 'COMPLETED',
                        timestamp: serverTimestamp()
                    });
                }

                // 5. General Accounting / Sales Log (Company Revenue)
                const revRef = doc(collection(db, "transactions"));
                transaction.set(revRef, {
                    type: 'type_subscription_payment',
                    amount: req.amount,
                    userId: req.userId,
                    description: `Paiement Licence - ${req.businessName}`,
                    status: 'COMPLETED',
                    timestamp: serverTimestamp()
                });
            });

            alert("Paiement validé avec succès !");
        } catch (error: any) {
            console.error("Validation error:", error);
            alert("Erreur: " + error.message);
        } finally {
            setValidatingId(null);
        }
    };

    if (loading) return <div className="flex justify-center p-12"><Loader2 className="animate-spin text-blue-500 w-8 h-8" /></div>;

    const pending = requests.filter(r => r.status === 'pending');
    const completed = requests.filter(r => r.status === 'completed');

    return (
        <div className="space-y-12">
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
                            <div key={req.id} className="bg-[#0A192F] p-6 rounded-2xl border border-[#F59E0B]/20 flex flex-col md:flex-row gap-6 justify-between items-center group hover:border-[#F59E0B]/50 transition-all">
                                <div className="flex-1">
                                    <div className="flex items-center gap-3 mb-2">
                                        <h3 className="text-lg font-black text-white uppercase tracking-tight">{req.businessName}</h3>
                                        <span className="bg-[#F59E0B]/10 text-[#F59E0B] text-[10px] font-black uppercase px-2 py-1 rounded-md tracking-widest border border-[#F59E0B]/20">
                                            {req.businessType || 'Standard'} - {req.durationMonths ? `${req.durationMonths} Mois` : ''}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-6 text-sm">
                                        <div className="flex items-center gap-2 text-gray-400">
                                            <Clock size={16} /> {req.timestamp?.toDate().toLocaleString()}
                                        </div>
                                        {req.agentName && (
                                            <div className="flex items-center gap-2 text-blue-400">
                                                <UserIcon size={16} /> Par: {req.agentName}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-6 w-full md:w-auto">
                                    <div className="text-right flex-1 md:flex-none">
                                        <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mb-1">Montant</p>
                                        <p className="text-2xl font-black text-white flex items-center gap-1 justify-end">
                                            {req.amount}<DollarSign size={20} className="text-[#F59E0B]" />
                                        </p>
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
                                        <span className="text-[10px] bg-blue-500/10 text-blue-400 px-2 py-1 rounded uppercase tracking-widest font-black">
                                            {req.businessType || 'N/A'} {req.durationMonths ? `(${req.durationMonths}m)` : ''}
                                        </span>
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
