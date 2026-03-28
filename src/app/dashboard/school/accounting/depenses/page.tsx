"use client";

import { useState, useEffect, useMemo } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    addDoc,
    deleteDoc,
    doc,
    serverTimestamp,
    onSnapshot,
    query,
    where,
    orderBy,
    Timestamp,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    Banknote,
    Loader2,
    ArrowLeft,
    CheckCircle2,
    TrendingDown,
    Plus,
    Trash2,
    CalendarDays,
    Tag,
    FileText,
    DollarSign,
    Lock,
    AlertTriangle,
    ChevronDown,
    BookOpen,
} from "lucide-react";
import { OHADA_EXPENSE_ACCOUNTS, OHADA_BY_CATEGORY } from "@/config/ohada_accounts";
import { writeExpenseEntry } from "@/lib/writeAccountingEntry";

const EXPENSE_CATEGORIES = [
    { id: "Salaires", label: "Salaires", color: "text-blue-400", bg: "bg-blue-500/10 border-blue-500/20" },
    { id: "Fournitures de bureau", label: "Fournitures de bureau", color: "text-amber-400", bg: "bg-amber-500/10 border-amber-500/20" },
    { id: "Maintenance", label: "Maintenance", color: "text-orange-400", bg: "bg-orange-500/10 border-orange-500/20" },
    { id: "Transport", label: "Transport", color: "text-purple-400", bg: "bg-purple-500/10 border-purple-500/20" },
    { id: "Frais d'État", label: "Frais d'État", color: "text-red-400", bg: "bg-red-500/10 border-red-500/20" },
    { id: "Électricité / Eau", label: "Électricité / Eau", color: "text-cyan-400", bg: "bg-cyan-500/10 border-cyan-500/20" },
    { id: "Communication", label: "Communication", color: "text-teal-400", bg: "bg-teal-500/10 border-teal-500/20" },
    { id: "Autre", label: "Autre", color: "text-slate-400", bg: "bg-slate-500/10 border-slate-500/20" },
];

type Expense = {
    id: string;
    schoolId: string;
    amount: number;
    category: string;
    description: string;
    date: Timestamp | null;
    createdAt: Timestamp | null;
};

function formatDate(ts: Timestamp | null | undefined): string {
    if (!ts) return "—";
    try {
        return ts.toDate().toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    } catch {
        return "—";
    }
}

function todayISO(): string {
    return new Date().toISOString().split("T")[0];
}

export default function DepensesPage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    // Secrétaire MUST NOT have access to expenses
    const canEdit = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "merchant";
    // No canAccess variant — secrétaire is excluded entirely

    // ── Form state ────────────────────────────────────────────────────────────
    const [category, setCategory] = useState(EXPENSE_CATEGORIES[0].id);
    const [ohadaAccount, setOhadaAccount] = useState<string>(OHADA_BY_CATEGORY[EXPENSE_CATEGORIES[0].id] ?? "658");
    const [amount, setAmount] = useState("");
    const [description, setDescription] = useState("");
    const [dateStr, setDateStr] = useState(todayISO());
    const [saving, setSaving] = useState(false);
    const [success, setSuccess] = useState(false);
    const [formError, setFormError] = useState("");

    // ── Expenses list (real-time) ─────────────────────────────────────────────
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [loadingList, setLoadingList] = useState(true);
    const [deletingId, setDeletingId] = useState<string | null>(null);

    // ── Month filter ──────────────────────────────────────────────────────────
    const [selectedMonth, setSelectedMonth] = useState<string>(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    });

    useEffect(() => {
        if (!user || !canEdit || !schoolId) return;

        // Listen to `expenses` collection filtered by schoolId, newest first
        const q = query(
            collection(db, "expenses"),
            where("schoolId", "==", schoolId),
            orderBy("date", "desc")
        );

        const unsub = onSnapshot(
            q,
            (snap) => {
                setExpenses(
                    snap.docs.map((d) => ({
                        id: d.id,
                        schoolId: (d.data() as any).schoolId,
                        amount: Number((d.data() as any).amount) || 0,
                        category: (d.data() as any).category ?? "Autre",
                        description: (d.data() as any).description ?? "",
                        date: (d.data() as any).date ?? null,
                        createdAt: (d.data() as any).createdAt ?? null,
                    }))
                );
                setLoadingList(false);
            },
            (err) => {
                console.error("expenses onSnapshot failed:", err);
                setLoadingList(false);
            }
        );

        return () => unsub();
    }, [user, canEdit, schoolId]);

    // ── Filtered expenses (by selected month) ────────────────────────────────
    const filteredExpenses = useMemo(() => {
        if (!selectedMonth) return expenses;
        const [yr, mo] = selectedMonth.split("-").map(Number);
        return expenses.filter((e) => {
            if (!e.date) return false;
            try {
                const d = e.date.toDate();
                return d.getFullYear() === yr && d.getMonth() + 1 === mo;
            } catch {
                return false;
            }
        });
    }, [expenses, selectedMonth]);

    // ── Monthly total ─────────────────────────────────────────────────────────
    const monthlyTotal = useMemo(
        () => filteredExpenses.reduce((s, e) => s + e.amount, 0),
        [filteredExpenses]
    );

    // Per-category breakdown for current month
    const byCategory = useMemo(() => {
        const map: Record<string, number> = {};
        filteredExpenses.forEach((e) => {
            map[e.category] = (map[e.category] ?? 0) + e.amount;
        });
        return Object.entries(map).sort((a, b) => b[1] - a[1]);
    }, [filteredExpenses]);

    // ── Submit ────────────────────────────────────────────────────────────────
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError("");
        if (!canEdit) return;
        if (!schoolId || !amount) return;
        const amt = Number(amount);
        if (amt <= 0 || isNaN(amt)) {
            setFormError("Le montant doit être supérieur à 0.");
            return;
        }
        if (!dateStr) {
            setFormError("Veuillez choisir une date.");
            return;
        }

        setSaving(true);
        setSuccess(false);
        try {
            // Convert chosen date string to a Firestore Timestamp
            const chosenDate = Timestamp.fromDate(new Date(`${dateStr}T12:00:00`));
            const recordedBy =
                (user as any)?.name ||
                (user as any)?.businessName ||
                (user as any)?.email ||
                "Comptable";
            const descText = description.trim() || category;

            const expenseRef = await addDoc(collection(db, "expenses"), {
                schoolId,
                amount: amt,
                category,
                ohadaAccount,
                description: descText,
                date: chosenDate,
                createdAt: serverTimestamp(),
                recordedBy,
            });

            // Write automatic double-entry to accounting_entries
            // Débit [compte OHADA] / Crédit 571 (Caisse)
            await writeExpenseEntry({
                schoolId,
                date: chosenDate,
                amount: amt,
                ohadaAccount,
                description: descText,
                transaction_id: expenseRef.id,
                createdBy: recordedBy,
                validated: false, // Requires comptable validation
            });

            // Reset form
            setAmount("");
            setDescription("");
            setCategory(EXPENSE_CATEGORIES[0].id);
            setOhadaAccount(OHADA_BY_CATEGORY[EXPENSE_CATEGORIES[0].id] ?? "658");
            setDateStr(todayISO());
            setSuccess(true);
            setTimeout(() => setSuccess(false), 3000);
        } catch (err) {
            console.error(err);
            setFormError("Erreur lors de l'enregistrement. Veuillez réessayer.");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!canEdit) return;
        setDeletingId(id);
        try {
            await deleteDoc(doc(db, "expenses", id));
        } catch (err) {
            console.error(err);
        } finally {
            setDeletingId(null);
        }
    };

    // ── Access guard ──────────────────────────────────────────────────────────
    if (!user) return null;
    if (!canEdit) {
        router.replace("/dashboard/school/accounting");
        return null;
    }

    const catMeta = (catId: string) =>
        EXPENSE_CATEGORIES.find((c) => c.id === catId) ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* ── Header ── */}
            <div className="flex flex-col gap-1">
                <Link
                    href="/dashboard/school/accounting"
                    className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400"
                >
                    <ArrowLeft className="w-4 h-4" /> Gestion Financière
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Banknote className="text-amber-500" />
                    Dépenses
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Enregistrement et suivi des dépenses de l'établissement.
                </p>
            </div>

            {/* ── Success banner ── */}
            <AnimatePresence>
                {success && (
                    <motion.div
                        key="success"
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className="flex items-center gap-3 px-6 py-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                    >
                        <CheckCircle2 className="w-5 h-5" />
                        <span className="font-black uppercase tracking-widest text-sm">Dépense enregistrée avec succès</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Month selector + KPI ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Month picker */}
                <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/15 rounded-2xl p-5 flex items-center gap-4 shadow-xl">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/20 flex items-center justify-center shrink-0">
                        <CalendarDays className="w-5 h-5 text-amber-400" />
                    </div>
                    <div className="flex-1">
                        <p className="text-[9px] uppercase tracking-widest font-black text-slate-500 mb-1">Mois affiché</p>
                        <input
                            type="month"
                            value={selectedMonth}
                            onChange={(e) => setSelectedMonth(e.target.value)}
                            className="bg-transparent text-white font-black text-sm focus:outline-none w-full"
                        />
                    </div>
                </div>

                {/* Monthly total */}
                <div className="bg-[#112240]/70 backdrop-blur border border-red-500/20 rounded-2xl p-5 shadow-xl relative overflow-hidden">
                    <div className="absolute top-4 right-4 opacity-80">
                        <TrendingDown className="w-5 h-5 text-red-400" />
                    </div>
                    <p className="text-[9px] uppercase tracking-widest font-black text-slate-500 mt-1">
                        Total Dépenses du Mois
                    </p>
                    <p className="text-2xl font-black text-red-300 mt-1">
                        {monthlyTotal.toLocaleString("fr-FR")}$
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                        {filteredExpenses.length} opération{filteredExpenses.length !== 1 ? "s" : ""}
                    </p>
                </div>

                {/* Top category */}
                {byCategory.length > 0 && (
                    <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/15 rounded-2xl p-5 shadow-xl">
                        <p className="text-[9px] uppercase tracking-widest font-black text-slate-500 mb-2">
                            Répartition du mois
                        </p>
                        <div className="space-y-1.5">
                            {byCategory.slice(0, 3).map(([cat, total]) => {
                                const pct = monthlyTotal > 0 ? Math.round((total / monthlyTotal) * 100) : 0;
                                const meta = catMeta(cat);
                                return (
                                    <div key={cat} className="flex items-center gap-2 text-[10px]">
                                        <span className={`${meta.color} font-black truncate flex-1`}>{cat}</span>
                                        <span className="text-slate-400 font-bold shrink-0">{total}$</span>
                                        <span className="text-slate-600 shrink-0 w-8 text-right">{pct}%</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                {/* ── Left: Form ── */}
                <div className="lg:col-span-2 bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 shadow-xl h-fit">
                    <h2 className="text-sm font-black text-white uppercase tracking-widest mb-5 flex items-center gap-2">
                        <Plus className="w-4 h-4 text-amber-400" /> Nouvelle dépense
                    </h2>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {/* Category */}
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                <Tag className="w-3 h-3" /> Catégorie
                            </label>
                            <div className="relative">
                                <select
                                    value={category}
                                    onChange={(e) => {
                                        setCategory(e.target.value);
                                        const suggested = OHADA_BY_CATEGORY[e.target.value] ?? "658";
                                        setOhadaAccount(suggested);
                                    }}
                                    className="w-full appearance-none bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 pr-10 text-white focus:outline-none focus:border-amber-500/60 font-bold"
                                >
                                    {EXPENSE_CATEGORIES.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.label}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 pointer-events-none" />
                            </div>
                        </div>

                        {/* OHADA Account */}
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                <BookOpen className="w-3 h-3" /> Compte OHADA <span className="text-red-400 ml-0.5">*</span>
                            </label>
                            <div className="relative">
                                <select
                                    value={ohadaAccount}
                                    onChange={(e) => setOhadaAccount(e.target.value)}
                                    required
                                    className="w-full appearance-none bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 pr-10 text-white focus:outline-none focus:border-amber-500/60 font-bold text-sm"
                                >
                                    {OHADA_EXPENSE_ACCOUNTS.map((a) => (
                                        <option key={a.number} value={a.number}>
                                            {a.number} — {a.label}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 pointer-events-none" />
                            </div>
                            <p className="text-[9px] text-slate-600 mt-1 pl-1">
                                Écriture générée : Débit {ohadaAccount} / Crédit 571 (Caisse)
                            </p>
                        </div>

                        {/* Description */}
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                <FileText className="w-3 h-3" /> Description
                            </label>
                            <input
                                type="text"
                                maxLength={120}
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Ex: Achat craies blanches, Salaire mars…"
                                className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60 font-medium text-sm"
                            />
                        </div>

                        {/* Amount */}
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                <DollarSign className="w-3 h-3" /> Montant ($)
                            </label>
                            <input
                                type="number"
                                required
                                min="1"
                                step="0.01"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                placeholder="0"
                                className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/50 font-black text-xl placeholder-slate-500"
                            />
                        </div>

                        {/* Date */}
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                <CalendarDays className="w-3 h-3" /> Date de la dépense
                            </label>
                            <input
                                type="date"
                                required
                                value={dateStr}
                                onChange={(e) => setDateStr(e.target.value)}
                                className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/50 font-bold"
                            />
                        </div>

                        {formError && (
                            <div className="flex items-center gap-2 text-red-400 text-xs font-bold">
                                <AlertTriangle className="w-4 h-4 shrink-0" /> {formError}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={saving || !amount || Number(amount) <= 0}
                            className="w-full flex items-center justify-center gap-2 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg border border-amber-400/30"
                        >
                            {saving ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                                <CheckCircle2 className="w-5 h-5" />
                            )}
                            {saving ? "Enregistrement…" : "Enregistrer la dépense"}
                        </button>
                    </form>
                </div>

                {/* ── Right: List ── */}
                <div className="lg:col-span-3 bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl overflow-hidden shadow-xl">
                    <div className="px-6 py-4 border-b border-amber-500/10 flex items-center justify-between">
                        <h2 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                            <Banknote className="w-4 h-4 text-amber-400" />
                            Historique
                            <span className="text-slate-500 font-bold text-xs normal-case">({filteredExpenses.length})</span>
                        </h2>
                        <Link href="/dashboard/school/accounting/journal"
                            className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-amber-400 hover:text-amber-300 transition-colors">
                            <BookOpen className="w-3.5 h-3.5" /> Journal
                        </Link>
                    </div>

                    {loadingList ? (
                        <div className="flex items-center justify-center py-20">
                            <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
                        </div>
                    ) : filteredExpenses.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                            <TrendingDown className="w-12 h-12 mb-3 opacity-30" />
                            <p className="font-black uppercase tracking-widest text-sm">Aucune dépense ce mois</p>
                            <p className="text-xs mt-1">Enregistrez une dépense via le formulaire.</p>
                        </div>
                    ) : (
                        <div className="max-h-[560px] overflow-y-auto">
                            <AnimatePresence>
                                {filteredExpenses.map((exp) => {
                                    const meta = catMeta(exp.category);
                                    return (
                                        <motion.div
                                            key={exp.id}
                                            initial={{ opacity: 0, x: -8 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            exit={{ opacity: 0, x: 8 }}
                                            className="flex items-center gap-4 px-5 py-4 border-b border-slate-700/30 hover:bg-white/5 transition-colors group"
                                        >
                                            {/* Category badge */}
                                            <div className={`px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest shrink-0 ${meta.bg} ${meta.color}`}>
                                                {exp.category}
                                            </div>

                                            {/* Main info */}
                                            <div className="flex-1 min-w-0">
                                                <p className="font-black text-white text-sm truncate">
                                                    {exp.description || exp.category}
                                                </p>
                                                <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                                    <CalendarDays className="w-3 h-3" />
                                                    {formatDate(exp.date)}
                                                </p>
                                            </div>

                                            {/* Amount */}
                                            <span className="font-black text-red-300 text-base shrink-0">
                                                -{exp.amount.toLocaleString("fr-FR")}$
                                            </span>

                                            {/* Delete */}
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(exp.id)}
                                                disabled={deletingId === exp.id}
                                                className="p-2 rounded-xl hover:bg-red-500/20 text-slate-600 hover:text-red-400 transition-all opacity-0 group-hover:opacity-100 disabled:opacity-50 shrink-0"
                                                title="Supprimer cette dépense"
                                            >
                                                {deletingId === exp.id ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <Trash2 className="w-4 h-4" />
                                                )}
                                            </button>
                                        </motion.div>
                                    );
                                })}
                            </AnimatePresence>
                        </div>
                    )}

                    {/* Footer total */}
                    {filteredExpenses.length > 0 && (
                        <div className="px-6 py-4 border-t border-amber-500/10 flex items-center justify-between bg-[#0A192F]/40">
                            <span className="text-[10px] uppercase tracking-widest font-black text-slate-400">
                                Total du mois
                            </span>
                            <span className="font-black text-red-300 text-lg">
                                -{monthlyTotal.toLocaleString("fr-FR")}$
                            </span>
                        </div>
                    )}
                </div>
            </div>

            {/* Security notice */}
            <div className="flex items-center gap-2 text-[10px] text-slate-600 font-bold uppercase tracking-widest">
                <Lock className="w-3.5 h-3.5" />
                Page réservée au Comptable et à l'Administrateur. La secrétaire n'a pas accès.
            </div>
        </div>
    );
}
