"use client";

import React, { useState, useEffect } from "react";
import { db, type AvecGroup } from "@/lib/firebase";
import {
    collection,
    query,
    orderBy,
    onSnapshot,
    doc,
    runTransaction,
    serverTimestamp,
} from "firebase/firestore";
import { X, Loader2, AlertCircle, HeartHandshake } from "lucide-react";
import LocalCurrencyAmountInputs from "@/components/dashboard/LocalCurrencyAmountInputs";
import type { AvecMember } from "./ManageMembersModal";

type Props = {
    isOpen: boolean;
    onClose: () => void;
    group: AvecGroup;
    merchantId: string;
    onSuccess: (message: string) => void;
};

/**
 * Versement volontaire au fonds social (hors amende / hors achat de parts).
 */
export default function CollectSocialFundModal({ isOpen, onClose, group, merchantId, onSuccess }: Props) {
    const [members, setMembers] = useState<AvecMember[]>([]);
    const [memberId, setMemberId] = useState("");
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
            setError("Choisissez le membre.");
            return;
        }
        const amt = parseFloat(amountUsd.replace(",", "."));
        if (!Number.isFinite(amt) || amt <= 0) {
            setError("Montant invalide.");
            return;
        }

        const memberName = members.find((m) => m.id === memberId)?.name || "Membre";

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
                const colRef = doc(collection(db, "avec_social_collections"));
                transaction.set(colRef, {
                    groupId: group.id,
                    merchantId,
                    memberId,
                    memberName,
                    amount: amt,
                    note: note.trim() || null,
                    kind: "voluntary",
                    timestamp: serverTimestamp(),
                });
            });

            onSuccess(`Encaissement fonds social : +${amt.toFixed(2)} $ (${memberName}).`);
            setMemberId("");
            setAmountUsd("");
            setNote("");
            onClose();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Erreur lors de l'encaissement.";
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
                        <HeartHandshake className="w-5 h-5 text-emerald-400" />
                        Encaisser — Fonds social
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
                    {error ? (
                        <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    ) : null}

                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                            Membre
                        </label>
                        <select
                            value={memberId}
                            onChange={(e) => setMemberId(e.target.value)}
                            className="w-full rounded-xl border border-white/10 bg-[#131720] px-3 py-2.5 text-sm text-white"
                        >
                            <option value="">— Sélectionner —</option>
                            {members.map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.name}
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
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                            Note (optionnel)
                        </label>
                        <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={2}
                            className="w-full rounded-xl border border-white/10 bg-[#131720] px-3 py-2.5 text-sm text-white resize-none"
                            placeholder="Ex. cotisation exceptionnelle…"
                        />
                    </div>

                    <div className="flex gap-3 pt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 rounded-xl border border-white/10 py-3 text-sm font-bold text-slate-300 hover:bg-white/5"
                        >
                            Annuler
                        </button>
                        <button
                            type="submit"
                            disabled={loading}
                            className="flex-1 rounded-xl bg-emerald-600 py-3 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Valider l'encaissement"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
