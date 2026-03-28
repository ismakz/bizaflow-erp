"use client";

import React, { useState, useEffect } from "react";
import { db, type AvecGroup } from "@/lib/firebase";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { X, Loader2, AlertCircle, Settings2 } from "lucide-react";

type Props = {
    isOpen: boolean;
    onClose: () => void;
    group: AvecGroup;
    onSaved: () => void;
    onSuccess: (message: string) => void;
};

export default function SessionSettingsModal({ isOpen, onClose, group, onSaved, onSuccess }: Props) {
    const [sharePrice, setSharePrice] = useState<number | "">("");
    const [casSocial, setCasSocial] = useState<number | "">("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!isOpen) return;
        setSharePrice(group.sharePrice ?? 5);
        setCasSocial(group.casSocialPerSession ?? 0);
        setError("");
    }, [isOpen, group.sharePrice, group.casSocialPerSession]);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        const sp = Number(sharePrice);
        const cs = Number(casSocial);
        if (!sp || sp <= 0) {
            setError("Prix de la part invalide.");
            return;
        }
        if (cs < 0 || Number.isNaN(cs)) {
            setError("Cotisation cas social invalide.");
            return;
        }
        setLoading(true);
        try {
            await updateDoc(doc(db, "avec_groups", group.id), {
                sharePrice: sp,
                casSocialPerSession: cs,
                updatedAt: serverTimestamp(),
            });
            onSuccess("Paramètres de séance enregistrés.");
            onSaved();
            onClose();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Erreur à l'enregistrement.";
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
                        <Settings2 className="w-5 h-5 text-sky-400" />
                        Paramètres séance & parts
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
                        <div className="bg-red-500/10 border border-red-500/30 text-red-300 p-3 rounded-xl text-sm flex gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            {error}
                        </div>
                    ) : null}

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                            Prix d&apos;une part ($)
                        </label>
                        <input
                            type="number"
                            min={0.01}
                            step="0.01"
                            value={sharePrice}
                            onChange={(e) => setSharePrice(e.target.value ? Number(e.target.value) : "")}
                            className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                            Cotisation cas social ($ / membre / achat en séance)
                        </label>
                        <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={casSocial}
                            onChange={(e) => setCasSocial(e.target.value === "" ? "" : Number(e.target.value))}
                            className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        />
                        <p className="text-[11px] text-slate-500 mt-1.5">
                            Si &gt; 0, chaque achat de parts inclut obligatoirement cette somme au fonds social pour la
                            séance en cours.
                        </p>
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
                            disabled={loading}
                            className="flex-1 py-3 rounded-xl font-black text-slate-900 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Enregistrer"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
