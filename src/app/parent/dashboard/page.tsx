"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { LogOut, Loader2, User } from "lucide-react";
import { parentPortalAuth } from "@/lib/firebase";
import {
    fetchParentMirror,
    getParentClaims,
    readParentLocalSession,
    signOutParentPortal,
    type ParentMirrorSnapshot,
} from "@/lib/parentPortalSession";
import { ParentFinanceCard } from "@/components/parent/ParentFinanceCard";
import { ParentBulletinCard } from "@/components/parent/ParentBulletinCard";
import { ParentDisciplineCard } from "@/components/parent/ParentDisciplineCard";

export default function ParentDashboardPage() {
    const router = useRouter();
    const [ready, setReady] = useState(false);
    const [studentId, setStudentId] = useState<string | null>(null);
    const [mirror, setMirror] = useState<ParentMirrorSnapshot | null>(null);
    const [loadError, setLoadError] = useState("");

    useEffect(() => {
        if (!parentPortalAuth) {
            router.replace("/parent/login");
            return;
        }
        const unsub = onAuthStateChanged(parentPortalAuth, async (user) => {
            if (!user) {
                const local = readParentLocalSession();
                if (local?.studentId) {
                    setLoadError("Session expirée. Reconnectez-vous avec le matricule et le téléphone.");
                }
                router.replace("/parent/login");
                return;
            }
            const claims = await getParentClaims(user);
            if (!claims) {
                await signOutParentPortal();
                router.replace("/parent/login");
                return;
            }
            setStudentId(claims.studentId);
            setLoadError("");
            try {
                const m = await fetchParentMirror(claims.studentId);
                setMirror(m);
                if (!m) setLoadError("Données non synchronisées. L’école doit mettre à jour le portail ou le matricule.");
            } catch (e) {
                console.error(e);
                setLoadError("Impossible de charger les informations (permissions Firestore ou réseau).");
                setMirror(null);
            } finally {
                setReady(true);
            }
        });
        return () => unsub();
    }, [router]);

    const handleLogout = async () => {
        await signOutParentPortal();
        router.replace("/parent/login");
    };

    if (!ready || !studentId) {
        return (
            <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-4 px-4">
                <Loader2 className="w-10 h-10 text-amber-400 animate-spin" />
                <p className="text-slate-400 text-sm font-bold">Chargement…</p>
            </div>
        );
    }

    return (
        <div className="max-w-lg mx-auto px-4 py-8 pb-16 flex flex-col gap-6">
            <header className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 rounded-xl bg-white/10 border border-white/15 shrink-0">
                        <User className="w-6 h-6 text-amber-400" />
                    </div>
                    <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-slate-500">Bienvenue</p>
                        <h1 className="text-xl font-black text-white truncate">
                            {mirror?.studentName || "Parent"}
                        </h1>
                        {mirror?.className ? (
                            <p className="text-sm text-slate-400 font-semibold truncate">{mirror.className}</p>
                        ) : null}
                        {mirror?.schoolName ? (
                            <p className="text-xs text-slate-500 mt-0.5 truncate">{mirror.schoolName}</p>
                        ) : null}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleLogout}
                    className="shrink-0 flex items-center gap-2 px-4 py-3 rounded-xl border border-white/15 text-slate-300 text-[10px] font-black uppercase tracking-widest hover:bg-white/5"
                >
                    <LogOut className="w-4 h-4" />
                    Sortir
                </button>
            </header>

            {loadError ? (
                <div className="glass-card p-4 border border-amber-500/30 text-amber-200 text-sm font-bold">{loadError}</div>
            ) : null}

            {mirror ? (
                <>
                    <ParentFinanceCard
                        motifs={mirror.motifs}
                        amountPaid={mirror.amountPaid}
                        amountRemaining={mirror.amountRemaining}
                        effectiveTotalFees={mirror.effectiveTotalFees}
                    />
                    <ParentBulletinCard
                        pdfUrl={mirror.latestBulletinPdfUrl}
                        studentName={mirror.studentName}
                        schoolName={mirror.schoolName}
                    />
                    <ParentDisciplineCard entries={mirror.disciplineEntries} />
                </>
            ) : !loadError ? (
                <div className="glass-card p-8 text-center text-slate-500 text-sm font-medium">Aucune donnée affichable.</div>
            ) : null}

            <p className="text-center">
                <Link href="/" className="text-[10px] font-black uppercase tracking-widest text-slate-600 hover:text-slate-400">
                    Retour site
                </Link>
            </p>
        </div>
    );
}
