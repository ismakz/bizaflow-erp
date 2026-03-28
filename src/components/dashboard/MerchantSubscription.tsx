"use client";

import { useState } from "react";
import { CreditCard, Rocket, Calendar, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { UserProfile, recordSubscriptionPayment } from "@/lib/firebase";

interface MerchantSubscriptionProps {
    user: UserProfile;
    currentPrice: number;
    onPaymentSuccess: () => void;
}

export default function MerchantSubscription({ user, currentPrice, onPaymentSuccess }: MerchantSubscriptionProps) {
    const [loading, setLoading] = useState(false);

    const handlePayment = async () => {
        setLoading(true);
        try {
            await recordSubscriptionPayment(user.uid, currentPrice);
            onPaymentSuccess();
        } catch (err) {
            console.error("Payment error:", err);
            alert("Erreur lors du traitement du paiement.");
        } finally {
            setLoading(false);
        }
    };

    const isPaid = user.subscriptionStatus === 'active';
    const nextDate = user.lastPaymentDate ? new Date(user.lastPaymentDate.seconds * 1000 + 30 * 24 * 60 * 60 * 1000) : null;

    return (
        <div className="bg-[#112240] p-8 rounded-3xl border border-blue-900/30 shadow-2xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-10 opacity-[0.03] group-hover:scale-110 transition-transform duration-700">
                <Rocket size={200} className="text-white" />
            </div>

            <div className="relative z-10">
                <div className="flex items-center justify-between mb-8">
                    <h2 className="text-xl font-black text-gray-200 flex items-center gap-3">
                        <CreditCard size={22} className="text-[#FF8C00]" />
                        Mon Abonnement BIZAFLOW
                    </h2>
                    <div className={`px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-2 border transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${isPaid ? 'saas-led-success-bg' : 'bg-red-500/10 text-red-500 border-red-500/30'
                        }`}>
                        {isPaid ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                        {isPaid ? 'Statut : Actif' : 'Statut : Expiré'}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                    <div className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/50">
                        <div className="flex items-center gap-3 mb-2">
                            <Calendar size={18} className="text-blue-400" />
                            <span className="text-xs text-gray-500 font-bold uppercase tracking-wider">Prochaine Échéance</span>
                        </div>
                        <p className="text-xl font-black text-white">
                            {nextDate ? nextDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'À définir'}
                        </p>
                    </div>

                    <div className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/50">
                        <div className="flex items-center gap-3 mb-2">
                            <Rocket size={18} className="text-[#14B8A6]" />
                            <span className="text-xs text-gray-500 font-bold uppercase tracking-wider">Plan Actuel</span>
                        </div>
                        <p className="text-xl font-black text-white">Business Elite Pro</p>
                    </div>
                </div>

                <div className="bg-blue-500/5 border border-blue-500/10 p-4 rounded-xl mb-8">
                    <p className="text-xs text-blue-300 leading-relaxed italic">
                        "Votre abonnement permet de maintenir vos outils de gestion connectés et d'assurer le suivi de vos performances par votre agent dédié."
                    </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-4">
                    {!isPaid ? (
                        <button
                            onClick={handlePayment}
                            disabled={loading}
                            className="flex-1 bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black py-4 rounded-2xl transition-all transform active:scale-[0.98] shadow-lg flex items-center justify-center gap-3"
                        >
                            {loading ? <Loader2 className="animate-spin" /> : <CreditCard />}
                            Renouveler mon abonnement ({currentPrice.toFixed(2)}$)
                        </button>
                    ) : (
                        <button
                            disabled
                            className="flex-1 bg-green-500/10 text-green-500 border border-green-500/20 font-black py-4 rounded-2xl cursor-default flex items-center justify-center gap-3"
                        >
                            <CheckCircle2 />
                            Abonnement à jour
                        </button>
                    )}

                    <button className="flex-1 bg-blue-500/10 text-blue-400 border border-blue-500/20 font-black py-4 rounded-2xl hover:bg-blue-500/20 transition-all flex items-center justify-center gap-3">
                        <CreditCard size={20} />
                        Télécharger ma facture
                    </button>
                </div>
            </div>
        </div>
    );
}
