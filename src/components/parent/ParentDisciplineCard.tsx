"use client";

import { ClipboardList, LogOut, MessageSquare } from "lucide-react";
import type { ParentPortalDisciplineEntry } from "@/lib/syncParentPortalMirror";

type Props = {
    entries: ParentPortalDisciplineEntry[];
};

function iconFor(kind: string) {
    const k = kind.toLowerCase();
    if (k.includes("sortie") || k === "sortie") return LogOut;
    return MessageSquare;
}

export function ParentDisciplineCard({ entries }: Props) {
    return (
        <section className="glass-card p-6 space-y-4">
            <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30">
                    <ClipboardList className="w-6 h-6 text-violet-300" />
                </div>
                <div>
                    <h2 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Discipline</h2>
                    <p className="text-white font-black text-lg">Sorties &amp; remarques</p>
                </div>
            </div>

            {entries.length === 0 ? (
                <p className="text-sm text-slate-500 font-medium text-center py-6">
                    Aucune entrée récente. L’école peut renseigner le journal sur la fiche élève (
                    <span className="text-slate-400">parentDisciplineLog</span>).
                </p>
            ) : (
                <ul className="space-y-3">
                    {entries.map((e, i) => {
                        const Icon = iconFor(e.kind);
                        return (
                            <li
                                key={`${e.dateLabel}-${i}`}
                                className="rounded-xl bg-[#0A192F]/80 border border-white/8 p-4 space-y-2"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-violet-300/90">
                                        <Icon className="w-3.5 h-3.5" />
                                        {e.title}
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-500 shrink-0">{e.dateLabel}</span>
                                </div>
                                <p className="text-sm text-slate-300 font-medium leading-relaxed whitespace-pre-wrap">
                                    {e.message}
                                </p>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
