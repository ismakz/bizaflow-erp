"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    query,
    where,
    onSnapshot,
    doc,
    updateDoc,
    serverTimestamp,
} from "firebase/firestore";
import { motion, AnimatePresence } from "framer-motion";
import {
    X,
    Shield,
    ShieldOff,
    Tag,
    Loader2,
    CheckCircle2,
    AlertTriangle,
    Lock,
    MessageSquare,
} from "lucide-react";
import type { FeeType } from "@/app/dashboard/school/accounting/fee-types/page";
import { syncParentPortalMirror } from "@/lib/syncParentPortalMirror";

interface Props {
    student: {
        id: string;
        name: string;
        className?: string;
        exemptedFees?: Record<string, { reason: string; exemptedBy: string }>;
    };
    schoolId: string;
    currentUser: { name?: string; email?: string; role?: string } | null;
    onClose: () => void;
    onSaved?: () => void;
}

export default function FeeExemptionModal({ student, schoolId, currentUser, onClose, onSaved }: Props) {
    const roleLC = ((currentUser?.role as string) || "").toLowerCase();
    const canEdit = roleLC === "comptable" || roleLC === "admin_ecole" || roleLC === "merchant";

    const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
    const [loadingFeeTypes, setLoadingFeeTypes] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    // Local copy of exemptions being edited
    const [localExemptions, setLocalExemptions] = useState<
        Record<string, { reason: string; exemptedBy: string }>
    >(student.exemptedFees ?? {});

    // Justification modal state
    const [justifyingId, setJustifyingId] = useState<string | null>(null);
    const [justifyReason, setJustifyReason] = useState("");

    // Load fee_types for this school
    useEffect(() => {
        const q = query(collection(db, "fee_types"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) => {
                setFeeTypes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FeeType, "id">) })));
                setLoadingFeeTypes(false);
            },
            (err) => {
                console.error(err);
                setLoadingFeeTypes(false);
            }
        );
        return () => unsub();
    }, [schoolId]);

    const isExempted = (feeId: string) => Boolean(localExemptions[feeId]);

    // Toggle a fee: if ON → ask for reason before exempting. If OFF → remove exemption immediately.
    const handleToggle = (ft: FeeType) => {
        if (!canEdit) return;
        if (isExempted(ft.id)) {
            // Remove exemption
            setLocalExemptions((prev) => {
                const next = { ...prev };
                delete next[ft.id];
                return next;
            });
        } else {
            // Prepare justification modal
            setJustifyingId(ft.id);
            setJustifyReason("");
        }
    };

    const confirmExemption = () => {
        if (!justifyingId) return;
        const by = currentUser?.name || currentUser?.email || "Comptable";
        setLocalExemptions((prev) => ({
            ...prev,
            [justifyingId]: {
                reason: justifyReason.trim() || "—",
                exemptedBy: by,
            },
        }));
        setJustifyingId(null);
        setJustifyReason("");
    };

    const handleSave = async () => {
        if (!canEdit) return;
        setSaving(true);
        try {
            await updateDoc(doc(db, "students", student.id), {
                exemptedFees: localExemptions,
                updatedAt: serverTimestamp(),
            });
            try {
                await syncParentPortalMirror(student.id);
            } catch (e) {
                console.error("syncParentPortalMirror:", e);
            }
            setSaved(true);
            setTimeout(() => {
                setSaved(false);
                onSaved?.();
                onClose();
            }, 1200);
        } catch (err) {
            console.error(err);
        } finally {
            setSaving(false);
        }
    };

    // Compute totals for preview
    const totalAllFees = feeTypes.reduce((s, ft) => s + ft.amount, 0);
    const exemptedAmount = feeTypes
        .filter((ft) => localExemptions[ft.id])
        .reduce((s, ft) => s + ft.amount, 0);
    const effectiveTotal = totalAllFees - exemptedAmount;
    const exemptedCount = Object.keys(localExemptions).length;

    return (
        <>
            <div
                className="fixed inset-0 bg-[#0A192F]/90 backdrop-blur-md z-50 flex items-center justify-center p-4"
                onClick={(e) => {
                    if (e.target === e.currentTarget) onClose();
                }}
            >
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-[#112240] border border-amber-500/20 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden"
                >
                    {/* Header */}
                    <div className="px-6 py-5 border-b border-amber-500/10 flex items-center justify-between">
                        <div>
                            <h2 className="text-base font-black text-white uppercase tracking-tight flex items-center gap-2">
                                <Shield className="w-5 h-5 text-amber-400" />
                                Frais Applicables
                            </h2>
                            <p className="text-[10px] text-slate-400 mt-0.5 uppercase tracking-widest font-bold">
                                {student.name}
                                {student.className && ` · ${student.className}`}
                            </p>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 rounded-xl hover:bg-white/5 text-slate-400 hover:text-white transition-all"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Read-only notice */}
                    {!canEdit && (
                        <div className="mx-4 mt-4 flex items-center gap-2 px-4 py-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs font-bold">
                            <Lock className="w-4 h-4 shrink-0" />
                            Lecture seule — seul le Comptable peut modifier les exemptions.
                        </div>
                    )}

                    {/* Summary bar */}
                    {feeTypes.length > 0 && (
                        <div className="mx-4 mt-4 px-4 py-3 rounded-xl bg-[#0A192F]/60 border border-amber-500/10 flex items-center justify-between">
                            <div className="text-xs">
                                <span className="text-slate-400">Total attendu :</span>
                                <span className="text-white font-black ml-2">{effectiveTotal.toLocaleString("fr-FR")}$</span>
                                {exemptedAmount > 0 && (
                                    <span className="text-emerald-400 font-bold ml-2">
                                        ({exemptedCount} frais exempté{exemptedCount > 1 ? "s" : ""}, économie {exemptedAmount}$)
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Fee types list */}
                    <div className="px-4 py-3 max-h-[360px] overflow-y-auto">
                        {loadingFeeTypes ? (
                            <div className="flex items-center justify-center py-10">
                                <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
                            </div>
                        ) : feeTypes.length === 0 ? (
                            <div className="flex flex-col items-center py-10 text-slate-500 text-sm text-center">
                                <AlertTriangle className="w-8 h-8 mb-2 opacity-40" />
                                Aucun motif configuré.{" "}
                                <span className="text-amber-400">Configurez d&apos;abord les frais dans Comptabilité.</span>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {feeTypes.map((ft) => {
                                    const exempted = isExempted(ft.id);
                                    const exemptionData = localExemptions[ft.id];
                                    return (
                                        <div
                                            key={ft.id}
                                            className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all ${
                                                exempted
                                                    ? "bg-slate-900/60 border-slate-700/40 opacity-70"
                                                    : "bg-[#0A192F]/60 border-amber-500/10 hover:border-amber-500/30"
                                            }`}
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${exempted ? "bg-slate-700/50" : "bg-amber-500/15"}`}>
                                                    {exempted ? (
                                                        <ShieldOff className="w-4 h-4 text-slate-400" />
                                                    ) : (
                                                        <Tag className="w-4 h-4 text-amber-400" />
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className={`font-black text-sm truncate ${exempted ? "line-through text-slate-500" : "text-white"}`}>
                                                        {ft.name}
                                                    </p>
                                                    {exempted && exemptionData?.reason && exemptionData.reason !== "—" && (
                                                        <p className="text-[10px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                                                            <MessageSquare className="w-2.5 h-2.5 shrink-0" />
                                                            {exemptionData.reason}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3 shrink-0 ml-3">
                                                <span className={`text-sm font-black ${exempted ? "text-slate-500 line-through" : "text-amber-300"}`}>
                                                    {ft.amount}$
                                                </span>
                                                {/* Toggle */}
                                                <button
                                                    type="button"
                                                    onClick={() => handleToggle(ft)}
                                                    disabled={!canEdit}
                                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-200 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
                                                        exempted
                                                            ? "bg-slate-700 border-slate-600"
                                                            : "bg-amber-500 border-amber-400"
                                                    }`}
                                                    title={exempted ? "Réactiver ce frais" : "Exempter cet élève"}
                                                >
                                                    <span
                                                        className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform duration-200 mt-0.5 ${
                                                            exempted ? "translate-x-0.5" : "translate-x-5"
                                                        }`}
                                                    />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    {canEdit && (
                        <div className="px-6 py-4 border-t border-amber-500/10 flex items-center gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                className="flex-1 py-3 rounded-xl border border-slate-700/60 text-slate-400 font-black text-xs uppercase tracking-widest hover:bg-white/5 transition-all"
                            >
                                Annuler
                            </button>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving || saved || feeTypes.length === 0}
                                className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-xs uppercase tracking-widest transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg"
                            >
                                {saved ? (
                                    <><CheckCircle2 className="w-4 h-4" /> Enregistré</>
                                ) : saving ? (
                                    <><Loader2 className="w-4 h-4 animate-spin" /> Sauvegarde…</>
                                ) : (
                                    <><Shield className="w-4 h-4" /> Enregistrer les exemptions</>
                                )}
                            </button>
                        </div>
                    )}
                </motion.div>
            </div>

            {/* Justification sub-modal */}
            <AnimatePresence>
                {justifyingId && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 20 }}
                            className="bg-[#112240] border border-amber-500/30 rounded-2xl p-6 w-full max-w-sm shadow-2xl"
                        >
                            <h3 className="text-sm font-black text-white uppercase tracking-tight mb-1 flex items-center gap-2">
                                <ShieldOff className="w-4 h-4 text-amber-400" />
                                Motif d'exemption
                            </h3>
                            <p className="text-[10px] text-slate-400 mb-4">
                                {feeTypes.find((ft) => ft.id === justifyingId)?.name} —{" "}
                                {feeTypes.find((ft) => ft.id === justifyingId)?.amount}$ exempté
                            </p>
                            <textarea
                                autoFocus
                                rows={3}
                                value={justifyReason}
                                onChange={(e) => setJustifyReason(e.target.value)}
                                 placeholder={`ex: "Fils du Préfet", "Bourse d'excellence"…`}
                                className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60 font-medium text-sm resize-none"
                            />
                            <div className="flex gap-3 mt-4">
                                <button
                                    type="button"
                                    onClick={() => setJustifyingId(null)}
                                    className="flex-1 py-3 rounded-xl border border-slate-700/60 text-slate-400 font-black text-xs uppercase tracking-widest hover:bg-white/5 transition-all"
                                >
                                    Annuler
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmExemption}
                                    className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-xs uppercase tracking-widest transition-all shadow-lg"
                                >
                                    Confirmer
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
}
