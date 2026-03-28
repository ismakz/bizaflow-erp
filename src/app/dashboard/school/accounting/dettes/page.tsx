"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where, onSnapshot, doc, getDoc } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    AlertCircle,
    Loader2,
    ArrowLeft,
    Send,
    User,
    Receipt,
    Phone,
    ChevronDown,
    ChevronUp,
    Tag,
} from "lucide-react";

type StudentDebt = {
    id: string;
    name: string;
    className?: string;
    contact?: string;
    amountRemaining: number;
    totalFees: number;
    effectiveTotalFees: number; // after exemptions
    amountPaid: number;
    exemptedFees?: Record<string, { reason: string; exemptedBy: string }>;
    exemptedAmount: number;
};

type MotifSummary = {
    motif_id: string;
    motif_name: string;
    montant_attendu: number;
    montant_paye: number;
    reste: number;
};

function calculateRemainingDebt(totalFees: number, totalPaid: number) {
    return Math.max(0, totalFees - totalPaid);
}

export default function GestionDettesPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [debtors, setDebtors] = useState<StudentDebt[]>([]);
    const [studentsAll, setStudentsAll] = useState<StudentDebt[]>([]);
    const [loading, setLoading] = useState(true);
    const [paymentsLoaded, setPaymentsLoaded] = useState(false);
    const [paymentsTotalsByStudent, setPaymentsTotalsByStudent] = useState<Record<string, number>>({});
    const [remindingId, setRemindingId] = useState<string | null>(null);
    const [toast, setToast] = useState<{ show: boolean; message: string }>({ show: false, message: "" });
    const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
    // Per-motif breakdown from payments: studentId → motif summaries
    const [motifsByStudent, setMotifsByStudent] = useState<Record<string, MotifSummary[]>>({});
    // Fee types for the school (to compute exemptions)
    const [feeTypes, setFeeTypes] = useState<Record<string, number>>({}); // id → amount
    const [feeTypesLoaded, setFeeTypesLoaded] = useState(false);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccess = roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "secrétaire";

    // Load fee_types once (for exemption amount computation)
    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;
        const q = query(collection(db, "fee_types"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(q, (snap) => {
            const map: Record<string, number> = {};
            snap.docs.forEach((d) => { map[d.id] = Number((d.data() as any).amount) || 0; });
            setFeeTypes(map);
            setFeeTypesLoaded(true);
        }, (err) => { console.error(err); setFeeTypesLoaded(true); });
        return () => unsub();
    }, [user, canAccess, schoolId]);

    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;
        const load = async () => {
            setLoading(true);
            try {
                const snap = await getDocs(
                    query(collection(db, "students"), where("schoolId", "==", schoolId))
                );
                const list: StudentDebt[] = [];
                snap.docs.forEach((d) => {
                    const data = d.data() as any;
                    const totalFees = Number(data.totalFees) || 0;
                    const amountPaid = Number(data.amountPaid) || 0;
                    const exemptedFees = (data.exemptedFees ?? {}) as Record<string, { reason: string; exemptedBy: string }>;
                    const amountRemaining = Number(data.amountRemaining ?? data.detteRestante) ?? Math.max(0, totalFees - amountPaid);
                    list.push({
                        id: d.id,
                        name: data.name ?? "—",
                        className: data.className,
                        contact: data.contact,
                        amountRemaining,
                        totalFees,
                        effectiveTotalFees: totalFees, // will be recomputed once feeTypes loads
                        amountPaid,
                        exemptedFees,
                        exemptedAmount: 0,
                    });
                });
                setStudentsAll(list);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };
        load();
    }, [user, canAccess, schoolId]);

    // Real-time totals from `payments`.
    useEffect(() => {
        if (!user || !canAccess || !schoolId) return;

        setPaymentsLoaded(false);
        const q = query(collection(db, "payments"), where("schoolId", "==", schoolId));

        const unsub = onSnapshot(
            q,
            (snap) => {
                const totals: Record<string, number> = {};
                const motifsMap: Record<string, Record<string, { name: string; attendu: number; paye: number }>> = {};

                snap.docs.forEach((d) => {
                    const data = d.data() as any;
                    const studentId = data.studentId as string | undefined;
                    if (!studentId) return;

                    const amt = Number(data.amount) || 0;
                    totals[studentId] = (totals[studentId] ?? 0) + amt;

                    // Build per-motif breakdown
                    const mid = data.motif_id as string | undefined;
                    if (mid) {
                        if (!motifsMap[studentId]) motifsMap[studentId] = {};
                        if (!motifsMap[studentId][mid]) {
                            motifsMap[studentId][mid] = {
                                name: (data.motif_name as string) || (data.category as string) || mid,
                                attendu: Number(data.montant_attendu) || 0,
                                paye: 0,
                            };
                        }
                        motifsMap[studentId][mid].paye += amt;
                        const mattend = Number(data.montant_attendu) || 0;
                        if (mattend > motifsMap[studentId][mid].attendu) {
                            motifsMap[studentId][mid].attendu = mattend;
                        }
                    }
                });

                // Convert to MotifSummary[]
                const summaries: Record<string, MotifSummary[]> = {};
                for (const [sid, motifs] of Object.entries(motifsMap)) {
                    summaries[sid] = Object.entries(motifs).map(([mid, v]) => ({
                        motif_id: mid,
                        motif_name: v.name,
                        montant_attendu: v.attendu,
                        montant_paye: v.paye,
                        reste: Math.max(0, v.attendu - v.paye),
                    }));
                }

                setPaymentsTotalsByStudent(totals);
                setMotifsByStudent(summaries);
                setPaymentsLoaded(true);
            },
            (err) => {
                console.error("payments onSnapshot failed:", err);
                setPaymentsTotalsByStudent({});
                setMotifsByStudent({});
                setPaymentsLoaded(true);
            }
        );

        return () => unsub();
    }, [user, canAccess, schoolId]);

    // Build the debtor list from effective fee total (after exemptions) minus total paid.
    useEffect(() => {
        if (!studentsAll.length) {
            setDebtors([]);
            return;
        }

        const hasFeeTypes = feeTypesLoaded && Object.keys(feeTypes).length > 0;

        const list = studentsAll
            .map((s) => {
                const totalPaid = paymentsLoaded ? (paymentsTotalsByStudent[s.id] ?? 0) : s.amountPaid;

                // If fee_types are configured, compute effective total using per-type amounts minus exemptions
                let effectiveTotalFees = s.totalFees;
                let exemptedAmount = 0;
                if (hasFeeTypes) {
                    const totalAllFeeTypes = Object.values(feeTypes).reduce((a, b) => a + b, 0);
                    exemptedAmount = Object.keys(s.exemptedFees ?? {}).reduce((sum, ftId) => {
                        return sum + (feeTypes[ftId] ?? 0);
                    }, 0);
                    effectiveTotalFees = Math.max(0, totalAllFeeTypes - exemptedAmount);
                }

                const remaining = calculateRemainingDebt(effectiveTotalFees, totalPaid);
                return { ...s, amountPaid: totalPaid, amountRemaining: remaining, effectiveTotalFees, exemptedAmount };
            })
            .filter((s) => s.amountRemaining > 0)
            .sort((a, b) => b.amountRemaining - a.amountRemaining);

        setDebtors(list);
    }, [studentsAll, paymentsTotalsByStudent, paymentsLoaded, feeTypes, feeTypesLoaded]);

    const sendReminder = (s: StudentDebt) => {
        setRemindingId(s.id);
        const phone = (s.contact || "").replace(/\s/g, "").replace(/^0/, "243");
        if (phone) {
            const msg = encodeURIComponent(
                `Bonjour, rappel: solde restant dû pour ${s.name} (${s.className ?? ""}) : ${s.amountRemaining}$. Merci de régulariser.`
            );
            window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
            setToast({ show: true, message: "Ouverture WhatsApp pour envoi du rappel." });
        } else {
            setToast({ show: true, message: "Aucun numéro de contact enregistré pour cet élève." });
        }
        setTimeout(() => {
            setRemindingId(null);
            setToast((p) => ({ ...p, show: false }));
        }, 2500);
    };

    if (!user) return null;
    if (!canAccess) {
        router.replace("/dashboard/school");
        return null;
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col gap-1">
                <Link
                    href="/dashboard/school/accounting"
                    className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2 hover:text-amber-400"
                >
                    <ArrowLeft className="w-4 h-4" /> Gestion Financière
                </Link>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <AlertCircle className="text-amber-500" />
                    Gestion des Dettes
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Élèves avec solde &gt; 0 — Envoyer un rappel par WhatsApp
                </p>
            </div>

            {toast.show && (
                <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="px-6 py-3 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm font-bold"
                >
                    {toast.message}
                </motion.div>
            )}

            <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl overflow-hidden shadow-xl">
                    {loading || !paymentsLoaded || !feeTypesLoaded ? (
                    <div className="flex items-center justify-center py-20">
                        <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
                    </div>
                ) : debtors.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-20 text-slate-500">
                        <Receipt className="w-14 h-14 mb-3 opacity-50" />
                        <p className="font-black uppercase tracking-widest text-sm">Aucune dette</p>
                        <p className="text-xs mt-1">Tous les élèves sont à jour.</p>
                        <Link
                            href="/dashboard/school/accounting/encaisser"
                            className="mt-4 px-5 py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-xs uppercase tracking-widest hover:bg-amber-500/30 transition-all"
                        >
                            Encaisser Frais
                        </Link>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="text-[10px] uppercase text-slate-500 tracking-widest border-b border-amber-500/20">
                                    <th className="pb-3 pr-4 pl-6 font-black">Élève</th>
                                    <th className="pb-3 pr-4 font-black">Classe</th>
                                    <th className="pb-3 pr-4 font-black">Attendu</th>
                                    <th className="pb-3 pr-4 font-black">Encaissé</th>
                                    <th className="pb-3 pr-4 font-black">Solde dû</th>
                                    <th className="pb-3 font-black text-right pr-6">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {debtors.map((s) => {
                                    const isExpanded = expandedStudentId === s.id;
                                    const motifs = motifsByStudent[s.id] ?? [];
                                    return (
                                        <>
                                            <motion.tr
                                                key={s.id}
                                                initial={{ opacity: 0 }}
                                                animate={{ opacity: 1 }}
                                                className="border-b border-slate-700/50 hover:bg-white/5 transition-colors"
                                            >
                                                <td className="py-4 pl-6">
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-10 h-10 rounded-xl bg-red-500/20 border border-red-500/30 flex items-center justify-center shrink-0">
                                                            <User className="w-5 h-5 text-red-400" />
                                                        </div>
                                                        <div>
                                                            <p className="font-black text-white">{s.name}</p>
                                                            {s.contact && (
                                                                <p className="text-[10px] text-slate-500 flex items-center gap-1">
                                                                    <Phone className="w-3 h-3" /> {s.contact}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="py-4 pr-4">
                                                    <span className="text-slate-300 font-bold">{s.className ?? "—"}</span>
                                                </td>
                                                <td className="py-4 pr-4">
                                            <span className="font-black text-slate-300">{s.effectiveTotalFees}$</span>
                                            {s.exemptedAmount > 0 && (
                                                <span className="ml-1.5 text-[9px] text-emerald-500 font-bold">
                                                    (-{s.exemptedAmount}$ exempté)
                                                </span>
                                            )}
                                        </td>
                                                <td className="py-4 pr-4 font-black text-emerald-400">{s.amountPaid}$</td>
                                                <td className="py-4 pr-4 font-black text-red-400">{s.amountRemaining}$</td>
                                                <td className="py-4 pr-6 text-right">
                                                    <div className="flex items-center justify-end gap-2 flex-wrap">
                                                        {motifs.length > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setExpandedStudentId(isExpanded ? null : s.id)}
                                                                className="px-3 py-2 rounded-xl bg-slate-700/60 border border-slate-600/40 text-slate-300 font-black text-[10px] uppercase tracking-widest hover:bg-slate-700 transition-all flex items-center gap-1.5"
                                                            >
                                                                <Tag className="w-3.5 h-3.5" />
                                                                Détail
                                                                {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                                            </button>
                                                        )}
                                                        <Link
                                                            href={`/dashboard/school/accounting/encaisser?studentId=${s.id}`}
                                                            className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-[10px] uppercase tracking-widest hover:bg-amber-500/30 transition-all"
                                                        >
                                                            Encaisser
                                                        </Link>
                                                        <button
                                                            type="button"
                                                            onClick={() => sendReminder(s)}
                                                            disabled={!!remindingId}
                                                            className="px-3 py-2 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-300 font-black text-[10px] uppercase tracking-widest hover:bg-blue-500/30 transition-all disabled:opacity-50 flex items-center gap-1.5"
                                                        >
                                                            {remindingId === s.id ? (
                                                                <Loader2 className="w-4 h-4 animate-spin" />
                                                            ) : (
                                                                <Send className="w-4 h-4" />
                                                            )}
                                                            Rappel
                                                        </button>
                                                    </div>
                                                </td>
                                            </motion.tr>

                                            {/* Per-motif breakdown row */}
                                            <AnimatePresence>
                                                {isExpanded && motifs.length > 0 && (
                                                    <motion.tr
                                                        key={`${s.id}-motifs`}
                                                        initial={{ opacity: 0, height: 0 }}
                                                        animate={{ opacity: 1, height: "auto" }}
                                                        exit={{ opacity: 0, height: 0 }}
                                                        className="bg-slate-900/50"
                                                    >
                                                        <td colSpan={6} className="px-6 py-4">
                                                            <p className="text-[9px] uppercase tracking-widest font-black text-slate-400 mb-3 flex items-center gap-1">
                                                                <Tag className="w-3 h-3 text-amber-400" />
                                                                Détail par motif — {s.name}
                                                            </p>
                                                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                                                {motifs.map((m) => (
                                                                    <div
                                                                        key={m.motif_id}
                                                                        className="bg-[#112240]/80 border border-slate-700/40 rounded-xl p-3"
                                                                    >
                                                                        <p className="font-black text-white text-xs truncate mb-2">{m.motif_name}</p>
                                                                        <div className="flex justify-between text-[10px] mb-1">
                                                                            <span className="saas-led-success font-black text-[10px] uppercase tracking-wider">Payé</span>
                                                                            <span className="text-emerald-400 font-black">{m.montant_paye}$</span>
                                                                        </div>
                                                                        <div className="flex justify-between text-[10px] mb-2">
                                                                            <span className="text-slate-400">Attendu</span>
                                                                            <span className="text-slate-300 font-black">{m.montant_attendu}$</span>
                                                                        </div>
                                                                        {/* Progress bar */}
                                                                        <div className="h-1.5 rounded-full bg-slate-700/50 overflow-hidden mb-1">
                                                                            <div
                                                                                className="h-full rounded-full bg-amber-500"
                                                                                style={{ width: m.montant_attendu > 0 ? `${Math.min(100, (m.montant_paye / m.montant_attendu) * 100)}%` : "0%" }}
                                                                            />
                                                                        </div>
                                                                        <p className={`text-[9px] font-black ${m.reste > 0 ? "text-red-400" : "text-emerald-400"}`}>
                                                                            {m.reste > 0 ? `Reste ${m.reste}$` : "✓ Soldé"}
                                                                        </p>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </td>
                                                    </motion.tr>
                                                )}
                                            </AnimatePresence>
                                        </>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
