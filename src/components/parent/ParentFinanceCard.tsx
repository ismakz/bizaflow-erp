"use client";

import { Receipt, CheckCircle2, AlertCircle } from "lucide-react";
import type { ParentPortalMotifRow } from "@/lib/syncParentPortalMirror";

type Props = {
    motifs: ParentPortalMotifRow[];
    amountPaid: number;
    amountRemaining: number;
    effectiveTotalFees: number;
};

function fmt(n: number) {
    return `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} $`;
}

export function ParentFinanceCard({ motifs, amountPaid, amountRemaining, effectiveTotalFees }: Props) {
    return (
        <section className="glass-card p-6 space-y-4">
            <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30">
                    <Receipt className="w-6 h-6 text-amber-400" />
                </div>
                <div>
                    <h2 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Finances</h2>
                    <p className="text-white font-black text-lg">Frais &amp; motifs</p>
                </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-4">
                    <p className="text-[10px] font-black uppercase text-emerald-400/90 tracking-widest">Payé</p>
                    <p className="text-lg font-black text-emerald-300 mt-1 tabular-nums">{fmt(amountPaid)}</p>
                </div>
                <div className="rounded-xl bg-slate-900/60 border border-white/10 p-4">
                    <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Reste dû</p>
                    <p className="text-lg font-black text-amber-200 mt-1 tabular-nums">{fmt(amountRemaining)}</p>
                </div>
            </div>

            <p className="text-[11px] text-slate-500 font-semibold">
                Total attendu (motifs)&nbsp;: <span className="text-slate-300">{fmt(effectiveTotalFees)}</span>
            </p>

            {motifs.length === 0 ? (
                <p className="text-sm text-slate-500 font-medium text-center py-6">
                    Aucun motif de paiement détaillé pour le moment.
                </p>
            ) : (
                <ul className="space-y-2">
                    {motifs.map((row) => {
                        const paid = row.reste <= 0.0001;
                        return (
                            <li
                                key={row.motif_id}
                                className="flex flex-col gap-2 rounded-xl bg-[#0A192F]/80 border border-white/8 px-4 py-3"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <span className="text-white font-bold text-sm leading-snug">{row.motif_name}</span>
                                    {paid ? (
                                        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-400 bg-emerald-500/15 px-2 py-1 rounded-lg border border-emerald-500/30">
                                            <CheckCircle2 className="w-3.5 h-3.5" /> Payé
                                        </span>
                                    ) : (
                                        <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-300 bg-amber-500/15 px-2 py-1 rounded-lg border border-amber-500/30">
                                            <AlertCircle className="w-3.5 h-3.5" /> Reste à payer
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-slate-400 font-semibold tabular-nums">
                                    {fmt(row.montant_paye)} / {fmt(row.montant_attendu)}
                                    {!paid ? (
                                        <span className="text-amber-300 ml-2">(reste {fmt(row.reste)})</span>
                                    ) : null}
                                </p>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
