"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    getDoc,
    getDocs,
    query,
    where,
    addDoc,
    doc,
    updateDoc,
    serverTimestamp,
    onSnapshot,
    Timestamp,
} from "firebase/firestore";
import { writePaymentEntry } from "@/lib/writeAccountingEntry";
import { getSchoolPaymentRecordedByLabel } from "@/lib/school-logic";
import { syncParentPortalMirror } from "@/lib/syncParentPortalMirror";
import { useAuth } from "@/lib/auth-context";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    Receipt,
    Loader2,
    Search,
    ArrowLeft,
    CheckCircle2,
    ScanLine,
    User,
    Tag,
    Settings,
    AlertTriangle,
    ChevronDown,
} from "lucide-react";
import type { FeeType } from "../fee-types/page";
import LocalCurrencyAmountInputs from "@/components/dashboard/LocalCurrencyAmountInputs";
import { useExchangeRate } from "@/lib/exchange-rate-context";

type Student = {
    id: string;
    name: string;
    className?: string;
    totalFees?: number;
    amountPaid?: number;
    amountRemaining?: number;
    exemptedFees?: Record<string, { reason: string; exemptedBy: string }>;
};

// Per-motif payment summary for selected student
type MotifSummary = {
    motif_id: string;
    motif_name: string;
    montant_attendu: number;
    montant_paye: number;
    reste: number;
};

function EncaisserFraisPageContent() {
    const { profile: user } = useAuth();
    const { localCurrencyCode, usdToLocal } = useExchangeRate();
    const router = useRouter();
    const searchParams = useSearchParams();
    const scanInputRef = useRef<HTMLInputElement>(null);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canEdit = roleLC === "comptable" || roleLC === "admin_ecole" || roleLC === "merchant";
    const canAccess = canEdit || roleLC === "secrétaire";

    // --- Students ---
    const [students, setStudents] = useState<Student[]>([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
    const [loadingStudents, setLoadingStudents] = useState(true);
    const studentIdFromUrl = searchParams.get("studentId") || "";

    // --- Fee Types (from Firestore) ---
    const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
    const [loadingFeeTypes, setLoadingFeeTypes] = useState(true);
    const [selectedFeeType, setSelectedFeeType] = useState<FeeType | null>(null);

    // --- Payment form ---
    const [amount, setAmount] = useState("");
    const [saving, setSaving] = useState(false);
    const [success, setSuccess] = useState(false);

    // --- Real-time totals from `payments` (global + per-motif) ---
    const [paidTotal, setPaidTotal] = useState(0);
    const [motifSummaries, setMotifSummaries] = useState<MotifSummary[]>([]);

    // ── Load students ──────────────────────────────────────────────────────────
    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;
        getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId)))
            .then((snap) => {
                setStudents(
                    snap.docs.map((d) => ({
                        id: d.id,
                        name: (d.data() as any).name ?? "",
                        className: (d.data() as any).className,
                        totalFees: Number((d.data() as any).totalFees) || 0,
                        amountPaid: Number((d.data() as any).amountPaid) || 0,
                        amountRemaining:
                            Number((d.data() as any).amountRemaining) ||
                            Number((d.data() as any).detteRestante) ||
                            0,
                        exemptedFees: ((d.data() as any).exemptedFees ?? {}) as Record<string, { reason: string; exemptedBy: string }>,
                    }))
                );
            })
            .catch(console.error)
            .finally(() => setLoadingStudents(false));
    }, [user, canAccess, schoolId]);

    // Pre-select student from URL param
    useEffect(() => {
        if (!studentIdFromUrl || !students.length) return;
        const found = students.find((s) => s.id === studentIdFromUrl);
        if (found) setSelectedStudent(found);
    }, [studentIdFromUrl, students]);

    // When student changes, if current fee type is exempted → switch to first applicable one
    useEffect(() => {
        if (!selectedStudent || feeTypes.length === 0) return;
        const applicable = feeTypes.filter((ft) => !selectedStudent.exemptedFees?.[ft.id]);
        if (applicable.length === 0) {
            setSelectedFeeType(null);
            setAmount("");
            return;
        }
        // If current selection is exempted, pick the first applicable one
        if (selectedFeeType && selectedStudent.exemptedFees?.[selectedFeeType.id]) {
            setSelectedFeeType(applicable[0]);
            setAmount(String(applicable[0].amount));
        }
    }, [selectedStudent?.id, feeTypes]);

    // ── Load fee_types from Firestore ─────────────────────────────────────────
    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;
        const q = query(collection(db, "fee_types"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const list = snap.docs.map((d) => ({
                    id: d.id,
                    ...(d.data() as Omit<FeeType, "id">),
                }));
                setFeeTypes(list);
                // Auto-select first fee type if none selected yet
                if (list.length > 0 && !selectedFeeType) {
                    setSelectedFeeType(list[0]);
                    setAmount(String(list[0].amount));
                }
                setLoadingFeeTypes(false);
            },
            (err) => {
                console.error(err);
                setLoadingFeeTypes(false);
            }
        );
        return () => unsub();
    }, [user, canAccess, schoolId]);

    // When fee type changes → pre-fill amount (but user can override)
    const handleFeeTypeChange = (ftId: string) => {
        const ft = feeTypes.find((f) => f.id === ftId) ?? null;
        setSelectedFeeType(ft);
        if (ft) setAmount(String(ft.amount));
    };

    // ── Real-time payments for selected student ────────────────────────────────
    useEffect(() => {
        if (!selectedStudent || !schoolId) {
            setPaidTotal(0);
            setMotifSummaries([]);
            return;
        }

        const q = query(
            collection(db, "payments"),
            where("schoolId", "==", schoolId),
            where("studentId", "==", selectedStudent.id)
        );

        const unsub = onSnapshot(
            q,
            (snap) => {
                let total = 0;
                const byMotif: Record<string, { name: string; attendu: number; paye: number }> = {};

                snap.docs.forEach((d) => {
                    const data = d.data() as any;
                    const amt = Number(data.amount) || 0;
                    total += amt;

                    // Build per-motif summary
                    const mid = data.motif_id as string | undefined;
                    const mname = (data.motif_name as string | undefined) || (data.category as string) || "—";
                    const mattend = Number(data.montant_attendu) || 0;

                    if (mid) {
                        if (!byMotif[mid]) {
                            byMotif[mid] = { name: mname, attendu: mattend, paye: 0 };
                        }
                        byMotif[mid].paye += amt;
                        // Keep the highest montant_attendu across partial payments
                        if (mattend > byMotif[mid].attendu) byMotif[mid].attendu = mattend;
                    }
                });

                setPaidTotal(total);
                setMotifSummaries(
                    Object.entries(byMotif).map(([mid, v]) => ({
                        motif_id: mid,
                        motif_name: v.name,
                        montant_attendu: v.attendu,
                        montant_paye: v.paye,
                        reste: Math.max(0, v.attendu - v.paye),
                    }))
                );
            },
            (err) => {
                console.error("payments onSnapshot failed:", err);
                // Fallback to student document data
                const fallback = Number(selectedStudent.amountPaid) || 0;
                setPaidTotal(fallback);
                setMotifSummaries([]);
            }
        );

        return () => unsub();
    }, [selectedStudent?.id, schoolId]);

    // ── Filter fee types: exclude exempted ones for the selected student ─────
    const applicableFeeTypes = selectedStudent
        ? feeTypes.filter((ft) => !selectedStudent.exemptedFees?.[ft.id])
        : feeTypes;

    const exemptedFeeTypes = selectedStudent
        ? feeTypes.filter((ft) => Boolean(selectedStudent.exemptedFees?.[ft.id]))
        : [];

    // ── Derived values ────────────────────────────────────────────────────────
    const parsedAmount = Number(amount) || 0;
    const classFee = Number(selectedStudent?.totalFees) || 0;
    const globalRemaining = Math.max(0, classFee - paidTotal);
    const remainingAfterThis = Math.max(0, globalRemaining - parsedAmount);

    // Remaining for the selected motif specifically
    const motifRemaining = (() => {
        if (!selectedFeeType) return null;
        const existing = motifSummaries.find((m) => m.motif_id === selectedFeeType.id);
        const alreadyPaid = existing?.montant_paye ?? 0;
        return Math.max(0, selectedFeeType.amount - alreadyPaid - parsedAmount);
    })();

    // ── Filtered students list ─────────────────────────────────────────────────
    const filteredStudents = searchTerm.trim()
        ? students.filter(
              (s) =>
                  s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                  s.id.toLowerCase().includes(searchTerm.toLowerCase())
          )
        : students.slice(0, 20);

    const handlePasteId = useCallback(() => {
        scanInputRef.current?.focus();
        scanInputRef.current?.select();
    }, []);

    // ── Record payment ────────────────────────────────────────────────────────
    const handleRecordPayment = async () => {
        if (!canEdit || !selectedStudent || !amount || !schoolId || !selectedFeeType) return;
        const amt = Number(amount);
        if (amt <= 0 || isNaN(amt)) return;

        setSaving(true);
        setSuccess(false);
        try {
            const studentRef = doc(db, "students", selectedStudent.id);
            const studentSnap = await getDoc(studentRef);
            const current = studentSnap.data() as any;
            const prevPaid = Number(current?.amountPaid) || 0;
            const totalFees = Number(current?.totalFees) || 0;
            const newPaid = prevPaid + amt;
            const newRemaining = Math.max(0, totalFees - newPaid);

            const recordedBy = getSchoolPaymentRecordedByLabel(user) || "Comptable";

            // Compute expected and remaining for this motif
            const montant_attendu = selectedFeeType.amount;
            const existingMotifSummary = motifSummaries.find(
                (m) => m.motif_id === selectedFeeType.id
            );
            const alreadyPaidForMotif = existingMotifSummary?.montant_paye ?? 0;
            const reste_a_payer = Math.max(0, montant_attendu - alreadyPaidForMotif - amt);

            // Write to `payments` with full motif metadata
            const paymentDate = Timestamp.now();
            const paymentRef = await addDoc(collection(db, "payments"), {
                studentId: selectedStudent.id,
                studentName: selectedStudent.name,
                className: selectedStudent.className ?? "",
                schoolId,
                amount: amt,
                // Motif fields
                motif_id: selectedFeeType.id,
                motif_name: selectedFeeType.name,
                category: selectedFeeType.name,
                montant_attendu,
                reste_a_payer,
                // Audit
                date: paymentDate,
                recordedBy,
            });

            // Automatic double-entry: Débit 571 (Caisse) / Crédit 706 (Services scolaires)
            await writePaymentEntry({
                schoolId,
                date: paymentDate,
                amount: amt,
                studentName: selectedStudent.name,
                motifName: selectedFeeType.name,
                transaction_id: paymentRef.id,
                createdBy: recordedBy,
            });

            // Keep legacy school_transactions for existing reports
            await addDoc(collection(db, "school_transactions"), {
                type: "income",
                category: selectedFeeType.name,
                amount: amt,
                studentId: selectedStudent.id,
                schoolId,
                date: paymentDate,
                studentName: selectedStudent.name,
                className: selectedStudent.className ?? "",
            });

            // Update student document totals
            await updateDoc(studentRef, {
                amountPaid: newPaid,
                amountRemaining: newRemaining,
                detteRestante: newRemaining,
                updatedAt: serverTimestamp(),
            });

            try {
                await syncParentPortalMirror(selectedStudent.id);
            } catch (syncErr) {
                console.error("syncParentPortalMirror:", syncErr);
            }

            setSuccess(true);
            setAmount(selectedFeeType ? String(selectedFeeType.amount) : "");
            setSelectedStudent(null);
            setTimeout(() => setSuccess(false), 3000);
        } catch (e) {
            console.error(e);
        } finally {
            setSaving(false);
        }
    };

    if (!user) return null;
    if (!canAccess) {
        router.replace("/dashboard/school");
        return null;
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Header */}
            <div className="flex flex-col gap-1">
                <Link
                    href="/dashboard/school/accounting"
                    className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400"
                >
                    <ArrowLeft className="w-4 h-4" /> Gestion Financière
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Receipt className="text-amber-500" />
                    Encaisser Frais
                </h1>
                <div className="flex items-center justify-between">
                    <p className="text-slate-400 text-sm mt-1">
                        Sélectionner un élève, choisir le motif et enregistrer le paiement.
                    </p>
                    {canEdit && (
                        <Link
                            href="/dashboard/school/accounting/fee-types"
                            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800/80 border border-slate-700/60 text-slate-300 hover:text-amber-300 hover:border-amber-500/40 font-black text-[10px] uppercase tracking-widest transition-all"
                        >
                            <Settings className="w-4 h-4" />
                            Configurer les motifs
                        </Link>
                    )}
                </div>
            </div>

            {/* No fee types warning */}
            {!loadingFeeTypes && feeTypes.length === 0 && canEdit && (
                <div className="flex items-center gap-4 px-6 py-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <div className="flex-1">
                        <p className="font-black text-sm uppercase tracking-widest">Aucun motif configuré</p>
                        <p className="text-xs mt-0.5 opacity-80">
                            Créez d'abord vos motifs de frais avant d'encaisser.
                        </p>
                    </div>
                    <Link
                        href="/dashboard/school/accounting/fee-types"
                        className="px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 font-black text-xs uppercase tracking-widest hover:bg-amber-500/30 transition-all whitespace-nowrap"
                    >
                        Configurer →
                    </Link>
                </div>
            )}

            {/* Success */}
            <AnimatePresence>
                {success && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex items-center gap-3 px-6 py-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                    >
                        <CheckCircle2 className="w-6 h-6" />
                        <span className="font-black uppercase tracking-widest text-sm">Paiement enregistré avec succès</span>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* ── Left: Student search ── */}
                <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 shadow-xl">
                    <h2 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Search className="w-5 h-5 text-amber-400" /> Rechercher un élève
                    </h2>
                    <div className="flex gap-2 mb-4">
                        <input
                            ref={scanInputRef}
                            type="text"
                            placeholder="Nom de l'élève ou ID / QR"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="flex-1 bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50 font-medium"
                        />
                        <button
                            type="button"
                            onClick={handlePasteId}
                            className="px-4 py-3 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 transition-all font-black text-xs uppercase tracking-widest flex items-center gap-2"
                        >
                            <ScanLine className="w-5 h-5" /> QR
                        </button>
                    </div>
                    {loadingStudents ? (
                        <div className="flex items-center justify-center py-12">
                            <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
                        </div>
                    ) : (
                        <ul className="max-h-[320px] overflow-y-auto space-y-1 pr-1">
                            {filteredStudents.map((s) => (
                                <li key={s.id}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedStudent(s);
                                            setSearchTerm("");
                                        }}
                                        className={`w-full text-left px-4 py-3 rounded-xl border transition-all flex items-center gap-3 ${
                                            selectedStudent?.id === s.id
                                                ? "bg-amber-500/20 border-amber-500/50 text-white"
                                                : "bg-[#0A192F]/60 border-blue-900/20 text-slate-300 hover:border-amber-500/30"
                                        }`}
                                    >
                                        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                                            <User className="w-5 h-5 text-amber-400" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="font-black text-white truncate">{s.name}</p>
                                            <p className="text-[10px] text-slate-500 uppercase tracking-widest">
                                                {s.className ?? "—"}
                                            </p>
                                        </div>
                                    </button>
                                </li>
                            ))}
                            {filteredStudents.length === 0 && (
                                <li className="text-center py-8 text-slate-500 text-sm font-bold">
                                    Aucun élève trouvé
                                </li>
                            )}
                        </ul>
                    )}
                </div>

                {/* ── Right: Payment form ── */}
                <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 shadow-xl">
                    <h2 className="text-sm font-black text-white uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Receipt className="w-5 h-5 text-amber-400" /> Encaissement
                    </h2>

                    {selectedStudent ? (
                        <div className="space-y-4">
                            {/* Student info */}
                            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                                <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                                    <User className="w-5 h-5 text-amber-400" />
                                </div>
                                <div>
                                    <p className="font-black text-white text-sm">{selectedStudent.name}</p>
                                    {selectedStudent.className && (
                                        <p className="text-[10px] text-amber-400/80 uppercase tracking-widest">
                                            {selectedStudent.className}
                                        </p>
                                    )}
                                </div>
                            </div>

                            {/* Fee type dropdown */}
                            <div>
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                    <Tag className="w-3 h-3" /> Motif de paiement
                                </label>
                                {loadingFeeTypes ? (
                                    <div className="flex items-center gap-2 py-3 text-slate-500">
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span className="text-sm">Chargement des motifs…</span>
                                    </div>
                                ) : feeTypes.length === 0 ? (
                                    <div className="flex items-center gap-2 py-3 text-amber-400 text-sm">
                                        <AlertTriangle className="w-4 h-4" />
                                        <span className="font-bold">Aucun motif — </span>
                                        <Link href="/dashboard/school/accounting/fee-types" className="underline">
                                            Configurer
                                        </Link>
                                    </div>
                                ) : applicableFeeTypes.length === 0 ? (
                                    <div className="flex items-center gap-2 py-3 text-emerald-400 text-sm">
                                        <AlertTriangle className="w-4 h-4" />
                                        <span className="font-bold">Tous les frais sont exemptés pour cet élève.</span>
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        <div className="relative">
                                            <select
                                                value={selectedFeeType?.id ?? ""}
                                                onChange={(e) => handleFeeTypeChange(e.target.value)}
                                                className="w-full appearance-none bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 pr-10 text-white focus:outline-none focus:border-amber-500/60 font-bold"
                                            >
                                                {applicableFeeTypes.map((ft) => (
                                                    <option key={ft.id} value={ft.id}>
                                                        {ft.name} — {ft.amount.toLocaleString("fr-FR")}$
                                                    </option>
                                                ))}
                                            </select>
                                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400 pointer-events-none" />
                                        </div>
                                        {exemptedFeeTypes.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5 pt-1">
                                                {exemptedFeeTypes.map((ft) => {
                                                    const reason = selectedStudent?.exemptedFees?.[ft.id]?.reason;
                                                    return (
                                                        <span
                                                            key={ft.id}
                                                            title={reason && reason !== "—" ? `Motif: ${reason}` : "Exempté"}
                                                            className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 font-bold line-through"
                                                        >
                                                            {ft.name} ({ft.amount}$ ~{" "}
                                                            {Math.round(usdToLocal(ft.amount)).toLocaleString("fr-FR")}{" "}
                                                            {localCurrencyCode})
                                                        </span>
                                                    );
                                                })}
                                                <span className="text-[9px] text-slate-500 font-bold self-center">exempté{exemptedFeeTypes.length > 1 ? "s" : ""}</span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Montant : saisie devise locale → USD enregistré */}
                            <LocalCurrencyAmountInputs
                                usdString={amount}
                                onUsdStringChange={setAmount}
                                disabled={!canEdit}
                                usdHint={
                                    selectedFeeType ? (
                                        <span>
                                            Référence motif : {selectedFeeType.amount}$ (~
                                            {Math.round(usdToLocal(selectedFeeType.amount)).toLocaleString("fr-FR")}{" "}
                                            {localCurrencyCode})
                                        </span>
                                    ) : null
                                }
                            />
                            {selectedFeeType && parsedAmount > 0 && parsedAmount !== selectedFeeType.amount && (
                                <p className="text-[10px] text-amber-400 font-bold">
                                    ⚡ Montant modifié par rapport au référentiel ({selectedFeeType.amount}$)
                                </p>
                            )}

                            {/* Real-time balance summary */}
                            <div className="bg-[#0A192F]/50 border border-amber-500/15 rounded-xl p-4 space-y-2">
                                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400 font-black mb-3">
                                    Solde en temps réel
                                </p>

                                {/* Global totals */}
                                <div className="flex justify-between items-center">
                                    <span className="text-slate-400 text-xs">Total attendu (classe)</span>
                                    <span className="font-black text-slate-300 text-sm">{classFee}$</span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-slate-400 text-xs">Total encaissé</span>
                                    <span className="font-black text-emerald-400 text-sm">{paidTotal}$</span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-slate-400 text-xs">Solde global restant</span>
                                    <span className="font-black text-amber-300 text-sm">{globalRemaining}$</span>
                                </div>
                                {parsedAmount > 0 && (
                                    <div className="flex justify-between items-center pt-1 border-t border-amber-500/10">
                                        <span className="text-slate-400 text-xs">Après cet encaissement</span>
                                        <span className="font-black text-emerald-300 text-sm">{remainingAfterThis}$</span>
                                    </div>
                                )}

                                {/* Per-motif breakdown */}
                                {selectedFeeType && (
                                    <div className="pt-2 border-t border-slate-700/50 mt-1">
                                        <p className="text-[9px] text-amber-400 font-black uppercase tracking-widest mb-2">
                                            Motif sélectionné : {selectedFeeType.name}
                                        </p>
                                        {(() => {
                                            const existing = motifSummaries.find(
                                                (m) => m.motif_id === selectedFeeType.id
                                            );
                                            const paidForMotif = existing?.montant_paye ?? 0;
                                            const ref = selectedFeeType.amount;
                                            const leftForMotif = Math.max(0, ref - paidForMotif);
                                            return (
                                                <div className="space-y-1">
                                                    <div className="flex justify-between text-xs">
                                                        <span className="text-slate-400">Payé pour ce motif</span>
                                                        <span className="font-black text-emerald-400">{paidForMotif}$</span>
                                                    </div>
                                                    <div className="flex justify-between text-xs">
                                                        <span className="text-slate-400">Reste sur ce motif</span>
                                                        <span className={`font-black ${leftForMotif > 0 ? "text-red-400" : "text-emerald-400"}`}>
                                                            {leftForMotif}$
                                                        </span>
                                                    </div>
                                                    {parsedAmount > 0 && motifRemaining !== null && (
                                                        <div className="flex justify-between text-xs pt-1 border-t border-slate-700/40">
                                                            <span className="text-slate-400">Après encaissement</span>
                                                            <span className="font-black text-blue-300">{motifRemaining}$</span>
                                                        </div>
                                                    )}
                                                    {/* Progress bar */}
                                                    <div className="mt-2 h-2 rounded-full bg-slate-700/50 overflow-hidden">
                                                        <div
                                                            className="h-full rounded-full bg-amber-500 transition-all duration-500"
                                                            style={{
                                                                width: ref > 0 ? `${Math.min(100, (paidForMotif / ref) * 100)}%` : "0%",
                                                            }}
                                                        />
                                                    </div>
                                                    <p className="text-[9px] text-slate-500 text-right">
                                                        {ref > 0
                                                            ? `${Math.min(100, Math.round((paidForMotif / ref) * 100))}% payé`
                                                            : "—"}
                                                    </p>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}
                            </div>

                            {/* Per-motif history summary */}
                            {motifSummaries.length > 0 && (
                                <div className="bg-[#0A192F]/30 border border-slate-700/40 rounded-xl p-4">
                                    <p className="text-[9px] uppercase tracking-widest font-black text-slate-400 mb-3">
                                        Historique par motif
                                    </p>
                                    <div className="space-y-2">
                                        {motifSummaries.map((m) => (
                                            <div key={m.motif_id} className="flex items-center justify-between text-xs">
                                                <span className="text-slate-300 font-bold truncate max-w-[40%]">{m.motif_name}</span>
                                                <div className="flex items-center gap-2">
                                                    <span className="text-emerald-400 font-black">{m.montant_paye}$</span>
                                                    <span className="text-slate-600">/</span>
                                                    <span className="text-slate-400">{m.montant_attendu}$</span>
                                                    {m.reste > 0 ? (
                                                        <span className="text-red-400 font-bold">(Reste {m.reste}$)</span>
                                                    ) : (
                                                        <span className="text-emerald-500 font-bold">✓</span>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Record button */}
                            <button
                                type="button"
                                onClick={handleRecordPayment}
                                disabled={
                                    !canEdit ||
                                    saving ||
                                    !amount ||
                                    Number(amount) <= 0 ||
                                    !selectedFeeType
                                }
                                className="w-full flex items-center justify-center gap-2 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg border border-amber-400/30"
                            >
                                {saving ? (
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                ) : (
                                    <CheckCircle2 className="w-5 h-5" />
                                )}
                                {saving ? "Enregistrement…" : "Enregistrer le paiement"}
                            </button>

                            {!canEdit && (
                                <p className="text-center text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                                    Lecture seule — seul le Comptable peut enregistrer un paiement
                                </p>
                            )}
                        </div>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                            <User className="w-14 h-14 mb-3 opacity-50" />
                            <p className="font-black uppercase tracking-widest text-sm">Sélectionnez un élève</p>
                            <p className="text-xs mt-1 text-center px-6">
                                Recherchez par nom ou collez l&apos;ID du QR code
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function EncaisserFraisPage() {
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center min-h-[50vh]">
                    <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
                </div>
            }
        >
            <EncaisserFraisPageContent />
        </Suspense>
    );
}
