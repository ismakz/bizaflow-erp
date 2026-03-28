"use client";

import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import { getLevelLabel, RDC_LEVEL_IDS, getSubjectsForLevel, getLevelConfig } from "@/config/subjectTemplates";
import { collection, addDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where, updateDoc } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
    Layers,
    GraduationCap,
    FileText,
    Plus,
    CheckCircle2,
    AlertTriangle,
    Receipt,
    Building,
} from "lucide-react";

type TabKey = "classes" | "niveaux" | "structures";

export default function SetupScolairePage() {
    const { profile: user } = useAuth();
    const router = useRouter();

    const roleLC = (user?.role as string | undefined)?.toLowerCase() || "";
    const canAccess = useMemo(
        () => roleLC === "admin_ecole" || roleLC === "comptable" || roleLC === "secrétaire",
        [roleLC]
    );
    const canEdit = canAccess;

    const [activeTab, setActiveTab] = useState<TabKey>("classes");

    // Tab 2 selection (school-level)
    const [selectedLevel, setSelectedLevel] = useState<string>(RDC_LEVEL_IDS[0]);

    // Tab 1 selection (per-class)
    const [newClassLevel, setNewClassLevel] = useState<string>(RDC_LEVEL_IDS[0]);
    const [newClassStructureId, setNewClassStructureId] = useState<string>("");

    // Tab 1 (class creation)
    const [newClassName, setNewClassName] = useState("");

    const [classes, setClasses] = useState<{ id: string; name: string; level?: string }[]>([]);
    const [structures, setStructures] = useState<any[]>([]);
    const [structureSubjects, setStructureSubjects] = useState<any[]>([]);
    const schoolId = (user as any)?.schoolId || user?.uid;

    // Tab 2 validation
    const [isValidating, setIsValidating] = useState(false);
    const [validationError, setValidationError] = useState<string | null>(null);
    const [validationOk, setValidationOk] = useState(false);

    // Load existing classes for Tab 1 feedback.
    useEffect(() => {
        if (!user || !schoolId || !canAccess) return;
        const q = query(collection(db, "school_classes"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) => setClasses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
            console.error
        );
        return () => unsub();
    }, [user, schoolId, canAccess]);

    // Load structures + structure subject maxima for the secretary UI.
    useEffect(() => {
        if (!user || !schoolId || !canAccess) return;
        const qStructures = query(collection(db, "school_pedagogical_structures"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            qStructures,
            (snap) => setStructures(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
            console.error
        );

        const qStructSubs = query(collection(db, "school_structure_subjects"), where("schoolId", "==", schoolId));
        const unsub2 = onSnapshot(
            qStructSubs,
            (snap) => setStructureSubjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
            console.error
        );

        return () => {
            unsub();
            unsub2();
        };
    }, [user, schoolId, canAccess]);

    // When selecting a structure for a new class, align the RDC level automatically.
    useEffect(() => {
        if (!newClassStructureId) return;
        const st = structures.find((s) => s.id === newClassStructureId);
        if (st?.baseLevel) setNewClassLevel(st.baseLevel);
    }, [newClassStructureId, structures]);

    // If can't access, send to /dashboard (keep it simple, no loops)
    useEffect(() => {
        if (!user || canAccess) return;
        router.replace("/dashboard/school");
    }, [user, canAccess, router]);

    const levelConfig = useMemo(() => getLevelConfig(selectedLevel), [selectedLevel]);

    // ---------------------------
    // Structures pédagogiques
    // ---------------------------
    const [structureName, setStructureName] = useState("");
    const [structureBaseLevel, setStructureBaseLevel] = useState<string>(RDC_LEVEL_IDS[0]);
    const [structureClassIds, setStructureClassIds] = useState<string[]>([]);
    const [structureSubjectMaxPoints, setStructureSubjectMaxPoints] = useState<Record<string, number>>({});
    const [editingStructureId, setEditingStructureId] = useState<string | null>(null);

    const subjectsForStructureBase = useMemo(
        () => getSubjectsForLevel(structureBaseLevel) ?? [],
        [structureBaseLevel]
    );

    // Initialize subject maxima when base level changes (unless editing an existing structure).
    useEffect(() => {
        if (editingStructureId) return;
        const init: Record<string, number> = {};
        subjectsForStructureBase.forEach((s) => {
            init[s.id] = s.maxPoints;
        });
        setStructureSubjectMaxPoints(init);
    }, [subjectsForStructureBase, editingStructureId]);

    // When editing, keep maxima in sync with Firestore (ex: if data arrives after opening editor).
    useEffect(() => {
        if (!editingStructureId) return;
        const baseSubjects = getSubjectsForLevel(structureBaseLevel) ?? [];
        const structSubs = structureSubjects.filter((ss) => ss.structureId === editingStructureId);
        const bySubjectId = new Map<string, any>(structSubs.map((ss) => [ss.subjectId, ss]));
        const init: Record<string, number> = {};
        baseSubjects.forEach((s) => {
            init[s.id] = bySubjectId.get(s.id)?.maxPoints ?? s.maxPoints;
        });
        setStructureSubjectMaxPoints(init);
    }, [editingStructureId, structureBaseLevel, structureSubjects]);

    const startEditStructure = (structureId: string) => {
        const st = structures.find((x) => x.id === structureId);
        if (!st) return;
        setEditingStructureId(structureId);
        setStructureName(st.name ?? "");
        const baseLevel = st.baseLevel ?? RDC_LEVEL_IDS[0];
        setStructureBaseLevel(baseLevel);
        setStructureClassIds(Array.isArray(st.classIds) ? st.classIds : []);

        const init: Record<string, number> = {};
        const structSubs = structureSubjects.filter((ss) => ss.structureId === structureId);
        const bySubjectId = new Map<string, any>(structSubs.map((ss) => [ss.subjectId, ss]));
        const baseSubjects = getSubjectsForLevel(baseLevel) ?? [];
        baseSubjects.forEach((s) => {
            init[s.id] = bySubjectId.get(s.id)?.maxPoints ?? s.maxPoints;
        });
        setStructureSubjectMaxPoints(init);
    };

    const toggleClassId = (id: string) => {
        setStructureClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const handleSaveStructure = async () => {
        if (!schoolId) return;
        const name = structureName.trim();
        if (!name) return;

        setValidationError(null);
        setValidationOk(false);
        setIsValidating(true);
        try {
            // Ensure global school subjects exist for the base level (for staff assignments).
            const baseSubjects = getSubjectsForLevel(structureBaseLevel) ?? [];
            for (const s of baseSubjects) {
                await setDoc(
                    doc(db, "school_subjects", s.id),
                    {
                        schoolId,
                        name: s.name,
                        weight: s.weight ?? 1,
                        maxPoints: s.maxPoints,
                        level: structureBaseLevel,
                        domainId: s.domainId ?? null,
                        subGroup: s.subGroup ?? null,
                        subjectId: s.id,
                        createdAt: serverTimestamp(),
                    },
                    { merge: true }
                );
            }

            let structureIdFinal = editingStructureId;
            if (!structureIdFinal) {
                const created = await addDoc(collection(db, "school_pedagogical_structures"), {
                    schoolId,
                    name,
                    baseLevel: structureBaseLevel,
                    classIds: structureClassIds,
                    createdAt: serverTimestamp(),
                });
                structureIdFinal = created.id;
            } else {
                await updateDoc(doc(db, "school_pedagogical_structures", structureIdFinal), {
                    name,
                    baseLevel: structureBaseLevel,
                    classIds: structureClassIds,
                    updatedAt: serverTimestamp(),
                });
            }

            // Link classes to this structure
            for (const cid of structureClassIds) {
                await updateDoc(doc(db, "school_classes", cid), {
                    structureId: structureIdFinal,
                    level: structureBaseLevel,
                    updatedAt: serverTimestamp(),
                }).catch(async () => {
                    // If class was deleted, ignore.
                });
            }

            // Upsert structure subject maxima
            for (const s of baseSubjects) {
                const max = typeof structureSubjectMaxPoints[s.id] === "number" ? structureSubjectMaxPoints[s.id] : s.maxPoints;
                await setDoc(
                    doc(db, "school_structure_subjects", `${structureIdFinal}__${s.id}`),
                    {
                        schoolId,
                        structureId: structureIdFinal,
                        subjectId: s.id,
                        name: s.name,
                        weight: s.weight ?? 1,
                        maxPoints: max,
                        journalMaxPoints: max,
                        examMaxPoints: max,
                        domainId: s.domainId ?? null,
                        subGroup: s.subGroup ?? null,
                        createdAt: serverTimestamp(),
                    },
                    { merge: true }
                );
            }

            setValidationOk(true);
            setTimeout(() => setValidationOk(false), 3000);
            setEditingStructureId(structureIdFinal);
        } catch (e: any) {
            console.error(e);
            setValidationError(e?.message || "Erreur lors de l'enregistrement de la structure.");
        } finally {
            setIsValidating(false);
        }
    };

    // Keep tab 1 default aligned with tab 2 (users can still change it manually in the dropdown).
    useEffect(() => {
        setNewClassLevel(selectedLevel);
    }, [selectedLevel]);

    const handleAddClass = async () => {
        if (!schoolId) return;
        const name = newClassName.trim();
        if (!name) return;

        await (async () => {
            // Auto-link subjects for the chosen RDC level (creates/merges school_subjects).
            const subjects = getSubjectsForLevel(newClassLevel) ?? [];
            for (const s of subjects) {
                const subjectRef = doc(db, "school_subjects", s.id);
                await setDoc(
                    subjectRef,
                    {
                        schoolId,
                        name: s.name,
                        weight: s.weight ?? 1,
                        maxPoints: s.maxPoints,
                        level: newClassLevel,
                        domainId: s.domainId ?? null,
                        subGroup: s.subGroup ?? null,
                        subjectId: s.id,
                        createdAt: serverTimestamp(),
                    },
                    { merge: true }
                );
            }
        })();

        await addDoc(collection(db, "school_classes"), {
            schoolId,
            name,
            level: newClassLevel || undefined,
            structureId: newClassStructureId || undefined,
            createdAt: serverTimestamp(),
        });
        setNewClassName("");
        setNewClassStructureId("");
        setValidationOk(false);
    };

    const handleValidateStructure = async () => {
        if (!schoolId) return;
        if (!selectedLevel) return;

        setIsValidating(true);
        setValidationError(null);
        setValidationOk(false);
        try {
            const subjects = getSubjectsForLevel(selectedLevel) ?? [];
            // Create/merge subjects in school_subjects with stable ids = RDC subject ids.
            for (const s of subjects) {
                const subjectRef = doc(db, "school_subjects", s.id);
                await setDoc(
                    subjectRef,
                    {
                        schoolId,
                        name: s.name,
                        weight: s.weight ?? 1,
                        maxPoints: s.maxPoints,
                        // Extra metadata (safe for existing code):
                        level: selectedLevel,
                        domainId: s.domainId ?? null,
                        subGroup: s.subGroup ?? null,
                        subjectId: s.id,
                        createdAt: serverTimestamp(),
                    },
                    { merge: true }
                );
            }

            // Mark school structure validated (useful for future guards/UI).
            // Use dot-notation keys to safely merge nested objects.
            const schoolRef = doc(db, "schools", schoolId);
            await setDoc(
                schoolRef,
                {
                    schoolId,
                    rdcStructureValidated: true,
                    updatedAt: serverTimestamp(),
                    [`rdcValidatedLevels.${selectedLevel}`]: {
                        validatedAt: serverTimestamp(),
                        validatedBy: user?.uid || "",
                    },
                } as any,
                { merge: true }
            );

            setValidationOk(true);
            setTimeout(() => setValidationOk(false), 3000);
        } catch (e: any) {
            console.error(e);
            setValidationError(e?.message || "Erreur lors de la validation.");
        } finally {
            setIsValidating(false);
        }
    };

    if (!user) return null;
    if (!canAccess) return null;

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-amber-400" />
                        Dashboard
                        <span className="opacity-50">/</span>
                        Administration
                        <span className="opacity-50">/</span>
                        Setup Scolaire
                    </div>
                    <h1 className="mt-2 text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                        <Layers className="text-amber-500" />
                        Setup Scolaire
                    </h1>
                    <p className="text-slate-400 text-sm mt-1">Créez les classes, puis validez la structure RDC & matières.</p>
                </div>
            </div>

            {/* Tabs */}
            <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-2 overflow-x-auto">
                <div className="flex items-center gap-2 min-w-max">
                    <button
                        onClick={() => setActiveTab("classes")}
                        className={`relative px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                            activeTab === "classes" ? "text-white" : "text-slate-400 hover:text-slate-100"
                        }`}
                    >
                        {activeTab === "classes" && (
                            <motion.div
                                layoutId="tab-setup"
                                className="absolute inset-0 rounded-xl bg-amber-500/15 border border-amber-500/20 shadow-[0_0_18px_rgba(245,158,11,0.10)]"
                            />
                        )}
                        <span className="relative z-10 flex items-center gap-2">
                            <GraduationCap className="w-4 h-4 text-amber-400" />
                            Gestion des Classes
                        </span>
                    </button>

                    <button
                        onClick={() => setActiveTab("niveaux")}
                        className={`relative px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                            activeTab === "niveaux" ? "text-white" : "text-slate-400 hover:text-slate-100"
                        }`}
                    >
                        {activeTab === "niveaux" && (
                            <motion.div
                                layoutId="tab-setup"
                                className="absolute inset-0 rounded-xl bg-amber-500/15 border border-amber-500/20 shadow-[0_0_18px_rgba(245,158,11,0.10)]"
                            />
                        )}
                        <span className="relative z-10 flex items-center gap-2">
                            <FileText className="w-4 h-4 text-amber-400" />
                            Niveaux & Matières
                        </span>
                    </button>

                    <button
                        onClick={() => setActiveTab("structures")}
                        className={`relative px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
                            activeTab === "structures" ? "text-white" : "text-slate-400 hover:text-slate-100"
                        }`}
                    >
                        {activeTab === "structures" && (
                            <motion.div
                                layoutId="tab-setup"
                                className="absolute inset-0 rounded-xl bg-amber-500/15 border border-amber-500/20 shadow-[0_0_18px_rgba(245,158,11,0.10)]"
                            />
                        )}
                        <span className="relative z-10 flex items-center gap-2">
                            <Building className="w-4 h-4 text-amber-400" />
                            Structures pédagogiques
                        </span>
                    </button>
                </div>
            </div>

            <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-[2rem] p-6 shadow-2xl">
                {activeTab === "classes" && (
                    <AnimatePresence mode="wait">
                        <motion.div key="classes" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
                            <div className="flex flex-col lg:flex-row gap-8">
                                <div className="flex-1">
                                    <div className="flex items-center justify-between gap-4 mb-4">
                                        <div>
                                            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Classe</p>
                                            <h2 className="text-white font-black text-lg mt-2">Ajouter une classe</h2>
                                        </div>
                                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-full px-4 py-2 text-[10px] font-black uppercase tracking-widest text-amber-300">
                                            {newClassStructureId
                                                ? `Structure: ${structures.find((s) => s.id === newClassStructureId)?.name ?? "—"}`
                                                : `Niveau d'enseignement: ${getLevelLabel(newClassLevel)}`}
                                        </div>
                                    </div>

                                    <div className="space-y-4">
                                        <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                                                Structure pédagogique (optionnel)
                                            </label>
                                            <select
                                                value={newClassStructureId}
                                                onChange={(e) => {
                                                    const v = e.target.value;
                                                    setNewClassStructureId(v);
                                                    if (!v) setNewClassLevel(RDC_LEVEL_IDS[0]);
                                                }}
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold appearance-none cursor-pointer"
                                            >
                                                <option value="">Aucune (RDC standard)</option>
                                                {structures
                                                    .slice()
                                                    .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                                                    .map((s) => (
                                                        <option key={s.id} value={s.id}>
                                                            {s.name}
                                                        </option>
                                                    ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                                                Niveau d'enseignement
                                            </label>
                                            <select
                                                value={newClassLevel}
                                                onChange={(e) => setNewClassLevel(e.target.value)}
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold appearance-none cursor-pointer"
                                                disabled={!!newClassStructureId}
                                            >
                                                {RDC_LEVEL_IDS.map((id) => (
                                                    <option key={id} value={id}>
                                                        {getLevelLabel(id)}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                                                Nom de la classe
                                            </label>
                                            <input
                                                value={newClassName}
                                                onChange={(e) => setNewClassName(e.target.value)}
                                                placeholder="Ex: 7ème EB A, 6ème Primaire B"
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold"
                                            />
                                        </div>

                                        <div className="flex items-center gap-3">
                                            <button
                                                onClick={handleAddClass}
                                            disabled={!canEdit || !newClassName.trim()}
                                                className="bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/25 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-amber-500/10 disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
                                            >
                                                <Plus className="w-4 h-4" />
                                                Ajouter
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex-1">
                                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-3">Classes existantes</p>
                                    <div className="bg-[#0A192F]/40 border border-blue-900/20 rounded-[2rem] p-6 max-h-[320px] overflow-auto">
                                        {classes.length === 0 ? (
                                            <div className="text-slate-400 text-sm">Aucune classe enregistrée pour cette école.</div>
                                        ) : (
                                            <div className="space-y-3">
                                                {classes
                                                    .slice()
                                                    .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                                                    .map((c) => (
                                                        <div key={c.id} className="flex items-center justify-between gap-4 bg-white/5 border border-blue-900/10 rounded-xl px-5 py-4">
                                                            <div className="min-w-0">
                                                                <div className="text-white font-black truncate">{c.name}</div>
                                                                <div className="text-[10px] text-slate-400 uppercase tracking-widest">
                                                                    {c.level ? `Niveau: ${getLevelLabel(c.level)}` : "Niveau: —"}
                                                                </div>
                                                            </div>
                                                            <span className="text-[9px] font-black uppercase tracking-widest px-3 py-1 rounded-full border border-amber-500/30 bg-amber-500/15 text-amber-300 shadow-[0_0_18px_rgba(255,193,7,0.32)]">
                                                                OK
                                                            </span>
                                                        </div>
                                                    ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </AnimatePresence>
                )}

                {activeTab === "niveaux" && (
                    <AnimatePresence mode="wait">
                        <motion.div key="niveaux" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
                            <div className="flex flex-col lg:flex-row gap-6">
                                <div className="lg:w-[360px] shrink-0">
                                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-2">Niveau RDC</p>
                                    <div className="space-y-3">
                                        <select
                                            value={selectedLevel}
                                            onChange={(e) => setSelectedLevel(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold"
                                        >
                                            {RDC_LEVEL_IDS.map((id) => (
                                                <option key={id} value={id}>
                                                    {getLevelLabel(id)}
                                                </option>
                                            ))}
                                        </select>

                                        <div className="bg-white/5 border border-blue-900/10 rounded-[2rem] p-4">
                                            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-400 font-black">Info</p>
                                            <p className="text-slate-200 text-sm mt-2">
                                                {selectedLevel === "7eme_8eme_EB"
                                                    ? "Les lignes s'affichent automatiquement selon le bulletin officiel RDC."
                                                    : "Les matières et maxima seront générés à partir de la structure RDC."}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex-1">
                                    {validationOk && (
                                        <div className="mb-4 flex items-center gap-3 px-6 py-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
                                            <CheckCircle2 className="w-6 h-6" />
                                            <span className="font-black uppercase tracking-widest text-sm">Structure validée.</span>
                                        </div>
                                    )}
                                    {validationError && (
                                        <div className="mb-4 flex items-center gap-3 px-6 py-4 rounded-2xl bg-red-500/20 border border-red-500/40 text-red-200">
                                            <AlertTriangle className="w-6 h-6" />
                                            <span className="font-black uppercase tracking-widest text-sm">{validationError}</span>
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between gap-4 mb-3">
                                        <div>
                                            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Matières</p>
                                            <h2 className="text-white font-black text-lg mt-2">
                                                {levelConfig?.label || getLevelLabel(selectedLevel)}
                                            </h2>
                                        </div>
                                        <button
                                            onClick={handleValidateStructure}
                                            disabled={!canEdit || isValidating}
                                            className="bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/25 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-amber-500/10 disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
                                        >
                                            {isValidating ? <span>Validation…</span> : <span>Valider la structure</span>}
                                        </button>
                                    </div>

                                    <div className="bg-[#0A192F]/40 border border-blue-900/20 rounded-[2rem] p-4 max-h-[420px] overflow-auto">
                                        <div className="space-y-4">
                                            {levelConfig?.domains?.map((d) => (
                                                <div key={d.id} className="space-y-2">
                                                    <div className="text-[10px] uppercase tracking-[0.28em] text-slate-400 font-black">
                                                        {d.label}
                                                    </div>

                                                    {d.subGroups?.length ? (
                                                        <div className="space-y-2">
                                                            {d.subGroups.map((sg) => (
                                                                <div key={sg.id} className="bg-white/5 border border-blue-900/10 rounded-xl p-3">
                                                                    <div className="text-[10px] font-black uppercase tracking-widest text-amber-300 mb-2">
                                                                        {sg.label}
                                                                    </div>
                                                                    <div className="space-y-2">
                                                                        {sg.subjects.map((s) => (
                                                                            <div
                                                                                key={s.id}
                                                                                className="flex items-center justify-between gap-4 bg-[#112240]/40 border border-blue-900/10 rounded-lg px-4 py-2"
                                                                            >
                                                                                <div className="min-w-0">
                                                                                    <div className="text-white font-black truncate">{s.name}</div>
                                                                                </div>
                                                                                <div className="text-[10px] font-black uppercase tracking-widest text-slate-300">
                                                                                    {s.maxPoints}
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="space-y-2">
                                                            {(d.subjects || []).map((s) => (
                                                                <div
                                                                    key={s.id}
                                                                    className="flex items-center justify-between gap-4 bg-[#112240]/40 border border-blue-900/10 rounded-lg px-4 py-2"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <div className="text-white font-black truncate">{s.name}</div>
                                                                    </div>
                                                                    <div className="text-[10px] font-black uppercase tracking-widest text-slate-300">
                                                                        {s.maxPoints}
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="mt-4 text-slate-400 text-sm">
                                        Maxima par matière (points max) sont générées automatiquement selon la structure RDC.
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </AnimatePresence>
                )}

                {activeTab === "structures" && (
                    <AnimatePresence mode="wait">
                        <motion.div key="structures" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
                            <div className="flex flex-col lg:flex-row gap-6">
                                <div className="lg:w-[520px] shrink-0">
                                    <div className="bg-[#0A192F]/40 border border-blue-900/20 rounded-[2rem] p-5 max-h-[720px] overflow-auto">
                                        <div className="space-y-4">
                                            <div>
                                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                                                    Structure
                                                </label>
                                                <input
                                                    value={structureName}
                                                    onChange={(e) => setStructureName(e.target.value)}
                                                    placeholder="Ex: Élémentaire"
                                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold"
                                                />
                                            </div>

                                            <div>
                                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                                                    Niveau d&apos;enseignement (catalogue RDC)
                                                </label>
                                                <select
                                                    value={structureBaseLevel}
                                                    onChange={(e) => setStructureBaseLevel(e.target.value)}
                                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold appearance-none cursor-pointer"
                                                >
                                                    {RDC_LEVEL_IDS.map((id) => (
                                                        <option key={id} value={id}>
                                                            {getLevelLabel(id)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div className="space-y-2">
                                                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Classes rattachées</p>
                                                {classes.length === 0 ? (
                                                    <p className="text-slate-400 text-sm">Créez d&apos;abord des classes dans l&apos;onglet “Gestion des Classes”.</p>
                                                ) : (
                                                    <div className="bg-[#112240]/30 border border-blue-900/20 rounded-2xl p-3 max-h-[170px] overflow-auto space-y-2">
                                                        {classes
                                                            .slice()
                                                            .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                                                            .map((c) => {
                                                                const checked = structureClassIds.includes(c.id);
                                                                return (
                                                                    <button
                                                                        type="button"
                                                                        key={c.id}
                                                                        onClick={() => toggleClassId(c.id)}
                                                                        className={`w-full flex items-center justify-between gap-3 px-4 py-2 rounded-xl border transition-all ${
                                                                            checked
                                                                                ? "bg-amber-500/15 border-amber-500/30 text-white"
                                                                                : "bg-[#0A192F] border-blue-900/20 hover:border-blue-500/30 text-slate-300"
                                                                        }`}
                                                                    >
                                                                        <span className="font-black text-sm truncate">{c.name}</span>
                                                                        <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-full border ${checked ? "bg-amber-500/10 border-amber-500/30 text-amber-300" : "bg-white/5 border-white/10 text-slate-400"}`}>
                                                                            {checked ? "OK" : "Choisir"}
                                                                        </span>
                                                                    </button>
                                                                );
                                                            })}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="space-y-2">
                                                <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Matières + Maxima</p>
                                                <div className="bg-[#112240]/30 border border-blue-900/20 rounded-2xl p-3 max-h-[300px] overflow-auto space-y-2">
                                                    {subjectsForStructureBase.map((s) => (
                                                        <div key={s.id} className="flex items-center justify-between gap-3 bg-[#0A192F] border border-blue-900/20 rounded-xl px-4 py-2">
                                                            <div className="min-w-0">
                                                                <div className="text-white font-black truncate">{s.name}</div>
                                                                {s.domainId ? (
                                                                    <div className="text-[10px] text-slate-500 uppercase tracking-widest mt-0.5">
                                                                        {s.domainId}
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Max</span>
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    value={structureSubjectMaxPoints[s.id] ?? s.maxPoints}
                                                                    onChange={(e) =>
                                                                        setStructureSubjectMaxPoints((prev) => ({
                                                                            ...prev,
                                                                            [s.id]: Number(e.target.value) || 0,
                                                                        }))
                                                                    }
                                                                    className="w-[110px] bg-[#0A192F] border border-blue-900/20 rounded-xl px-3 py-2 text-white font-bold outline-none focus:border-amber-500/40"
                                                                />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>

                                            <button
                                                onClick={handleSaveStructure}
                                                disabled={!canEdit || isValidating}
                                                className="w-full bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/25 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-amber-500/10 disabled:opacity-60 disabled:cursor-not-allowed"
                                            >
                                                {isValidating ? "Enregistrement…" : editingStructureId ? "Enregistrer la structure" : "Créer la structure"}
                                            </button>

                                            {validationError ? (
                                                <div className="text-red-200 text-sm font-black">{validationError}</div>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex-1">
                                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-2">Récapitulatif</p>
                                    <div className="bg-[#0A192F]/40 border border-blue-900/20 rounded-[2rem] p-6 max-h-[720px] overflow-auto">
                                        {structures.length === 0 ? (
                                            <p className="text-slate-400 text-sm">Aucune structure créée pour cette école.</p>
                                        ) : (
                                            <div className="overflow-auto">
                                                <table className="w-full">
                                                    <thead>
                                                        <tr className="text-[10px] font-black uppercase tracking-[0.28em] text-slate-500">
                                                            <th className="text-left pb-4 pr-4">Structure</th>
                                                            <th className="text-left pb-4 pr-4">Classes rattachées</th>
                                                            <th className="text-left pb-4 pr-4">Matières</th>
                                                            <th className="text-right pb-4"> </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {structures
                                                            .slice()
                                                            .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                                                            .map((st) => {
                                                                const attached = (st.classIds || [])
                                                                    .map((cid: string) => classes.find((c) => c.id === cid)?.name)
                                                                    .filter(Boolean);
                                                                const base = st.baseLevel || RDC_LEVEL_IDS[0];
                                                                const baseSubjects = getSubjectsForLevel(base) ?? [];
                                                                return (
                                                                    <tr
                                                                        key={st.id}
                                                                        className="border-t border-blue-900/20 hover:bg-white/5 transition-colors"
                                                                    >
                                                                        <td className="py-4 pr-4">
                                                                            <div className="text-white font-black truncate">{st.name}</div>
                                                                        </td>
                                                                        <td className="py-4 pr-4">
                                                                            <div className="text-[10px] text-slate-400 uppercase tracking-widest">
                                                                                {attached.length ? attached.join(", ") : "—"}
                                                                            </div>
                                                                        </td>
                                                                        <td className="py-4 pr-4">
                                                                            <div className="text-[10px] text-slate-400 uppercase tracking-widest">
                                                                                {baseSubjects.length}
                                                                            </div>
                                                                        </td>
                                                                        <td className="py-4 text-right">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => startEditStructure(st.id)}
                                                                                className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                                                                                    editingStructureId === st.id
                                                                                        ? "bg-amber-500/20 border-amber-500/30 text-amber-300 shadow-[0_0_20px_rgba(255,193,7,0.18)]"
                                                                                        : "bg-white/5 border-white/10 text-slate-300 hover:bg-amber-500/10 hover:border-amber-500/30 hover:shadow-[0_0_22px_rgba(255,193,7,0.22)]"
                                                                                }`}
                                                                            >
                                                                                Éditer
                                                                            </button>
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    </AnimatePresence>
                )}
            </div>
        </div>
    );
}
