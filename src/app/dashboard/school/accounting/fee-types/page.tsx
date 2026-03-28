"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    addDoc,
    deleteDoc,
    doc,
    onSnapshot,
    query,
    where,
    serverTimestamp,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowLeft,
    Plus,
    Trash2,
    Settings,
    Loader2,
    CheckCircle2,
    DollarSign,
    Tag,
    AlertTriangle,
    Lock,
} from "lucide-react";

export type FeeType = {
    id: string;
    name: string;
    amount: number;
    schoolId: string;
    createdBy?: string;
    createdAt?: any;
};

export default function FeeTypesConfigPage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canWrite = roleLC === "comptable" || roleLC === "admin_ecole" || roleLC === "merchant";
    const canRead = canWrite || roleLC === "secrétaire";

    const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState("");

    const [newName, setNewName] = useState("");
    const [newAmount, setNewAmount] = useState("");

    useEffect(() => {
        if (!user || !canRead || !schoolId) return;

        const q = query(collection(db, "fee_types"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) => {
                setFeeTypes(
                    snap.docs.map((d) => ({
                        id: d.id,
                        ...(d.data() as Omit<FeeType, "id">),
                    }))
                );
                setLoading(false);
            },
            (err) => {
                console.error(err);
                setLoading(false);
            }
        );
        return () => unsub();
    }, [user, canRead, schoolId]);

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canWrite || !newName.trim() || !newAmount || !schoolId) return;
        const amt = Number(newAmount);
        if (isNaN(amt) || amt <= 0) {
            setError("Le montant doit être supérieur à 0.");
            return;
        }

        setSaving(true);
        setError("");
        try {
            await addDoc(collection(db, "fee_types"), {
                schoolId,
                name: newName.trim(),
                amount: amt,
                createdBy:
                    (user as any)?.name ||
                    (user as any)?.businessName ||
                    (user as any)?.email ||
                    "Comptable",
                createdAt: serverTimestamp(),
            });
            setNewName("");
            setNewAmount("");
            setSuccess(true);
            setTimeout(() => setSuccess(false), 2500);
        } catch (err) {
            console.error(err);
            setError("Erreur lors de la création du motif.");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!canWrite) return;
        setDeletingId(id);
        try {
            await deleteDoc(doc(db, "fee_types", id));
        } catch (err) {
            console.error(err);
        } finally {
            setDeletingId(null);
        }
    };

    if (!user) return null;
    if (!canRead) {
        router.replace("/dashboard/school/accounting");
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
                    <Settings className="text-amber-500" />
                    Configuration des Frais
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Créez les motifs de paiement (Inscription, Transport, etc.) avec leur montant de référence.
                </p>
            </div>

            {/* Access restriction notice for secretary */}
            {!canWrite && (
                <div className="flex items-center gap-3 px-5 py-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-blue-300">
                    <Lock className="w-5 h-5 shrink-0" />
                    <p className="text-sm font-bold">
                        Lecture seule — Seul le Comptable ou l'Administrateur peut créer ou supprimer des motifs.
                    </p>
                </div>
            )}

            {/* Success / Error */}
            <AnimatePresence>
                {success && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className="flex items-center gap-3 px-6 py-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                    >
                        <CheckCircle2 className="w-5 h-5" />
                        <span className="font-black uppercase tracking-widest text-sm">Motif créé avec succès</span>
                    </motion.div>
                )}
            </AnimatePresence>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                {/* Create form */}
                {canWrite && (
                    <div className="lg:col-span-2 bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 shadow-xl h-fit">
                        <h2 className="text-sm font-black text-white uppercase tracking-widest mb-5 flex items-center gap-2">
                            <Plus className="w-4 h-4 text-amber-400" /> Nouveau motif
                        </h2>
                        <form onSubmit={handleAdd} className="space-y-4">
                            <div>
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                    <Tag className="w-3 h-3" /> Intitulé du motif
                                </label>
                                <input
                                    type="text"
                                    required
                                    maxLength={80}
                                    placeholder="ex: Inscription, Frais techniques…"
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60 font-bold text-sm"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2 flex items-center gap-1">
                                    <DollarSign className="w-3 h-3" /> Montant de référence ($)
                                </label>
                                <input
                                    type="number"
                                    required
                                    min="1"
                                    step="0.01"
                                    placeholder="0.00"
                                    value={newAmount}
                                    onChange={(e) => setNewAmount(e.target.value)}
                                    className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/60 font-black text-xl"
                                />
                            </div>

                            {error && (
                                <div className="flex items-center gap-2 text-red-400 text-sm">
                                    <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={saving || !newName.trim() || !newAmount}
                                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
                            >
                                {saving ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <Plus className="w-4 h-4" />
                                )}
                                {saving ? "Enregistrement…" : "Créer le motif"}
                            </button>
                        </form>
                    </div>
                )}

                {/* List */}
                <div className={`${canWrite ? "lg:col-span-3" : "lg:col-span-5"} bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl overflow-hidden shadow-xl`}>
                    <div className="px-6 py-4 border-b border-amber-500/10">
                        <h2 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                            <Tag className="w-4 h-4 text-amber-400" />
                            Motifs enregistrés ({feeTypes.length})
                        </h2>
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center py-20">
                            <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
                        </div>
                    ) : feeTypes.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
                            <Tag className="w-12 h-12 mb-3 opacity-40" />
                            <p className="font-black uppercase tracking-widest text-sm">Aucun motif créé</p>
                            <p className="text-xs mt-1 text-center px-8">
                                Ajoutez un premier motif (ex: &quot;Inscription&quot;) depuis le formulaire.
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-slate-700/40">
                            <AnimatePresence>
                                {feeTypes.map((ft) => (
                                    <motion.li
                                        key={ft.id}
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 10 }}
                                        className="flex items-center justify-between px-6 py-4 hover:bg-white/5 transition-colors"
                                    >
                                        <div className="flex items-center gap-4">
                                            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                                                <Tag className="w-5 h-5 text-amber-400" />
                                            </div>
                                            <div>
                                                <p className="font-black text-white text-sm">{ft.name}</p>
                                                {ft.createdBy && (
                                                    <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-0.5">
                                                        Par {ft.createdBy}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <span className="text-amber-300 font-black text-lg">
                                                {ft.amount.toLocaleString("fr-FR")}$
                                            </span>
                                            {canWrite && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(ft.id)}
                                                    disabled={deletingId === ft.id}
                                                    className="p-2 rounded-xl hover:bg-red-500/20 text-slate-500 hover:text-red-400 transition-all disabled:opacity-50"
                                                    title="Supprimer ce motif"
                                                >
                                                    {deletingId === ft.id ? (
                                                        <Loader2 className="w-4 h-4 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="w-4 h-4" />
                                                    )}
                                                </button>
                                            )}
                                        </div>
                                    </motion.li>
                                ))}
                            </AnimatePresence>
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
