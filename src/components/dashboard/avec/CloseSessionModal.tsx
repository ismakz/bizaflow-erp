"use client";

import React, { useState } from "react";
import { db, type AvecGroup } from "@/lib/firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { X, Loader2, AlertCircle, DoorClosed } from "lucide-react";

type Props = {
    isOpen: boolean;
    onClose: () => void;
    group: AvecGroup;
    merchantId: string;
    onSuccess: (message: string) => void;
};

function todayIsoDate(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

/**
 * Enregistre la clôture de séance dans `avec_sessions` (journal d'audit).
 * Les totaux détaillés peuvent être enrichis plus tard (parts, amendes de la séance).
 */
export default function CloseSessionModal({ isOpen, onClose, group, merchantId, onSuccess }: Props) {
    const [note, setNote] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);
        try {
            await addDoc(collection(db, "avec_sessions"), {
                groupId: group.id,
                merchantId,
                sessionDate: todayIsoDate(),
                status: "closed",
                totalSharesBought: 0,
                totalFinesCollected: 0,
                note: note.trim() || null,
                timestamp: serverTimestamp(),
            });
            onSuccess("Séance clôturée — enregistrement sauvegardé.");
            setNote("");
            onClose();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Impossible de clôturer la séance.";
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
                        <DoorClosed className="w-5 h-5 text-red-400" />
                        Clôturer la séance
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
                    <p className="text-sm text-slate-400">
                        Cette action enregistre la fin de la séance du <span className="text-white font-bold">{todayIsoDate()}</span> pour le
                        groupe <span className="text-amber-300 font-bold">{group.name}</span>. Vous pouvez ajouter une note interne.
                    </p>

                    {error ? (
                        <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    ) : null}

                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                            Note (optionnel)
                        </label>
                        <textarea
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            rows={3}
                            className="w-full rounded-xl border border-white/10 bg-[#131720] px-3 py-2.5 text-sm text-white resize-none"
                            placeholder="Résumé, présence, incidents…"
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
                            className="flex-1 rounded-xl bg-red-600/90 py-3 text-sm font-black text-white hover:bg-red-600 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Confirmer la clôture"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
