"use client";

import React, { useState, useEffect } from "react";
import { db, type AvecGroup } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, doc, runTransaction, serverTimestamp, addDoc } from "firebase/firestore";
import { X, Loader2, AlertCircle, Gavel } from "lucide-react";
import LocalCurrencyAmountInputs from "@/components/dashboard/LocalCurrencyAmountInputs";
import type { AvecMember } from "./ManageMembersModal";

const FINE_TYPES = [
    { value: "retard", label: "Retard" },
    { value: "absence", label: "Absence" },
    { value: "desordre", label: "Désordre" },
    { value: "autre", label: "Autre" },
] as const;

type Props = {
    isOpen: boolean;
    onClose: () => void;
    group: AvecGroup;
    merchantId: string;
    onSuccess: (message: string) => void;
};

export default function RegisterFineModal({ isOpen, onClose, group, merchantId, onSuccess }: Props) {
    const [members, setMembers] = useState<AvecMember[]>([]);
    const [memberId, setMemberId] = useState("");
    const [fineType, setFineType] = useState<string>("retard");
    const [amountUsd, setAmountUsd] = useState("");
    const [note, setNote] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!isOpen || !group.id) return;
        const membersRef = collection(db, `avec_groups/${group.id}/members`);
        const q = query(membersRef, orderBy("name", "asc"));
        const unsub = onSnapshot(q, (snap) => {
            setMembers(
                snap.docs.map((d) => ({
                    id: d.id,
                    ...d.data(),
                })) as AvecMember[]
            );
        });
        return () => unsub();
    }, [isOpen, group.id]);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (!memberId) {
            setError("Choisissez le membre concerné.");
            return;
        }
        const amt = parseFloat(amountUsd.replace(",", "."));
        if (!Number.isFinite(amt) || amt <= 0) {
            setError("Montant d'amende invalide.");
            return;
        }

        const memberName = members.find((m) => m.id === memberId)?.name || "Membre";
        const label = FINE_TYPES.find((t) => t.value === fineType)?.label || fineType;

        setLoading(true);
        try {
            await runTransaction(db, async (transaction) => {
                const groupRef = doc(db, "avec_groups", group.id);
                const gsnap = await transaction.get(groupRef);
                if (!gsnap.exists()) throw new Error("Groupe introuvable.");
                const current = Number(gsnap.data().totalSocialFund) || 0;
                transaction.update(groupRef, {
                    totalSocialFund: current + amt,
                    updatedAt: serverTimestamp(),
                });
                const fineRef = doc(collection(db, "avec_fines"));
                transaction.set(fineRef, {
                    groupId: group.id,
                    merchantId,
                    memberId,
                    memberName,
                    amount: amt,
                    fineType,
                    fineLabel: label,
                    note: note.trim() || null,
                    creditedTo: "totalSocialFund",
                    timestamp: serverTimestamp(),
                });
            });

            onSuccess(`Amende (${label}) enregistrée — montant versé au Fonds social.`);
            setMemberId("");
            setAmountUsd("");
            setNote("");
            setFineType("retard");
            onClose();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Erreur lors de l'enregistrement.";
            setError(msg);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 interactive-saas">
            <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl overflow-hidden border border-white/10">
                <div className="flex items-center justify-between p-5 border-b border-white/10">
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                        <Gavel className="w-5 h-5 text-red-400" />
                        Imputer une amende
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <form onSubmit={handleSubmit} className="p-5 space-y-4">
                    <p className="text-xs text-slate-500 leading-relaxed">
                        Le montant est ajouté au <span className="text-emerald-400 font-bold">Fonds social</span> de
                        l&apos;association (pas à l&apos;épargne-parts).
                    </p>
                    {error ? (
                        <div className="bg-red-500/10 border border-red-500/30 text-red-300 p-3 rounded-xl text-sm flex gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            {error}
                        </div>
                    ) : null}

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                            Membre
                        </label>
                        <select
                            value={memberId}
                            onChange={(e) => setMemberId(e.target.value)}
                            className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                            required
                        >
                            <option value="">— Sélectionner —</option>
                            {members.map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                            Motif
                        </label>
                        <select
                            value={fineType}
                            onChange={(e) => setFineType(e.target.value)}
                            className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        >
                            {FINE_TYPES.map((t) => (
                                <option key={t.value} value={t.value}>
                                    {t.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <LocalCurrencyAmountInputs
                        usdString={amountUsd}
                        onUsdStringChange={setAmountUsd}
                        className="[&_label]:text-xs [&_label]:text-slate-400"
                    />

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                            Détail (optionnel)
                        </label>
                        <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={2}
                            className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 resize-none text-sm"
                            placeholder="Ex. retard répété à la séance du…"
                        />
                    </div>

                    <div className="flex gap-2 pt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 py-3 rounded-xl font-bold text-slate-400 bg-white/5 hover:bg-white/10 border border-white/10"
                        >
                            Annuler
                        </button>
                        <button
                            type="submit"
                            disabled={loading || members.length === 0}
                            className="flex-1 py-3 rounded-xl font-black text-white bg-red-500/80 hover:bg-red-500 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Enregistrer"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
