"use client";

import { useState, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Library, TrendingDown, TrendingUp, Wallet, Building2, Search } from "lucide-react";
import { OHADA_ACCOUNTS, OhadaAccount } from "@/config/ohada_accounts";

const CLASS_INFO: Record<number, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
    1: { label: "Classe 1 — Comptes de ressources durables", color: "text-purple-300", bg: "bg-purple-500/10 border-purple-500/20", icon: <Building2 className="w-4 h-4" /> },
    2: { label: "Classe 2 — Comptes d'actif immobilisé", color: "text-blue-300", bg: "bg-blue-500/10 border-blue-500/20", icon: <Building2 className="w-4 h-4" /> },
    3: { label: "Classe 3 — Comptes de stocks", color: "text-cyan-300", bg: "bg-cyan-500/10 border-cyan-500/20", icon: <Building2 className="w-4 h-4" /> },
    4: { label: "Classe 4 — Comptes de tiers", color: "text-orange-300", bg: "bg-orange-500/10 border-orange-500/20", icon: <Wallet className="w-4 h-4" /> },
    5: { label: "Classe 5 — Comptes de trésorerie", color: "text-emerald-300", bg: "bg-emerald-500/10 border-emerald-500/20", icon: <Wallet className="w-4 h-4" /> },
    6: { label: "Classe 6 — Comptes de charges", color: "text-red-300", bg: "bg-red-500/10 border-red-500/20", icon: <TrendingDown className="w-4 h-4" /> },
    7: { label: "Classe 7 — Comptes de produits", color: "text-green-300", bg: "bg-green-500/10 border-green-500/20", icon: <TrendingUp className="w-4 h-4" /> },
};

export default function PlanComptesPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [search, setSearch] = useState("");

    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccess = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "merchant";

    const filtered = useMemo<OhadaAccount[]>(() => {
        if (!search.trim()) return OHADA_ACCOUNTS;
        const q = search.toLowerCase();
        return OHADA_ACCOUNTS.filter(
            (a) => a.number.includes(q) || a.label.toLowerCase().includes(q) || a.fullLabel.toLowerCase().includes(q)
        );
    }, [search]);

    const byClass = useMemo(() => {
        const map: Record<number, OhadaAccount[]> = {};
        filtered.forEach((a) => {
            if (!map[a.class]) map[a.class] = [];
            map[a.class].push(a);
        });
        return Object.entries(map).map(([c, accs]) => [Number(c), accs] as [number, OhadaAccount[]]).sort((a, b) => a[0] - b[0]);
    }, [filtered]);

    if (!user) return null;
    if (!canAccess) { router.replace("/dashboard/school/accounting"); return null; }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col gap-1">
                <Link href="/dashboard/school/accounting" className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400">
                    <ArrowLeft className="w-4 h-4" /> Comptabilité Générale
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Library className="text-amber-500" /> Plan de Comptes OHADA
                </h1>
                <p className="text-slate-400 text-sm mt-1">Référentiel des comptes utilisés — SYSCOHADA Révisé (Module Scolaire)</p>
            </div>

            {/* Search */}
            <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                    type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher un compte (ex: 571, Caisse, Salaires...)"
                    className="w-full bg-[#112240]/70 border border-amber-500/20 rounded-2xl pl-10 pr-4 py-3 text-white font-bold text-sm focus:outline-none focus:border-amber-500/50 placeholder:text-slate-600"
                />
            </div>

            {/* Info banner */}
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 text-sm text-amber-200/80 font-bold flex gap-3">
                <Library className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                    <p className="text-amber-300 font-black mb-0.5">Plan OHADA — Système Comptable OHADA (SYSCOHADA)</p>
                    <p className="text-xs font-normal text-slate-400">Ce référentiel est adapté aux établissements scolaires en RDC. Les comptes marqués <span className="text-amber-300">★</span> sont ceux couramment utilisés dans les formulaires de saisie.</p>
                </div>
            </div>

            {/* Account classes */}
            <div className="space-y-4">
                {byClass.map(([cls, accounts]) => {
                    const info = CLASS_INFO[cls] ?? { label: `Classe ${cls}`, color: "text-white", bg: "bg-white/5 border-white/10", icon: null };
                    return (
                        <div key={cls} className="bg-[#112240]/70 backdrop-blur border border-amber-500/15 rounded-2xl overflow-hidden shadow-xl">
                            <div className={`flex items-center gap-3 px-6 py-3 border-b border-amber-500/10 ${info.bg.split(" ")[0]}`}>
                                <span className={info.color}>{info.icon}</span>
                                <h2 className={`font-black text-sm ${info.color}`}>{info.label}</h2>
                                <span className="ml-auto text-[10px] text-slate-600 font-black">{accounts.length} compte{accounts.length > 1 ? "s" : ""}</span>
                            </div>
                            <div className="divide-y divide-slate-700/20">
                                {accounts.map((acc) => (
                                    <div key={acc.number} className="flex items-start justify-between gap-4 px-6 py-3 hover:bg-white/5 transition-colors">
                                        <div className="flex items-start gap-4">
                                            <span className="font-black text-amber-300 font-mono text-sm w-12 shrink-0">{acc.number}</span>
                                            <div>
                                                <p className="font-black text-white text-sm">
                                                    {acc.label}
                                                    {acc.isDefault && <span className="ml-1.5 text-amber-400">★</span>}
                                                </p>
                                                <p className="text-xs text-slate-400 mt-0.5">{acc.fullLabel}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-lg border ${
                                                acc.type === "charge" ? "text-red-300 bg-red-500/10 border-red-500/20" :
                                                acc.type === "produit" ? "text-green-300 bg-green-500/10 border-green-500/20" :
                                                acc.type === "actif" ? "text-emerald-300 bg-emerald-500/10 border-emerald-500/20" :
                                                "text-blue-300 bg-blue-500/10 border-blue-500/20"
                                            }`}>{acc.type}</span>
                                            <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-lg border ${
                                                acc.normalSide === "debit" ? "text-amber-300 bg-amber-500/10 border-amber-500/20" : "text-sky-300 bg-sky-500/10 border-sky-500/20"
                                            }`}>
                                                solde {acc.normalSide === "debit" ? "D" : "C"}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>

            {byClass.length === 0 && (
                <div className="flex flex-col items-center py-16 text-slate-500">
                    <Library className="w-12 h-12 mb-3 opacity-30" />
                    <p className="font-black uppercase tracking-widest text-sm">Aucun compte trouvé</p>
                </div>
            )}
        </div>
    );
}
