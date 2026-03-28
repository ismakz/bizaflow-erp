"use client";

import { useState, useEffect, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, query, where, orderBy, onSnapshot, Timestamp } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, ArrowLeft, Scale, CheckCircle2, AlertTriangle } from "lucide-react";

type Entry = { account_number: string; account_label: string; debit: number; credit: number; date: Timestamp | null; };

export default function BalancePage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccess = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "merchant";

    const [entries, setEntries] = useState<Entry[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedMonth, setSelectedMonth] = useState<string>(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    });

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;
        const q = query(collection(db, "accounting_entries"), where("schoolId", "==", schoolId), orderBy("date", "desc"));
        const unsub = onSnapshot(q, (snap) => {
            setEntries(snap.docs.map((d) => ({
                account_number: (d.data() as any).account_number ?? "",
                account_label: (d.data() as any).account_label ?? "",
                debit: Number((d.data() as any).debit) || 0,
                credit: Number((d.data() as any).credit) || 0,
                date: (d.data() as any).date ?? null,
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

    type AccountRow = { number: string; label: string; debit: number; credit: number; soldeDebit: number; soldeCredit: number; };

    const balanceRows = useMemo((): AccountRow[] => {
        const map: Record<string, AccountRow> = {};
        filteredEntries.forEach((e) => {
            if (!map[e.account_number]) {
                map[e.account_number] = { number: e.account_number, label: e.account_label, debit: 0, credit: 0, soldeDebit: 0, soldeCredit: 0 };
            }
            map[e.account_number].debit += e.debit;
            map[e.account_number].credit += e.credit;
        });
        for (const row of Object.values(map)) {
            const net = row.debit - row.credit;
            row.soldeDebit = net > 0 ? net : 0;
            row.soldeCredit = net < 0 ? Math.abs(net) : 0;
        }
        return Object.values(map).sort((a, b) => a.number.localeCompare(b.number));
    }, [filteredEntries]);

    const totalDebit = useMemo(() => balanceRows.reduce((s, r) => s + r.debit, 0), [balanceRows]);
    const totalCredit = useMemo(() => balanceRows.reduce((s, r) => s + r.credit, 0), [balanceRows]);
    const totalSoldeDebit = useMemo(() => balanceRows.reduce((s, r) => s + r.soldeDebit, 0), [balanceRows]);
    const totalSoldeCredit = useMemo(() => balanceRows.reduce((s, r) => s + r.soldeCredit, 0), [balanceRows]);
    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

    if (!user) return null;
    if (!canAccess) { router.replace("/dashboard/school/accounting"); return null; }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col gap-1">
                <Link href="/dashboard/school/accounting" className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400">
                    <ArrowLeft className="w-4 h-4" /> Comptabilité Générale
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Scale className="text-amber-500" /> Balance Comptable
                </h1>
                <p className="text-slate-400 text-sm mt-1">Synthèse des soldes — Vérification de l'équilibre OHADA</p>
            </div>

            <div className="flex items-center gap-4">
                <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}
                    className="bg-[#112240]/70 border border-amber-500/20 rounded-xl px-4 py-2.5 text-white font-bold text-sm focus:outline-none" />
                <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-bold ${
                    isBalanced ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300" : "bg-red-500/10 border-red-500/30 text-red-300"
                }`}>
                    {isBalanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                    {isBalanced ? "Balance équilibrée" : "Balance déséquilibrée"}
                </div>
            </div>

            <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl overflow-hidden shadow-xl">
                {loading ? (
                    <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>
                ) : balanceRows.length === 0 ? (
                    <div className="flex flex-col items-center py-16 text-slate-500">
                        <Scale className="w-12 h-12 mb-3 opacity-30" />
                        <p className="font-black uppercase tracking-widest text-sm">Aucune écriture ce mois</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm border-collapse">
                            <thead>
                                <tr className="text-[9px] uppercase text-slate-500 tracking-widest border-b border-amber-500/15 bg-[#0A192F]/30">
                                    <th className="py-3 pl-5 pr-3 font-black w-20">N° Compte</th>
                                    <th className="py-3 pr-3 font-black">Intitulé</th>
                                    <th className="py-3 pr-3 font-black text-right w-28">Mvt Débit</th>
                                    <th className="py-3 pr-3 font-black text-right w-28">Mvt Crédit</th>
                                    <th className="py-3 pr-3 font-black text-right w-28">Solde Débiteur</th>
                                    <th className="py-3 pr-5 font-black text-right w-28">Solde Créditeur</th>
                                </tr>
                            </thead>
                            <tbody>
                                {balanceRows.map((row) => (
                                    <tr key={row.number} className="border-b border-slate-700/20 hover:bg-white/5 transition-colors">
                                        <td className="py-3 pl-5 pr-3 font-black text-amber-300 font-mono">{row.number}</td>
                                        <td className="py-3 pr-3 text-white font-bold">{row.label}</td>
                                        <td className="py-3 pr-3 text-right font-black text-emerald-400">
                                            {row.debit > 0 ? `${row.debit.toLocaleString("fr-FR")}$` : "—"}
                                        </td>
                                        <td className="py-3 pr-3 text-right font-black text-blue-300">
                                            {row.credit > 0 ? `${row.credit.toLocaleString("fr-FR")}$` : "—"}
                                        </td>
                                        <td className="py-3 pr-3 text-right font-black text-white">
                                            {row.soldeDebit > 0 ? `${row.soldeDebit.toLocaleString("fr-FR")}$` : "—"}
                                        </td>
                                        <td className="py-3 pr-5 text-right font-black text-white">
                                            {row.soldeCredit > 0 ? `${row.soldeCredit.toLocaleString("fr-FR")}$` : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr className="border-t-2 border-amber-500/30 bg-[#0A192F]/40">
                                    <td colSpan={2} className="py-3 pl-5 font-black text-xs uppercase tracking-widest text-slate-400">Totaux</td>
                                    <td className="py-3 pr-3 text-right font-black text-emerald-300">{totalDebit.toLocaleString("fr-FR")}$</td>
                                    <td className="py-3 pr-3 text-right font-black text-blue-300">{totalCredit.toLocaleString("fr-FR")}$</td>
                                    <td className="py-3 pr-3 text-right font-black text-white">{totalSoldeDebit.toLocaleString("fr-FR")}$</td>
                                    <td className="py-3 pr-5 text-right font-black text-white">{totalSoldeCredit.toLocaleString("fr-FR")}$</td>
                                </tr>
                                <tr className="bg-[#0A192F]/20">
                                    <td colSpan={6} className="py-2 pl-5">
                                        <div className={`flex items-center gap-2 text-xs font-black ${isBalanced ? "text-emerald-400" : "text-red-400"}`}>
                                            {isBalanced ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                                            {isBalanced
                                                ? "✓ La balance est équilibrée (Σ Débits = Σ Crédits)"
                                                : `⚠ Écart de ${Math.abs(totalDebit - totalCredit).toFixed(2)}$ — Vérifier les écritures`}
                                        </div>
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
