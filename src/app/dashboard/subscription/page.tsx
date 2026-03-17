"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { submitPaymentProof } from "@/lib/firebase";
import {
    CheckCircle2,
    CreditCard,
    Smartphone,
    Building2,
    ChevronRight,
    Upload,
    ShieldCheck,
    Loader2
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n-context";

const PAYMENT_METHODS = [
    { id: 'mobile', name: 'Mobile Money', icon: <Smartphone />, desc: 'M-Pesa, Airtel, Orange' },
    { id: 'cash', name: 'Paiement Cash', icon: <Building2 />, desc: 'Agence BIZAFLOW locale' },
    { id: 'card', name: 'Carte Bancaire', icon: <CreditCard />, desc: 'Visa, Mastercard' }
];

export default function SubscriptionPage() {
    const { t } = useTranslation();
    const { profile } = useAuth();
    const router = useRouter();
    const [step, setStep] = useState(1);
    const [plan, setPlan] = useState<'standard' | 'business' | 'industry'>('standard');
    const [method, setMethod] = useState<string>('mobile');
    const [proof, setProof] = useState("");
    const [loading, setLoading] = useState(false);

    const PRICES = {
        standard: 2,
        business: 20,
        industry: 35
    };

    const totalPrice = PRICES[plan];

    const handleSubmit = async () => {
        if (!proof) {
            alert(t('provide_proof_alert'));
            return;
        }
        setLoading(true);
        try {
            await submitPaymentProof(profile!.uid, plan, proof, totalPrice);
            setStep(3);
        } catch (err) {
            console.error(err);
            alert(t('error_submission'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                    <h1 className="text-4xl font-black text-white tracking-tighter uppercase italic">
                        {t('subscription_title')} <span className="text-[#F59E0B]">Bizaflow</span>
                    </h1>
                    <p className="text-gray-400 text-sm mt-2 font-medium">{t('subscription_desc')}</p>
                </div>
                <div className="flex items-center gap-2">
                    {[1, 2, 3].map(i => (
                        <div key={i} className={`h-1.5 w-12 rounded-full transition-all duration-500 ${step >= i ? 'bg-[#14B8A6]' : 'bg-blue-900/30'}`} />
                    ))}
                </div>
            </div>

            {step === 1 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {/* Standard Plan */}
                    <div
                        onClick={() => setPlan('standard')}
                        className={`group relative p-8 rounded-[2.5rem] border-2 transition-all cursor-pointer overflow-hidden ${plan === 'standard' ? 'border-[#14B8A6] bg-[#14B8A6]/5 shadow-[0_0_40px_rgba(20,184,166,0.1)]' : 'border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40'}`}
                    >
                        {plan === 'standard' && <CheckCircle2 className="absolute top-6 right-6 text-[#14B8A6]" />}
                        <p className="text-[10px] font-black text-blue-400 uppercase tracking-[0.2em] mb-4">Essentiel</p>
                        <h3 className="text-2xl font-black text-white mb-2 uppercase">Pack Standard</h3>
                        <p className="text-gray-400 text-xs mb-6 leading-relaxed">Parfait pour une boutique unique.</p>
                        <div className="flex items-baseline gap-1 mb-8">
                            <span className="text-4xl font-black text-white">2</span>
                            <span className="text-xl font-bold text-gray-500 uppercase">USD / Mois</span>
                        </div>
                        <ul className="space-y-3 mb-8">
                            {['Gestion 1 Boutique', 'Ventes Illimitées', 'Rapports Basiques', 'Support Ticket'].map(f => (
                                <li key={f} className="flex items-center gap-3 text-xs text-gray-300 font-medium">
                                    <div className="w-1.5 h-1.5 bg-[#14B8A6] rounded-full" /> {f}
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Business Plan */}
                    <div
                        onClick={() => setPlan('business')}
                        className={`group relative p-8 rounded-[2.5rem] border-2 transition-all cursor-pointer overflow-hidden ${plan === 'business' ? 'border-blue-500 bg-blue-500/5 shadow-[0_0_40px_rgba(59,130,246,0.1)]' : 'border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40'}`}
                    >
                        {plan === 'business' && <CheckCircle2 className="absolute top-6 right-6 text-blue-500" />}
                        <p className="text-[10px] font-black text-blue-500 uppercase tracking-[0.2em] mb-4">Croissance</p>
                        <h3 className="text-2xl font-black text-white mb-2 uppercase">Pack Business</h3>
                        <p className="text-gray-400 text-xs mb-6 leading-relaxed">Import-Export & Vente en gros.</p>
                        <div className="flex items-baseline gap-1 mb-8">
                            <span className="text-4xl font-black text-white">20</span>
                            <span className="text-xl font-bold text-gray-500 uppercase">USD / Mois</span>
                        </div>
                        <ul className="space-y-3 mb-8">
                            {['Gestion des Achats', 'Comptabilité Analytique', 'Analyse des Marges', 'Multi-utilisateurs'].map(f => (
                                <li key={f} className="flex items-center gap-3 text-xs text-gray-300 font-medium">
                                    <div className="w-1.5 h-1.5 bg-blue-500 rounded-full" /> {f}
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Industry Plan */}
                    <div
                        onClick={() => setPlan('industry')}
                        className={`group relative p-8 rounded-[2.5rem] border-2 transition-all cursor-pointer overflow-hidden ${plan === 'industry' ? 'border-[#FF8C00] bg-[#FF8C00]/5 shadow-[0_0_40px_rgba(255,140,0,0.1)]' : 'border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40'}`}
                    >
                        {plan === 'industry' && <CheckCircle2 className="absolute top-6 right-6 text-[#FF8C00]" />}
                        <p className="text-[10px] font-black text-[#FF8C00] uppercase tracking-[0.2em] mb-4">Production</p>
                        <h3 className="text-2xl font-black text-white mb-2 uppercase">Pack Industry</h3>
                        <p className="text-gray-400 text-xs mb-6 leading-relaxed">Unités de production & Usines.</p>
                        <div className="flex items-baseline gap-1 mb-8">
                            <span className="text-4xl font-black text-white">35</span>
                            <span className="text-xl font-bold text-gray-500 uppercase">USD / Mois</span>
                        </div>
                        <ul className="space-y-3 mb-8">
                            {['Suivi de Production', 'Matières Premières', 'Coût de Revient', 'Audit & Conformité'].map(f => (
                                <li key={f} className="flex items-center gap-3 text-xs text-gray-300 font-medium">
                                    <div className="w-1.5 h-1.5 bg-[#FF8C00] rounded-full" /> {f}
                                </li>
                            ))}
                        </ul>
                    </div>

                    <button
                        onClick={() => setStep(2)}
                        className="md:col-span-3 bg-white text-black font-black py-5 rounded-3xl flex items-center justify-center gap-2 hover:bg-gray-100 transition-all active:scale-95 text-sm uppercase tracking-widest shadow-xl"
                    >
                        {t('continue_to_payment')} <ChevronRight size={18} />
                    </button>
                </div>
            )}

            {step === 2 && (
                <div className="max-w-2xl mx-auto space-y-6">
                    <div className="bg-[#112240] rounded-[2.5rem] border border-blue-900/30 p-8 space-y-8">
                        <div>
                            <h3 className="text-xl font-black text-white uppercase mb-4">{t('payment_method_title')}</h3>
                            <div className="grid grid-cols-1 gap-3">
                                {PAYMENT_METHODS.map(m => (
                                    <div
                                        key={m.id}
                                        onClick={() => setMethod(m.id)}
                                        className={`flex items-center gap-4 p-4 rounded-2xl border-2 transition-all cursor-pointer ${method === m.id ? 'border-[#FF8C00] bg-[#FF8C00]/5' : 'border-blue-900/20 bg-[#0A192F] hover:border-blue-900/40'}`}
                                    >
                                        <div className={`p-3 rounded-xl ${method === m.id ? 'bg-[#FF8C00] text-white' : 'bg-blue-900/20 text-blue-400'}`}>
                                            {m.icon}
                                        </div>
                                        <div>
                                            <p className="text-sm font-black text-white uppercase">{m.name}</p>
                                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">{m.desc}</p>
                                        </div>
                                        {method === m.id && <CheckCircle2 className="ml-auto text-[#FF8C00]" size={20} />}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {method !== 'card' && (
                            <div className="space-y-4 animate-in fade-in duration-500">
                                <div className="p-6 bg-[#0A192F] rounded-2xl border border-dashed border-blue-900/50">
                                    <p className="text-[10px] font-black text-[#FF8C00] uppercase tracking-[0.2em] mb-2">{t('instructions_label')}</p>
                                    <p className="text-xs text-gray-300 leading-relaxed font-medium">
                                        {t('send_instructions', { amount: totalPrice, number: '+243 971 234 567' })}
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 px-1">{t('transaction_id_label')}</label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            placeholder="Ex: PP2304..."
                                            value={proof}
                                            onChange={(e) => setProof(e.target.value)}
                                            className="w-full bg-[#0A192F] border-2 border-blue-900/30 rounded-2xl p-4 text-white focus:border-[#FF8C00] focus:outline-none transition-all font-black uppercase tracking-widest placeholder:text-gray-700"
                                        />
                                        <Upload className="absolute right-4 top-4 text-gray-600" size={20} />
                                    </div>
                                </div>
                            </div>
                        )}

                        {method === 'card' && (
                            <div className="p-8 bg-blue-500/5 border border-blue-500/20 rounded-2xl text-center space-y-4">
                                <ShieldCheck className="mx-auto text-blue-400" size={40} />
                                <p className="text-sm text-gray-300 font-medium">{t('card_payment_soon')}</p>
                            </div>
                        )}

                        <div className="flex flex-col gap-3">
                            <button
                                onClick={handleSubmit}
                                disabled={loading || (method === 'card')}
                                className="w-full bg-[#FF8C00] text-white font-black py-5 rounded-3xl flex items-center justify-center gap-2 hover:bg-[#E67E00] transition-all active:scale-95 text-sm uppercase tracking-widest shadow-[0_0_30px_rgba(255,140,0,0.2)] disabled:opacity-50"
                            >
                                {loading ? <Loader2 className="animate-spin" /> : <>{t('submit_payment_btn')} <CheckCircle2 size={18} /></>}
                            </button>
                            <button
                                onClick={() => setStep(1)}
                                className="w-full text-gray-500 font-black py-3 text-xs uppercase hover:text-white transition-colors"
                            >
                                {t('back_to_plans')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {step === 3 && (
                <div className="max-w-md mx-auto text-center space-y-8 animate-in zoom-in duration-500">
                    <div className="w-24 h-24 bg-green-500 rounded-3xl flex items-center justify-center mx-auto shadow-[0_0_50px_rgba(34,197,94,0.3)]">
                        <CheckCircle2 size={48} className="text-white" />
                    </div>
                    <div className="space-y-4">
                        <h2 className="text-3xl font-black text-white uppercase">{t('success_exclamation')}</h2>
                        <p className="text-gray-400 text-sm font-medium leading-relaxed">
                            {t('payment_submitted_msg')}
                        </p>
                    </div>
                    <button
                        onClick={() => router.push('/dashboard')}
                        className="w-full bg-white text-black font-black py-5 rounded-3xl uppercase tracking-widest text-xs hover:bg-gray-100 transition-all active:scale-95 shadow-xl"
                    >
                        {t('return_to_dashboard_btn')}
                    </button>
                </div>
            )}
        </div>
    );
}
