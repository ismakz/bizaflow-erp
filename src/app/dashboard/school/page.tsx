"use client";

import { useEffect, useState, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { isSchoolLayoutRole } from "@/lib/dashboard-modules";
import { getSchoolPaymentRecordedByLabel, isSchoolSecretaryRole } from "@/lib/school-logic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
    Users,
    DollarSign,
    CheckCircle,
    ClipboardList,
    ScanLine,
    FileText,
    Sparkles,
    Loader2,
} from "lucide-react";
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Area,
    AreaChart,
} from "recharts";

const CARD_STYLE =
    "bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-6 shadow-xl hover:border-amber-500/20 transition-all duration-300";
const ICON_WRAP = "w-12 h-12 rounded-2xl flex items-center justify-center border";

export default function SchoolDashboardPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({
        totalStudents: 0,
        feesPercent: 0,
        todayAttendancePercent: 0,
        bulletinsPercent: 0,
        bulletinsLabel: "Trimestre 1",
    });
    const [enrolmentData, setEnrolmentData] = useState<{ month: string; count: number; total: number }[]>([]);
    const [todayPresentCount, setTodayPresentCount] = useState(0);
    const [secretaryTodayEncaissements, setSecretaryTodayEncaissements] = useState(0);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const isSchool = user?.businessType === "school" || isSchoolLayoutRole(user?.role);
    const isSecretaryUser = Boolean(user && isSchoolSecretaryRole(user.role));

    useEffect(() => {
        if (!user || !isSchool || !schoolId) return;

        const load = async () => {
            setLoading(true);
            try {
                const now = new Date();
                const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const todayEnd = new Date(todayStart);
                todayEnd.setDate(todayEnd.getDate() + 1);

                const [studentsSnap, attendanceSnap, periodStatusSnap] = await Promise.all([
                    getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId))),
                    getDocs(query(collection(db, "attendance"), where("schoolId", "==", schoolId))),
                    getDocs(query(collection(db, "period_status"), where("schoolId", "==", schoolId))),
                ]);

                const students = studentsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as any));
                const totalStudents = students.length;

                let totalFees = 0;
                let totalPaid = 0;
                students.forEach((s) => {
                    const t = Number(s.totalFees) || 0;
                    const p = Number(s.amountPaid) || 0;
                    totalFees += t;
                    totalPaid += p;
                });
                const feesPercent = totalFees > 0 ? Math.round((totalPaid / totalFees) * 100) : 0;

                if (isSecretaryUser) {
                    const myLabel = getSchoolPaymentRecordedByLabel(user).trim();
                    const paymentsSnap = await getDocs(
                        query(collection(db, "payments"), where("schoolId", "==", schoolId))
                    );
                    let todayMine = 0;
                    paymentsSnap.docs.forEach((docSnap) => {
                        const p = docSnap.data() as {
                            amount?: unknown;
                            date?: { toDate?: () => Date };
                            recordedBy?: unknown;
                        };
                        const by = String(p.recordedBy ?? "").trim();
                        if (!myLabel || by !== myLabel) return;
                        const paymentDate = p.date?.toDate?.();
                        if (!paymentDate) return;
                        if (
                            paymentDate.getFullYear() !== now.getFullYear() ||
                            paymentDate.getMonth() !== now.getMonth() ||
                            paymentDate.getDate() !== now.getDate()
                        ) {
                            return;
                        }
                        todayMine += Number(p.amount) || 0;
                    });
                    setSecretaryTodayEncaissements(todayMine);
                } else {
                    setSecretaryTodayEncaissements(0);
                }

                const attendances = attendanceSnap.docs.map((d) => d.data() as any);
                const todayRecords = attendances.filter((a) => {
                    const ts = a.timestamp?.toDate?.() ?? new Date(0);
                    return ts >= todayStart && ts < todayEnd;
                });
                const uniqueToday = new Set(todayRecords.map((r) => r.studentId || r.studentName)).size;
                setTodayPresentCount(uniqueToday);
                const todayAttendancePercent =
                    totalStudents > 0 ? Math.min(100, Math.round((uniqueToday / totalStudents) * 100)) : 0;

                const validatedPeriods = periodStatusSnap.docs.filter((d) => (d.data() as any).isValidated === true);
                const periodCount = validatedPeriods.length;
                const classCount = new Set(students.map((s) => s.className).filter(Boolean)).size;
                const maxPeriods = Math.max(classCount * 3, 1);
                const bulletinsPercent = Math.min(100, Math.round((periodCount / maxPeriods) * 100));
                const firstPeriod = validatedPeriods[0]?.data() as any;
                const bulletinsLabel = firstPeriod?.period ?? "Trimestre 1";

                setStats({
                    totalStudents,
                    feesPercent,
                    todayAttendancePercent,
                    bulletinsPercent,
                    bulletinsLabel,
                });

                const months: { month: string; count: number; total: number }[] = [];
                for (let i = 11; i >= 0; i--) {
                    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                    const start = new Date(d.getFullYear(), d.getMonth(), 1);
                    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);
                    const label = d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
                    const inMonth = students.filter((s) => {
                        const created = (s as any).createdAt?.toDate?.() ?? new Date(0);
                        return created >= start && created <= end;
                    }).length;
                    const prevTotal = months.length ? months[months.length - 1].total : 0;
                    months.push({ month: label, count: inMonth, total: prevTotal + inMonth });
                }
                setEnrolmentData(months);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [user, isSchool, schoolId, isSecretaryUser]);

    if (!user) return null;
    if (!isSchool) {
        router.replace("/dashboard");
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
            {/* Header */}
            <div className="flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                    <span>Dashboard</span>
                    <span className="opacity-50">/</span>
                    <span className="text-amber-400">École</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Sparkles className="text-amber-500" />
                    Tableau de bord scolaire
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Vue d&apos;ensemble : effectifs, frais, présence et bulletins
                </p>
            </div>

            {/* Top row: 4 stat cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-blue-500/10 border-blue-500/20`}>
                        <Users className="w-6 h-6 text-blue-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">Total élèves</p>
                    <p className="text-2xl font-black text-white mt-1">{stats.totalStudents}</p>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: 0.05 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-emerald-500/10 border-emerald-500/20`}>
                        <DollarSign className="w-6 h-6 text-emerald-400" />
                    </div>
                    {isSecretaryUser ? (
                        <>
                            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                                Mes encaissements aujourd&apos;hui
                            </p>
                            <p className="text-2xl font-black text-white mt-1">
                                {secretaryTodayEncaissements.toLocaleString("fr-FR", {
                                    maximumFractionDigits: 2,
                                })}{" "}
                                $
                            </p>
                            <p className="text-[10px] text-slate-500 mt-1">Paiements enregistrés par vous (caisse)</p>
                        </>
                    ) : (
                        <>
                            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">
                                Frais collectés
                            </p>
                            <p className="text-2xl font-black text-white mt-1">{stats.feesPercent}% payés</p>
                        </>
                    )}
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: 0.1 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-teal-500/10 border-teal-500/20`}>
                        <CheckCircle className="w-6 h-6 text-teal-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">Présence aujourd&apos;hui</p>
                    <p className="text-2xl font-black text-white mt-1">{stats.todayAttendancePercent}% présents</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">{todayPresentCount} / {stats.totalStudents} élèves</p>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: 0.15 }}
                    className={CARD_STYLE}
                >
                    <div className={`${ICON_WRAP} bg-amber-500/10 border-amber-500/20`}>
                        <ClipboardList className="w-6 h-6 text-amber-400" />
                    </div>
                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mt-4">Bulletins générés</p>
                    <p className="text-2xl font-black text-white mt-1">{stats.bulletinsLabel} : {stats.bulletinsPercent}%</p>
                </motion.div>
            </div>

            {/* Middle + Right: Chart and Quick Actions */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.2 }}
                    className="lg:col-span-2 bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-6 shadow-xl"
                >
                    <h2 className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-1">
                        Évolution des effectifs
                    </h2>
                    <p className="text-white font-black text-lg mb-6">Croissance des inscriptions (12 derniers mois)</p>
                    <div className="h-[280px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={enrolmentData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="goldGradient" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="rgba(245,158,11,0.35)" />
                                        <stop offset="100%" stopColor="rgba(245,158,11,0.02)" />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                                <XAxis
                                    dataKey="month"
                                    tick={{ fill: "#94a3b8", fontSize: 11, fontFamily: "inherit" }}
                                    axisLine={{ stroke: "rgba(148,163,184,0.2)" }}
                                    tickLine={false}
                                />
                                <YAxis
                                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                                    axisLine={false}
                                    tickLine={false}
                                    allowDecimals={false}
                                />
                                <Tooltip
                                    contentStyle={{
                                        backgroundColor: "#0f172a",
                                        border: "1px solid rgba(30,58,138,0.3)",
                                        borderRadius: "12px",
                                        fontFamily: "inherit",
                                    }}
                                    labelStyle={{ color: "#f1f5f9" }}
                                    formatter={(value: number | undefined) => [value ?? 0, "Effectif cumulé"]}
                                    labelFormatter={(label) => `Mois: ${label}`}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="total"
                                    stroke="#f59e0b"
                                    strokeWidth={2}
                                    fill="url(#goldGradient)"
                                />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.25 }}
                    className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-6 shadow-xl flex flex-col"
                >
                    <h2 className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-1">
                        Actions rapides
                    </h2>
                    <p className="text-white font-black text-lg mb-6">Accès direct aux outils</p>
                    <div className="flex flex-col gap-4 flex-1">
                        <Link
                            href="/dashboard/school/presence"
                            className="flex items-center gap-4 p-4 rounded-xl bg-[#0A192F]/80 border border-teal-500/20 hover:border-teal-500/40 hover:bg-teal-500/5 transition-all duration-300 group"
                        >
                            <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-500/25 flex items-center justify-center group-hover:scale-105 transition-transform">
                                <ScanLine className="w-6 h-6 text-teal-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-black text-white">Scanner une présence</p>
                                <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-0.5">Pointage quotidien</p>
                            </div>
                        </Link>
                        <Link
                            href="/dashboard/school/bulletins"
                            className="flex items-center gap-4 p-4 rounded-xl bg-[#0A192F]/80 border border-amber-500/20 hover:border-amber-500/40 hover:bg-amber-500/5 transition-all duration-300 group"
                        >
                            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center group-hover:scale-105 transition-transform">
                                <FileText className="w-6 h-6 text-amber-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="font-black text-white">Générer un bulletin</p>
                                <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-0.5">Notes & périodes</p>
                            </div>
                        </Link>
                    </div>
                </motion.div>
            </div>
        </div>
    );
}
