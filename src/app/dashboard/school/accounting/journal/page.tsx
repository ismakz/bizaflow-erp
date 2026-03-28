"use client";

import { useState, useEffect, useMemo } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    query,
    where,
    orderBy,
    onSnapshot,
    doc,
    updateDoc,
    serverTimestamp,
    Timestamp,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    BookOpen,
    ArrowLeft,
    Loader2,
    CheckCircle2,
    Clock,
    Filter,
    CalendarDays,
    TrendingDown,
    TrendingUp,
    ShieldCheck,
    AlertTriangle,
    ChevronDown,
} from "lucide-react";

type Entry = {
    id: string;
    date: Timestamp | null;
    account_number: string;
    account_label: string;
    libelle: string;
    debit: number;
    credit: number;
    transaction_id: string;
    type: string;
    validated: boolean;
    createdBy?: string;
};

function formatDate(ts: Timestamp | null): string {
    if (!ts) return "—";
    try {
        return ts.toDate().toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
    } catch { return "—"; }
}

export default function JournalPage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccess = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "merchant";
    const canValidate = roleLC === "comptable" || roleLC === "admin_ecole" || roleLC === "merchant";

    const [entries, setEntries] = useState<Entry[]>([]);
    const [loading, setLoading] = useState(true);
    const [validatingId, setValidatingId] = useState<string | null>(null);
    const [filterType, setFilterType] = useState<"all" | "payment" | "expense">("all");
    const [filterValidated, setFilterValidated] = useState<"all" | "validated" | "pending">("all");
    const [selectedMonth, setSelectedMonth] = useState<string>(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    });

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;

        const q = query(
            collection(db, "accounting_entries"),
            where("schoolId", "==", schoolId),
            orderBy("date", "desc")
        );

        const unsub = onSnapshot(q, (snap) => {
            setEntries(snap.docs.map((d) => ({
                id: d.id,
                date: (d.data() as any).date ?? null,
                account_number: (d.data() as any).account_number ?? "",
                account_label: (d.data() as any).account_label ?? "",
                libelle: (d.data() as any).libelle ?? "",
                debit: Number((d.data() as any).debit) || 0,
                credit: Number((d.data() as any).credit) || 0,
                transaction_id: (d.data() as any).transaction_id ?? "",
                type: (d.data() as any).type ?? "",
                validated: Boolean((d.data() as any).validated),
                createdBy: (d.data() as any).createdBy,
            })));
            setLoading(false);
        }, (err) => { console.error(err); setLoading(false); });

        return () => unsub();
    }, [user, canAccess, schoolId]);

    const filteredEntries = useMemo(() => {
        let list = entries;
        // Month filter
        if (selectedMonth) {
            const [yr, mo] = selectedMonth.split("-").map(Number);
            list = list.filter((e) => {
                if (!e.date) return false;
                try { const d = e.date.toDate(); return d.getFullYear() === yr && d.getMonth() + 1 === mo; }
                catch { return false; }
            });
        }
        if (filterType !== "all") list = list.filter((e) => e.type === filterType);
        if (filterValidated === "validated") list = list.filter((e) => e.validated);
        if (filterValidated === "pending") list = list.filter((e) => !e.validated);
        return list;
    }, [entries, selectedMonth, filterType, filterValidated]);

    // Balance check: total debit must equal total credit
    const totalDebit = useMemo(() => filteredEntries.reduce((s, e) => s + e.debit, 0), [filteredEntries]);
    const totalCredit = useMemo(() => filteredEntries.reduce((s, e) => s + e.credit, 0), [filteredEntries]);
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

    const handleValidate = async (id: string) => {
        if (!canValidate) return;
        setValidatingId(id);
        try {
            await updateDoc(doc(db, "accounting_entries", id), {
                validated: true,
                validatedAt: serverTimestamp(),
                validatedBy: (user as any)?.name || (user as any)?.email || "Comptable",
            });
        } catch (err) { console.error(err); }
        finally { setValidatingId(null); }
    };

    if (!user) return null;
    if (!canAccess) { router.replace("/dashboard/school/accounting"); return null; }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Header */}
            <div className="flex flex-col gap-1">
                <Link href="/dashboard/school/accounting" className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400">
                    <ArrowLeft className="w-4 h-4" /> Comptabilité Générale
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <BookOpen className="text-amber-500" />
                    Journal des Opérations
                </h1>
                <p className="text-slate-400 text-sm mt-1">Toutes les écritures comptables (double entrée OHADA)</p>
            </div>

            {/* Balance indicator */}
            <div className={`flex items-center gap-3 px-5 py-3 rounded-2xl border text-sm font-bold ${
                isBalanced
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-red-500/10 border-red-500/30 text-red-300"
            }`}>
                {isBalanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                <span>
                    {isBalanced
                        ? `✓ Balance équilibrée — Débits = Crédits = ${totalDebit.toLocaleString("fr-FR")}$`
                        : `⚠ Balance déséquilibrée — Débits: ${totalDebit.toLocaleString("fr-FR")}$ ≠ Crédits: ${totalCredit.toLocaleString("fr-FR")}$`}
                </span>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3">
                <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="bg-[#112240]/70 border border-amber-500/20 rounded-xl px-4 py-2.5 text-white font-bold text-sm focus:outline-none focus:border-amber-500/50"
                />
                <div className="relative">
                    <select value={filterType} onChange={(e) => setFilterType(e.target.value as any)}
                        className="appearance-none bg-[#112240]/70 border border-amber-500/20 rounded-xl px-4 py-2.5 pr-9 text-white font-bold text-sm focus:outline-none focus:border-amber-500/50">
                        <option value="all">Tous types</option>
                        <option value="payment">Recettes</option>
                        <option value="expense">Dépenses</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 pointer-events-none" />
                </div>
                <div className="relative">
                    <select value={filterValidated} onChange={(e) => setFilterValidated(e.target.value as any)}
                        className="appearance-none bg-[#112240]/70 border border-amber-500/20 rounded-xl px-4 py-2.5 pr-9 text-white font-bold text-sm focus:outline-none focus:border-amber-500/50">
                        <option value="all">Toutes écritures</option>
                        <option value="validated">Validées</option>
                        <option value="pending">En attente</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 pointer-events-none" />
                </div>
                <div className="flex items-center gap-2 ml-auto text-xs text-slate-400 font-bold bg-[#112240]/60 border border-amber-500/10 rounded-xl px-4 py-2.5">
                    <Filter className="w-3.5 h-3.5" />
                    {filteredEntries.length} ligne{filteredEntries.length !== 1 ? "s" : ""}
                </div>
            </div>

            {/* Journal table */}
            <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl overflow-hidden shadow-xl">
                {loading ? (
                    <div className="flex items-center justify-center py-20">
                        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
                    </div>
                ) : filteredEntries.length === 0 ? (
                    <div className="flex flex-col items-center py-16 text-slate-500">
                        <BookOpen className="w-12 h-12 mb-3 opacity-30" />
                        <p className="font-black uppercase tracking-widest text-sm">Aucune écriture ce mois</p>
                        <p className="text-xs mt-1">Les paiements et dépenses génèrent des écritures automatiques.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm border-collapse">
                            <thead>
                                <tr className="text-[9px] uppercase text-slate-500 tracking-widest border-b border-amber-500/15 bg-[#0A192F]/30">
                                    <th className="py-3 pl-5 pr-3 font-black">Date</th>
                                    <th className="py-3 pr-3 font-black w-20">N° Compte</th>
                                    <th className="py-3 pr-3 font-black">Libellé</th>
                                    <th className="py-3 pr-3 font-black text-right w-28">Débit</th>
                                    <th className="py-3 pr-3 font-black text-right w-28">Crédit</th>
                                    <th className="py-3 pr-5 font-black text-center w-24">Statut</th>
                                </tr>
                            </thead>
                            <tbody>
                                <AnimatePresence>
                                    {filteredEntries.map((e) => (
                                        <motion.tr
                                            key={e.id}
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            className="border-b border-slate-700/20 hover:bg-white/5 transition-colors group"
                                        >
                                            <td className="py-3 pl-5 pr-3 text-slate-400 text-xs whitespace-nowrap">
                                                {formatDate(e.date)}
                                            </td>
                                            <td className="py-3 pr-3">
                                                <span className="font-black text-amber-300 text-xs font-mono">
                                                    {e.account_number}
                                                </span>
                                                <span className="block text-[9px] text-slate-500">{e.account_label}</span>
                                            </td>
                                            <td className="py-3 pr-3">
                                                <p className="text-white font-bold text-xs truncate max-w-[240px]">{e.libelle}</p>
                                                {e.createdBy && (
                                                    <p className="text-[9px] text-slate-600">{e.createdBy}</p>
                                                )}
                                            </td>
                                            <td className="py-3 pr-3 text-right">
                                                {e.debit > 0 ? (
                                                    <span className="font-black text-emerald-400 text-sm flex items-center justify-end gap-1">
                                                        <TrendingDown className="w-3 h-3" />
                                                        {e.debit.toLocaleString("fr-FR")}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-700">—</span>
                                                )}
                                            </td>
                                            <td className="py-3 pr-3 text-right">
                                                {e.credit > 0 ? (
                                                    <span className="font-black text-blue-300 text-sm flex items-center justify-end gap-1">
                                                        <TrendingUp className="w-3 h-3" />
                                                        {e.credit.toLocaleString("fr-FR")}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-700">—</span>
                                                )}
                                            </td>
                                            <td className="py-3 pr-5 text-center">
                                                {e.validated ? (
                                                    <span className="inline-flex items-center gap-1 text-[9px] font-black text-emerald-400 uppercase tracking-widest">
                                                        <CheckCircle2 className="w-3 h-3" /> Validé
                                                    </span>
                                                ) : canValidate ? (
                                                    <button
                                                        onClick={() => handleValidate(e.id)}
                                                        disabled={validatingId === e.id}
                                                        className="inline-flex items-center gap-1 text-[9px] font-black text-amber-400 hover:text-amber-300 uppercase tracking-widest transition-all disabled:opacity-50"
                                                    >
                                                        {validatingId === e.id ? (
                                                            <Loader2 className="w-3 h-3 animate-spin" />
                                                        ) : (
                                                            <ShieldCheck className="w-3 h-3" />
                                                        )}
                                                        Valider
                                                    </button>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-[9px] font-black text-slate-500 uppercase tracking-widest">
                                                        <Clock className="w-3 h-3" /> Attente
                                                    </span>
                                                )}
                                            </td>
                                        </motion.tr>
                                    ))}
                                </AnimatePresence>
                            </tbody>
                            {/* Totals footer */}
                            <tfoot>
                                <tr className="bg-[#0A192F]/40 border-t border-amber-500/20">
                                    <td colSpan={3} className="py-3 pl-5 font-black text-xs uppercase tracking-widest text-slate-400">
                                        Totaux
                                    </td>
                                    <td className="py-3 pr-3 text-right font-black text-emerald-300">
                                        {totalDebit.toLocaleString("fr-FR")}$
                                    </td>
                                    <td className="py-3 pr-3 text-right font-black text-blue-300">
                                        {totalCredit.toLocaleString("fr-FR")}$
                                    </td>
                                    <td className="py-3 pr-5 text-center">
                                        {isBalanced ? (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-400 mx-auto" />
                                        ) : (
                                            <AlertTriangle className="w-4 h-4 text-red-400 mx-auto" />
                                        )}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
