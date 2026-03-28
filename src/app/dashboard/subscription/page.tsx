"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import {
    submitPaymentProof,
    submitUpgradeRequest,
    PLAN_PRICES,
    type SubscriptionPlanKey,
    getSubscriptionDiscounts,
    calcSubscriptionAmount,
    calcProrataCredit,
    UPGRADE_PATHS,
    type SubscriptionDiscountTier,
    DEFAULT_DISCOUNT_TIERS,
    getMerchantPlan,
} from "@/lib/firebase";
import {
    CheckCircle2,
    CreditCard,
    Smartphone,
    Building2,
    ChevronRight,
    Upload,
    ShieldCheck,
    Loader2,
    GraduationCap,
    Users,
    Tag,
    ArrowUpCircle,
    TrendingUp,
    Coins,
    ShoppingCart,
    Landmark,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n-context";

const PAYMENT_METHODS = [
    { id: 'mobile', name: 'Mobile Money', icon: <Smartphone />, desc: 'M-Pesa, Airtel, Orange' },
    { id: 'cash',   name: 'Paiement Cash', icon: <Building2 />, desc: 'Agence BIZAFLOW locale' },
    { id: 'card',   name: 'Carte Bancaire', icon: <CreditCard />, desc: 'Visa, Mastercard' }
];

const DURATION_OPTIONS: { months: 1 | 3 | 6 | 12; label: string }[] = [
    { months: 1,  label: "1 Mois"  },
    { months: 3,  label: "3 Mois"  },
    { months: 6,  label: "6 Mois"  },
    { months: 12, label: "12 Mois" },
];

const PLAN_LABELS: Record<string, string> = {
    standard:     "Pack Standard",
    business:     "Pack Business",
    supermarket:  "Pack Supermarket",
    industry:     "Pack Industry",
    school:       "Licence École",
    avec:         "Module AVEC",
    microfinance: "Plan Microfinance",
};

const PLAN_COLORS: Record<string, string> = {
    standard:     "text-[#14B8A6] border-[#14B8A6]",
    business:     "text-blue-400 border-blue-400",
    supermarket:  "text-emerald-400 border-emerald-400",
    industry:     "text-[#FF8C00] border-[#FF8C00]",
    school:       "text-rose-400 border-rose-400",
    avec:         "text-violet-400 border-violet-400",
    microfinance: "text-amber-400 border-amber-400",
};

export default function SubscriptionPage() {
    const { t } = useTranslation();
    const { profile } = useAuth();
    const router = useRouter();

    // ── Mode detection ──
    const currentPlan        = profile ? getMerchantPlan(profile) : 'standard';
    const isActive           = profile?.subscriptionStatus === 'active';
    const expiresAt: Date | null = profile?.subscriptionExpiresAt?.toDate?.() ?? null;
    const isExpired          = !expiresAt || expiresAt <= new Date();
    const availableUpgrades  = (UPGRADE_PATHS[currentPlan] ?? []) as SubscriptionPlanKey[];
    const canUpgrade         = isActive && !isExpired && availableUpgrades.length > 0;
    const hasPendingUpgrade  = profile?.paymentStatus === 'pending' && !!profile?.pendingUpgradePlan;

    // ── Mode toggle ──
    const [mode, setMode] = useState<'subscribe' | 'upgrade'>(canUpgrade ? 'upgrade' : 'subscribe');

    // ── Shared state ──
    const [step,     setStep]     = useState(1);
    const [duration, setDuration] = useState<1 | 3 | 6 | 12>(1);
    const [method,   setMethod]   = useState<string>('mobile');
    const [proof,    setProof]    = useState("");
    const [loading,  setLoading]  = useState(false);
    const [discounts, setDiscounts] = useState<SubscriptionDiscountTier[]>(DEFAULT_DISCOUNT_TIERS);

    // ── Subscribe state ──
    const [plan, setPlan] = useState<SubscriptionPlanKey>("standard");

    // ── Upgrade state ──
    const [targetPlan, setTargetPlan] = useState<SubscriptionPlanKey>(
        availableUpgrades[0] ?? 'business'
    );

    useEffect(() => {
        getSubscriptionDiscounts().then(setDiscounts).catch(() => {});
    }, []);

    const getDiscount = (months: number): number =>
        discounts.find(d => d.months === months)?.discountPercent ?? 0;

    // ── Subscribe calculations ──
    const subMonthlyPrice  = PLAN_PRICES[plan];
    const subDiscountPct   = getDiscount(duration);
    const subTotal         = calcSubscriptionAmount(subMonthlyPrice, duration, subDiscountPct);
    const subOriginal      = parseFloat((subMonthlyPrice * duration).toFixed(2));
    const subSavings       = parseFloat((subOriginal - subTotal).toFixed(2));

    // ── Upgrade calculations ──
    const upgrMonthlyPrice = PLAN_PRICES[targetPlan];
    const upgrDiscountPct  = getDiscount(duration);
    const upgrGross        = calcSubscriptionAmount(upgrMonthlyPrice, duration, upgrDiscountPct);
    const upgrOriginal     = parseFloat((upgrMonthlyPrice * duration).toFixed(2));
    const credit           = expiresAt ? calcProrataCredit(PLAN_PRICES[currentPlan], expiresAt) : 0;
    const upgrAmountToPay  = parseFloat(Math.max(0, upgrGross - credit).toFixed(2));

    const handleSubscribeSubmit = async () => {
        if (!proof) { alert(t('provide_proof_alert')); return; }
        setLoading(true);
        try {
            await submitPaymentProof(profile!.uid, plan, proof, subTotal, duration);
            setStep(3);
        } catch (err) { console.error(err); alert(t('error_submission')); }
        finally { setLoading(false); }
    };

    const handleUpgradeSubmit = async () => {
        if (!proof) { alert(t('provide_proof_alert')); return; }
        setLoading(true);
        try {
            await submitUpgradeRequest(
                profile!.uid,
                currentPlan,
                targetPlan,
                duration,
                proof,
                upgrDiscountPct
            );
            setStep(3);
        } catch (err) { console.error(err); alert(t('error_submission')); }
        finally { setLoading(false); }
    };

    const totalPrice = mode === 'upgrade' ? upgrAmountToPay : subTotal;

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

            {/* Mode toggle — visible seulement si le client est actif ET upgradeable */}
            {canUpgrade && step === 1 && (
                <div className="flex items-center gap-2 bg-[#112240] rounded-2xl p-2 border border-blue-900/30 w-fit">
                    <button
                        onClick={() => setMode('upgrade')}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${mode === 'upgrade' ? 'bg-[#F59E0B] text-black' : 'text-gray-400 hover:text-white'}`}
                    >
                        <TrendingUp size={14} /> Monter en gamme
                    </button>
                    <button
                        onClick={() => setMode('subscribe')}
                        className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest transition-all ${mode === 'subscribe' ? 'bg-[#14B8A6] text-white' : 'text-gray-400 hover:text-white'}`}
                    >
                        <Tag size={14} /> Nouvel abonnement
                    </button>
                </div>
            )}

            {/* ═══════════════ UPGRADE MODE ═══════════════ */}
            {mode === 'upgrade' && step === 1 && (
                <div className="space-y-6">

                    {/* Pending upgrade banner */}
                    {hasPendingUpgrade && (
                        <div className="bg-[#F59E0B]/10 border border-[#F59E0B]/30 rounded-2xl px-6 py-4 flex items-center gap-4">
                            <Loader2 className="text-[#F59E0B] animate-spin" size={20} />
                            <div>
                                <p className="text-[#F59E0B] font-black text-sm uppercase">Demande d'upgrade en cours de validation</p>
                                <p className="text-gray-400 text-xs font-medium mt-0.5">
                                    Votre demande vers <span className="font-black text-white uppercase">{PLAN_LABELS[profile?.pendingUpgradePlan ?? ''] ?? ''}</span> est en attente. Le CEO vous confirmera sous peu.
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Current plan info */}
                    <div className="bg-[#112240] rounded-[2rem] border border-blue-900/30 p-6 flex items-center justify-between gap-6 flex-wrap">
                        <div>
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Plan actuel</p>
                            <div className={`inline-flex items-center gap-2 border rounded-xl px-4 py-2 ${PLAN_COLORS[currentPlan] ?? 'text-gray-400 border-gray-600'}`}>
                                <span className="font-black text-lg uppercase">{PLAN_LABELS[currentPlan]}</span>
                                <span className="text-sm font-bold opacity-70">${PLAN_PRICES[currentPlan]}/mois</span>
                            </div>
                        </div>
                        {expiresAt && (
                            <div className="text-right">
                                <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Expire le</p>
                                <p className="text-white font-black text-sm">{expiresAt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
                                {credit > 0 && (
                                    <p className="text-green-400 text-xs font-bold mt-1 flex items-center justify-end gap-1">
                                        <Coins size={12} /> Crédit restant : <span className="font-black">${credit}</span>
                                    </p>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Target plan selector */}
                    <div className="space-y-3">
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest px-1">Choisir le nouveau plan</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {availableUpgrades.map(upPlan => {
                                const active = targetPlan === upPlan;
                                const color  = PLAN_COLORS[upPlan] ?? 'text-gray-400 border-gray-600';
                                return (
                                    <div
                                        key={upPlan}
                                        onClick={() => setTargetPlan(upPlan)}
                                        className={`relative p-6 rounded-[2rem] border-2 cursor-pointer transition-all overflow-hidden ${active ? color.replace('text-', 'border-') + ' bg-white/5 shadow-lg' : 'border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40'}`}
                                    >
                                        {active && <CheckCircle2 className={`absolute top-5 right-5 ${color.split(' ')[0]}`} size={20} />}
                                        <div className="flex items-center gap-3 mb-3">
                                            <ArrowUpCircle className={active ? color.split(' ')[0] : 'text-gray-500'} size={20} />
                                            <span className={`font-black text-xs uppercase tracking-widest ${active ? color.split(' ')[0] : 'text-gray-500'}`}>
                                                Upgrade disponible
                                            </span>
                                        </div>
                                        <h3 className="text-xl font-black text-white uppercase mb-1">{PLAN_LABELS[upPlan]}</h3>
                                        <p className={`text-2xl font-black ${active ? color.split(' ')[0] : 'text-gray-400'}`}>
                                            ${PLAN_PRICES[upPlan]}<span className="text-sm font-bold text-gray-500">/mois</span>
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Duration + prorata calculator */}
                    <div className="bg-[#112240] border border-blue-900/30 rounded-[2rem] p-8 space-y-6">
                        <div className="flex items-center gap-3">
                            <Tag className="text-[#F59E0B]" size={20} />
                            <h3 className="text-lg font-black text-white uppercase tracking-wider">Durée du nouveau plan</h3>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            {DURATION_OPTIONS.map(opt => {
                                const pct   = getDiscount(opt.months);
                                const gross = calcSubscriptionAmount(upgrMonthlyPrice, opt.months, pct);
                                const orig  = parseFloat((upgrMonthlyPrice * opt.months).toFixed(2));
                                const toPay = parseFloat(Math.max(0, gross - credit).toFixed(2));
                                const active = duration === opt.months;
                                return (
                                    <button
                                        key={opt.months}
                                        onClick={() => setDuration(opt.months)}
                                        className={`relative p-5 rounded-2xl border-2 text-left transition-all ${active ? 'border-[#F59E0B] bg-[#F59E0B]/10' : 'border-blue-900/30 bg-[#0A192F] hover:border-blue-700/50'}`}
                                    >
                                        {pct > 0 && (
                                            <span className="absolute -top-3 right-3 bg-[#F59E0B] text-black text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-widest">
                                                -{pct}%
                                            </span>
                                        )}
                                        <p className={`text-sm font-black uppercase mb-2 ${active ? 'text-[#F59E0B]' : 'text-gray-300'}`}>{opt.label}</p>
                                        {pct > 0 && (
                                            <p className="text-[10px] text-gray-500 line-through">${orig}</p>
                                        )}
                                        <p className="text-base font-black text-gray-400 line-through">${gross}</p>
                                        <p className="text-xl font-black text-white">${toPay}</p>
                                        {credit > 0 && (
                                            <p className="text-[10px] text-green-400 font-bold mt-1">après crédit -${credit}</p>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Final recap */}
                        <div className="bg-[#0A192F] rounded-2xl p-6 border border-blue-900/20 space-y-3">
                            <div className="flex items-center justify-between text-sm">
                                <span className="text-gray-400 font-medium">Nouveau plan ({duration} mois)</span>
                                <span className="text-white font-black">${upgrGross}</span>
                            </div>
                            {upgrDiscountPct > 0 && (
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-400 font-medium">Remise multi-mois (-{upgrDiscountPct}%)</span>
                                    <span className="text-green-400 font-black">-${parseFloat((upgrOriginal - upgrGross).toFixed(2))}</span>
                                </div>
                            )}
                            {credit > 0 && (
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-400 font-medium flex items-center gap-2"><Coins size={14} /> Crédit prorata (jours restants)</span>
                                    <span className="text-green-400 font-black">-${credit}</span>
                                </div>
                            )}
                            <div className="border-t border-blue-900/30 pt-3 flex items-center justify-between">
                                <span className="text-white font-black uppercase tracking-widest text-sm">Total à payer</span>
                                <span className="text-3xl font-black text-white">${upgrAmountToPay}</span>
                            </div>
                        </div>

                        <div className="flex items-center justify-end">
                            <button
                                onClick={() => setStep(2)}
                                disabled={hasPendingUpgrade}
                                className="bg-[#F59E0B] text-black font-black px-8 py-4 rounded-2xl flex items-center gap-2 hover:bg-[#E67E00] transition-all active:scale-95 text-sm uppercase tracking-widest shadow-xl disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <TrendingUp size={18} /> Continuer vers le paiement <ChevronRight size={18} />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════════ SUBSCRIBE MODE — STEP 1 ═══════════════ */}
            {mode === 'subscribe' && step === 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                    {/* Standard */}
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

                    {/* Business */}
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

                    {/* Supermarket */}
                    <div
                        onClick={() => setPlan('supermarket')}
                        className={`group relative p-8 rounded-[2.5rem] border-2 transition-all cursor-pointer overflow-hidden ${plan === 'supermarket' ? 'border-emerald-400 bg-emerald-500/5 shadow-[0_0_40px_rgba(52,211,153,0.12)]' : 'border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40'}`}
                    >
                        {plan === 'supermarket' && <CheckCircle2 className="absolute top-6 right-6 text-emerald-400" />}
                        <div className="flex items-center gap-2 mb-4">
                            <ShoppingCart className="w-5 h-5 text-emerald-400" />
                            <p className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.2em]">Grande Distribution</p>
                        </div>
                        <h3 className="text-2xl font-black text-white mb-2 uppercase">Pack Supermarket</h3>
                        <p className="text-gray-400 text-xs mb-6 leading-relaxed">Supermarchés & grandes alimentations.</p>
                        <div className="flex items-baseline gap-1 mb-8">
                            <span className="text-4xl font-black text-white">30</span>
                            <span className="text-xl font-bold text-gray-500 uppercase">USD / Mois</span>
                        </div>
                        <ul className="space-y-3 mb-8">
                            {['Multi-POS (caisses simultanées)', 'Sessions de caisse (fond + rapport)', 'Mode scan code-barres rapide', 'Gestion par Rayons (aisle)'].map(f => (
                                <li key={f} className="flex items-center gap-3 text-xs text-gray-300 font-medium">
                                    <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full" /> {f}
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Industry */}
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

                    {/* École */}
                    <div
                        onClick={() => setPlan("school")}
                        className={`group relative p-8 rounded-[2.5rem] border-2 transition-all cursor-pointer overflow-hidden ${plan === "school" ? "border-rose-400 bg-rose-500/10 shadow-[0_0_40px_rgba(244,63,94,0.12)]" : "border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40"}`}
                    >
                        {plan === "school" && <CheckCircle2 className="absolute top-6 right-6 text-rose-400" />}
                        <div className="flex items-center gap-2 mb-4">
                            <GraduationCap className="w-5 h-5 text-rose-400" />
                            <p className="text-[10px] font-black text-rose-400 uppercase tracking-[0.2em]">Éducation</p>
                        </div>
                        <h3 className="text-2xl font-black text-white mb-2 uppercase">Licence École</h3>
                        <p className="text-gray-400 text-xs mb-6 leading-relaxed">ERP scolaire (élèves, frais, bulletins).</p>
                        <div className="flex items-baseline gap-1 mb-8">
                            <span className="text-4xl font-black text-white">50</span>
                            <span className="text-xl font-bold text-gray-500 uppercase">USD / Mois</span>
                        </div>
                        <ul className="space-y-3 mb-8">
                            {["Vie scolaire & compta école", "Portail parents", "Bulletins & délibération"].map(f => (
                                <li key={f} className="flex items-center gap-3 text-xs text-gray-300 font-medium">
                                    <div className="w-1.5 h-1.5 bg-rose-400 rounded-full" /> {f}
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* AVEC */}
                    <div
                        onClick={() => setPlan("avec")}
                        className={`group relative p-8 rounded-[2.5rem] border-2 transition-all cursor-pointer overflow-hidden ${plan === "avec" ? "border-violet-400 bg-violet-500/10 shadow-[0_0_40px_rgba(139,92,246,0.12)]" : "border-blue-900/20 bg-[#112240]/50 hover:border-blue-900/40"}`}
                    >
                        {plan === "avec" && <CheckCircle2 className="absolute top-6 right-6 text-violet-400" />}
                        <div className="flex items-center gap-2 mb-4">
                            <Users className="w-5 h-5 text-violet-400" />
                            <p className="text-[10px] font-black text-violet-400 uppercase tracking-[0.2em]">Coopérative</p>
                        </div>
                        <h3 className="text-2xl font-black text-white mb-2 uppercase">Module AVEC</h3>
                        <p className="text-gray-400 text-xs mb-6 leading-relaxed">Groupes, parts, crédit et épargne solidaire.</p>
                        <div className="flex items-baseline gap-1 mb-8">
                            <span className="text-4xl font-black text-white">5</span>
                            <span className="text-xl font-bold text-gray-500 uppercase">USD / Mois</span>
                        </div>
                        <ul className="space-y-3 mb-8">
                            {["Accès module AVEC", "Gestion des séances & membres", "Commissions parrain identiques"].map(f => (
                                <li key={f} className="flex items-center gap-3 text-xs text-gray-300 font-medium">
                                    <div className="w-1.5 h-1.5 bg-violet-400 rounded-full" /> {f}
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Microfinance — Premium Gold */}
                    <div
                        onClick={() => setPlan("microfinance")}
                        className={`mf-gold-card group relative p-8 rounded-[2.5rem] border-2 transition-all duration-500 cursor-pointer overflow-hidden ${plan === "microfinance" ? "scale-[1.02]" : ""}`}
                    >
                        {/* Rotating corner accent */}
                        <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-amber-500/5 blur-2xl pointer-events-none" />
                        <div className="absolute -bottom-8 -left-8 w-32 h-32 rounded-full bg-amber-600/5 blur-2xl pointer-events-none" />

                        {/* Selected check */}
                        {plan === "microfinance" && (
                            <CheckCircle2 size={22} className="mf-selected-check absolute top-6 right-6" />
                        )}

                        {/* SOLUTION INSTITUTIONNELLE badge */}
                        <div className="inline-flex items-center gap-1.5 mf-badge px-3 py-1 rounded-full mb-5 font-black uppercase tracking-[0.18em]">
                            <span className="text-amber-400">★</span>
                            Solution Institutionnelle
                            <span className="text-amber-400">★</span>
                        </div>

                        {/* Icon + category label */}
                        <div className="flex items-center gap-3 mb-4">
                            <Landmark className="mf-icon w-7 h-7" />
                            <p className="text-[10px] font-black text-amber-400/80 uppercase tracking-[0.22em]">Banque · IMF · Microfinance</p>
                        </div>

                        <h3 className="text-2xl font-black text-white mb-2 uppercase tracking-wide">Plan Microfinance</h3>
                        <p className="text-slate-400 text-xs mb-5 leading-relaxed">
                            Institutions de micro-crédit &amp; mutuelles d&apos;épargne — conforme COBAC/BCC.
                        </p>

                        {/* Price */}
                        <div className="flex items-baseline gap-1 mb-2">
                            <span className="mf-price-value text-5xl font-black">100</span>
                            <span className="text-lg font-bold text-amber-600/70 uppercase ml-1">USD / Mois</span>
                        </div>

                        {/* Compliance tag */}
                        <div className="inline-flex items-center gap-1.5 mf-compliance-tag text-[10px] font-semibold px-3 py-1 rounded-full mb-7 uppercase tracking-wider">
                            <ShieldCheck size={11} className="text-amber-400" />
                            Conforme aux normes de régulation bancaire
                        </div>

                        {/* Feature list */}
                        <ul className="space-y-2.5 mb-8">
                            {[
                                "KYC membres (photo, docs, bénéficiaires)",
                                "Multi-comptes (Épargne, Courant, DAT)",
                                "Moteur de crédit + tableau d'amortissement",
                                "Classification COBAC (PAR, provisions)",
                                "Balance âgée & ratios de solvabilité",
                                "Clôture journalière EOD + piste d'audit",
                                "Alertes SMS post-transaction",
                            ].map(feat => (
                                <li key={feat} className="flex items-center gap-3 text-xs text-slate-300 font-medium">
                                    <div className="mf-feature-dot w-1.5 h-1.5 rounded-full flex-shrink-0" />
                                    {feat}
                                </li>
                            ))}
                        </ul>

                        {/* Gold CTA */}
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setPlan("microfinance"); }}
                            className="mf-shimmer-btn w-full py-3.5 rounded-2xl text-sm font-black text-white uppercase tracking-widest transition-all duration-300"
                        >
                            Choisir ce plan
                        </button>
                    </div>

                    {/* Duration selector */}
                    <div className="sm:col-span-2 xl:col-span-3 bg-[#112240] border border-blue-900/30 rounded-[2rem] p-8 space-y-6" id="duration-selector">
                        <div className="flex items-center gap-3">
                            <Tag className="text-[#F59E0B]" size={20} />
                            <h3 className="text-lg font-black text-white uppercase tracking-wider">Durée d'abonnement</h3>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            {DURATION_OPTIONS.map(opt => {
                                const pct  = getDiscount(opt.months);
                                const tot  = calcSubscriptionAmount(subMonthlyPrice, opt.months, pct);
                                const orig = parseFloat((subMonthlyPrice * opt.months).toFixed(2));
                                const active = duration === opt.months;
                                return (
                                    <button
                                        key={opt.months}
                                        onClick={() => setDuration(opt.months)}
                                        className={`relative p-5 rounded-2xl border-2 text-left transition-all ${active ? 'border-[#F59E0B] bg-[#F59E0B]/10' : 'border-blue-900/30 bg-[#0A192F] hover:border-blue-700/50'}`}
                                    >
                                        {pct > 0 && (
                                            <span className="absolute -top-3 right-3 bg-[#F59E0B] text-black text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-widest">
                                                -{pct}%
                                            </span>
                                        )}
                                        <p className={`text-sm font-black uppercase mb-2 ${active ? 'text-[#F59E0B]' : 'text-gray-300'}`}>{opt.label}</p>
                                        {pct > 0 ? (
                                            <>
                                                <p className="text-xs text-gray-500 line-through">${orig}</p>
                                                <p className="text-xl font-black text-white">${tot}</p>
                                                <p className="text-[10px] text-green-400 font-bold mt-1">Économie : ${(orig - tot).toFixed(2)}</p>
                                            </>
                                        ) : (
                                            <p className="text-xl font-black text-white">${tot}</p>
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex items-center justify-between bg-[#0A192F] rounded-2xl px-6 py-4 border border-blue-900/20">
                            <div>
                                <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Total à payer</p>
                                <div className="flex items-baseline gap-2">
                                    {subSavings > 0 && <span className="text-sm text-gray-500 line-through">${subOriginal}</span>}
                                    <span className="text-3xl font-black text-white">${subTotal}</span>
                                </div>
                                {subSavings > 0 && (
                                    <p className="text-xs text-green-400 font-bold">Vous économisez ${subSavings} ({subDiscountPct}% de remise)</p>
                                )}
                            </div>
                            <button
                                onClick={() => setStep(2)}
                                className="bg-white text-black font-black px-8 py-4 rounded-2xl flex items-center gap-2 hover:bg-gray-100 transition-all active:scale-95 text-sm uppercase tracking-widest shadow-xl"
                            >
                                {t('continue_to_payment')} <ChevronRight size={18} />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════════ STEP 2 : paiement (commun) ═══════════════ */}
            {step === 2 && (
                <div className="max-w-2xl mx-auto space-y-6">
                    {/* Recap */}
                    <div className="bg-[#112240]/60 border border-[#F59E0B]/20 rounded-2xl px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
                        <div>
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">
                                {mode === 'upgrade' ? 'Upgrade vers' : 'Abonnement sélectionné'}
                            </p>
                            <p className="text-white font-black uppercase text-sm mt-0.5">
                                {mode === 'upgrade'
                                    ? `${PLAN_LABELS[currentPlan]} → ${PLAN_LABELS[targetPlan]} — ${duration} mois`
                                    : `${plan} — ${duration} mois`}
                                {(mode === 'upgrade' ? upgrDiscountPct : subDiscountPct) > 0 && (
                                    <span className="ml-2 text-[#F59E0B] text-xs">(-{mode === 'upgrade' ? upgrDiscountPct : subDiscountPct}%)</span>
                                )}
                            </p>
                            {mode === 'upgrade' && credit > 0 && (
                                <p className="text-green-400 text-xs font-bold mt-0.5 flex items-center gap-1">
                                    <Coins size={12} /> Crédit prorata appliqué : -${credit}
                                </p>
                            )}
                        </div>
                        <div className="text-right">
                            <p className="text-2xl font-black text-white">${totalPrice}</p>
                            <p className="text-[9px] text-amber-500/70 font-semibold mt-0.5">
                                Commission agent parrain : ${(totalPrice * 0.05).toFixed(2)}
                            </p>
                        </div>
                    </div>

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

                        {/* Note commission parrainage */}
                        <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-[10px] text-amber-300/80 font-semibold">
                            <span className="text-amber-400 mt-0.5 shrink-0">💰</span>
                            <span>
                                <strong className="text-amber-300">Commission parrainage :</strong>{" "}
                                votre agent parrain reçoit <strong className="text-amber-300">5 %</strong> ({" "}
                                <strong className="text-amber-300">${(totalPrice * 0.05).toFixed(2)}</strong> sur ce paiement){" "}
                                — et le directeur de ville <strong className="text-amber-300">5 %</strong> si désigné.
                                Applicable sur <strong className="text-amber-300">chaque paiement</strong> :
                                premier abonnement et tous les réabonnements suivants.
                            </span>
                        </div>

                        <div className="flex flex-col gap-3">
                            <button
                                onClick={mode === 'upgrade' ? handleUpgradeSubmit : handleSubscribeSubmit}
                                disabled={loading || method === 'card'}
                                className="w-full bg-[#FF8C00] text-white font-black py-5 rounded-3xl flex items-center justify-center gap-2 hover:bg-[#E67E00] transition-all active:scale-95 text-sm uppercase tracking-widest shadow-[0_0_30px_rgba(255,140,0,0.2)] disabled:opacity-50"
                            >
                                {loading ? <Loader2 className="animate-spin" /> : <>{t('submit_payment_btn')} <CheckCircle2 size={18} /></>}
                            </button>
                            <button onClick={() => setStep(1)} className="w-full text-gray-500 font-black py-3 text-xs uppercase hover:text-white transition-colors">
                                {t('back_to_plans')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════════ STEP 3 : confirmation ═══════════════ */}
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
                        {mode === 'upgrade' && (
                            <p className="text-[#F59E0B] font-black text-sm uppercase">
                                {PLAN_LABELS[currentPlan]} → {PLAN_LABELS[targetPlan]} — {duration} mois — ${totalPrice}
                            </p>
                        )}
                        {mode === 'subscribe' && (
                            <p className="text-[#F59E0B] font-black text-sm uppercase">
                                {plan} — {duration} mois — ${totalPrice}
                            </p>
                        )}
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
