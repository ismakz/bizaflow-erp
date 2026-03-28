"use client";

import { useState } from "react";
import { db, auth, PLAN_PRICES } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import {
    Zap, Rocket, ShoppingCart, Factory,
    GraduationCap, Users, Landmark,
    MapPin, Loader2, CheckCircle2,
} from "lucide-react";

// ─── Plan definitions ───────────────────────────────────────────────────────
type BusinessTypeOption = {
    value: string;
    planKey: keyof typeof PLAN_PRICES;
    label: string;
    sub: string;
    price: number;
    icon: React.ReactNode;
    color: string;   // border + selected bg
    iconBg: string;
    premium?: boolean;
};

const BUSINESS_TYPES: BusinessTypeOption[] = [
    {
        value: "standard",
        planKey: "standard",
        label: "Pack Standard",
        sub: "Commerce de détail · boutique unique",
        price: PLAN_PRICES.standard,
        icon: <Zap size={18} />,
        color: "border-blue-500 bg-blue-500/10 text-blue-400",
        iconBg: "bg-blue-500/20 text-blue-300",
    },
    {
        value: "business",
        planKey: "business",
        label: "Pack Business",
        sub: "PME · import-export · vente en gros",
        price: PLAN_PRICES.business,
        icon: <Rocket size={18} />,
        color: "border-amber-400 bg-amber-500/10 text-amber-400",
        iconBg: "bg-amber-500/20 text-amber-300",
    },
    {
        value: "supermarket",
        planKey: "supermarket",
        label: "Pack Supermarket",
        sub: "Supermarchés · grandes alimentations",
        price: PLAN_PRICES.supermarket,
        icon: <ShoppingCart size={18} />,
        color: "border-emerald-400 bg-emerald-500/10 text-emerald-400",
        iconBg: "bg-emerald-500/20 text-emerald-300",
    },
    {
        value: "production",
        planKey: "industry",
        label: "Pack Industry",
        sub: "Usines · production · matières premières",
        price: PLAN_PRICES.industry,
        icon: <Factory size={18} />,
        color: "border-teal-400 bg-teal-500/10 text-teal-400",
        iconBg: "bg-teal-500/20 text-teal-300",
    },
    {
        value: "school",
        planKey: "school",
        label: "Licence École",
        sub: "Établissements scolaires · ERP éducatif",
        price: PLAN_PRICES.school,
        icon: <GraduationCap size={18} />,
        color: "border-rose-400 bg-rose-500/10 text-rose-400",
        iconBg: "bg-rose-500/20 text-rose-300",
    },
    {
        value: "avec",
        planKey: "avec",
        label: "Module AVEC",
        sub: "Coopératives · épargne & crédit solidaire",
        price: PLAN_PRICES.avec,
        icon: <Users size={18} />,
        color: "border-violet-400 bg-violet-500/10 text-violet-400",
        iconBg: "bg-violet-500/20 text-violet-300",
    },
    {
        value: "microfinance",
        planKey: "microfinance",
        label: "Plan Microfinance",
        sub: "IMF · banques communautaires · COBAC/BCC",
        price: PLAN_PRICES.microfinance,
        icon: <Landmark size={18} />,
        color: "border-amber-400 bg-amber-900/30 text-amber-400",
        iconBg: "bg-amber-500/20 text-amber-300",
        premium: true,
    },
];

// ─── Component ───────────────────────────────────────────────────────────────
export default function MerchantForm() {
    const [businessName,  setBusinessName]  = useState("");
    const [ownerName,     setOwnerName]     = useState("");
    const [email,         setEmail]         = useState("");
    const [phone,         setPhone]         = useState("");
    const [businessType,  setBusinessType]  = useState<string>("standard");
    const [location,      setLocation]      = useState({ lat: 0, lng: 0 });
    const [loading,       setLoading]       = useState(false);
    const [success,       setSuccess]       = useState(false);
    const [gpsLoading,    setGpsLoading]    = useState(false);
    const [gpsError,      setGpsError]      = useState("");

    const selectedPlan = BUSINESS_TYPES.find(t => t.value === businessType)!;

    const fetchGps = () => {
        setGpsLoading(true);
        setGpsError("");
        if ("geolocation" in navigator) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
                    setGpsLoading(false);
                },
                () => {
                    setGpsError("Impossible de récupérer la position GPS.");
                    setGpsLoading(false);
                }
            );
        } else {
            setGpsError("La géolocalisation n'est pas supportée par ce navigateur.");
            setGpsLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setSuccess(false);

        try {
            const currentAgent = auth.currentUser;
            if (!currentAgent) throw new Error("Agent non authentifié");

            await addDoc(collection(db, "users"), {
                businessName,
                name: ownerName,
                email,
                phone,
                location,
                recruitedBy:    currentAgent.uid,
                agentId:        currentAgent.uid,
                role:           "merchant",
                businessType,
                plan_type:      selectedPlan.planKey,
                selectedPlan:   selectedPlan.planKey,
                isApproved:     false,
                status:         "EN ATTENTE",
                subscriptionStatus: "unpaid",
                paymentStatus:  "none",
                createdAt:      serverTimestamp(),
            });

            setSuccess(true);
            setBusinessName("");
            setOwnerName("");
            setEmail("");
            setPhone("");
            setBusinessType("standard");
            setLocation({ lat: 0, lng: 0 });
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Erreur inconnue";
            alert("Erreur lors de l'enregistrement : " + msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-[#112240] p-6 rounded-2xl border border-blue-900/30 shadow-xl max-w-2xl">
            <h2 className="text-xl font-black text-[#14B8A6] uppercase tracking-wide mb-1">
                Enregistrer un nouveau Client
            </h2>
            <p className="text-slate-500 text-xs mb-6">
                Remplissez le profil du client puis sélectionnez son plan d&apos;abonnement.
            </p>

            {success && (
                <div className="flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 px-4 py-3 rounded-xl mb-6 text-sm font-semibold">
                    <CheckCircle2 size={16} />
                    Client enregistré avec succès ! En attente de validation CEO.
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">

                {/* Nom du commerce + propriétaire */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                            Nom du Commerce <span className="text-rose-400">*</span>
                        </label>
                        <input
                            type="text"
                            required
                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3 text-white text-sm focus:border-[#14B8A6] outline-none transition-colors placeholder:text-slate-600"
                            value={businessName}
                            onChange={e => setBusinessName(e.target.value)}
                            placeholder="Ex : Boutique Mama Grace"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                            Nom du Propriétaire <span className="text-rose-400">*</span>
                        </label>
                        <input
                            type="text"
                            required
                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3 text-white text-sm focus:border-[#14B8A6] outline-none transition-colors placeholder:text-slate-600"
                            value={ownerName}
                            onChange={e => setOwnerName(e.target.value)}
                            placeholder="Ex : Jean Mukendi"
                        />
                    </div>
                </div>

                {/* Email + Téléphone */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">Email</label>
                        <input
                            type="email"
                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3 text-white text-sm focus:border-[#14B8A6] outline-none transition-colors placeholder:text-slate-600"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder="client@exemple.com"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-slate-400 mb-1.5 uppercase tracking-wider">
                            Téléphone <span className="text-rose-400">*</span>
                        </label>
                        <input
                            type="tel"
                            required
                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3 text-white text-sm focus:border-[#14B8A6] outline-none transition-colors placeholder:text-slate-600"
                            value={phone}
                            onChange={e => setPhone(e.target.value)}
                            placeholder="+243 8XX XXX XXX"
                        />
                    </div>
                </div>

                {/* Plan d'abonnement */}
                <div>
                    <label className="block text-xs font-bold text-slate-400 mb-3 uppercase tracking-wider">
                        Plan d&apos;abonnement <span className="text-rose-400">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {BUSINESS_TYPES.map(opt => {
                            const isSelected = businessType === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setBusinessType(opt.value)}
                                    className={`relative flex items-center gap-3 p-3.5 rounded-xl border-2 text-left transition-all ${
                                        isSelected
                                            ? opt.color
                                            : "border-blue-900/30 bg-[#0A192F] text-slate-400 hover:border-blue-700/50 hover:text-slate-200"
                                    } ${opt.premium && isSelected ? "mf-gold-card !py-3.5" : ""}`}
                                >
                                    {/* Badge premium micro */}
                                    {opt.premium && (
                                        <span className="absolute -top-2 right-3 mf-badge text-[8px] px-2 py-0.5 rounded-full font-black uppercase tracking-widest">
                                            ★ Elite
                                        </span>
                                    )}
                                    <span className={`p-2 rounded-lg shrink-0 ${isSelected ? opt.iconBg : "bg-slate-800 text-slate-500"}`}>
                                        {opt.icon}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-[11px] font-black uppercase tracking-wide leading-tight">{opt.label}</p>
                                        <p className="text-[10px] opacity-60 leading-tight mt-0.5 truncate">{opt.sub}</p>
                                    </div>
                                    <span className={`ml-auto text-xs font-black shrink-0 ${isSelected ? "" : "text-slate-600"}`}>
                                        ${opt.price}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Récap plan sélectionné */}
                    <div className="mt-3 flex items-center justify-between px-4 py-2.5 bg-[#0A192F] border border-blue-900/30 rounded-xl">
                        <span className="text-[11px] text-slate-400 font-medium">Plan sélectionné :</span>
                        <span className="text-[11px] font-black text-white uppercase tracking-wide">
                            {selectedPlan.label} —{" "}
                            <span className="text-amber-400">${selectedPlan.price} / mois</span>
                            {selectedPlan.premium && <span className="ml-1 text-amber-500/70">(Institution)</span>}
                        </span>
                    </div>
                </div>

                {/* GPS */}
                <div className="flex items-center justify-between bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-2">
                        <MapPin size={14} className={location.lat !== 0 ? "text-emerald-400" : "text-slate-600"} />
                        <div>
                            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Localisation GPS</p>
                            <p className="text-xs font-mono text-slate-300">
                                {location.lat !== 0
                                    ? `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`
                                    : gpsLoading
                                        ? "Recherche en cours…"
                                        : gpsError
                                            ? <span className="text-rose-400">{gpsError}</span>
                                            : "Non récupérée"
                                }
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={fetchGps}
                        disabled={gpsLoading}
                        className="text-[10px] font-black uppercase text-[#14B8A6] hover:text-teal-300 transition-colors disabled:opacity-40"
                    >
                        {gpsLoading ? <Loader2 size={14} className="animate-spin" /> : location.lat !== 0 ? "Actualiser" : "Capturer"}
                    </button>
                </div>

                {/* Submit */}
                <div className="flex justify-end pt-2">
                    <button
                        type="submit"
                        disabled={loading}
                        className="flex items-center gap-2 bg-[#14B8A6] hover:bg-[#0D9488] disabled:opacity-50 text-white font-black text-sm uppercase tracking-widest py-3 px-8 rounded-xl transition-all shadow-lg shadow-teal-900/30"
                    >
                        {loading ? <><Loader2 size={16} className="animate-spin" /> Enregistrement…</> : "Valider l'enregistrement"}
                    </button>
                </div>
            </form>
        </div>
    );
}
