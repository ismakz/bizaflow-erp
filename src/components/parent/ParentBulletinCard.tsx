"use client";

import { FileDown, GraduationCap } from "lucide-react";

type Props = {
    pdfUrl: string | null;
    /** Affiché pour préciser à quel élève se rapporte le document */
    studentName?: string | null;
    schoolName?: string | null;
};

export function ParentBulletinCard({ pdfUrl, studentName, schoolName }: Props) {
    const concern = studentName?.trim();
    const etab = schoolName?.trim();

    return (
        <section className="glass-card p-6 space-y-4">
            <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30">
                    <GraduationCap className="w-6 h-6 text-sky-300" />
                </div>
                <div className="min-w-0">
                    <h2 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Bulletin scolaire</h2>
                    <p className="text-white font-black text-lg truncate">
                        {concern ? `Document : ${concern}` : "Votre bulletin"}
                    </p>
                    {etab ? <p className="text-xs text-slate-500 font-semibold truncate mt-0.5">{etab}</p> : null}
                </div>
            </div>

            {pdfUrl ? (
                <a
                    href={pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-1 w-full min-h-[52px] rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-100 font-black text-sm uppercase tracking-widest hover:bg-sky-500/30 transition-colors px-3 text-center"
                >
                    <span className="flex items-center gap-2">
                        <FileDown className="w-5 h-5 shrink-0" />
                        Télécharger le bulletin (PDF)
                    </span>
                    {concern ? (
                        <span className="text-[10px] font-bold normal-case tracking-normal text-sky-200/80">
                            Fichier communiqué par l&apos;établissement pour {concern}
                        </span>
                    ) : null}
                </a>
            ) : (
                <p className="text-sm text-slate-500 font-medium text-center py-6 leading-relaxed">
                    Aucun bulletin PDF n&apos;a encore été communiqué pour cet élève. L&apos;établissement peut publier le
                    document depuis la gestion scolaire ; il apparaîtra ici lorsqu&apos;il sera disponible.
                </p>
            )}
        </section>
    );
}
