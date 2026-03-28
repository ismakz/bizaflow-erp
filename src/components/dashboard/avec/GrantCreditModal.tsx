"use client";

import React, { useState, useEffect, useMemo } from "react";
import { db, type AvecGroup } from "@/lib/firebase";
import {
    collection,
    query,
    where,
    getDocs,
    orderBy,
    onSnapshot,
    doc,
    runTransaction,
    serverTimestamp,
    Timestamp,
} from "firebase/firestore";
import { X, Loader2, AlertCircle, Banknote, Percent, Calendar } from "lucide-react";
import LocalCurrencyAmountInputs from "@/components/dashboard/LocalCurrencyAmountInputs";
import type { AvecMember } from "./ManageMembersModal";

const MAX_MULTIPLIER_MEMBER_SAVINGS = 3;

type Props = {
    isOpen: boolean;
    onClose: () => void;
    group: AvecGroup;
    merchantId: string;
    onSuccess: (message: string) => void;
};

export default function GrantCreditModal({ isOpen, onClose, group, merchantId, onSuccess }: Props) {
    const [members, setMembers] = useState<AvecMember[]>([]);
    const [memberBalances, setMemberBalances] = useState<Record<string, number>>({});
    const [memberId, setMemberId] = useState("");
    const [amountUsd, setAmountUsd] = useState("");
    const [interestPct, setInterestPct] = useState<number | "">("");
    const [repaymentDate, setRepaymentDate] = useState("");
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

    useEffect(() => {
        if (!isOpen || !group.id) return;
        (async () => {
            const pq = query(collection(db, "avec_share_purchases"), where("groupId", "==", group.id));
            const snap = await getDocs(pq);
            const bal: Record<string, number> = {};
            snap.docs.forEach((d) => {
                const data = d.data() as { memberId?: string; amountPaid?: number };
                const mid = data.memberId;
                if (!mid) return;
                bal[mid] = (bal[mid] || 0) + (Number(data.amountPaid) || 0);
            });
            setMemberBalances(bal);
        })();
    }, [isOpen, group.id]);

    const selectedMemberSavings = memberId ? memberBalances[memberId] || 0 : 0;
    const maxByMember = MAX_MULTIPLIER_MEMBER_SAVINGS * selectedMemberSavings;
    const poolCap = group.totalSavings || 0;
    const amountNum = parseFloat(amountUsd.replace(",", ".")) || 0;
    const rateNum = Number(interestPct) || 0;

    const preview = useMemo(() => {
        const principal = amountNum;
        const interestAmt = principal * (rateNum / 100);
        return {
            principal,
            interestAmt,
            totalToRepay: principal + interestAmt,
        };
    }, [amountNum, rateNum]);

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (!memberId) {
            setError("Choisissez le membre emprunteur.");
            return;
        }
        if (!repaymentDate) {
            setError("Indiquez la date de remboursement prévue.");
            return;
        }
        const principal = parseFloat(amountUsd.replace(",", "."));
        if (!Number.isFinite(principal) || principal <= 0) {
            setError("Montant invalide.");
            return;
        }
        if (rateNum < 0) {
            setError("Le taux ne peut pas être négatif.");
            return;
        }
        const due = new Date(repaymentDate);
        if (Number.isNaN(due.getTime())) {
            setError("Date invalide.");
            return;
        }
        if (principal > poolCap + 1e-6) {
            setError(
                `Le montant dépasse l'épargne totale disponible dans la caisse (${poolCap.toFixed(2)} $).`
            );
            return;
        }
        if (principal > maxByMember + 1e-6) {
            setError(
                `Plafond dépassé : un crédit ne peut excéder 3× l'épargne-parts du membre (max ${maxByMember.toFixed(2)} $ pour ce membre).`
            );
            return;
        }

        const memberName = members.find((m) => m.id === memberId)?.name || "Membre";
        const interestAmount = principal * (rateNum / 100);
        const totalToRepay = principal + interestAmount;

        setLoading(true);
        try {
            await runTransaction(db, async (transaction) => {
                const groupRef = doc(db, "avec_groups", group.id);
                const gsnap = await transaction.get(groupRef);
                if (!gsnap.exists()) throw new Error("Groupe introuvable.");
                const g = gsnap.data();
                const savings = Number(g.totalSavings) || 0;
                if (principal > savings + 1e-6) {
                    throw new Error("Fonds insuffisants (caisse mise à jour).");
                }
                transaction.update(groupRef, {
                    totalSavings: savings - principal,
                    updatedAt: serverTimestamp(),
                });
                const loanRef = doc(collection(db, "avec_loans"));
                transaction.set(loanRef, {
                    groupId: group.id,
                    merchantId,
                    memberId,
                    memberName,
                    amount: principal,
                    interestRate: rateNum / 100,
                    interestAmount,
                    totalToRepay,
                    amountRepaid: 0,
                    remainingAmount: totalToRepay,
                    status: "active",
                    issueDate: serverTimestamp(),
                    expectedRepaymentDate: Timestamp.fromDate(due),
                });
            });
            onSuccess("Crédit enregistré avec succès.");
            setMemberId("");
            setAmountUsd("");
            setInterestPct("");
            setRepaymentDate("");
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
            <div className="glass-card w-full max-w-md rounded-2xl shadow-2xl animate-in fade-in zoom-in duration-200 overflow-hidden flex flex-col border border-white/10">
                <div className="flex items-center justify-between p-5 border-b border-white/10">
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                        <Banknote className="w-5 h-5 text-amber-400" />
                        Accorder un crédit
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
                            Membre emprunteur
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
                                    {m.name} (épargne-parts : {(memberBalances[m.id] || 0).toFixed(2)} $)
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                            <LocalCurrencyAmountInputs
                                usdString={amountUsd}
                                onUsdStringChange={setAmountUsd}
                                className="[&_label]:text-xs [&_label]:text-slate-400"
                            />
                        </div>
                        <div className="sm:col-span-2 sm:max-w-[50%]">
                            <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                                <Percent className="w-3 h-3" /> Taux (%)
                            </label>
                            <input
                                type="number"
                                min={0}
                                step="0.1"
                                value={interestPct}
                                onChange={(e) => setInterestPct(e.target.value ? Number(e.target.value) : "")}
                                className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                                placeholder="ex: 5"
                                required
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-1.5 flex items-center gap-1">
                            <Calendar className="w-3 h-3" /> Date de remboursement
                        </label>
                        <input
                            type="date"
                            value={repaymentDate}
                            onChange={(e) => setRepaymentDate(e.target.value)}
                            className="w-full bg-[#0A192F]/90 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                            required
                        />
                    </div>

                    <div className="rounded-xl bg-slate-900/40 border border-white/10 p-3 text-sm text-slate-300 space-y-1">
                        <p>
                            Caisse disponible :{" "}
                            <span className="text-amber-300 font-bold">{poolCap.toFixed(2)} $</span>
                        </p>
                        <p>
                            Plafond 3× épargne du membre :{" "}
                            <span className="text-amber-300 font-bold">{maxByMember.toFixed(2)} $</span>
                        </p>
                        <p>
                            À rembourser (capital + intérêts) :{" "}
                            <span className="text-white font-black">{preview.totalToRepay.toFixed(2)} $</span>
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
                            disabled={loading || members.length === 0}
                            className="flex-1 py-3 rounded-xl font-black text-slate-900 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Valider le crédit"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
