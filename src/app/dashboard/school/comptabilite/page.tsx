"use client";

import { useEffect, useState, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
    Calculator,
    DollarSign,
    TrendingUp,
    AlertCircle,
    Loader2,
    Wallet,
    ScanLine,
    Receipt,
    BarChart3,
} from "lucide-react";
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
} from "recharts";

type TxRow = {
    id: string;
    studentName: string;
    amount: number;
    date: Date | null;
    recuNo: string;
};

const CARD_STYLE =
    "bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 shadow-xl hover:border-amber-500/30 transition-all duration-300";
const ICON_WRAP = "w-12 h-12 rounded-2xl flex items-center justify-center border border-amber-500/20";

export default function ComptabilitePage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [totalAttendu, setTotalAttendu] = useState(0);
    const [totalEncaisse, setTotalEncaisse] = useState(0);
    const [transactions, setTransactions] = useState<TxRow[]>([]);
    const [paymentsByMonth, setPaymentsByMonth] = useState<{ month: string; total: number }[]>([]);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccess =
        roleLC === "admin_ecole" || roleLC === "comptable";

    const resteAPercevoir = useMemo(
        () => Math.max(0, totalAttendu - totalEncaisse),
        [totalAttendu, totalEncaisse]
    );
    const tauxRecouvrement = useMemo(
        () => (totalAttendu > 0 ? Math.round((totalEncaisse / totalAttendu) * 100) : 0),
        [totalAttendu, totalEncaisse]
    );

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;

        const load = async () => {
            setLoading(true);
            try {
                const [studentsSnap, txSnap] = await Promise.all([
                    getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId))),
                    getDocs(query(collection(db, "school_transactions"), where("schoolId", "==", schoolId))),
                ]);

                const students = studentsSnap.docs.map((d) => d.data() as any);
                const totalFees = students.reduce((sum, s) => sum + (Number(s.totalFees) || 0), 0);
                setTotalAttendu(totalFees);

                const isIncome = (data: { type?: string }) => {
                    const t = (data.type || "").toLowerCase();
                    return t === "income" || t === "recette" || t === "" || !data.type;
                };

                const txs = txSnap.docs
                    .map((d) => {
                        const data = d.data() as any;
                        const date = data.date?.toDate?.() ?? data.createdAt?.toDate?.() ?? null;
                        return {
                            id: d.id,
                            data,
                            studentName: data.studentName ?? "—",
                            amount: Number(data.amount) ?? 0,
                            date,
                            recuNo: d.id.slice(0, 8).toUpperCase(),
                        };
                    })
                    .filter((t) => isIncome(t.data));

                const totalPaid = txs.reduce((sum, t) => sum + t.amount, 0);
                setTotalEncaisse(totalPaid);

                const sorted = txs.filter((t) => t.date).sort((a, b) => (b.date!.getTime() - a.date!.getTime()));
                setTransactions(sorted.slice(0, 10));

                const byMonth: Record<string, number> = {};
                txs.forEach((t) => {
                    if (!t.date) return;
                    const key = `${t.date.getFullYear()}-${String(t.date.getMonth() + 1).padStart(2, "0")}`;
                    byMonth[key] = (byMonth[key] || 0) + t.amount;
                });
                const months = Object.entries(byMonth)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .slice(-12)
                    .map(([key, total]) => {
                        const [y, m] = key.split("-");
                        const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
                        const month = d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
                        return { month, total };
                    });
                setPaymentsByMonth(months);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [user, canAccess, schoolId]);

    if (!user) return null;
    if (!canAccess) {
        router.replace("/dashboard/school");
        return null;
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            <div className="flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                    <span>Dashboard</span>
                    <span className="opacity-50">/</span>
                    <span className="text-amber-400">Comptabilité</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Calculator className="text-amber-500" />
                    Tableau de bord comptable
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Total attendu, encaissé, recouvrement et dernières transactions
                </p>
            </div>

            {/* Global Stats Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-amber-500/10`}>
                        <DollarSign className="w-6 h-6 text-amber-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                        Total Attendu
                    </p>
                    <p className="text-2xl font-black text-white mt-1">{totalAttendu}$</p>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-emerald-500/10 border-emerald-500/20`}>
                        <TrendingUp className="w-6 h-6 text-emerald-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                        Total Encaissé
                    </p>
                    <p className="text-2xl font-black text-emerald-300 mt-1">{totalEncaisse}$</p>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-red-500/10 border-red-500/20`}>
                        <AlertCircle className="w-6 h-6 text-red-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                        Reste à Percevoir
                    </p>
                    <p className="text-2xl font-black text-red-300 mt-1">{resteAPercevoir}$</p>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-blue-500/10 border-blue-500/20`}>
                        <BarChart3 className="w-6 h-6 text-blue-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                        Taux de Recouvrement
                    </p>
                    <p className="text-2xl font-black text-white mt-1">{tauxRecouvrement}%</p>
                    <div className="mt-2 h-2 rounded-full bg-slate-700 overflow-hidden">
                        <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, tauxRecouvrement)}%` }}
                            transition={{ duration: 0.6, delay: 0.2 }}
                            className="h-full rounded-full bg-amber-500"
                        />
                    </div>
                </motion.div>
            </div>

            {/* Chart + Quick Actions */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 shadow-xl">
                    <h2 className="text-lg font-black text-white flex items-center gap-2 mb-4">
                        <BarChart3 className="w-5 h-5 text-amber-400" />
                        Encaissements par mois
                    </h2>
                    <div className="h-[280px]">
                        {paymentsByMonth.length === 0 ? (
                            <div className="h-full flex items-center justify-center text-slate-500 text-sm">
                                Aucun paiement enregistré
                            </div>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={paymentsByMonth} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                                    <XAxis dataKey="month" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                                    <Tooltip
                                        contentStyle={{
                                            backgroundColor: "#0f172a",
                                            border: "1px solid rgba(245,158,11,0.3)",
                                            borderRadius: "12px",
                                        }}
                                        labelStyle={{ color: "#e2e8f0" }}
                                        formatter={(value: number | undefined) => [`${value ?? 0}$`, "Total"]}
                                    />
                                    <Bar dataKey="total" fill="rgba(245,158,11,0.8)" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        )}
                    </div>
                </div>

                <div className="flex flex-col gap-4">
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                        <Wallet className="w-5 h-5 text-amber-400" />
                        Actions rapides
                    </h2>
                    <Link
                        href="/dashboard/school/frais-scolaires"
                        className="flex items-center justify-center gap-3 p-6 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest transition-all shadow-lg border border-amber-400/30"
                    >
                        <Receipt className="w-6 h-6" />
                        Encaisser un frais
                    </Link>
                    <Link
                        href="/dashboard/school/finance/check"
                        className="flex items-center justify-center gap-3 p-6 rounded-2xl bg-[#112240] hover:bg-[#1e3a5f] border-2 border-amber-500/40 text-amber-300 font-black text-sm uppercase tracking-widest transition-all"
                    >
                        <ScanLine className="w-6 h-6" />
                        Lancer le Contrôle Financier
                    </Link>
                </div>
            </div>

            {/* Recent Transactions */}
            <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl overflow-hidden shadow-xl">
                <h2 className="text-lg font-black text-white flex items-center gap-2 p-6 pb-0">
                    <Receipt className="w-5 h-5 text-amber-400" />
                    Dernières transactions (10)
                </h2>
                <div className="p-6 overflow-x-auto">
                    {transactions.length === 0 ? (
                        <p className="text-slate-500 text-sm">Aucune transaction.</p>
                    ) : (
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="text-[10px] uppercase text-slate-500 tracking-widest border-b border-amber-500/20">
                                    <th className="pb-3 pr-4 font-black">Élève</th>
                                    <th className="pb-3 pr-4 font-black">Montant</th>
                                    <th className="pb-3 pr-4 font-black">Date</th>
                                    <th className="pb-3 font-black">Reçu #</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transactions.map((tx) => (
                                    <tr
                                        key={tx.id}
                                        className="border-b border-slate-700/50 hover:bg-white/5 transition-colors"
                                    >
                                        <td className="py-3 pr-4 font-bold text-white">
                                            {tx.studentName}
                                        </td>
                                        <td className="py-3 pr-4 font-black text-emerald-400">
                                            +{tx.amount}$
                                        </td>
                                        <td className="py-3 pr-4 text-slate-400 text-sm">
                                            {tx.date
                                                ? tx.date.toLocaleDateString("fr-FR", {
                                                      day: "2-digit",
                                                      month: "short",
                                                      year: "numeric",
                                                  })
                                                : "—"}
                                        </td>
                                        <td className="py-3 font-mono text-[10px] text-amber-400/90">
                                            {tx.recuNo}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
        </div>
    );
}
