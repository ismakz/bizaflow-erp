"use client";

import { useState, useEffect, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, query, where, orderBy, onSnapshot, Timestamp } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Layers, ArrowLeft, Loader2, ChevronDown, ChevronUp } from "lucide-react";

type Entry = {
    id: string;
    date: Timestamp | null;
    account_number: string;
    account_label: string;
    libelle: string;
    debit: number;
    credit: number;
    transaction_id: string;
    validated: boolean;
};

function formatDate(ts: Timestamp | null): string {
    if (!ts) return "—";
    try { return ts.toDate().toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }); }
    catch { return "—"; }
}

export default function GrandLivrePage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccess = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "merchant";

    const [entries, setEntries] = useState<Entry[]>([]);
    const [loading, setLoading] = useState(true);
    const [expandedAccounts, setExpandedAccounts] = useState<Set<string>>(new Set());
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
                validated: Boolean((d.data() as any).validated),
            })));
            setLoading(false);
        }, (err) => { console.error(err); setLoading(false); });
        return () => unsub();
    }, [user, canAccess, schoolId]);

    const filteredEntries = useMemo(() => {
        if (!selectedMonth) return entries;
        const [yr, mo] = selectedMonth.split("-").map(Number);
        return entries.filter((e) => {
            if (!e.date) return false;
            try { const d = e.date.toDate(); return d.getFullYear() === yr && d.getMonth() + 1 === mo; }
            catch { return false; }
        });
    }, [entries, selectedMonth]);

    // Group by account number
    const byAccount = useMemo(() => {
        const map: Record<string, { label: string; entries: Entry[]; totalDebit: number; totalCredit: number; solde: number }> = {};
        filteredEntries.forEach((e) => {
            if (!map[e.account_number]) {
                map[e.account_number] = { label: e.account_label, entries: [], totalDebit: 0, totalCredit: 0, solde: 0 };
            }
            map[e.account_number].entries.push(e);
            map[e.account_number].totalDebit += e.debit;
            map[e.account_number].totalCredit += e.credit;
        });
        for (const acc of Object.values(map)) {
            acc.solde = acc.totalDebit - acc.totalCredit;
        }
        return Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
    }, [filteredEntries]);

    const toggleAccount = (num: string) => {
        setExpandedAccounts((prev) => {
            const next = new Set(prev);
            next.has(num) ? next.delete(num) : next.add(num);
            return next;
        });
    };

    if (!user) return null;
    if (!canAccess) { router.replace("/dashboard/school/accounting"); return null; }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col gap-1">
                <Link href="/dashboard/school/accounting" className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400">
                    <ArrowLeft className="w-4 h-4" /> Comptabilité Générale
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Layers className="text-amber-500" /> Grand Livre
                </h1>
                <p className="text-slate-400 text-sm mt-1">Détail des mouvements par compte OHADA</p>
            </div>

            <input
                type="month" value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-[#112240]/70 border border-amber-500/20 rounded-xl px-4 py-2.5 text-white font-bold text-sm focus:outline-none"
            />

            {loading ? (
                <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>
            ) : byAccount.length === 0 ? (
                <div className="flex flex-col items-center py-16 text-slate-500">
                    <Layers className="w-12 h-12 mb-3 opacity-30" />
                    <p className="font-black uppercase tracking-widest text-sm">Aucune écriture ce mois</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {byAccount.map(([num, acc]) => (
                        <div key={num} className="bg-[#112240]/70 backdrop-blur border border-amber-500/15 rounded-2xl overflow-hidden shadow-xl">
                            {/* Account header */}
                            <button
                                type="button"
                                onClick={() => toggleAccount(num)}
                                className="w-full flex items-center justify-between px-6 py-4 hover:bg-white/5 transition-colors"
                            >
                                <div className="flex items-center gap-4">
                                    <span className="font-black text-amber-300 text-lg font-mono w-14 shrink-0">{num}</span>
                                    <div className="text-left">
                                        <p className="font-black text-white text-sm">{acc.label}</p>
                                        <p className="text-[10px] text-slate-500">{acc.entries.length} mouvement{acc.entries.length > 1 ? "s" : ""}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-6 text-xs">
                                    <div className="text-right hidden sm:block">
                                        <p className="text-slate-500 text-[9px] uppercase tracking-widest">Débit</p>
                                        <p className="font-black text-emerald-400">{acc.totalDebit.toLocaleString("fr-FR")}$</p>
                                    </div>
                                    <div className="text-right hidden sm:block">
                                        <p className="text-slate-500 text-[9px] uppercase tracking-widest">Crédit</p>
                                        <p className="font-black text-blue-300">{acc.totalCredit.toLocaleString("fr-FR")}$</p>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-slate-500 text-[9px] uppercase tracking-widest">Solde</p>
                                        <p className={`font-black ${acc.solde >= 0 ? "text-amber-300" : "text-red-300"}`}>
                                            {acc.solde >= 0 ? "+" : ""}{acc.solde.toLocaleString("fr-FR")}$
                                        </p>
                                    </div>
                                    {expandedAccounts.has(num) ? (
                                        <ChevronUp className="w-4 h-4 text-slate-400" />
                                    ) : (
                                        <ChevronDown className="w-4 h-4 text-slate-400" />
                                    )}
                                </div>
                            </button>

                            {/* Account lines */}
                            <AnimatePresence>
                                {expandedAccounts.has(num) && (
                                    <motion.div
                                        initial={{ height: 0, opacity: 0 }}
                                        animate={{ height: "auto", opacity: 1 }}
                                        exit={{ height: 0, opacity: 0 }}
                                        className="overflow-hidden"
                                    >
                                        <div className="border-t border-amber-500/10">
                                            <table className="w-full text-xs">
                                                <thead>
                                                    <tr className="text-[9px] uppercase text-slate-500 tracking-widest bg-[#0A192F]/30">
                                                        <th className="py-2 pl-6 pr-3 font-black text-left">Date</th>
                                                        <th className="py-2 pr-3 font-black text-left">Libellé</th>
                                                        <th className="py-2 pr-3 font-black text-right">Débit</th>
                                                        <th className="py-2 pr-6 font-black text-right">Crédit</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {acc.entries.map((e) => (
                                                        <tr key={e.id} className="border-t border-slate-700/20 hover:bg-white/5">
                                                            <td className="py-2.5 pl-6 pr-3 text-slate-400 whitespace-nowrap">{formatDate(e.date)}</td>
                                                            <td className="py-2.5 pr-3 text-white truncate max-w-[200px]">{e.libelle}</td>
                                                            <td className="py-2.5 pr-3 text-right font-black text-emerald-400">
                                                                {e.debit > 0 ? `${e.debit.toLocaleString("fr-FR")}$` : "—"}
                                                            </td>
                                                            <td className="py-2.5 pr-6 text-right font-black text-blue-300">
                                                                {e.credit > 0 ? `${e.credit.toLocaleString("fr-FR")}$` : "—"}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
