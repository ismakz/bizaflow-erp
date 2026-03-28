"use client";

import { useEffect, useState, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
    PieChart as PieChartIcon,
    DollarSign,
    TrendingUp,
    AlertCircle,
    Loader2,
    Receipt,
    Banknote,
    AlertTriangle,
    Settings,
} from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import {
    getSchoolPaymentRecordedByLabel,
    isSchoolSecretaryRole,
} from "@/lib/school-logic";

const CARD_STYLE =
    "bg-[#112240]/70 backdrop-blur border border-white/10 rounded-2xl p-6 shadow-xl transition-all duration-300 relative overflow-hidden";
const CARD_GLOW_AMBER = "shadow-[0_0_28px_rgba(255,193,7,0.18)] hover:shadow-[0_0_40px_rgba(255,193,7,0.26)]";
const CARD_GLOW_EMERALD = "shadow-[0_0_28px_rgba(16,185,129,0.18)] hover:shadow-[0_0_40px_rgba(16,185,129,0.26)]";
const CARD_GLOW_RED = "shadow-[0_0_28px_rgba(239,68,68,0.14)] hover:shadow-[0_0_40px_rgba(239,68,68,0.22)]";

const ICON_TOP_RIGHT = "absolute top-4 right-4 opacity-80";

const PIE_COLORS = ["#F59E0B", "#10B981", "#EF4444"];

function isIncomeTx(data: { type?: string }): boolean {
    const t = (data.type || "").toLowerCase();
    return t === "income" || t === "recette" || !data.type;
}

export default function SchoolAccountingDashboardPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [totalExpected, setTotalExpected] = useState(0);
    const [totalCollected, setTotalCollected] = useState(0);
    const [totalDebt, setTotalDebt] = useState(0);
    const [myTodayEncaissements, setMyTodayEncaissements] = useState(0);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const isSecretaryUser = isSchoolSecretaryRole(user?.role);
    const canAccess =
        roleLC === "admin_ecole" ||
        roleLC === "comptable" ||
        isSecretaryUser;
    const canEditExpenses = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "merchant";

    const encaissementPct = useMemo(() => {
        if (!totalExpected) return 0;
        return Math.max(0, Math.min(100, Math.round((totalCollected / totalExpected) * 100)));
    }, [totalCollected, totalExpected]);

    const pieData = useMemo(() => {
        const collected = totalCollected;
        const debt = Math.max(0, totalDebt);
        return [
            { name: "Encaissé", value: collected, color: PIE_COLORS[1] },
            { name: "Dette", value: debt, color: PIE_COLORS[2] },
        ].filter((d) => d.value > 0);
    }, [totalCollected, totalDebt]);

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;

        const load = async () => {
            setLoading(true);
            try {
                if (isSecretaryUser) {
                    const myLabel = getSchoolPaymentRecordedByLabel(user).trim();
                    const paymentsSnap = await getDocs(
                        query(collection(db, "payments"), where("schoolId", "==", schoolId))
                    );
                    const now = new Date();
                    let todayMine = 0;
                    paymentsSnap.docs.forEach((d) => {
                        const data = d.data() as {
                            amount?: unknown;
                            date?: { toDate?: () => Date };
                            recordedBy?: unknown;
                        };
                        const by = String(data.recordedBy ?? "").trim();
                        if (!myLabel || by !== myLabel) return;
                        const paymentDate = data.date?.toDate?.();
                        if (!paymentDate) return;
                        if (
                            paymentDate.getFullYear() !== now.getFullYear() ||
                            paymentDate.getMonth() !== now.getMonth() ||
                            paymentDate.getDate() !== now.getDate()
                        ) {
                            return;
                        }
                        todayMine += Number(data.amount) || 0;
                    });
                    setMyTodayEncaissements(todayMine);
                    setTotalExpected(0);
                    setTotalCollected(0);
                    setTotalDebt(0);
                } else {
                    const [studentsSnap, paymentsSnap] = await Promise.all([
                        getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId))),
                        getDocs(query(collection(db, "payments"), where("schoolId", "==", schoolId))),
                    ]);

                    const students = studentsSnap.docs.map((d) => d.data() as any);
                    const expected = students.reduce((sum, s) => sum + (Number(s.totalFees) || 0), 0);
                    setTotalExpected(expected);

                    let collected = 0;
                    paymentsSnap.docs.forEach((d) => {
                        const data = d.data() as any;
                        collected += Number(data.amount) || 0;
                    });
                    setTotalCollected(collected);
                    setTotalDebt(Math.max(0, expected - collected));
                }
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [user, canAccess, schoolId, isSecretaryUser]);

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
                    <span className="text-amber-400">Gestion Financière</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <PieChartIcon className="text-amber-500" />
                    Tableau de Bord
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    KPIs et progression des encaissements
                </p>
            </div>

            {/* KPIs : vue restreinte pour la secrétaire (encaissements du jour uniquement) */}
            {isSecretaryUser ? (
                <div className="grid grid-cols-1 gap-5">
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`${CARD_STYLE} ${CARD_GLOW_EMERALD}`}
                    >
                        <div className={ICON_TOP_RIGHT}>
                            <Banknote className="w-5 h-5 text-emerald-400" />
                        </div>
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                            Mes encaissements aujourd&apos;hui
                        </p>
                        <p className="text-2xl font-black text-emerald-300 mt-1">{myTodayEncaissements}$</p>
                        <p className="text-xs text-slate-500 mt-2">
                            Montant des paiements que vous avez enregistrés aujourd&apos;hui (caisse).
                        </p>
                    </motion.div>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`${CARD_STYLE} ${CARD_GLOW_AMBER}`}
                    >
                        <div className={ICON_TOP_RIGHT}>
                            <DollarSign className="w-5 h-5 text-amber-400" />
                        </div>
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                            Total Frais Attendus
                        </p>
                        <p className="text-2xl font-black text-white mt-1">{totalExpected}$</p>
                    </motion.div>

                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.05 }}
                        className={`${CARD_STYLE} ${CARD_GLOW_EMERALD}`}
                    >
                        <div className={ICON_TOP_RIGHT}>
                            <TrendingUp className="w-5 h-5 text-emerald-400" />
                        </div>
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                            Total Encaissé
                        </p>
                        <p className="text-2xl font-black text-emerald-300 mt-1">{totalCollected}$</p>
                    </motion.div>

                    <motion.div
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1 }}
                        className={`${CARD_STYLE} ${CARD_GLOW_RED}`}
                    >
                        <div className={ICON_TOP_RIGHT}>
                            <AlertCircle className="w-5 h-5 text-red-400" />
                        </div>
                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                            Total Dette
                        </p>
                        <p className="text-2xl font-black text-red-300 mt-1">{totalDebt}$</p>
                    </motion.div>
                </div>
            )}

            {/* Pie Chart + Quick links */}
            <div
                className={`grid grid-cols-1 gap-6 ${isSecretaryUser ? "" : "lg:grid-cols-3"}`}
            >
                {!isSecretaryUser && (
                <div className="lg:col-span-2 bg-[#112240]/70 backdrop-blur border border-white/10 rounded-2xl p-6 shadow-xl relative overflow-hidden">
                    <h2 className="text-lg font-black text-white flex items-center gap-2 mb-4">
                        <PieChartIcon className="w-5 h-5 text-amber-400" />
                        Progression des paiements
                    </h2>

                    <div
                        className="h-[280px] rounded-xl relative"
                        style={{
                            boxShadow: "inset 0 0 35px rgba(16, 185, 129, 0.10)",
                        }}
                    >
                        {pieData.length === 0 ? (
                            <div className="h-full flex items-center justify-center text-slate-500 text-sm">
                                Aucune donnée (frais ou encaissements)
                            </div>
                        ) : (
                            <>
                                <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none">
                                    <div className={`text-3xl font-black ${encaissementPct >= 100 ? "text-emerald-300" : "text-white"}`}>
                                        {encaissementPct}%
                                    </div>
                                    <div className="text-[10px] uppercase tracking-[0.28em] text-slate-400 font-black mt-1">
                                        encaissement
                                    </div>
                                </div>

                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={pieData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={62}
                                            outerRadius={104}
                                            paddingAngle={2}
                                            dataKey="value"
                                            nameKey="name"
                                            stroke="rgba(255,255,255,0.18)"
                                            strokeWidth={2}
                                            strokeLinecap="round"
                                            labelLine={false}
                                        >
                                            {pieData.map((entry) => (
                                                <Cell
                                                    key={entry.name}
                                                    fill={entry.color}
                                                    stroke="rgba(255,255,255,0.16)"
                                                />
                                            ))}
                                        </Pie>
                                        <Tooltip
                                            contentStyle={{
                                                backgroundColor: "#0f172a",
                                                border: "1px solid rgba(255,193,7,0.25)",
                                                borderRadius: "12px",
                                            }}
                                            formatter={(value: number | undefined) => [`${value ?? 0}$`, ""]}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                            </>
                        )}
                    </div>
                </div>
                )}

                <div className="flex flex-col gap-4">
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                        <Receipt className="w-5 h-5 text-amber-400" />
                        Actions
                    </h2>
                    <Link
                        href="/dashboard/school/accounting/encaisser"
                        className="flex items-center justify-center gap-3 p-6 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest transition-all shadow-lg border border-amber-400/30"
                    >
                        <Receipt className="w-6 h-6" />
                        Encaisser Frais
                    </Link>
                    <Link
                        href="/dashboard/school/accounting/dettes"
                        className="flex items-center justify-center gap-3 p-6 rounded-2xl bg-[#112240] hover:bg-[#1e3a5f] border-2 border-amber-500/40 text-amber-300 font-black text-sm uppercase tracking-widest transition-all"
                    >
                        <AlertTriangle className="w-6 h-6" />
                        Gestion des Dettes
                    </Link>
                    {canEditExpenses && (
                        <Link
                            href="/dashboard/school/accounting/depenses"
                            className="flex items-center justify-center gap-3 p-6 rounded-2xl bg-[#112240] hover:bg-[#1e3a5f] border-2 border-slate-500/40 text-slate-300 font-black text-sm uppercase tracking-widest transition-all"
                        >
                            <Banknote className="w-6 h-6" />
                            Enregistrer Dépenses
                        </Link>
                    )}
                    <Link
                        href="/dashboard/school/accounting/fee-types"
                        className="flex items-center justify-center gap-3 p-5 rounded-2xl bg-[#112240] hover:bg-[#1e3a5f] border border-amber-500/20 text-amber-400/70 font-black text-xs uppercase tracking-widest transition-all"
                    >
                        <Settings className="w-5 h-5" />
                        Configurer les Motifs
                    </Link>
                </div>
            </div>
        </div>
    );
}
