"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    getDocs,
    query,
    where,
    Timestamp,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
    ArrowLeft,
    Loader2,
    FileDown,
    TrendingUp,
    TrendingDown,
    Scale,
    Users,
    ShieldCheck,
    ChevronDown,
    Minus,
} from "lucide-react";
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Legend,
} from "recharts";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

function toDate(ts: Timestamp | null | undefined): Date | null {
    if (!ts) return null;
    try {
        return ts.toDate();
    } catch {
        return null;
    }
}

function isInMonth(d: Date, year: number, monthIndex: number): boolean {
    return d.getFullYear() === year && d.getMonth() === monthIndex;
}

function startOfDay(d: Date): Date {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
}

function formatDayLabel(d: Date): string {
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const GLOW_NUMBER =
    "text-transparent bg-clip-text bg-gradient-to-br from-orange-400 to-orange-600 drop-shadow-[0_0_12px_rgba(249,115,22,0.45)]";

function canAccessReports(profile: any): boolean {
    if (!profile) return false;
    const roleLC = String(profile.role || "").toLowerCase();
    const direction = ["directeur", "proviseur adjoint", "préfet des études"].includes(roleLC);
    const admin = roleLC === "admin_ecole" || roleLC === "admin ecole";
    const schoolMerchant =
        profile.role === "merchant" && profile.businessType === "school";
    return admin || direction || schoolMerchant;
}

/** Écart registre payments vs compte 706 — alerte si > 0 (hors micro-flottants). */
function payments706Gap(payments: number, h706: number): number {
    return Math.abs(payments - h706);
}

function hasSyncDesync(payments: number, h706: number): boolean {
    return payments706Gap(payments, h706) > 0.0001;
}

function deltaVsPrevious(current: number, previous: number): number {
    if (Math.abs(previous) < 1e-9) {
        if (Math.abs(current) < 1e-9) return 0;
        return 100;
    }
    return ((current - previous) / previous) * 100;
}

function DeltaBadge({
    current,
    previous,
    invertGood,
}: {
    current: number;
    previous: number;
    /** Si true : une baisse est favorable (ex. dépenses). */
    invertGood?: boolean;
}) {
    const pct = deltaVsPrevious(current, previous);
    const isZero = Math.abs(pct) < 0.05;
    const up = pct > 0;
    const good = invertGood ? !up : up;
    const bad = invertGood ? up : !up;

    let color = "text-slate-500";
    if (!isZero) {
        if (good) color = "text-emerald-400";
        else if (bad) color = "text-red-400";
    }

    const arrow = isZero ? "→" : up ? "↗" : "↘";
    const sign = pct > 0 ? "+" : "";
    const label = isZero ? "0%" : `${sign}${pct.toFixed(1)}%`;

    return (
        <div
            className={`mt-3 flex items-center gap-2 text-xs font-black uppercase tracking-widest ${color}`}
        >
            {isZero ? (
                <Minus className="w-3.5 h-3.5 shrink-0 text-slate-500" />
            ) : up ? (
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
                <TrendingDown className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
                {label} {arrow}
            </span>
            <span className="text-[9px] font-bold text-slate-600 normal-case tracking-normal">
                vs mois précédent
            </span>
        </div>
    );
}

type GlassTooltipProps = {
    active?: boolean;
    payload?: Array<{
        name?: string;
        value?: number;
        color?: string;
        dataKey?: string | number;
    }>;
    label?: string;
};

function ReportsGlassTooltip({ active, payload, label }: GlassTooltipProps) {
    if (!active || !payload?.length) return null;
    return (
        <div className="glass-card p-4 rounded-[20px] min-w-[180px] !shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-3 border-b border-white/[0.06] pb-2">
                {label}
            </p>
            <div className="space-y-2">
                {payload.map((p) => (
                    <div
                        key={String(p.dataKey)}
                        className="flex items-center justify-between gap-4 text-sm"
                    >
                        <span
                            className="font-bold text-slate-300 truncate max-w-[140px]"
                            style={{ color: p.color }}
                        >
                            {p.name}
                        </span>
                        <span className="font-black text-white tabular-nums shrink-0">
                            {Number(p.value ?? 0).toLocaleString("fr-FR")}$
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

function parseMonthKey(key: string): { year: number; monthIndex: number } {
    const [y, m] = key.split("-").map(Number);
    return { year: y, monthIndex: m - 1 };
}

export default function SchoolDirectionReportsPage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const schoolId = (user as any)?.schoolId || user?.uid;
    const canAccess = canAccessReports(user);
    const establishmentName =
        (user as any)?.businessName || (user as any)?.name || "Établissement";

    const [monthKey, setMonthKey] = useState(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    });

    const { year, monthIndex } = useMemo(() => parseMonthKey(monthKey), [monthKey]);

    const refMonthLabel = useMemo(
        () =>
            new Date(year, monthIndex, 1).toLocaleDateString("fr-FR", {
                month: "long",
                year: "numeric",
            }),
        [year, monthIndex]
    );

    const monthOptions = useMemo(() => {
        const opts: { value: string; label: string }[] = [];
        const d = new Date();
        for (let i = 0; i < 48; i++) {
            const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
            const v = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
            opts.push({
                value: v,
                label: x.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }),
            });
        }
        return opts;
    }, []);

    const [loading, setLoading] = useState(true);
    const [pdfLoading, setPdfLoading] = useState(false);

    const [paymentsMonth, setPaymentsMonth] = useState(0);
    const [expensesMonth, setExpensesMonth] = useState(0);
    const [ohada706Month, setOhada706Month] = useState(0);
    const [ohada571DebitPaymentMonth, setOhada571DebitPaymentMonth] = useState(0);
    const [ohada571CreditExpenseMonth, setOhada571CreditExpenseMonth] = useState(0);
    const [studentCount, setStudentCount] = useState(0);
    const [chartRows, setChartRows] = useState<{ jour: string; recettes: number; depenses: number }[]>(
        []
    );

    const [paymentsPrev, setPaymentsPrev] = useState(0);
    const [expensesPrev, setExpensesPrev] = useState(0);
    const [ohada706Prev, setOhada706Prev] = useState(0);

    const reconciliationOk = useMemo(() => {
        const eps = 0.02;
        const payVs706 = Math.abs(paymentsMonth - ohada706Month) < eps;
        const caisseVs706 = Math.abs(ohada571DebitPaymentMonth - ohada706Month) < eps;
        return payVs706 && caisseVs706;
    }, [paymentsMonth, ohada706Month, ohada571DebitPaymentMonth]);

    const expensesVsCaisseOk = useMemo(() => {
        const eps = 0.02;
        return Math.abs(expensesMonth - ohada571CreditExpenseMonth) < eps;
    }, [expensesMonth, ohada571CreditExpenseMonth]);

    const showSyncBadge = useMemo(
        () => hasSyncDesync(paymentsMonth, ohada706Month),
        [paymentsMonth, ohada706Month]
    );

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;

        const load = async () => {
            setLoading(true);
            try {
                const [paySnap, expSnap, accSnap, stuSnap] = await Promise.all([
                    getDocs(query(collection(db, "payments"), where("schoolId", "==", schoolId))),
                    getDocs(query(collection(db, "expenses"), where("schoolId", "==", schoolId))),
                    getDocs(
                        query(collection(db, "accounting_entries"), where("schoolId", "==", schoolId))
                    ),
                    getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId))),
                ]);

                let payM = 0;
                let expM = 0;
                let h706 = 0;
                let d571pay = 0;
                let c571exp = 0;

                let payP = 0;
                let expP = 0;
                let h706p = 0;

                const prevYear = monthIndex === 0 ? year - 1 : year;
                const prevMonth = monthIndex === 0 ? 11 : monthIndex - 1;

                const monthStart = startOfDay(new Date(year, monthIndex, 1));
                const monthEnd = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
                const lastDay = new Date(year, monthIndex + 1, 0).getDate();

                const dayMap = new Map<string, { recettes: number; depenses: number }>();

                paySnap.docs.forEach((docSnap) => {
                    const data = docSnap.data() as any;
                    const amt = Number(data.amount) || 0;
                    const d = toDate(data.date);
                    if (!d) return;
                    if (isInMonth(d, year, monthIndex)) payM += amt;
                    if (isInMonth(d, prevYear, prevMonth)) payP += amt;
                    if (d >= monthStart && d <= monthEnd) {
                        const key = d.toISOString().slice(0, 10);
                        const cur = dayMap.get(key) || { recettes: 0, depenses: 0 };
                        cur.recettes += amt;
                        dayMap.set(key, cur);
                    }
                });

                expSnap.docs.forEach((docSnap) => {
                    const data = docSnap.data() as any;
                    const amt = Number(data.amount) || 0;
                    const d = toDate(data.date);
                    if (!d) return;
                    if (isInMonth(d, year, monthIndex)) expM += amt;
                    if (isInMonth(d, prevYear, prevMonth)) expP += amt;
                    if (d >= monthStart && d <= monthEnd) {
                        const key = d.toISOString().slice(0, 10);
                        const cur = dayMap.get(key) || { recettes: 0, depenses: 0 };
                        cur.depenses += amt;
                        dayMap.set(key, cur);
                    }
                });

                accSnap.docs.forEach((docSnap) => {
                    const data = docSnap.data() as any;
                    const d = toDate(data.date);
                    if (!d) return;
                    const acc = String(data.account_number || "");
                    const debit = Number(data.debit) || 0;
                    const credit = Number(data.credit) || 0;
                    const typ = String(data.type || "");
                    if (isInMonth(d, year, monthIndex)) {
                        if (acc === "706") h706 += credit;
                        if (acc === "571" && typ === "payment") d571pay += debit;
                        if (acc === "571" && typ === "expense") c571exp += credit;
                    }
                    if (isInMonth(d, prevYear, prevMonth) && acc === "706") {
                        h706p += credit;
                    }
                });

                const rows: { jour: string; recettes: number; depenses: number }[] = [];
                for (let day = 1; day <= lastDay; day++) {
                    const dayDate = new Date(year, monthIndex, day);
                    const key = dayDate.toISOString().slice(0, 10);
                    const v = dayMap.get(key) || { recettes: 0, depenses: 0 };
                    rows.push({
                        jour: formatDayLabel(dayDate),
                        recettes: v.recettes,
                        depenses: v.depenses,
                    });
                }

                setPaymentsMonth(payM);
                setExpensesMonth(expM);
                setOhada706Month(h706);
                setOhada571DebitPaymentMonth(d571pay);
                setOhada571CreditExpenseMonth(c571exp);
                setPaymentsPrev(payP);
                setExpensesPrev(expP);
                setOhada706Prev(h706p);
                setStudentCount(stuSnap.size);
                setChartRows(rows);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [user, canAccess, schoolId, year, monthIndex]);

    const netMonth = useMemo(
        () => paymentsMonth - expensesMonth,
        [paymentsMonth, expensesMonth]
    );

    const netPrev = useMemo(
        () => paymentsPrev - expensesPrev,
        [paymentsPrev, expensesPrev]
    );

    const generatePdf = useCallback(() => {
        setPdfLoading(true);
        try {
            const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
            const W = doc.internal.pageSize.getWidth();
            const H = doc.internal.pageSize.getHeight();
            const mx = 14;
            let y = 14;

            const refDoc = `RPT-DIR-${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(schoolId || "").slice(-6) || "XXXXXX"}`;
            const genLe = new Date().toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
            const redigePar = (user as any)?.name || user?.email || "Utilisateur habilit\u00E9";

            doc.setTextColor(0, 0, 0);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(13);
            doc.text("RAPPORT DE GESTION \u2014 DIRECTION D'\u00C9TABLISSEMENT", mx, y);
            y += 7;
            doc.setFontSize(10);
            doc.text(establishmentName.toUpperCase(), mx, y);
            y += 6;
            doc.setFont("helvetica", "normal");
            doc.setFontSize(9);
            doc.text("Destinataire : la Direction de l'\u00E9tablissement (usage interne, confidentiel).", mx, y);
            y += 5;
            doc.text(
                "Objet : synth\u00E8se mensuelle des indicateurs financiers (OHADA) et rappel des leviers p\u00E9dagogiques.",
                mx,
                y
            );
            y += 5;
            doc.text(`P\u00E9riode analys\u00E9e : ${refMonthLabel}`, mx, y);
            y += 5;
            doc.text(`\u00C9tabli le : ${genLe}  |  R\u00E9dig\u00E9 par : ${redigePar}`, mx, y);
            y += 5;
            doc.text(`R\u00E9f\u00E9rence document : ${refDoc}`, mx, y);
            y += 5;
            doc.setFontSize(8);
            doc.setTextColor(55, 55, 55);
            doc.text(
                `Identifiant \u00E9tablissement (ERP) : ${String(schoolId || "\u2014").slice(0, 18)}${String(schoolId || "").length > 18 ? "\u2026" : ""}`,
                mx,
                y
            );
            y += 10;
            doc.setTextColor(0, 0, 0);

            doc.setFont("helvetica", "bold");
            doc.setFontSize(11);
            doc.text("1. Synth\u00E8se financi\u00E8re (cadre OHADA)", mx, y);
            y += 5;
            doc.setFont("helvetica", "normal");

            const tableOpts = {
                theme: "plain" as const,
                styles: {
                    fontSize: 8.5,
                    cellPadding: 1.5,
                    textColor: [0, 0, 0] as [number, number, number],
                    lineColor: [0, 0, 0] as [number, number, number],
                    lineWidth: 0.1,
                },
                headStyles: {
                    fillColor: [255, 255, 255] as [number, number, number],
                    textColor: [0, 0, 0] as [number, number, number],
                    fontStyle: "bold" as const,
                    lineColor: [0, 0, 0] as [number, number, number],
                    lineWidth: 0.1,
                },
                bodyStyles: {
                    fillColor: [255, 255, 255] as [number, number, number],
                    lineColor: [0, 0, 0] as [number, number, number],
                    lineWidth: 0.1,
                },
                margin: { left: mx, right: mx },
                tableLineColor: [0, 0, 0] as [number, number, number],
                tableLineWidth: 0.15,
            };

            autoTable(doc, {
                startY: y,
                head: [["Indicateur", "Montant (USD)", "Source comptable"]],
                body: [
                    [
                        "Chiffre d'affaires enregistr\u00E9 (compte 706 \u2014 prestations de services)",
                        ohada706Month.toFixed(2),
                        "Cr\u00E9dits 706",
                    ],
                    [
                        "Encaissements caisse (571 d\u00E9bit \u2014 paiements frais)",
                        ohada571DebitPaymentMonth.toFixed(2),
                        "D\u00E9bits 571, type paiement",
                    ],
                    [
                        "Total encaissements (registre des paiements)",
                        paymentsMonth.toFixed(2),
                        "Collection payments",
                    ],
                    [
                        "D\u00E9penses (registre)",
                        expensesMonth.toFixed(2),
                        "Collection expenses",
                    ],
                    [
                        "Sorties caisse d\u00E9penses (571 cr\u00E9dit)",
                        ohada571CreditExpenseMonth.toFixed(2),
                        "Cr\u00E9dits 571, type d\u00E9pense",
                    ],
                    ["R\u00E9sultat du mois (recettes \u2212 d\u00E9penses, approximatif)", netMonth.toFixed(2), "\u2014"],
                ],
                ...tableOpts,
            });
            y = (doc as any).lastAutoTable.finalY + 8;

            doc.setFontSize(9);
            doc.setFont("helvetica", "normal");
            doc.text(
                reconciliationOk
                    ? "Contr\u00F4le de coh\u00E9rence : les recettes 706, la caisse 571 (paiements) et le registre des encaissements sont align\u00E9s."
                    : "Avertissement : \u00E9cart d\u00E9tect\u00E9 entre le registre des paiements et les \u00E9critures 706 / 571 \u2014 v\u00E9rifier le journal comptable.",
                mx,
                y,
                { maxWidth: W - 2 * mx }
            );
            y += 10;
            doc.text(
                expensesVsCaisseOk
                    ? "Contr\u00F4le des d\u00E9penses : les montants du registre correspondent aux sorties caisse 571 (d\u00E9penses)."
                    : "Avertissement : \u00E9cart entre les d\u00E9penses enregistr\u00E9es et les sorties caisse 571.",
                mx,
                y,
                { maxWidth: W - 2 * mx }
            );
            y += 12;

            doc.setFont("helvetica", "bold");
            doc.setFontSize(11);
            doc.text("2. Indicateurs p\u00E9dagogiques (rappel)", mx, y);
            y += 5;
            doc.setFont("helvetica", "normal");

            autoTable(doc, {
                startY: y,
                head: [["Indicateur", "Valeur / Orientation"]],
                body: [
                    ["Effectif \u00E9l\u00E8ves inscrits (p\u00E9rim\u00E8tre \u00E9tablissement)", String(studentCount)],
                    [
                        "Bulletins et notes",
                        "Suivi dans le module \u00AB Dossiers & Bulletins \u00BB (par classe et par \u00E9l\u00E8ve).",
                    ],
                    [
                        "Pr\u00E9sence",
                        "Suivi dans le module \u00AB Pr\u00E9sence quotidienne \u00BB.",
                    ],
                ],
                ...tableOpts,
            });
            y = (doc as any).lastAutoTable.finalY + 8;

            doc.setFontSize(7.5);
            doc.setTextColor(60, 60, 60);
            doc.text(
                "Mentions l\u00E9gales : document strictement interne \u00E0 l'\u00E9tablissement. Les montants OHADA proviennent des \u00E9critures du journal (comptes 571 et 706).",
                mx,
                y,
                { maxWidth: W - 2 * mx }
            );
            y += 6;
            doc.text(
                "Ce rapport a \u00E9t\u00E9 g\u00E9n\u00E9r\u00E9 automatiquement \u00E0 partir des donn\u00E9es saisies dans BIZAFLOW ERP pour la p\u00E9riode indiqu\u00E9e.",
                mx,
                y,
                { maxWidth: W - 2 * mx }
            );
            y = H - 8;
            doc.setFontSize(7);
            doc.text(`BIZAFLOW ERP \u2014 ${establishmentName} \u2014 ${refDoc}`, mx, y);

            const safeEst = establishmentName.replace(/\s+/g, "_").replace(/[^\w\-]/g, "");
            doc.save(`Rapport_Direction_${safeEst}_${year}-${String(monthIndex + 1).padStart(2, "0")}.pdf`);
        } catch (e) {
            console.error(e);
        } finally {
            setPdfLoading(false);
        }
    }, [
        establishmentName,
        refMonthLabel,
        year,
        monthIndex,
        schoolId,
        user,
        ohada571CreditExpenseMonth,
        ohada571DebitPaymentMonth,
        ohada706Month,
        paymentsMonth,
        expensesMonth,
        netMonth,
        reconciliationOk,
        expensesVsCaisseOk,
        studentCount,
    ]);

    useEffect(() => {
        if (user && !canAccess) {
            router.replace("/dashboard/school");
        }
    }, [user, canAccess, router]);

    if (!user) return null;
    if (!canAccess) return null;

    return (
        <div className="space-y-8 animate-in fade-in duration-500 pb-10">
            <div className="flex flex-col gap-1">
                <Link
                    href="/dashboard/school"
                    className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-orange-400 transition-all duration-300"
                >
                    <ArrowLeft className="w-4 h-4" /> Établissement
                </Link>
                <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                                <Scale className="text-orange-500" />
                                Rapports de Direction
                            </h1>
                            {showSyncBadge && !loading && (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest bg-orange-500/15 text-orange-300 border border-orange-500/35 shadow-[0_0_14px_rgba(249,115,22,0.25)]">
                                    Écart de synchronisation détecté
                                </span>
                            )}
                        </div>
                        <p className="text-slate-400 text-sm">
                            Synthèse financière & pédagogique — {refMonthLabel}
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                            <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 shrink-0">
                                Mois analysé
                            </label>
                            <div className="relative">
                                <select
                                    value={monthKey}
                                    onChange={(e) => setMonthKey(e.target.value)}
                                    className="appearance-none glass-card pl-4 pr-10 py-2.5 rounded-[20px] text-sm font-black text-white border border-white/[0.08] focus:outline-none focus:ring-2 focus:ring-orange-500/30 cursor-pointer min-w-[200px] transition-all duration-300"
                                >
                                    {monthOptions.map((o) => (
                                        <option
                                            key={o.value}
                                            value={o.value}
                                            className="bg-slate-900 text-white"
                                        >
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-orange-400 pointer-events-none" />
                            </div>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={generatePdf}
                        disabled={pdfLoading || loading}
                        className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[20px] bg-amber-500 text-slate-900 font-black text-xs uppercase tracking-widest shadow-[0_0_15px_rgba(249,115,22,0.35)] hover:scale-[1.03] transition-all duration-300 disabled:opacity-50 shrink-0"
                    >
                        {pdfLoading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <FileDown className="w-4 h-4" />
                        )}
                        Générer le Rapport Mensuel (PDF)
                    </button>
                </div>
            </div>

            {showSyncBadge && !loading && (
                <p className="text-[11px] text-slate-500 font-bold pl-1">
                    Registre <span className="text-slate-400">payments</span> :{" "}
                    {paymentsMonth.toLocaleString("fr-FR")}$ — Compte{" "}
                    <span className="text-orange-300">706</span> :{" "}
                    {ohada706Month.toLocaleString("fr-FR")}$ (écart :{" "}
                    {payments706Gap(paymentsMonth, ohada706Month).toLocaleString("fr-FR")}$)
                </p>
            )}

            {loading ? (
                <div className="flex justify-center py-24">
                    <Loader2 className="w-10 h-10 animate-spin text-orange-500" />
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                        <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="glass-card p-6 relative overflow-hidden"
                        >
                            <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 text-orange-400" />
                                Recettes du mois
                            </p>
                            <p className={`text-3xl font-black ${GLOW_NUMBER}`}>
                                {ohada706Month.toLocaleString("fr-FR")}$
                            </p>
                            <DeltaBadge current={ohada706Month} previous={ohada706Prev} />
                            <p className="text-[10px] text-slate-500 mt-2 font-bold">
                                Compte <span className="text-orange-300">706</span> (OHADA) — caisse{" "}
                                <span className="text-orange-300">571</span> :{" "}
                                {ohada571DebitPaymentMonth.toLocaleString("fr-FR")}$
                            </p>
                            <p className="text-[10px] text-slate-600 mt-1">
                                Registre payments : {paymentsMonth.toLocaleString("fr-FR")}$
                            </p>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.05 }}
                            className="glass-card p-6 relative overflow-hidden"
                        >
                            <div className="absolute top-0 right-0 w-32 h-32 bg-red-500/10 rounded-full blur-3xl pointer-events-none" />
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-2">
                                <TrendingDown className="w-4 h-4 text-red-400" />
                                Dépenses du mois
                            </p>
                            <p className={`text-3xl font-black ${GLOW_NUMBER}`}>
                                {expensesMonth.toLocaleString("fr-FR")}$
                            </p>
                            <DeltaBadge current={expensesMonth} previous={expensesPrev} invertGood />
                            <p className="text-[10px] text-slate-500 mt-2 font-bold">
                                Sorties caisse <span className="text-orange-300">571</span> :{" "}
                                {ohada571CreditExpenseMonth.toLocaleString("fr-FR")}$
                            </p>
                        </motion.div>

                        <motion.div
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 }}
                            className="glass-card p-6 relative overflow-hidden"
                        >
                            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-2">
                                <Users className="w-4 h-4 text-emerald-400" />
                                Solde & effectif
                            </p>
                            <p className={`text-3xl font-black ${GLOW_NUMBER}`}>
                                {netMonth >= 0 ? "+" : ""}
                                {netMonth.toLocaleString("fr-FR")}$
                            </p>
                            <DeltaBadge current={netMonth} previous={netPrev} />
                            <p className="text-sm text-slate-400 mt-3 font-bold">
                                Effectif élèves :{" "}
                                <span className="text-white">{studentCount}</span>
                            </p>
                        </motion.div>
                    </div>

                    <div className="glass-card p-6 md:p-8">
                        <div className="flex items-center gap-2 mb-6">
                            <ShieldCheck className="w-5 h-5 text-orange-400" />
                            <h2 className="text-sm font-black uppercase tracking-widest text-white">
                                Calendrier du mois — Recettes vs dépenses ({refMonthLabel})
                            </h2>
                        </div>
                        <div className="h-[300px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart
                                    data={chartRows}
                                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                                >
                                    <CartesianGrid
                                        strokeDasharray="3 3"
                                        stroke="rgba(255,255,255,0.06)"
                                    />
                                    <XAxis
                                        dataKey="jour"
                                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                                        interval="preserveStartEnd"
                                    />
                                    <YAxis
                                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                                        tickFormatter={(v) => `${v}`}
                                    />
                                    <Tooltip content={<ReportsGlassTooltip />} />
                                    <Legend />
                                    <Line
                                        type="monotone"
                                        dataKey="recettes"
                                        name="Recettes (encaissements)"
                                        stroke="#22c55e"
                                        strokeWidth={2}
                                        dot={false}
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey="depenses"
                                        name="Dépenses"
                                        stroke="#ef4444"
                                        strokeWidth={2}
                                        dot={false}
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    <div className="glass-card p-5 text-[10px] text-slate-500 font-bold uppercase tracking-widest leading-relaxed">
                        Contrôle OHADA : les recettes affichées suivent les crédits du compte{" "}
                        <span className="text-orange-300">706</span> ; les encaissements frais en
                        caisse suivent le débit <span className="text-orange-300">571</span> sur
                        écritures de type paiement. Les dépenses suivent le registre{" "}
                        <span className="text-slate-300">expenses</span> et les crédits{" "}
                        <span className="text-orange-300">571</span> (type dépense). Indicateurs Δ %
                        : comparaison au mois civil précédent.
                    </div>
                </>
            )}
        </div>
    );
}
