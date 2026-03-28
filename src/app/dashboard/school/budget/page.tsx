"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { db } from "@/lib/firebase";
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    setDoc,
    Timestamp,
    updateDoc,
    where,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
    ArrowLeft,
    Loader2,
    Target,
    TrendingUp,
    TrendingDown,
    Wallet,
    Percent,
    Receipt,
    Banknote,
    CalendarRange,
    Plus,
    CheckCircle2,
    Pencil,
    Trash2,
    X,
    FileDown,
    Activity,
    Coins,
    BarChart3,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
    totalsFromSchoolBudgetLines,
    type SchoolBudgetDoc,
    type SchoolBudgetLine,
    type SchoolExpenseDoc,
    type SchoolPaymentDoc,
    type SchoolStudentFeeRow,
} from "@/lib/school-budget-types";
import {
    clampInsolvencyRatePercent,
    computeSchoolBudgetMetrics,
    sumStudentsAmountExpected,
    type SchoolBudgetHealth,
} from "@/lib/school-budget-calculations";
import { isSchoolSecretaryRole } from "@/lib/school-logic";

const CARD_STYLE =
    "bg-[#112240]/70 backdrop-blur border border-white/10 rounded-2xl p-5 shadow-xl transition-all duration-300";
const TABLE_WRAP =
    "overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0f172a]/50 backdrop-blur";
const TH = "text-left text-[10px] uppercase tracking-wider text-slate-500 font-black px-4 py-3 border-b border-white/[0.06]";
const TD = "px-4 py-3 text-sm text-slate-200 border-b border-white/[0.04]";

type DraftBudgetLine = {
    key: string;
    label: string;
    kind: "revenue" | "expense";
    plannedAmount: string;
    notes: string;
};

function newLineKey() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return `ln-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function emptyDraftLine(): DraftBudgetLine {
    return { key: newLineKey(), label: "", kind: "revenue", plannedAmount: "", notes: "" };
}

function toDate(ts: Timestamp | null | undefined): Date | null {
    if (!ts) return null;
    try {
        return ts.toDate();
    } catch {
        return null;
    }
}

function formatDay(ts: Timestamp | null | undefined): string {
    const d = toDate(ts);
    if (!d) return "—";
    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

function formatMoney(n: number): string {
    const v = Number.isFinite(n) ? n : 0;
    return `${v.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} $`;
}

function parseDateInputToTimestamp(isoDate: string): Timestamp {
    const d = new Date(`${isoDate}T12:00:00`);
    return Timestamp.fromDate(d);
}

function tsToDateInput(ts: Timestamp | undefined): string {
    const d = toDate(ts);
    if (!d) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

function parseDecimal(s: string): number {
    return Number(String(s).replace(",", ".").trim()) || 0;
}

function buildLinesPayload(rows: DraftBudgetLine[]): SchoolBudgetLine[] {
    return rows
        .filter((r) => r.label.trim() && parseDecimal(r.plannedAmount) > 0)
        .map((r) => ({
            label: r.label.trim(),
            kind: r.kind,
            plannedAmount: parseDecimal(r.plannedAmount),
            notes: r.notes.trim() || undefined,
        }));
}

function pdfLastY(pdf: jsPDF): number {
    const ext = pdf as jsPDF & { lastAutoTable?: { finalY: number } };
    return ext.lastAutoTable?.finalY ?? 40;
}

function healthBannerClass(h: SchoolBudgetHealth): string {
    if (h === "good") return "border-emerald-500/35 bg-emerald-500/10 text-emerald-100";
    if (h === "warning") return "border-amber-500/35 bg-amber-500/10 text-amber-100";
    return "border-red-500/35 bg-red-500/10 text-red-100";
}

function healthMessage(h: SchoolBudgetHealth): string {
    if (h === "good") return "Bonne santé financière : marge prévisionnelle et recouvrement satisfaisants.";
    if (h === "warning")
        return "Risque modéré : surveillez le recouvrement ou la marge après prise en compte de l’insolvabilité.";
    return "Situation tendue : résultat prévisionnel négatif ou recouvrement faible — action recommandée.";
}

export default function SchoolBudgetPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");

    const [recettesAttendues, setRecettesAttendues] = useState(0);
    const [recettesEncaissées, setRecettesEncaissées] = useState(0);
    const [dépensesTotales, setDépensesTotales] = useState(0);
    const [latestPayments, setLatestPayments] = useState<SchoolPaymentDoc[]>([]);
    const [latestExpenses, setLatestExpenses] = useState<SchoolExpenseDoc[]>([]);
    const [budgets, setBudgets] = useState<SchoolBudgetDoc[]>([]);

    const [savingBudget, setSavingBudget] = useState(false);
    const [budgetSaved, setBudgetSaved] = useState(false);
    const [budgetFormError, setBudgetFormError] = useState("");
    const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
    const [budgetLabel, setBudgetLabel] = useState("");
    const [budgetStart, setBudgetStart] = useState("");
    const [budgetEnd, setBudgetEnd] = useState("");
    const [budgetRev, setBudgetRev] = useState("");
    const [budgetExp, setBudgetExp] = useState("");
    const [budgetLines, setBudgetLines] = useState<DraftBudgetLine[]>([]);

    const [deletingBudgetId, setDeletingBudgetId] = useState<string | null>(null);
    const [pdfLoading, setPdfLoading] = useState(false);

    const [insolvencyDraft, setInsolvencyDraft] = useState("0");
    const [savingInsolvency, setSavingInsolvency] = useState(false);
    const [insolvencyError, setInsolvencyError] = useState("");
    const [insolvencySaved, setInsolvencySaved] = useState(false);

    const schoolId = (user as { schoolId?: string })?.schoolId || user?.uid || "";
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const isSecretaryUser = Boolean(user && isSchoolSecretaryRole(user.role));

    const canAccess =
        !isSecretaryUser &&
        (roleLC === "admin_ecole" ||
            roleLC === "comptable" ||
            roleLC === "directeur" ||
            roleLC === "proviseur adjoint" ||
            roleLC === "préfet des études" ||
            (user?.role === "merchant" && user?.businessType === "school"));
    const canReadExpenses =
        roleLC === "admin_ecole" ||
        roleLC === "comptable" ||
        roleLC === "directeur" ||
        roleLC === "proviseur adjoint" ||
        roleLC === "préfet des études" ||
        (user?.role === "merchant" && user?.businessType === "school");
    const canWriteBudget = roleLC === "admin_ecole" || roleLC === "comptable";

    const insolvencyRateEffective = useMemo(
        () => clampInsolvencyRatePercent(parseDecimal(insolvencyDraft)),
        [insolvencyDraft]
    );

    const dépensesPourCalculs = canReadExpenses ? dépensesTotales : 0;

    const budgetMetrics = useMemo(
        () =>
            computeSchoolBudgetMetrics({
                recettesAttenduesBrut: recettesAttendues,
                insolvencyRatePercent: insolvencyRateEffective,
                recettesEncaissées,
                dépensesTotales: dépensesPourCalculs,
            }),
        [recettesAttendues, insolvencyRateEffective, recettesEncaissées, dépensesPourCalculs]
    );

    const showDépenseBasedKpis = canReadExpenses;
    const healthForUi: SchoolBudgetHealth = !canReadExpenses ? "warning" : budgetMetrics.health;

    const sortedBudgets = useMemo(() => {
        return [...budgets].sort((a, b) => {
            const ta = toDate(a.periodStart)?.getTime() ?? 0;
            const tb = toDate(b.periodStart)?.getTime() ?? 0;
            return tb - ta;
        });
    }, [budgets]);

    const activeBudget = sortedBudgets[0] ?? null;

    const linesPayloadCount = useMemo(
        () => buildLinesPayload(budgetLines).length,
        [budgetLines]
    );

    const resetBudgetForm = useCallback((opts?: { keepSuccess?: boolean }) => {
        setEditingBudgetId(null);
        setBudgetLabel("");
        setBudgetStart("");
        setBudgetEnd("");
        setBudgetRev("");
        setBudgetExp("");
        setBudgetLines([]);
        setBudgetFormError("");
        if (!opts?.keepSuccess) setBudgetSaved(false);
    }, []);

    const populateFormFromBudget = useCallback((b: SchoolBudgetDoc) => {
        setEditingBudgetId(b.id);
        setBudgetLabel(b.label);
        setBudgetStart(tsToDateInput(b.periodStart));
        setBudgetEnd(tsToDateInput(b.periodEnd));
        setBudgetRev(String(b.revenuePlannedTotal ?? ""));
        setBudgetExp(String(b.expensePlannedTotal ?? ""));
        if (b.lines?.length) {
            setBudgetLines(
                b.lines.map((ln) => ({
                    key: newLineKey(),
                    label: ln.label,
                    kind: ln.kind,
                    plannedAmount: String(ln.plannedAmount),
                    notes: ln.notes ?? "",
                }))
            );
        } else {
            setBudgetLines([]);
        }
        setBudgetFormError("");
        setBudgetSaved(false);
    }, []);

    const loadData = useCallback(async () => {
        if (!schoolId) return;
        setLoading(true);
        setLoadError("");
        try {
            const [studentsSnap, paymentsSnap, budgetsSnap, expensesSnap, settingsSnap] =
                await Promise.all([
                    getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId))),
                    getDocs(query(collection(db, "payments"), where("schoolId", "==", schoolId))),
                    getDocs(query(collection(db, "school_budgets"), where("schoolId", "==", schoolId))),
                    canReadExpenses
                        ? getDocs(query(collection(db, "expenses"), where("schoolId", "==", schoolId)))
                        : Promise.resolve({ docs: [] } as unknown as Awaited<ReturnType<typeof getDocs>>),
                    getDoc(doc(db, "school_budget_settings", schoolId)),
                ]);

            if (settingsSnap.exists()) {
                const sd = settingsSnap.data() as { insolvencyRate?: number };
                const r = Number(sd.insolvencyRate);
                if (Number.isFinite(r)) {
                    setInsolvencyDraft(String(clampInsolvencyRatePercent(r)));
                }
            }

            const students = studentsSnap.docs.map((d) => d.data() as SchoolStudentFeeRow);
            setRecettesAttendues(sumStudentsAmountExpected(students));

            const payments: SchoolPaymentDoc[] = paymentsSnap.docs.map((d) => {
                const x = d.data() as Record<string, unknown>;
                return {
                    id: d.id,
                    schoolId: String(x.schoolId ?? ""),
                    studentId: String(x.studentId ?? ""),
                    studentName: x.studentName != null ? String(x.studentName) : undefined,
                    className: x.className != null ? String(x.className) : undefined,
                    amount: Number(x.amount) || 0,
                    category: String(x.category ?? ""),
                    motif_id: x.motif_id != null ? String(x.motif_id) : undefined,
                    motif_name: x.motif_name != null ? String(x.motif_name) : undefined,
                    montant_attendu:
                        x.montant_attendu != null ? Number(x.montant_attendu) : undefined,
                    reste_a_payer: x.reste_a_payer != null ? Number(x.reste_a_payer) : undefined,
                    date: x.date as Timestamp,
                    recordedBy: String(x.recordedBy ?? ""),
                };
            });
            const paySorted = [...payments].sort((a, b) => {
                const da = toDate(a.date)?.getTime() ?? 0;
                const db = toDate(b.date)?.getTime() ?? 0;
                return db - da;
            });
            setRecettesEncaissées(paySorted.reduce((s, p) => s + p.amount, 0));
            setLatestPayments(paySorted.slice(0, 12));

            const expenses: SchoolExpenseDoc[] = (expensesSnap.docs || []).map((d) => {
                const x = d.data() as Record<string, unknown>;
                return {
                    id: d.id,
                    schoolId: String(x.schoolId ?? ""),
                    amount: Number(x.amount) || 0,
                    category: String(x.category ?? ""),
                    description: x.description != null ? String(x.description) : undefined,
                    date: x.date as Timestamp,
                    createdAt: (x.createdAt as Timestamp) ?? null,
                };
            });
            const expSorted = [...expenses].sort((a, b) => {
                const da = toDate(a.date)?.getTime() ?? 0;
                const db = toDate(b.date)?.getTime() ?? 0;
                return db - da;
            });
            setDépensesTotales(expSorted.reduce((s, e) => s + e.amount, 0));
            setLatestExpenses(expSorted.slice(0, 12));

            const bud: SchoolBudgetDoc[] = budgetsSnap.docs.map((d) => {
                const x = d.data() as Record<string, unknown>;
                return {
                    id: d.id,
                    schoolId: String(x.schoolId ?? ""),
                    label: String(x.label ?? ""),
                    periodStart: x.periodStart as Timestamp,
                    periodEnd: x.periodEnd as Timestamp,
                    currency: x.currency != null ? String(x.currency) : undefined,
                    insolvencyRate:
                        x.insolvencyRate != null ? clampInsolvencyRatePercent(Number(x.insolvencyRate)) : undefined,
                    revenuePlannedTotal:
                        x.revenuePlannedTotal != null ? Number(x.revenuePlannedTotal) : undefined,
                    expensePlannedTotal:
                        x.expensePlannedTotal != null ? Number(x.expensePlannedTotal) : undefined,
                    lines: Array.isArray(x.lines) ? (x.lines as SchoolBudgetDoc["lines"]) : undefined,
                    createdAt: (x.createdAt as Timestamp) ?? null,
                    updatedAt: (x.updatedAt as Timestamp) ?? null,
                    createdBy: x.createdBy != null ? String(x.createdBy) : undefined,
                };
            });
            setBudgets(bud);
        } catch (e) {
            console.error(e);
            setLoadError("Impossible de charger les données budgétaires.");
        } finally {
            setLoading(false);
        }
    }, [schoolId, canReadExpenses]);

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;
        loadData();
    }, [user, canAccess, schoolId, loadData]);

    useEffect(() => {
        if (!user || !isSecretaryUser) return;
        router.replace("/dashboard/school/students?financeAccessDenied=1");
    }, [user, isSecretaryUser, router]);

    async function handleSaveInsolvencySettings(e: React.FormEvent) {
        e.preventDefault();
        setInsolvencyError("");
        setInsolvencySaved(false);
        if (!canWriteBudget || !schoolId) return;
        const v = clampInsolvencyRatePercent(parseDecimal(insolvencyDraft));
        setSavingInsolvency(true);
        try {
            await setDoc(
                doc(db, "school_budget_settings", schoolId),
                {
                    schoolId,
                    insolvencyRate: v,
                    updatedAt: serverTimestamp(),
                    updatedBy:
                        (user as { name?: string })?.name ||
                        (user as { email?: string })?.email ||
                        user?.uid ||
                        "",
                },
                { merge: true }
            );
            setInsolvencyDraft(String(v));
            setInsolvencySaved(true);
        } catch (err) {
            console.error(err);
            setInsolvencyError("Enregistrement du taux impossible (permissions Firestore).");
        } finally {
            setSavingInsolvency(false);
        }
    }

    async function handleSaveBudget(e: React.FormEvent) {
        e.preventDefault();
        setBudgetFormError("");
        setBudgetSaved(false);
        if (!canWriteBudget || !schoolId) return;
        if (!budgetLabel.trim()) {
            setBudgetFormError("Indiquez un libellé pour la période.");
            return;
        }
        if (!budgetStart || !budgetEnd) {
            setBudgetFormError("Choisissez les dates de début et de fin.");
            return;
        }
        const linesPayload = buildLinesPayload(budgetLines);
        let rev = parseDecimal(budgetRev);
        let exp = parseDecimal(budgetExp);
        if (linesPayload.length > 0) {
            const t = totalsFromSchoolBudgetLines(linesPayload);
            rev = t.revenue;
            exp = t.expense;
        }

        setSavingBudget(true);
        try {
            const base = {
                schoolId,
                label: budgetLabel.trim(),
                periodStart: parseDateInputToTimestamp(budgetStart),
                periodEnd: parseDateInputToTimestamp(budgetEnd),
                revenuePlannedTotal: rev,
                expensePlannedTotal: exp,
                lines: linesPayload.length > 0 ? linesPayload : [],
                currency: "USD",
                updatedAt: serverTimestamp(),
            };

            if (editingBudgetId) {
                await updateDoc(doc(db, "school_budgets", editingBudgetId), base);
            } else {
                await addDoc(collection(db, "school_budgets"), {
                    ...base,
                    createdAt: serverTimestamp(),
                    createdBy:
                        (user as { name?: string })?.name ||
                        (user as { email?: string })?.email ||
                        user?.uid ||
                        "",
                });
            }
            await loadData();
            resetBudgetForm({ keepSuccess: true });
            setBudgetSaved(true);
        } catch (err) {
            console.error(err);
            setBudgetFormError("Enregistrement impossible. Vérifiez vos droits Firestore.");
        } finally {
            setSavingBudget(false);
        }
    }

    async function handleDeleteBudget(id: string) {
        if (!canWriteBudget) return;
        if (!confirm("Supprimer définitivement ce budget prévisionnel ?")) return;
        setDeletingBudgetId(id);
        try {
            await deleteDoc(doc(db, "school_budgets", id));
            if (editingBudgetId === id) resetBudgetForm();
            await loadData();
        } catch (err) {
            console.error(err);
            alert("Suppression impossible.");
        } finally {
            setDeletingBudgetId(null);
        }
    }

    function exportBudgetPdf() {
        setPdfLoading(true);
        try {
            const pdf = new jsPDF();
            const establishment =
                (user as { businessName?: string; name?: string })?.businessName ||
                (user as { name?: string })?.name ||
                "Établissement";
            let y = 14;
            pdf.setFontSize(16);
            pdf.text("Bizaflow — Budget école", 14, y);
            y += 8;
            pdf.setFontSize(10);
            pdf.setTextColor(100);
            pdf.text(establishment, 14, y);
            y += 6;
            pdf.text(`Export du ${new Date().toLocaleString("fr-FR")}`, 14, y);
            y += 10;
            pdf.setTextColor(0);

            autoTable(pdf, {
                startY: y,
                head: [["Indicateur", "Valeur"]],
                body: [
                    ["Recettes attendues (brut)", formatMoney(budgetMetrics.recettesAttenduesBrut)],
                    [
                        "Taux d’insolvabilité",
                        `${budgetMetrics.insolvencyRatePercent} %`,
                    ],
                    ["Recettes ajustées (prévision)", formatMoney(budgetMetrics.recettesAjustées)],
                    ["Recettes encaissées", formatMoney(budgetMetrics.recettesEncaissées)],
                    [
                        "Dépenses totales",
                        canReadExpenses ? formatMoney(budgetMetrics.dépensesTotales) : "N/A",
                    ],
                    [
                        "Résultat réel (encaissé − dépenses)",
                        showDépenseBasedKpis ? formatMoney(budgetMetrics.résultatRéel) : "N/A",
                    ],
                    [
                        "Résultat prévisionnel (ajusté − dépenses)",
                        showDépenseBasedKpis ? formatMoney(budgetMetrics.résultatPrévisionnel) : "N/A",
                    ],
                    ["Taux de recouvrement réel", `${budgetMetrics.tauxRecouvrementRéelPercent} %`],
                ],
                theme: "striped",
                headStyles: { fillColor: [245, 158, 11] },
            });
            y = pdfLastY(pdf) + 12;

            if (activeBudget) {
                pdf.setFontSize(12);
                pdf.text("Budget prévisionnel (le plus récent)", 14, y);
                y += 6;
                pdf.setFontSize(10);
                pdf.text(`${activeBudget.label}`, 14, y);
                y += 5;
                pdf.text(
                    `Période : ${formatDay(activeBudget.periodStart)} → ${formatDay(activeBudget.periodEnd)}`,
                    14,
                    y
                );
                y += 8;
                autoTable(pdf, {
                    startY: y,
                    head: [["Type", "Montant"]],
                    body: [
                        ["Prévision recettes", formatMoney(activeBudget.revenuePlannedTotal ?? 0)],
                        ["Prévision dépenses", formatMoney(activeBudget.expensePlannedTotal ?? 0)],
                    ],
                    theme: "grid",
                });
                y = pdfLastY(pdf) + 10;

                if (activeBudget.lines?.length) {
                    pdf.setFontSize(11);
                    pdf.text("Lignes détaillées", 14, y);
                    y += 6;
                    autoTable(pdf, {
                        startY: y,
                        head: [["Libellé", "Nature", "Montant", "Note"]],
                        body: activeBudget.lines.map((ln) => [
                            ln.label,
                            ln.kind === "revenue" ? "Recette" : "Dépense",
                            formatMoney(ln.plannedAmount),
                            ln.notes ?? "",
                        ]),
                        theme: "striped",
                    });
                }
            }

            y = pdfLastY(pdf);
            y += 14;
            if (y > 250) {
                pdf.addPage();
                y = 14;
            }
            pdf.setFontSize(11);
            pdf.text("Dernières recettes (aperçu)", 14, y);
            y += 4;
            autoTable(pdf, {
                startY: y + 4,
                head: [["Date", "Élève", "Motif", "Montant"]],
                body: latestPayments.slice(0, 8).map((p) => [
                    formatDay(p.date),
                    p.studentName ?? "—",
                    p.motif_name || p.category || "—",
                    formatMoney(p.amount),
                ]),
                theme: "striped",
            });

            if (canReadExpenses && latestExpenses.length) {
                y = pdfLastY(pdf) + 12;
                if (y > 260) {
                    pdf.addPage();
                    y = 14;
                }
                pdf.text("Dernières dépenses (aperçu)", 14, y);
                autoTable(pdf, {
                    startY: y + 4,
                    head: [["Date", "Catégorie", "Montant"]],
                    body: latestExpenses.slice(0, 8).map((ex) => [
                        formatDay(ex.date),
                        ex.category,
                        formatMoney(ex.amount),
                    ]),
                    theme: "striped",
                });
            }

            const safeName = establishment.replace(/[^\w\d]+/g, "-").slice(0, 40);
            pdf.save(`budget-ecole-${safeName}-${new Date().toISOString().slice(0, 10)}.pdf`);
        } catch (e) {
            console.error(e);
            alert("Échec de l’export PDF.");
        } finally {
            setPdfLoading(false);
        }
    }

    if (!user) return null;
    if (isSecretaryUser) {
        return (
            <div className="flex items-center justify-center min-h-[60vh]">
                <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
            </div>
        );
    }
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
        <div className="space-y-8 animate-in fade-in duration-500 max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                <div>
                    <Link
                        href="/dashboard/school/accounting"
                        className="inline-flex items-center gap-2 text-slate-400 hover:text-amber-400 text-sm font-semibold mb-3 transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        Retour comptabilité
                    </Link>
                    <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                        <span>Établissement</span>
                        <span className="opacity-50">/</span>
                        <span className="text-amber-400">Budget</span>
                    </div>
                    <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3 mt-1">
                        <Target className="text-amber-500 w-8 h-8 shrink-0" />
                        Budget &amp; tableau de bord financier
                    </h1>
                    <p className="text-slate-400 text-sm mt-1 max-w-2xl">
                        Synthèse des recettes (frais scolaires), des dépenses et du budget prévisionnel.
                        Les montants réels proviennent des collections{" "}
                        <code className="text-amber-200/90 text-xs">payments</code> et{" "}
                        <code className="text-amber-200/90 text-xs">expenses</code>.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => exportBudgetPdf()}
                    disabled={pdfLoading}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-sm font-bold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50 transition-colors shrink-0"
                >
                    {pdfLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                        <FileDown className="w-4 h-4" />
                    )}
                    Exporter PDF
                </button>
            </div>

            {loadError ? (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-200 text-sm">
                    {loadError}
                </div>
            ) : null}

            <div
                className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 ${healthBannerClass(healthForUi)}`}
            >
                <div className="flex items-center gap-2 shrink-0">
                    <Activity className="w-5 h-5 opacity-90" />
                    <span className="text-xs font-black uppercase tracking-wider">Analyse financière</span>
                </div>
                <p className="text-sm leading-snug flex-1">
                    {healthMessage(healthForUi)}
                    {!canReadExpenses ? (
                        <span className="block text-xs mt-1 opacity-90">
                            Indicateur partiel : les dépenses ne sont pas visibles avec votre profil.
                        </span>
                    ) : null}
                </p>
            </div>

            <div className={`${CARD_STYLE} border-white/10`}>
                <div className="flex flex-col lg:flex-row lg:items-end gap-4 justify-between">
                    <div className="flex-1">
                        <h2 className="text-sm font-black text-white uppercase tracking-wider mb-2">
                            Taux d&apos;insolvabilité (%)
                        </h2>
                        <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
                            Fraction des frais attendus non perçue à terme (ex. 10 %). Les{" "}
                            <span className="text-slate-400">recettes ajustées</span> = brut × (1 − taux).
                            Paramètre enregistré dans{" "}
                            <code className="text-amber-200/80 text-[11px]">school_budget_settings</code>
                            .
                        </p>
                    </div>
                    {canWriteBudget ? (
                        <form
                            onSubmit={handleSaveInsolvencySettings}
                            className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end w-full lg:w-auto"
                        >
                            <div className="flex-1 sm:flex-initial">
                                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                                    Taux (%)
                                </label>
                                <input
                                    value={insolvencyDraft}
                                    onChange={(e) => {
                                        setInsolvencyDraft(e.target.value);
                                        setInsolvencySaved(false);
                                    }}
                                    inputMode="decimal"
                                    className="w-full sm:w-32 rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 text-sm text-white focus:border-amber-500/40 focus:outline-none"
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={savingInsolvency}
                                className="rounded-xl bg-amber-500 text-slate-950 font-black text-sm px-4 py-2.5 hover:bg-amber-400 disabled:opacity-50 transition-colors"
                            >
                                {savingInsolvency ? "…" : "Enregistrer"}
                            </button>
                        </form>
                    ) : (
                        <p className="text-slate-300 text-lg font-black tabular-nums">
                            {insolvencyRateEffective}
                            <span className="text-slate-500 text-sm font-semibold"> %</span>
                            <span className="text-slate-600 text-xs font-normal ml-2">(lecture seule)</span>
                        </p>
                    )}
                </div>
                {insolvencyError ? (
                    <p className="text-red-400 text-xs mt-2">{insolvencyError}</p>
                ) : null}
                {insolvencySaved ? (
                    <p className="text-emerald-400 text-xs mt-2 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Taux enregistré.
                    </p>
                ) : null}
            </div>

            <div className="rounded-xl border border-amber-500/15 bg-amber-500/[0.06] px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">
                    Vue synthèse — recettes
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                    <div>
                        <p className="text-slate-500 text-xs mb-0.5">Recettes attendues (brut)</p>
                        <p className="text-xl font-black text-white tabular-nums">
                            {formatMoney(budgetMetrics.recettesAttenduesBrut)}
                        </p>
                    </div>
                    <div>
                        <p className="text-slate-500 text-xs mb-0.5">Recettes ajustées</p>
                        <p className="text-xl font-black text-sky-300 tabular-nums">
                            {formatMoney(budgetMetrics.recettesAjustées)}
                        </p>
                    </div>
                    <div>
                        <p className="text-slate-500 text-xs mb-0.5">Recettes encaissées</p>
                        <p className="text-xl font-black text-emerald-300 tabular-nums">
                            {formatMoney(budgetMetrics.recettesEncaissées)}
                        </p>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`${CARD_STYLE} border-amber-500/15`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Recettes attendues (brut)
                        </p>
                        <Wallet className="w-5 h-5 text-amber-400/80" />
                    </div>
                    <p className="text-2xl font-black text-white mt-2 tabular-nums">
                        {formatMoney(budgetMetrics.recettesAttenduesBrut)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                        Somme amountExpected / totalFees (`students`)
                    </p>
                </motion.div>
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 }}
                    className={`${CARD_STYLE} border-sky-500/15`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Recettes ajustées
                        </p>
                        <Coins className="w-5 h-5 text-sky-400/80" />
                    </div>
                    <p className="text-2xl font-black text-sky-200 mt-2 tabular-nums">
                        {formatMoney(budgetMetrics.recettesAjustées)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                        Après insolvabilité ({budgetMetrics.insolvencyRatePercent} %)
                    </p>
                </motion.div>
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08 }}
                    className={`${CARD_STYLE} border-emerald-500/15`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Recettes encaissées
                        </p>
                        <Receipt className="w-5 h-5 text-emerald-400/80" />
                    </div>
                    <p className="text-2xl font-black text-emerald-300 mt-2 tabular-nums">
                        {formatMoney(budgetMetrics.recettesEncaissées)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Somme des paiements (`payments`)</p>
                </motion.div>
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className={`${CARD_STYLE} border-orange-500/15`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Dépenses totales
                        </p>
                        <TrendingDown className="w-5 h-5 text-orange-400/80" />
                    </div>
                    <p className="text-2xl font-black text-orange-200 mt-2 tabular-nums">
                        {canReadExpenses ? formatMoney(budgetMetrics.dépensesTotales) : "—"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                        {canReadExpenses ? "Somme `expenses`" : "Réservé comptable / direction"}
                    </p>
                </motion.div>
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12 }}
                    className={`${CARD_STYLE} ${
                        !showDépenseBasedKpis
                            ? "border-slate-500/20"
                            : budgetMetrics.résultatRéel >= 0
                              ? "border-cyan-500/15"
                              : "border-red-500/20"
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Résultat réel
                        </p>
                        <TrendingUp
                            className={`w-5 h-5 ${
                                !showDépenseBasedKpis
                                    ? "text-slate-500"
                                    : budgetMetrics.résultatRéel >= 0
                                      ? "text-cyan-400/80"
                                      : "text-red-400/80"
                            }`}
                        />
                    </div>
                    <p
                        className={`text-2xl font-black mt-2 tabular-nums ${
                            !showDépenseBasedKpis
                                ? "text-slate-500"
                                : budgetMetrics.résultatRéel >= 0
                                  ? "text-cyan-200"
                                  : "text-red-300"
                        }`}
                    >
                        {showDépenseBasedKpis ? formatMoney(budgetMetrics.résultatRéel) : "—"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Encaissé − dépenses</p>
                </motion.div>
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.14 }}
                    className={`${CARD_STYLE} ${
                        !showDépenseBasedKpis
                            ? "border-slate-500/20"
                            : budgetMetrics.résultatPrévisionnel >= 0
                              ? "border-violet-500/15"
                              : "border-red-500/25"
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Résultat prévisionnel
                        </p>
                        <BarChart3
                            className={`w-5 h-5 ${
                                !showDépenseBasedKpis
                                    ? "text-slate-500"
                                    : budgetMetrics.résultatPrévisionnel >= 0
                                      ? "text-violet-400/80"
                                      : "text-red-400/80"
                            }`}
                        />
                    </div>
                    <p
                        className={`text-2xl font-black mt-2 tabular-nums ${
                            !showDépenseBasedKpis
                                ? "text-slate-500"
                                : budgetMetrics.résultatPrévisionnel >= 0
                                  ? "text-violet-200"
                                  : "text-red-300"
                        }`}
                    >
                        {showDépenseBasedKpis ? formatMoney(budgetMetrics.résultatPrévisionnel) : "—"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Recettes ajustées − dépenses</p>
                </motion.div>
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.16 }}
                    className={`${CARD_STYLE} border-violet-500/15 sm:col-span-2 xl:col-span-2`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-500 font-black">
                            Taux de recouvrement réel
                        </p>
                        <Percent className="w-5 h-5 text-violet-400/80" />
                    </div>
                    <p className="text-2xl font-black text-white mt-2 tabular-nums">
                        {budgetMetrics.tauxRecouvrementRéelPercent} %
                    </p>
                    <p className="text-xs text-slate-500 mt-1">Encaissé / attendu brut × 100</p>
                </motion.div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className={CARD_STYLE}>
                    <div className="flex items-center gap-2 mb-4">
                        <CalendarRange className="w-5 h-5 text-amber-400" />
                        <h2 className="text-lg font-black text-white">Budget prévisionnel (récent)</h2>
                    </div>
                    {activeBudget ? (
                        <div className="space-y-3 text-sm">
                            <p className="text-white font-bold text-base">{activeBudget.label}</p>
                            <p className="text-slate-400">
                                {formatDay(activeBudget.periodStart)} → {formatDay(activeBudget.periodEnd)}
                            </p>
                            <div className="grid grid-cols-2 gap-3 pt-2">
                                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3">
                                    <p className="text-[10px] uppercase text-slate-500 font-black">
                                        Prévu recettes
                                    </p>
                                    <p className="text-lg font-black text-emerald-300">
                                        {formatMoney(activeBudget.revenuePlannedTotal ?? 0)}
                                    </p>
                                </div>
                                <div className="rounded-xl bg-orange-500/10 border border-orange-500/20 p-3">
                                    <p className="text-[10px] uppercase text-slate-500 font-black">
                                        Prévu dépenses
                                    </p>
                                    <p className="text-lg font-black text-orange-200">
                                        {formatMoney(activeBudget.expensePlannedTotal ?? 0)}
                                    </p>
                                </div>
                            </div>
                            {activeBudget.lines?.length ? (
                                <ul className="mt-2 space-y-1 text-slate-400 text-xs max-h-32 overflow-y-auto">
                                    {activeBudget.lines.map((ln, i) => (
                                        <li key={i} className="flex justify-between gap-2">
                                            <span className="truncate">{ln.label}</span>
                                            <span className="shrink-0 text-slate-300">
                                                {ln.kind === "revenue" ? "+" : "−"}
                                                {formatMoney(ln.plannedAmount)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                        </div>
                    ) : (
                        <p className="text-slate-500 text-sm">
                            Aucune enveloppe budgétaire enregistrée pour cet établissement.
                            {canWriteBudget
                                ? " Utilisez le formulaire ci-contre pour en ajouter une."
                                : ""}
                        </p>
                    )}
                </div>

                {canWriteBudget ? (
                    <motion.form
                        onSubmit={handleSaveBudget}
                        className={CARD_STYLE}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                    >
                        <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
                            <div className="flex items-center gap-2">
                                <Plus className="w-5 h-5 text-amber-400" />
                                <h2 className="text-lg font-black text-white">
                                    {editingBudgetId ? "Modifier le budget" : "Nouveau budget prévisionnel"}
                                </h2>
                            </div>
                            {editingBudgetId ? (
                                <button
                                    type="button"
                                    onClick={() => resetBudgetForm()}
                                    className="text-xs font-bold text-slate-400 hover:text-white inline-flex items-center gap-1"
                                >
                                    <X className="w-3.5 h-3.5" />
                                    Annuler
                                </button>
                            ) : null}
                        </div>
                        <div className="space-y-3">
                            <div>
                                <label className="text-xs font-bold text-slate-500 block mb-1">
                                    Libellé
                                </label>
                                <input
                                    value={budgetLabel}
                                    onChange={(e) => setBudgetLabel(e.target.value)}
                                    placeholder="Ex. Année scolaire 2025-2026"
                                    className="w-full rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-amber-500/40 focus:outline-none"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="text-xs font-bold text-slate-500 block mb-1">
                                        Début
                                    </label>
                                    <input
                                        type="date"
                                        value={budgetStart}
                                        onChange={(e) => setBudgetStart(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 text-sm text-white focus:border-amber-500/40 focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 block mb-1">Fin</label>
                                    <input
                                        type="date"
                                        value={budgetEnd}
                                        onChange={(e) => setBudgetEnd(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 text-sm text-white focus:border-amber-500/40 focus:outline-none"
                                    />
                                </div>
                            </div>
                            <p className="text-[11px] text-slate-500 leading-relaxed">
                                Si vous ajoutez des <span className="text-slate-400">lignes détaillées</span>,
                                les totaux prévisionnels recettes / dépenses sont{" "}
                                <span className="text-amber-200/90">calculés automatiquement</span> à partir
                                des lignes. Sinon, utilisez les deux champs ci-dessous.
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="text-xs font-bold text-slate-500 block mb-1">
                                        Prévision recettes ($)
                                    </label>
                                    <input
                                        value={budgetRev}
                                        onChange={(e) => setBudgetRev(e.target.value)}
                                        inputMode="decimal"
                                        disabled={linesPayloadCount > 0}
                                        className="w-full rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 text-sm text-white focus:border-amber-500/40 focus:outline-none disabled:opacity-40"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 block mb-1">
                                        Prévision dépenses ($)
                                    </label>
                                    <input
                                        value={budgetExp}
                                        onChange={(e) => setBudgetExp(e.target.value)}
                                        inputMode="decimal"
                                        disabled={linesPayloadCount > 0}
                                        className="w-full rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2 text-sm text-white focus:border-amber-500/40 focus:outline-none disabled:opacity-40"
                                    />
                                </div>
                            </div>

                            <div className="rounded-xl border border-white/[0.08] bg-slate-950/40 p-3 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-black text-slate-400 uppercase tracking-wider">
                                        Lignes détaillées
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setBudgetLines((prev) => [...prev, emptyDraftLine()])
                                        }
                                        className="text-xs font-bold text-amber-400 hover:text-amber-300"
                                    >
                                        + Ligne
                                    </button>
                                </div>
                                {budgetLines.length === 0 ? (
                                    <p className="text-xs text-slate-600">Aucune ligne (optionnel).</p>
                                ) : (
                                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                        {budgetLines.map((row, idx) => (
                                            <div
                                                key={row.key}
                                                className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end border-b border-white/[0.05] pb-2"
                                            >
                                                <div className="sm:col-span-4">
                                                    <label className="text-[10px] text-slate-500 block mb-0.5">
                                                        Libellé
                                                    </label>
                                                    <input
                                                        value={row.label}
                                                        onChange={(e) => {
                                                            const v = e.target.value;
                                                            setBudgetLines((prev) =>
                                                                prev.map((r) =>
                                                                    r.key === row.key ? { ...r, label: v } : r
                                                                )
                                                            );
                                                        }}
                                                        className="w-full rounded-lg bg-slate-900/80 border border-white/10 px-2 py-1.5 text-xs text-white"
                                                    />
                                                </div>
                                                <div className="sm:col-span-2">
                                                    <label className="text-[10px] text-slate-500 block mb-0.5">
                                                        Nature
                                                    </label>
                                                    <select
                                                        value={row.kind}
                                                        onChange={(e) => {
                                                            const v = e.target.value as "revenue" | "expense";
                                                            setBudgetLines((prev) =>
                                                                prev.map((r) =>
                                                                    r.key === row.key ? { ...r, kind: v } : r
                                                                )
                                                            );
                                                        }}
                                                        className="w-full rounded-lg bg-slate-900/80 border border-white/10 px-2 py-1.5 text-xs text-white"
                                                    >
                                                        <option value="revenue">Recette</option>
                                                        <option value="expense">Dépense</option>
                                                    </select>
                                                </div>
                                                <div className="sm:col-span-2">
                                                    <label className="text-[10px] text-slate-500 block mb-0.5">
                                                        Montant
                                                    </label>
                                                    <input
                                                        value={row.plannedAmount}
                                                        onChange={(e) => {
                                                            const v = e.target.value;
                                                            setBudgetLines((prev) =>
                                                                prev.map((r) =>
                                                                    r.key === row.key
                                                                        ? { ...r, plannedAmount: v }
                                                                        : r
                                                                )
                                                            );
                                                        }}
                                                        inputMode="decimal"
                                                        className="w-full rounded-lg bg-slate-900/80 border border-white/10 px-2 py-1.5 text-xs text-white"
                                                    />
                                                </div>
                                                <div className="sm:col-span-3">
                                                    <label className="text-[10px] text-slate-500 block mb-0.5">
                                                        Note
                                                    </label>
                                                    <input
                                                        value={row.notes}
                                                        onChange={(e) => {
                                                            const v = e.target.value;
                                                            setBudgetLines((prev) =>
                                                                prev.map((r) =>
                                                                    r.key === row.key ? { ...r, notes: v } : r
                                                                )
                                                            );
                                                        }}
                                                        className="w-full rounded-lg bg-slate-900/80 border border-white/10 px-2 py-1.5 text-xs text-white"
                                                    />
                                                </div>
                                                <div className="sm:col-span-1 flex justify-end">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setBudgetLines((prev) =>
                                                                prev.filter((r) => r.key !== row.key)
                                                            )
                                                        }
                                                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                                                        aria-label={`Retirer la ligne ${idx + 1}`}
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {budgetFormError ? (
                                <p className="text-red-400 text-xs">{budgetFormError}</p>
                            ) : null}
                            {budgetSaved ? (
                                <p className="text-emerald-400 text-xs flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Budget enregistré.
                                </p>
                            ) : null}
                            <button
                                type="submit"
                                disabled={savingBudget}
                                className="w-full rounded-xl bg-amber-500 text-slate-950 font-black text-sm py-2.5 hover:bg-amber-400 disabled:opacity-50 transition-colors"
                            >
                                {savingBudget
                                    ? "Enregistrement…"
                                    : editingBudgetId
                                      ? "Mettre à jour"
                                      : "Enregistrer le budget"}
                            </button>
                        </div>
                    </motion.form>
                ) : (
                    <div
                        className={`${CARD_STYLE} flex flex-col justify-center text-slate-500 text-sm gap-2 p-6`}
                    >
                        {canReadExpenses ? (
                            <>
                                <p className="text-slate-400 font-semibold text-white/90">
                                    Budget prévisionnel
                                </p>
                                <p>
                                    Seuls l&apos;admin école et le comptable peuvent créer ou modifier une
                                    enveloppe budgétaire.
                                </p>
                            </>
                        ) : (
                            <p>
                                L&apos;historique des dépenses et la saisie de budget prévisionnel sont réservés
                                aux rôles comptabilité et direction.
                            </p>
                        )}
                    </div>
                )}
            </div>

            {sortedBudgets.length > 0 ? (
                <div className={CARD_STYLE}>
                    <h2 className="text-lg font-black text-white mb-4">Tous les budgets</h2>
                    <div className={TABLE_WRAP}>
                        <table className="w-full min-w-[480px]">
                            <thead>
                                <tr>
                                    <th className={TH}>Libellé</th>
                                    <th className={TH}>Période</th>
                                    <th className={`${TH} text-right`}>Prév. recettes</th>
                                    <th className={`${TH} text-right`}>Prév. dépenses</th>
                                    <th className={`${TH} text-center`}>Lignes</th>
                                    {canWriteBudget ? <th className={`${TH} text-right`}>Actions</th> : null}
                                </tr>
                            </thead>
                            <tbody>
                                {sortedBudgets.map((b, index) => (
                                    <tr key={b.id} className="hover:bg-white/[0.02]">
                                        <td className={TD}>
                                            <span className="font-semibold text-white">{b.label}</span>
                                            {index === 0 ? (
                                                <span className="ml-2 text-[10px] font-black uppercase text-amber-400/90">
                                                    Récent
                                                </span>
                                            ) : null}
                                        </td>
                                        <td className={`${TD} text-slate-400 text-xs`}>
                                            {formatDay(b.periodStart)} → {formatDay(b.periodEnd)}
                                        </td>
                                        <td className={`${TD} text-right font-mono text-emerald-300`}>
                                            {formatMoney(b.revenuePlannedTotal ?? 0)}
                                        </td>
                                        <td className={`${TD} text-right font-mono text-orange-200`}>
                                            {formatMoney(b.expensePlannedTotal ?? 0)}
                                        </td>
                                        <td className={`${TD} text-center text-slate-400`}>
                                            {b.lines?.length ?? 0}
                                        </td>
                                        {canWriteBudget ? (
                                            <td className={`${TD} text-right`}>
                                                <div className="flex justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => populateFormFromBudget(b)}
                                                        className="p-2 rounded-xl text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 transition-colors"
                                                        title="Modifier"
                                                    >
                                                        <Pencil className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteBudget(b.id)}
                                                        disabled={deletingBudgetId === b.id}
                                                        className="p-2 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                                                        title="Supprimer"
                                                    >
                                                        {deletingBudgetId === b.id ? (
                                                            <Loader2 className="w-4 h-4 animate-spin" />
                                                        ) : (
                                                            <Trash2 className="w-4 h-4" />
                                                        )}
                                                    </button>
                                                </div>
                                            </td>
                                        ) : null}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div>
                    <h2 className="text-sm font-black text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-emerald-400" />
                        Dernières recettes
                    </h2>
                    <div className={TABLE_WRAP}>
                        <table className="w-full min-w-[320px]">
                            <thead>
                                <tr>
                                    <th className={TH}>Date</th>
                                    <th className={TH}>Élève</th>
                                    <th className={TH}>Motif</th>
                                    <th className={`${TH} text-right`}>Montant</th>
                                </tr>
                            </thead>
                            <tbody>
                                {latestPayments.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className={`${TD} text-slate-500 text-center py-8`}>
                                            Aucun encaissement.
                                        </td>
                                    </tr>
                                ) : (
                                    latestPayments.map((p) => (
                                        <tr key={p.id} className="hover:bg-white/[0.02]">
                                            <td className={TD}>{formatDay(p.date)}</td>
                                            <td className={TD}>
                                                <span className="font-medium text-white">
                                                    {p.studentName || "—"}
                                                </span>
                                                {p.className ? (
                                                    <span className="block text-xs text-slate-500">
                                                        {p.className}
                                                    </span>
                                                ) : null}
                                            </td>
                                            <td className={`${TD} text-slate-400`}>
                                                {p.motif_name || p.category || "—"}
                                            </td>
                                            <td className={`${TD} text-right font-mono text-emerald-300`}>
                                                {formatMoney(p.amount)}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div>
                    <h2 className="text-sm font-black text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-orange-400" />
                        Dernières dépenses
                    </h2>
                    {canReadExpenses ? (
                        <div className={TABLE_WRAP}>
                            <table className="w-full min-w-[320px]">
                                <thead>
                                    <tr>
                                        <th className={TH}>Date</th>
                                        <th className={TH}>Catégorie</th>
                                        <th className={TH}>Description</th>
                                        <th className={`${TH} text-right`}>Montant</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {latestExpenses.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={4}
                                                className={`${TD} text-slate-500 text-center py-8`}
                                            >
                                                Aucune dépense.
                                            </td>
                                        </tr>
                                    ) : (
                                        latestExpenses.map((ex) => (
                                            <tr key={ex.id} className="hover:bg-white/[0.02]">
                                                <td className={TD}>{formatDay(ex.date)}</td>
                                                <td className={`${TD} text-slate-300`}>{ex.category}</td>
                                                <td
                                                    className={`${TD} text-slate-400 max-w-[140px] truncate`}
                                                >
                                                    {ex.description || "—"}
                                                </td>
                                                <td
                                                    className={`${TD} text-right font-mono text-orange-200`}
                                                >
                                                    {formatMoney(ex.amount)}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div
                            className={`${TABLE_WRAP} px-4 py-10 text-center text-slate-500 text-sm border-dashed`}
                        >
                            Liste des dépenses non disponible pour votre profil.
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
