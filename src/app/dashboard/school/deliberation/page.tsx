"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import {
    buildAnnualSubjectAverages,
    canAccessSchoolModule,
    canEditSchoolDeliberationSettings,
    canEditStudentDeliberationOutcome,
    computeDeliberationOutcome,
    countSubjectsBelowThreshold,
    DEFAULT_SCHOOL_DELIBERATION_SETTINGS,
    getSchoolId,
    gradeDocMatchesSchoolYear,
    gradesSecondSessionDocId,
    overallMeanFromSubjectAverages,
    parseSchoolDeliberationSettings,
    parseStudentDeliberationOutcomeId,
    schoolYearLabelRdc,
    studentDeliberationOutcomeDocId,
    studentMeetsDeliberationPaymentRules,
    STUDENT_DELIBERATION_OUTCOME_IDS,
    STUDENT_DELIBERATION_OUTCOME_LABELS,
    type SchoolDeliberationSettings,
    type StudentDeliberationOutcomeId,
} from "@/lib/school-logic";
import {
    collection,
    deleteDoc,
    doc,
    onSnapshot,
    query,
    serverTimestamp,
    setDoc,
    where,
} from "firebase/firestore";
import { motion } from "framer-motion";
import { Calculator, ChevronDown, Gavel, GraduationCap, Loader2, Save, Users } from "lucide-react";
import Link from "next/link";

type TabKey = "regles" | "apercu" | "resultats";

type OutcomeDocState = {
    outcome: StudentDeliberationOutcomeId;
    computedOutcome: StudentDeliberationOutcomeId;
    useManualOverride: boolean;
    manualOverrideReason?: string;
};

function parseOutcomeDoc(data: Record<string, unknown>): OutcomeDocState {
    const legacyOutcome = parseStudentDeliberationOutcomeId(data.outcome);
    const computed = parseStudentDeliberationOutcomeId(data.computedOutcome) ?? legacyOutcome;
    const o = legacyOutcome ?? computed ?? "repeat_direct";
    const c = computed ?? o;
    const useOvr = Boolean(data.useManualOverride);
    return {
        outcome: o,
        computedOutcome: c,
        useManualOverride: useOvr,
        manualOverrideReason: data.manualOverrideReason != null ? String(data.manualOverrideReason) : undefined,
    };
}

export default function SchoolDeliberationPage() {
    const { profile: user } = useAuth();
    const schoolId = user ? getSchoolId(user) : "";
    const canEdit = canEditSchoolDeliberationSettings(user);
    const canEditOutcomes = canEditStudentDeliberationOutcome(user);
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const isAdminEcole = roleLC === "admin_ecole" || roleLC === "admin ecole";
    const allowedHere = user && canAccessSchoolModule(user) && schoolId;

    const [tab, setTab] = useState<TabKey>("regles");
    const [loadingSettings, setLoadingSettings] = useState(true);
    const [saving, setSaving] = useState(false);
    const [settings, setSettings] = useState<SchoolDeliberationSettings>(DEFAULT_SCHOOL_DELIBERATION_SETTINGS);
    const [draft, setDraft] = useState<SchoolDeliberationSettings>(DEFAULT_SCHOOL_DELIBERATION_SETTINGS);

    const [outcomeYear, setOutcomeYear] = useState(() => schoolYearLabelRdc());
    const [outcomeByStudent, setOutcomeByStudent] = useState<Record<string, OutcomeDocState>>({});
    const [recalculating, setRecalculating] = useState(false);
    const [savingOutcomeStudentId, setSavingOutcomeStudentId] = useState<string | null>(null);

    /** studentId → period → subject → note */
    const [gradesByStudent, setGradesByStudent] = useState<
        Record<string, Record<string, Record<string, number>>>
    >({});
    const [secondSessionByStudent, setSecondSessionByStudent] = useState<
        Record<string, Record<string, number>>
    >({});
    const [expandedSsStudentId, setExpandedSsStudentId] = useState<string | null>(null);
    const [ssDraft, setSsDraft] = useState<Record<string, Record<string, string>>>({});

    const [students, setStudents] = useState<
        { id: string; name: string; className: string; amountPaid: number; amountRemaining: number }[]
    >([]);
    const [loadingStudents, setLoadingStudents] = useState(false);

    useEffect(() => {
        if (!allowedHere) return;
        setLoadingSettings(true);
        const ref = doc(db, "school_deliberation_settings", schoolId);
        const unsub = onSnapshot(
            ref,
            (snap) => {
                const parsed = snap.exists()
                    ? parseSchoolDeliberationSettings(snap.data())
                    : DEFAULT_SCHOOL_DELIBERATION_SETTINGS;
                setSettings(parsed);
                setDraft(parsed);
                setLoadingSettings(false);
            },
            (e) => {
                console.error(e);
                setLoadingSettings(false);
            }
        );
        return () => unsub();
    }, [allowedHere, schoolId]);

    useEffect(() => {
        if (!allowedHere || (tab !== "apercu" && tab !== "resultats")) return;
        setLoadingStudents(true);
        const q = query(collection(db, "students"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const rows = snap.docs.map((d) => {
                    const x = d.data() as Record<string, unknown>;
                    return {
                        id: d.id,
                        name: String(x.name ?? ""),
                        className: String(x.className ?? ""),
                        amountPaid: Number(x.amountPaid) || 0,
                        amountRemaining: Number(x.amountRemaining) || 0,
                    };
                });
                rows.sort((a, b) => a.name.localeCompare(b.name, "fr"));
                setStudents(rows);
                setLoadingStudents(false);
            },
            (e) => {
                console.error(e);
                setLoadingStudents(false);
            }
        );
        return () => unsub();
    }, [allowedHere, schoolId, tab]);

    useEffect(() => {
        if (!allowedHere || tab !== "resultats") return;
        const q = query(collection(db, "grades"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) => {
                const byStudent: Record<string, Record<string, Record<string, number>>> = {};
                snap.docs.forEach((d) => {
                    const data = d.data() as Record<string, unknown>;
                    if (!gradeDocMatchesSchoolYear(data, outcomeYear)) return;
                    const sid = String(data.studentId ?? "");
                    const period = String(data.period ?? "");
                    const sg = data.subjectGrades as Record<string, number> | undefined;
                    if (!sid || !period || !sg || typeof sg !== "object") return;
                    if (!byStudent[sid]) byStudent[sid] = {};
                    byStudent[sid][period] = { ...sg };
                });
                setGradesByStudent(byStudent);
            },
            console.error
        );
        return () => unsub();
    }, [allowedHere, schoolId, tab, outcomeYear]);

    useEffect(() => {
        if (!allowedHere || tab !== "resultats") return;
        const q = query(
            collection(db, "grades_second_session"),
            where("schoolId", "==", schoolId),
            where("schoolYear", "==", outcomeYear)
        );
        const unsub = onSnapshot(
            q,
            (snap) => {
                const map: Record<string, Record<string, number>> = {};
                snap.docs.forEach((d) => {
                    const data = d.data() as Record<string, unknown>;
                    const sid = String(data.studentId ?? "");
                    const sg = data.subjectGrades as Record<string, number> | undefined;
                    if (!sid || !sg || typeof sg !== "object") return;
                    map[sid] = { ...sg };
                });
                setSecondSessionByStudent(map);
            },
            console.error
        );
        return () => unsub();
    }, [allowedHere, schoolId, tab, outcomeYear]);

    useEffect(() => {
        if (!allowedHere || tab !== "resultats") return;
        const q = query(
            collection(db, "student_deliberation_outcomes"),
            where("schoolId", "==", schoolId),
            where("schoolYear", "==", outcomeYear)
        );
        const unsub = onSnapshot(
            q,
            (snap) => {
                const next: Record<string, OutcomeDocState> = {};
                snap.docs.forEach((d) => {
                    const data = d.data() as Record<string, unknown>;
                    const sid = String(data.studentId ?? "");
                    if (!sid) return;
                    next[sid] = parseOutcomeDoc(data);
                });
                setOutcomeByStudent(next);
            },
            console.error
        );
        return () => unsub();
    }, [allowedHere, schoolId, tab, outcomeYear]);

    const paymentPreview = useMemo(() => {
        return students.map((s) => {
            const { ok, reasons } = studentMeetsDeliberationPaymentRules(s, settings);
            return { ...s, paymentOk: ok, paymentReasons: reasons };
        });
    }, [students, settings]);

    const studentRowsResultats = useMemo(() => {
        return students.map((s) => {
            const byPeriod = gradesByStudent[s.id] || {};
            const annual = buildAnnualSubjectAverages(byPeriod);
            const overall = overallMeanFromSubjectAverages(annual);
            const fails = countSubjectsBelowThreshold(annual, settings.minSubjectPassingGrade);
            const pay = studentMeetsDeliberationPaymentRules(s, settings);
            const ss = secondSessionByStudent[s.id];
            const computed = computeDeliberationOutcome({
                settings,
                paymentOk: pay.ok,
                gradesByPeriod: byPeriod,
                secondSessionSubjectGrades: ss,
            });
            const docState = outcomeByStudent[s.id];
            const effective = docState?.outcome ?? computed;
            return {
                ...s,
                annualAvg: overall,
                failCount: fails,
                paymentOk: pay.ok,
                computedLive: computed,
                effective,
                docState,
            };
        });
    }, [students, gradesByStudent, secondSessionByStudent, settings, outcomeByStudent]);

    const outcomeSummary = useMemo(() => {
        const base: Record<string, number> = {
            promotion_direct: 0,
            second_session_pending: 0,
            repeat_after_second_session: 0,
            repeat_direct: 0,
            unset: 0,
        };
        for (const row of studentRowsResultats) {
            const o = row.effective;
            if (!o) base.unset++;
            else base[o]++;
        }
        return base;
    }, [studentRowsResultats]);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canEdit || !schoolId) return;
        setSaving(true);
        try {
            await setDoc(
                doc(db, "school_deliberation_settings", schoolId),
                {
                    schoolId,
                    minAverageToPromote: Number(draft.minAverageToPromote),
                    minSubjectPassingGrade: Number(draft.minSubjectPassingGrade),
                    maxSubjectFailsForPromotion: Math.round(Number(draft.maxSubjectFailsForPromotion)),
                    minAmountPaidForDeliberation: Number(draft.minAmountPaidForDeliberation),
                    requireZeroBalanceForDeliberation: Boolean(draft.requireZeroBalanceForDeliberation),
                    minAverageForSecondSessionChance: Number(draft.minAverageForSecondSessionChance),
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
        } catch (err) {
            console.error(err);
            alert(err instanceof Error ? err.message : "Erreur à l’enregistrement");
        } finally {
            setSaving(false);
        }
    };

    const persistOutcomeDoc = useCallback(
        async (
            studentId: string,
            payload: {
                outcome: StudentDeliberationOutcomeId;
                computedOutcome: StudentDeliberationOutcomeId;
                useManualOverride: boolean;
                manualOverrideReason?: string | null;
                manualOverrideByUid?: string | null;
            }
        ) => {
            if (!canEditOutcomes || !user?.uid || !schoolId) return;
            const docId = studentDeliberationOutcomeDocId(schoolId, outcomeYear, studentId);
            const ref = doc(db, "student_deliberation_outcomes", docId);
            setSavingOutcomeStudentId(studentId);
            try {
                await setDoc(
                    ref,
                    {
                        schoolId,
                        schoolYear: outcomeYear,
                        studentId,
                        outcome: payload.outcome,
                        computedOutcome: payload.computedOutcome,
                        useManualOverride: payload.useManualOverride,
                        manualOverrideReason: payload.manualOverrideReason ?? null,
                        manualOverrideByUid: payload.manualOverrideByUid ?? null,
                        manualOverrideAt: payload.useManualOverride ? serverTimestamp() : null,
                        updatedAt: serverTimestamp(),
                    },
                    { merge: true }
                );
            } catch (err) {
                console.error(err);
                alert(err instanceof Error ? err.message : "Erreur à l’enregistrement du résultat");
            } finally {
                setSavingOutcomeStudentId(null);
            }
        },
        [canEditOutcomes, user?.uid, schoolId, outcomeYear]
    );

    const runRecalculateAll = useCallback(async () => {
        if (!canEditOutcomes || !user?.uid || !schoolId) return;
        setRecalculating(true);
        try {
            for (const row of studentRowsResultats) {
                const docState = outcomeByStudent[row.id];
                const computed = computeDeliberationOutcome({
                    settings,
                    paymentOk: row.paymentOk,
                    gradesByPeriod: gradesByStudent[row.id] || {},
                    secondSessionSubjectGrades: secondSessionByStudent[row.id],
                });
                const useOvr = docState?.useManualOverride === true;
                const effective = useOvr ? docState!.outcome : computed;
                await persistOutcomeDoc(row.id, {
                    outcome: effective,
                    computedOutcome: computed,
                    useManualOverride: useOvr,
                    manualOverrideReason: useOvr ? (docState?.manualOverrideReason ?? null) : null,
                    manualOverrideByUid: useOvr ? user.uid : null,
                });
            }
        } finally {
            setRecalculating(false);
        }
    }, [
        canEditOutcomes,
        user?.uid,
        schoolId,
        studentRowsResultats,
        outcomeByStudent,
        settings,
        gradesByStudent,
        secondSessionByStudent,
        persistOutcomeDoc,
    ]);

    const applyManualOverride = useCallback(
        async (studentId: string, newOutcome: StudentDeliberationOutcomeId, reason: string) => {
            const stu = students.find((s) => s.id === studentId);
            if (!stu) return;
            const pay = studentMeetsDeliberationPaymentRules(stu, settings);
            const computed = computeDeliberationOutcome({
                settings,
                paymentOk: pay.ok,
                gradesByPeriod: gradesByStudent[studentId] || {},
                secondSessionSubjectGrades: secondSessionByStudent[studentId],
            });
            await persistOutcomeDoc(studentId, {
                outcome: newOutcome,
                computedOutcome: computed,
                useManualOverride: true,
                manualOverrideReason: reason.trim() || "Dérogation",
                manualOverrideByUid: user?.uid ?? null,
            });
        },
        [settings, students, gradesByStudent, secondSessionByStudent, persistOutcomeDoc, user?.uid]
    );

    const clearManualOverride = useCallback(
        async (studentId: string) => {
            const computed = computeDeliberationOutcome({
                settings,
                paymentOk: studentMeetsDeliberationPaymentRules(
                    students.find((s) => s.id === studentId)!,
                    settings
                ).ok,
                gradesByPeriod: gradesByStudent[studentId] || {},
                secondSessionSubjectGrades: secondSessionByStudent[studentId],
            });
            await persistOutcomeDoc(studentId, {
                outcome: computed,
                computedOutcome: computed,
                useManualOverride: false,
                manualOverrideReason: null,
                manualOverrideByUid: null,
            });
        },
        [settings, students, gradesByStudent, secondSessionByStudent, persistOutcomeDoc]
    );

    const saveSecondSessionGrades = useCallback(
        async (studentId: string) => {
            if (!canEditOutcomes || !user?.uid || !schoolId) return;
            const draft = ssDraft[studentId] ?? {};
            const subjectGrades: Record<string, number> = {};
            for (const [k, v] of Object.entries(draft)) {
                const n = parseFloat(v);
                if (v.trim() !== "" && Number.isFinite(n)) subjectGrades[k] = n;
            }
            const ref = doc(db, "grades_second_session", gradesSecondSessionDocId(schoolId, outcomeYear, studentId));
            setSavingOutcomeStudentId(studentId);
            try {
                if (Object.keys(subjectGrades).length === 0) {
                    await deleteDoc(ref);
                } else {
                    const stu = students.find((s) => s.id === studentId);
                    await setDoc(
                        ref,
                        {
                            schoolId,
                            schoolYear: outcomeYear,
                            studentId,
                            className: stu?.className ?? "",
                            subjectGrades,
                            updatedAt: serverTimestamp(),
                            updatedByUid: user.uid,
                        },
                        { merge: true }
                    );
                }
            } catch (e) {
                console.error(e);
                alert("Erreur enregistrement 2ᵉ session");
            } finally {
                setSavingOutcomeStudentId(null);
            }
        },
        [canEditOutcomes, user?.uid, schoolId, outcomeYear, ssDraft, students]
    );

    const openSsEditor = useCallback(
        (studentId: string) => {
            setExpandedSsStudentId((id) => (id === studentId ? null : studentId));
            const existing = secondSessionByStudent[studentId] || {};
            const byPeriod = gradesByStudent[studentId] || {};
            const annual = buildAnnualSubjectAverages(byPeriod);
            const keys = new Set([...Object.keys(annual), ...Object.keys(existing)]);
            const draft: Record<string, string> = {};
            keys.forEach((k) => {
                draft[k] = existing[k] != null && Number.isFinite(existing[k]) ? String(existing[k]) : "";
            });
            setSsDraft((prev) => ({ ...prev, [studentId]: draft }));
        },
        [secondSessionByStudent, gradesByStudent]
    );

    const updateSsDraftCell = useCallback((studentId: string, subject: string, value: string) => {
        setSsDraft((prev) => ({
            ...prev,
            [studentId]: { ...(prev[studentId] || {}), [subject]: value },
        }));
    }, []);

    if (!user) return null;

    if (!allowedHere) {
        return (
            <div className="p-8 text-center text-slate-400">
                <p>Accès réservé au personnel de l’établissement.</p>
                <Link href="/dashboard" className="mt-4 inline-block text-amber-400 hover:underline text-sm font-bold">
                    Retour
                </Link>
            </div>
        );
    }

    const tabs: { k: TabKey; label: string }[] = [
        { k: "regles", label: "Paramètres" },
        { k: "apercu", label: "Aperçu paiements" },
        { k: "resultats", label: "Résultats fin d’année" },
    ];

    return (
        <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500">
            <div>
                <div className="flex items-center gap-3 text-amber-400 mb-2">
                    <Gavel className="w-8 h-8" />
                    <span className="text-[10px] font-black uppercase tracking-[0.2em]">Vie scolaire</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">Délibération & passage</h1>
                <p className="text-slate-400 text-sm mt-2 max-w-2xl">
                    Règles, éligibilité financière, puis <strong>verdict calculé automatiquement</strong> (moyenne annuelle
                    sur toutes les périodes + notes de 2ᵉ session). Dérogation manuelle possible.{" "}
                    {isAdminEcole ? (
                        <span className="text-amber-200/90">
                            <strong>Admin école</strong> : synthèse dans « Résultats fin d’année ».
                        </span>
                    ) : null}
                </p>
            </div>

            <div className="flex flex-wrap gap-2 p-1 rounded-2xl bg-slate-900/60 border border-white/[0.06] w-fit max-w-full">
                {tabs.map(({ k, label }) => (
                    <button
                        key={k}
                        type="button"
                        onClick={() => setTab(k)}
                        className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-widest transition-colors ${
                            tab === k ? "bg-amber-500 text-slate-900" : "text-slate-400 hover:text-white"
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {tab === "regles" ? (
                <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-5"
                >
                    {loadingSettings ? (
                        <div className="flex items-center gap-2 text-slate-500 py-12 justify-center">
                            <Loader2 className="w-5 h-5 animate-spin" />
                            Chargement…
                        </div>
                    ) : (
                        <form onSubmit={handleSave} className="space-y-5">
                            <p className="text-xs text-slate-500 px-1">
                                La moyenne annuelle est calculée par matière (moyenne des notes sur toutes les périodes enregistrées), puis moyenne simple entre matières. Configurez ci-dessous les conditions de chaque verdict.
                            </p>

                            {/* ── Verdict 1 : Passage direct ── */}
                            <div className="rounded-[1.5rem] border border-green-500/25 bg-green-500/5 p-5 space-y-4">
                                <div className="flex items-center gap-3">
                                    <span className="w-7 h-7 rounded-full bg-green-500/20 border border-green-500/30 flex items-center justify-center text-green-400 font-black text-sm">1</span>
                                    <div>
                                        <p className="text-green-400 font-black text-sm uppercase tracking-wider">Passage en classe supérieure — direct</p>
                                        <p className="text-slate-400 text-xs mt-0.5">Sans autre condition. Décision définitive.</p>
                                    </div>
                                </div>
                                <p className="text-xs text-slate-500 italic">
                                    Condition : moyenne annuelle ≥ <strong className="text-white">{draft.minAverageToPromote}/20</strong> ET max{" "}
                                    <strong className="text-white">{draft.maxSubjectFailsForPromotion}</strong> matière(s) sous{" "}
                                    <strong className="text-white">{draft.minSubjectPassingGrade}/20</strong> ET paiement OK.
                                </p>
                                <div className="grid sm:grid-cols-3 gap-4">
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Moyenne min. pour passer (/20)
                                        <input type="number" step="0.5" min={0} max={20}
                                            value={draft.minAverageToPromote}
                                            onChange={(e) => setDraft((d) => ({ ...d, minAverageToPromote: Number(e.target.value) }))}
                                            disabled={!canEdit}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold disabled:opacity-50"
                                        />
                                    </label>
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Note min. par matière (/20)
                                        <input type="number" step="0.5" min={0} max={20}
                                            value={draft.minSubjectPassingGrade}
                                            onChange={(e) => setDraft((d) => ({ ...d, minSubjectPassingGrade: Number(e.target.value) }))}
                                            disabled={!canEdit}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold disabled:opacity-50"
                                        />
                                    </label>
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Max. matières sous la note min.
                                        <input type="number" min={0} max={50}
                                            value={draft.maxSubjectFailsForPromotion}
                                            onChange={(e) => setDraft((d) => ({ ...d, maxSubjectFailsForPromotion: Math.round(Number(e.target.value)) }))}
                                            disabled={!canEdit}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold disabled:opacity-50"
                                        />
                                    </label>
                                </div>
                            </div>

                            {/* ── Verdict 2 : Deuxième session ── */}
                            <div className="rounded-[1.5rem] border border-amber-500/25 bg-amber-500/5 p-5 space-y-4">
                                <div className="flex items-center gap-3">
                                    <span className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-sm">2</span>
                                    <div>
                                        <p className="text-amber-400 font-black text-sm uppercase tracking-wider">Deuxième session / réévaluation</p>
                                        <p className="text-slate-400 text-xs mt-0.5">Encore une chance avant la décision finale.</p>
                                    </div>
                                </div>
                                <p className="text-xs text-slate-500 italic">
                                    Condition : moyenne annuelle entre <strong className="text-white">{draft.minAverageForSecondSessionChance}/20</strong> et{" "}
                                    <strong className="text-white">{draft.minAverageToPromote}/20</strong> (ne satisfait pas encore les critères du verdict 1) ET paiement OK.
                                </p>
                                <div className="grid sm:grid-cols-2 gap-4">
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Seuil minimum pour avoir droit à la 2ᵉ session (/20)
                                        <input type="number" step="0.5" min={0} max={20}
                                            value={draft.minAverageForSecondSessionChance}
                                            onChange={(e) => setDraft((d) => ({ ...d, minAverageForSecondSessionChance: Number(e.target.value) }))}
                                            disabled={!canEdit}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold disabled:opacity-50"
                                        />
                                        <span className="text-[9px] text-slate-600 mt-1 block font-normal normal-case">
                                            En dessous de ce seuil → redoublement direct (verdict 4). Au-dessus → 2ᵉ session.
                                        </span>
                                    </label>
                                    <div className="flex items-center">
                                        <p className="text-xs text-slate-500 italic">
                                            Le seuil supérieur de la 2ᵉ session est automatiquement la moyenne min. de promotion (<strong className="text-white">{draft.minAverageToPromote}/20</strong>) définie au verdict 1.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* ── Verdict 3 : Redoublement après 2e session ── */}
                            <div className="rounded-[1.5rem] border border-blue-500/25 bg-blue-500/5 p-5 space-y-3">
                                <div className="flex items-center gap-3">
                                    <span className="w-7 h-7 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400 font-black text-sm">3</span>
                                    <div>
                                        <p className="text-blue-400 font-black text-sm uppercase tracking-wider">Redoublement après 2ᵉ session</p>
                                        <p className="text-slate-400 text-xs mt-0.5">Reprend la classe malgré la réévaluation.</p>
                                    </div>
                                </div>
                                <p className="text-xs text-slate-500 italic">
                                    Condition : a subi la 2ᵉ session (verdict 2) mais les notes de 2ᵉ session ne satisfont toujours pas les critères du verdict 1.{" "}
                                    <strong className="text-white">Verdict calculé automatiquement</strong> — aucun seuil supplémentaire à configurer.
                                </p>
                            </div>

                            {/* ── Verdict 4 : Redoublement direct ── */}
                            <div className="rounded-[1.5rem] border border-red-500/25 bg-red-500/5 p-5 space-y-4">
                                <div className="flex items-center gap-3">
                                    <span className="w-7 h-7 rounded-full bg-red-500/20 border border-red-500/30 flex items-center justify-center text-red-400 font-black text-sm">4</span>
                                    <div>
                                        <p className="text-red-400 font-black text-sm uppercase tracking-wider">Redoublement direct — sans 2ᵉ session</p>
                                        <p className="text-slate-400 text-xs mt-0.5">Reprend la classe immédiatement. Aucune chance de réévaluation.</p>
                                    </div>
                                </div>
                                <p className="text-xs text-slate-500 italic">
                                    Condition : moyenne annuelle &lt; <strong className="text-white">{draft.minAverageForSecondSessionChance}/20</strong>{" "}
                                    OU paiement insuffisant (montant payé &lt; <strong className="text-white">{draft.minAmountPaidForDeliberation}</strong>
                                    {draft.requireZeroBalanceForDeliberation ? " ou solde non soldé" : ""}).
                                </p>
                                <div className="grid sm:grid-cols-2 gap-4">
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Somme minimale déjà payée (éligibilité délibération)
                                        <input type="number" min={0} step="1"
                                            value={draft.minAmountPaidForDeliberation}
                                            onChange={(e) => setDraft((d) => ({ ...d, minAmountPaidForDeliberation: Number(e.target.value) }))}
                                            disabled={!canEdit}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold disabled:opacity-50"
                                        />
                                        <span className="text-[9px] text-slate-600 mt-1 block font-normal normal-case">
                                            Si l&apos;élève n&apos;a pas atteint ce montant, il est orienté vers le redoublement direct.
                                        </span>
                                    </label>
                                    <div className="flex flex-col gap-3 pt-5">
                                        <span className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Solde zéro requis</span>
                                        <label className="flex items-center gap-3 cursor-pointer select-none">
                                            <input type="checkbox"
                                                checked={draft.requireZeroBalanceForDeliberation}
                                                onChange={(e) => setDraft((d) => ({ ...d, requireZeroBalanceForDeliberation: e.target.checked }))}
                                                disabled={!canEdit}
                                                className="w-4 h-4 rounded border-white/20 accent-amber-500"
                                            />
                                            <span className="text-sm text-slate-200 font-medium">
                                                Exiger que la scolarité soit entièrement soldée
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            </div>

                            {/* Bouton / message */}
                            {canEdit ? (
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-xs uppercase tracking-widest px-6 py-3 rounded-xl disabled:opacity-50"
                                >
                                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                    Enregistrer les paramètres
                                </button>
                            ) : (
                                <p className="text-xs text-slate-500 px-1">
                                    Paramètres modifiables par le <strong>préfet des études</strong> et le <strong>secrétaire</strong>.
                                </p>
                            )}
                        </form>
                    )}
                </motion.div>
            ) : tab === "apercu" ? (
                <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-[1.5rem] border border-white/[0.06] bg-slate-900/40 backdrop-blur-xl overflow-hidden"
                >
                    <div className="px-6 py-4 border-b border-white/[0.06] flex items-center gap-2 text-slate-300">
                        <Users className="w-5 h-5 text-amber-400" />
                        <span className="text-sm font-bold">Élèves — respect des règles de paiement pour la délibération</span>
                    </div>
                    {loadingStudents ? (
                        <div className="flex items-center justify-center gap-2 text-slate-500 py-16">
                            <Loader2 className="w-5 h-5 animate-spin" />
                            Chargement…
                        </div>
                    ) : paymentPreview.length === 0 ? (
                        <p className="text-slate-500 text-sm py-12 text-center">Aucun élève inscrit.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead>
                                    <tr className="text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-white/[0.06]">
                                        <th className="px-4 py-3">Élève</th>
                                        <th className="px-4 py-3">Classe</th>
                                        <th className="px-4 py-3">Payé</th>
                                        <th className="px-4 py-3">Reste</th>
                                        <th className="px-4 py-3">Liste délibération</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paymentPreview.map((row) => (
                                        <tr
                                            key={row.id}
                                            className="border-b border-white/[0.04] text-slate-200 hover:bg-white/[0.03]"
                                        >
                                            <td className="px-4 py-3 font-medium text-white">{row.name}</td>
                                            <td className="px-4 py-3 text-slate-400">{row.className || "—"}</td>
                                            <td className="px-4 py-3 tabular-nums">{row.amountPaid.toFixed(2)}</td>
                                            <td className="px-4 py-3 tabular-nums text-slate-400">
                                                {row.amountRemaining.toFixed(2)}
                                            </td>
                                            <td className="px-4 py-3">
                                                {row.paymentOk ? (
                                                    <span className="text-emerald-400 font-bold text-xs uppercase">Oui</span>
                                                ) : (
                                                    <div>
                                                        <span className="text-red-400 font-bold text-xs uppercase">Non</span>
                                                        <p className="text-[10px] text-slate-500 mt-1 max-w-xs">
                                                            {row.paymentReasons.join(" · ")}
                                                        </p>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </motion.div>
            ) : (
                <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-6"
                >
                    <div className="rounded-[1.5rem] border border-amber-500/20 bg-amber-500/5 px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                        <div className="flex items-start gap-3">
                            <GraduationCap className="w-8 h-8 text-amber-400 shrink-0 mt-0.5" />
                            <div>
                                <p className="text-sm font-black text-white uppercase tracking-wide">
                                    Synthèse fin d’année — calcul automatique
                                </p>
                                <p className="text-xs text-slate-400 mt-1">
                                    Moyenne annuelle = toutes les périodes des bulletins (filtrées par{" "}
                                    <code className="text-slate-500">schoolYear</code> sur chaque document note si renseigné,
                                    sinon toutes les notes de l’élève). Saisissez les notes de 2ᵉ session puis{" "}
                                    <strong>Recalculer tout</strong>.
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                            <label className="flex flex-col gap-1 text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                Année scolaire
                                <input
                                    type="text"
                                    value={outcomeYear}
                                    onChange={(e) => setOutcomeYear(e.target.value.trim())}
                                    className="bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-white text-sm font-bold min-w-[9rem]"
                                />
                            </label>
                            {canEditOutcomes ? (
                                <button
                                    type="button"
                                    disabled={recalculating || loadingStudents}
                                    onClick={() => void runRecalculateAll()}
                                    className="inline-flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-xs uppercase tracking-widest px-4 py-2.5 rounded-xl disabled:opacity-50"
                                >
                                    {recalculating ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Calculator className="w-4 h-4" />
                                    )}
                                    Recalculer tout
                                </button>
                            ) : null}
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {STUDENT_DELIBERATION_OUTCOME_IDS.map((id) => (
                            <div
                                key={id}
                                className="rounded-xl border border-white/[0.08] bg-slate-900/50 px-3 py-2 text-xs"
                            >
                                <span className="text-slate-500 block text-[9px] font-black uppercase tracking-wider">
                                    {STUDENT_DELIBERATION_OUTCOME_LABELS[id].title}
                                </span>
                                <span className="text-lg font-black text-amber-300 tabular-nums">{outcomeSummary[id]}</span>
                            </div>
                        ))}
                    </div>

                    <div className="rounded-[1.5rem] border border-white/[0.06] bg-slate-900/40 backdrop-blur-xl overflow-hidden">
                        <div className="px-6 py-4 border-b border-white/[0.06]">
                            <span className="text-sm font-bold text-slate-200">Détail par élève</span>
                            {!canEditOutcomes ? (
                                <p className="text-[10px] text-slate-500 mt-1 uppercase font-bold">
                                    Lecture seule — saisie : préfet, secrétaire ou admin école
                                </p>
                            ) : null}
                        </div>
                        {loadingStudents ? (
                            <div className="flex items-center justify-center gap-2 text-slate-500 py-16">
                                <Loader2 className="w-5 h-5 animate-spin" />
                                Chargement…
                            </div>
                        ) : studentRowsResultats.length === 0 ? (
                            <p className="text-slate-500 text-sm py-12 text-center">Aucun élève inscrit.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm min-w-[900px]">
                                    <thead>
                                        <tr className="text-[10px] font-black uppercase tracking-widest text-slate-500 border-b border-white/[0.06]">
                                            <th className="px-3 py-3">Élève</th>
                                            <th className="px-3 py-3">Classe</th>
                                            <th className="px-3 py-3">Moy. ann.</th>
                                            <th className="px-3 py-3">Matières &lt; seuil</th>
                                            <th className="px-3 py-3">Paiement</th>
                                            <th className="px-3 py-3">Calcul auto</th>
                                            <th className="px-3 py-3">Verdict</th>
                                            <th className="px-3 py-3">2ᵉ sess.</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {studentRowsResultats.map((row) => {
                                            const ovr = row.docState?.useManualOverride;
                                            const showSs = expandedSsStudentId === row.id;
                                            return (
                                                <Fragment key={row.id}>
                                                    <tr className="border-b border-white/[0.04] text-slate-200 hover:bg-white/[0.03] align-top">
                                                        <td className="px-3 py-3 font-medium text-white">{row.name}</td>
                                                        <td className="px-3 py-3 text-slate-400">{row.className || "—"}</td>
                                                        <td className="px-3 py-3 tabular-nums text-amber-200/90">
                                                            {Number.isFinite(row.annualAvg)
                                                                ? row.annualAvg.toFixed(2)
                                                                : "—"}
                                                            <span className="text-slate-600"> /20</span>
                                                        </td>
                                                        <td className="px-3 py-3 tabular-nums">{row.failCount}</td>
                                                        <td className="px-3 py-3">
                                                            {row.paymentOk ? (
                                                                <span className="text-emerald-400 text-xs font-bold">OK</span>
                                                            ) : (
                                                                <span className="text-red-400 text-xs font-bold">Non</span>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-3 text-xs">
                                                            <span className="text-slate-300">
                                                                {
                                                                    STUDENT_DELIBERATION_OUTCOME_LABELS[row.computedLive]
                                                                        .title
                                                                }
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            <div
                                                                className={`text-xs font-bold ${
                                                                    ovr ? "text-amber-300" : "text-white"
                                                                }`}
                                                            >
                                                                {STUDENT_DELIBERATION_OUTCOME_LABELS[row.effective].title}
                                                            </div>
                                                            {ovr ? (
                                                                <p className="text-[9px] text-amber-200/70 mt-0.5">
                                                                    Dérogation
                                                                    {row.docState?.manualOverrideReason
                                                                        ? ` — ${row.docState.manualOverrideReason}`
                                                                        : ""}
                                                                </p>
                                                            ) : null}
                                                            {canEditOutcomes ? (
                                                                <div className="mt-2 space-y-2">
                                                                    {!ovr ? (
                                                                        <>
                                                                            <select
                                                                                className="w-full bg-slate-950 border border-white/10 rounded-lg px-2 py-1 text-[10px] text-white"
                                                                                defaultValue=""
                                                                                id={`ovr-${row.id}`}
                                                                                onChange={(e) => {
                                                                                    const v = e.target.value as
                                                                                        | StudentDeliberationOutcomeId
                                                                                        | "";
                                                                                    if (!v) return;
                                                                                    const reason = window.prompt(
                                                                                        "Motif de la dérogation (obligatoire) :",
                                                                                        ""
                                                                                    );
                                                                                    if (reason == null) {
                                                                                        e.target.value = "";
                                                                                        return;
                                                                                    }
                                                                                    void applyManualOverride(
                                                                                        row.id,
                                                                                        v,
                                                                                        reason
                                                                                    );
                                                                                    e.target.value = "";
                                                                                }}
                                                                            >
                                                                                <option value="">Forcer un verdict…</option>
                                                                                {STUDENT_DELIBERATION_OUTCOME_IDS.map(
                                                                                    (id) => (
                                                                                        <option key={id} value={id}>
                                                                                            {
                                                                                                STUDENT_DELIBERATION_OUTCOME_LABELS[
                                                                                                    id
                                                                                                ].title
                                                                                            }
                                                                                        </option>
                                                                                    )
                                                                                )}
                                                                            </select>
                                                                        </>
                                                                    ) : (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => void clearManualOverride(row.id)}
                                                                            className="text-[10px] font-bold text-sky-400 hover:underline"
                                                                        >
                                                                            Reprendre le calcul auto
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            ) : null}
                                                        </td>
                                                        <td className="px-3 py-3">
                                                            {canEditOutcomes ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openSsEditor(row.id)}
                                                                    className="flex items-center gap-1 text-[10px] font-black uppercase text-amber-400 hover:text-amber-300"
                                                                >
                                                                    <ChevronDown
                                                                        className={`w-3 h-3 transition-transform ${
                                                                            showSs ? "rotate-180" : ""
                                                                        }`}
                                                                    />
                                                                    Notes
                                                                </button>
                                                            ) : (
                                                                <span className="text-[10px] text-slate-500">
                                                                    {Object.keys(secondSessionByStudent[row.id] || {})
                                                                        .length
                                                                        ? "Renseigné"
                                                                    : "—"}
                                                                </span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {showSs && canEditOutcomes ? (
                                                        <tr key={`${row.id}-ss`} className="bg-slate-950/50">
                                                            <td colSpan={8} className="px-4 py-4">
                                                                <p className="text-[10px] font-black uppercase text-slate-500 mb-3">
                                                                    Notes de 2ᵉ session — {row.name}
                                                                </p>
                                                                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                                                                    {Object.keys(ssDraft[row.id] || {}).map((sub) => (
                                                                        <label
                                                                            key={sub}
                                                                            className="text-[10px] text-slate-500 font-bold block"
                                                                        >
                                                                            {sub}
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                max={20}
                                                                                step={0.5}
                                                                                value={ssDraft[row.id]?.[sub] ?? ""}
                                                                                onChange={(e) =>
                                                                                    updateSsDraftCell(
                                                                                        row.id,
                                                                                        sub,
                                                                                        e.target.value
                                                                                    )
                                                                                }
                                                                                className="mt-1 w-full bg-slate-900 border border-white/10 rounded-lg px-2 py-1.5 text-white text-sm"
                                                                            />
                                                                        </label>
                                                                    ))}
                                                                </div>
                                                                <div className="flex gap-2 mt-4">
                                                                    <button
                                                                        type="button"
                                                                        disabled={savingOutcomeStudentId === row.id}
                                                                        onClick={() => void saveSecondSessionGrades(row.id)}
                                                                        className="bg-amber-500 text-slate-900 text-[10px] font-black uppercase px-4 py-2 rounded-lg disabled:opacity-50"
                                                                    >
                                                                        Enregistrer 2ᵉ session
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => void runRecalculateAll()}
                                                                        className="text-[10px] font-bold text-slate-400 underline"
                                                                    >
                                                                        Puis recalculer tout
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    ) : null}
                                                </Fragment>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </motion.div>
            )}
        </div>
    );
}
