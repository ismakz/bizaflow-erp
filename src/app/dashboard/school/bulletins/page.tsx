"use client";

import { useMemo, useState, useEffect, useCallback } from "react";
import { db } from "@/lib/firebase";
import { addDoc, collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, ChevronDown, Eye, FileText, GraduationCap, Layers, Loader2, Plus, Save, Sparkles, Users } from "lucide-react";
// Bulletin PDF: jspdf (client-side only). No react-pdf worker; safe for Vercel/production.
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getSubjectsForClass } from "@/config/reportTemplates";
import { getSubjectsForLevel, RDC_LEVEL_IDS, getLevelLabel, getLevelConfig } from "@/config/subjectTemplates";
import { buildTeacherPedagogicalScopeKeys } from "@/lib/school-logic";

/** Notes par nom de période (Firestore `grades.period`) → matière → points */
type GradesByPeriod = Record<string, Record<string, number>>;

const BULLETIN_PDF_MARGIN_MM = 12;

function orderedSchoolPeriodNames(periods: SchoolPeriod[]): string[] {
    const list = [...periods].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((p) => p.name);
    return list.length ? list : ["Trimestre 1", "Trimestre 2", "Trimestre 3"];
}

/** Associe les 6 colonnes P1…EXAM aux N premières périodes configurées (ordre croissant). */
function periodSlotsSix(orderedNames: string[]): string[] {
    const slots: string[] = ["", "", "", "", "", ""];
    for (let i = 0; i < Math.min(6, orderedNames.length); i++) slots[i] = orderedNames[i];
    return slots;
}

function schoolYearLabelRdc(d = new Date()): string {
    const m = d.getMonth();
    const y = d.getFullYear();
    const start = m >= 8 ? y : y - 1;
    return `${start}-${start + 1}`;
}

function gradeCell(gbp: GradesByPeriod, periodName: string, subjectName: string): string {
    if (!periodName) return "";
    const v = gbp[periodName]?.[subjectName];
    return typeof v === "number" ? String(v) : "";
}

function subjectAnnualTotals(
    gbp: GradesByPeriod,
    slots: string[],
    subjectName: string,
    maxPoints: number
): { earned: number; maxDenom: number } {
    let earned = 0;
    let periodsWithGrade = 0;
    for (const p of slots) {
        if (!p) continue;
        const v = gbp[p]?.[subjectName];
        if (typeof v === "number") {
            earned += v;
            periodsWithGrade++;
        }
    }
    const maxDenom = periodsWithGrade > 0 ? maxPoints * periodsWithGrade : 0;
    return { earned, maxDenom };
}

function domainColumnSums(
    gbp: GradesByPeriod,
    slots: string[],
    domainSubjects: SchoolSubject[]
): { perPeriod: number[]; earned: number; maxDenom: number } {
    const perPeriod = [0, 0, 0, 0, 0, 0];
    let earned = 0;
    let maxDenom = 0;
    for (let c = 0; c < 6; c++) {
        const p = slots[c];
        if (!p) continue;
        for (const s of domainSubjects) {
            const v = gbp[p]?.[s.name];
            if (typeof v === "number") perPeriod[c] += v;
        }
    }
    for (const s of domainSubjects) {
        const t = subjectAnnualTotals(gbp, slots, s.name, s.maxPoints ?? 20);
        earned += t.earned;
        maxDenom += t.maxDenom;
    }
    return { perPeriod, earned, maxDenom };
}

type TabKey = "eleves" | "classes" | "matieres" | "periodes";

type SchoolClass = { id: string; name: string; level?: string; structureId?: string; createdAt?: any };
type SchoolSubject = { id: string; name: string; weight?: number; maxPoints?: number; domainId?: string; createdAt?: any };
type SchoolPeriod = { id: string; name: string; order?: number; startDate?: any; endDate?: any; createdAt?: any };
type PeriodStatus = { id: string; schoolId: string; className: string; period: string; isValidated: boolean; validatedAt?: any; validatedBy?: string; createdAt?: any; updatedAt?: any };

export default function BulletinsPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<TabKey>("eleves");
    const [students, setStudents] = useState<any[]>([]);
    const [classes, setClasses] = useState<SchoolClass[]>([]);
    const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
    const [structures, setStructures] = useState<any[]>([]);
    const [structureSubjects, setStructureSubjects] = useState<any[]>([]);
    const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
    const [periodStatusByClass, setPeriodStatusByClass] = useState<Record<string, PeriodStatus>>({});
    const [activePeriodStatus, setActivePeriodStatus] = useState<PeriodStatus | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedClass, setSelectedClass] = useState<string>("");
    const [period, setPeriod] = useState<string>("");
    const [grades, setGrades] = useState<Record<string, Record<string, number>>>({});
    const [saving, setSaving] = useState<string | null>(null);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const isAdminEcole = roleLC === "admin_ecole";
    const isSecretary = roleLC === "secrétaire" || roleLC === "secretaire";
    const isTeacher = roleLC === "enseignant" || roleLC === "titulaire";
    const isReadOnlyGrades = roleLC === "surveillant" || roleLC === "comptable";
    const canCreateClassesAndSubjects = isAdminEcole || isSecretary;
    // Allow page for school establishment or school roles (ADMIN_ECOLE, ENSEIGNANT, TITULAIRE)
    const isSchool =
        user?.businessType === "school" ||
        ["admin_ecole", "enseignant", "titulaire", "surveillant", "comptable", "secrétaire", "secretaire"].includes(roleLC);

    // NextAdmin-style modal state
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalKind, setModalKind] = useState<"class" | "subject" | "period" | null>(null);
    const [newClassName, setNewClassName] = useState("");
    const [newClassLevel, setNewClassLevel] = useState<string>(RDC_LEVEL_IDS[0]);
    const [newSubject, setNewSubject] = useState({ name: "", weight: 1, maxPoints: 20 });
    const [newPeriod, setNewPeriod] = useState({ name: "", order: 1 });
    const [search, setSearch] = useState("");
    const [isValidating, setIsValidating] = useState(false);

    // Bulletin report: loading per student, toast, and payment-block modal
    const [reportGeneratingStudentId, setReportGeneratingStudentId] = useState<string | null>(null);
    const [toastBulletin, setToastBulletin] = useState<{ show: boolean; error?: boolean; message: string }>({ show: false, message: "" });
    const [paymentBlockModalStudent, setPaymentBlockModalStudent] = useState<{ name: string; amountRemaining: number } | null>(null);

    // Strict teacher scope from users/{uid}
    const [teacherScope, setTeacherScope] = useState<{ assignedClasses: string[]; assignedSubjects: string[] } | null>(null);
    useEffect(() => {
        if (!user?.uid || !isTeacher) {
            setTeacherScope(null);
            return;
        }
        const unsub = onSnapshot(
            doc(db, "users", user.uid),
            (snap) => {
                const d = snap.data() as any;
                setTeacherScope({
                    assignedClasses: Array.isArray(d?.assignedClasses) ? d.assignedClasses : [],
                    assignedSubjects: Array.isArray(d?.assignedSubjects) ? d.assignedSubjects : [],
                });
            },
            console.error
        );
        return () => unsub();
    }, [user?.uid, isTeacher]);

    useEffect(() => {
        if (!user || !isSchool || !schoolId) return;
        setLoading(true);

        const qStudents = query(collection(db, "students"), where("schoolId", "==", schoolId));
        const qClasses = query(collection(db, "school_classes"), where("schoolId", "==", schoolId), orderBy("createdAt", "desc"));
        const qSubjects = query(collection(db, "school_subjects"), where("schoolId", "==", schoolId), orderBy("createdAt", "desc"));
        const qStructures = query(collection(db, "school_pedagogical_structures"), where("schoolId", "==", schoolId), orderBy("createdAt", "desc"));
        const qStructureSubjects = query(collection(db, "school_structure_subjects"), where("schoolId", "==", schoolId), orderBy("createdAt", "desc"));
        const qPeriods = query(collection(db, "school_periods"), where("schoolId", "==", schoolId), orderBy("order", "asc"));
        const qPeriodStatus = query(collection(db, "period_status"), where("schoolId", "==", schoolId), where("period", "==", period || "Trimestre 1"));

        const unsubStudents = onSnapshot(
            qStudents,
            (snap) => setStudents(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
            console.error
        );
        const unsubClasses = onSnapshot(
            qClasses,
            (snap) => setClasses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as any),
            console.error
        );
        const unsubSubjects = onSnapshot(
            qSubjects,
            (snap) => setSubjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as any),
            console.error
        );
        const unsubStructures = onSnapshot(
            qStructures,
            (snap) => setStructures(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
            console.error
        );
        const unsubStructureSubjects = onSnapshot(
            qStructureSubjects,
            (snap) => setStructureSubjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))),
            console.error
        );
        const unsubPeriods = onSnapshot(
            qPeriods,
            (snap) => setPeriods(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as any),
            console.error
        );
        const unsubPeriodStatus = onSnapshot(
            qPeriodStatus,
            (snap) => {
                const map: Record<string, PeriodStatus> = {};
                snap.docs.forEach((d) => {
                    const data = d.data() as any;
                    if (data?.className) map[data.className] = { id: d.id, ...(data as any) } as PeriodStatus;
                });
                setPeriodStatusByClass(map);
            },
            console.error
        );

        // Stop spinner once we have at least students snapshot (others can arrive slightly later)
        setLoading(false);
        return () => {
            unsubStudents();
            unsubClasses();
            unsubSubjects();
            unsubStructures();
            unsubStructureSubjects();
            unsubPeriods();
            unsubPeriodStatus();
        };
    }, [user, isSchool, schoolId, period]);

    useEffect(() => {
        if (!schoolId || !selectedClass || !period) {
            setActivePeriodStatus(null);
            return;
        }
        const statusId = `${schoolId}__${selectedClass}__${period}`;
        const unsub = onSnapshot(
            doc(db, "period_status", statusId),
            (snap) => {
                if (!snap.exists()) {
                    setActivePeriodStatus({
                        id: statusId,
                        schoolId,
                        className: selectedClass,
                        period,
                        isValidated: false,
                    } as PeriodStatus);
                    return;
                }
                setActivePeriodStatus({ id: snap.id, ...(snap.data() as any) } as PeriodStatus);
            },
            console.error
        );
        return () => unsub();
    }, [schoolId, selectedClass, period]);

    useEffect(() => {
        // Initialize selectors from Firestore data
        if (!selectedClass) {
            const classFromCollection = classes?.[0]?.name;
            const fallback = (students.map((s) => s.className).find(Boolean) as string) || "";
            setSelectedClass(classFromCollection || fallback || "");
        }
        if (!period) {
            const p = periods?.[0]?.name || "Trimestre 1";
            setPeriod(p);
        }
    }, [classes, students, periods, selectedClass, period]);

    useEffect(() => {
        if (!schoolId || !period || !selectedClass) return;
        const load = async () => {
            const snap = await getDocs(
                query(
                    collection(db, "grades"),
                    where("schoolId", "==", schoolId),
                    where("period", "==", period),
                    where("className", "==", selectedClass)
                )
            );
            const byStudent: Record<string, Record<string, number>> = {};
            snap.docs.forEach((d) => {
                const dta = d.data();
                if (dta.studentId && dta.subjectGrades) byStudent[dta.studentId] = { ...dta.subjectGrades };
            });
            setGrades(byStudent);
        };
        load();
    }, [schoolId, period, selectedClass]);

    const teacherPedagogyClassKeys = useMemo(() => {
        if (!isTeacher || !teacherScope) return null;
        return buildTeacherPedagogicalScopeKeys(
            teacherScope,
            classes.map((c) => ({
                id: c.id,
                name: c.name,
                level: c.level ?? null,
                structureId: c.structureId ?? null,
            })),
            structures.map((s) => ({ id: s.id, baseLevel: s.baseLevel ?? null })),
            structureSubjects.map((ss) => ({
                structureId: String(ss.structureId ?? ""),
                subjectId: ss.subjectId != null ? String(ss.subjectId) : undefined,
                name: ss.name != null ? String(ss.name) : undefined,
                weight: typeof ss.weight === "number" ? ss.weight : undefined,
                maxPoints: typeof ss.maxPoints === "number" ? ss.maxPoints : undefined,
                domainId: ss.domainId != null ? String(ss.domainId) : undefined,
            })),
            subjects.map((s) => ({
                id: s.id,
                name: s.name,
                weight: typeof s.weight === "number" ? s.weight : undefined,
                maxPoints: typeof s.maxPoints === "number" ? s.maxPoints : undefined,
                domainId: s.domainId != null ? String(s.domainId) : undefined,
            }))
        );
    }, [isTeacher, teacherScope, classes, structures, structureSubjects, subjects]);

    const classList = useMemo(() => {
        const fromClasses = classes.map((c) => c.name).filter(Boolean);
        const fromStudents = students.map((s) => s.className).filter(Boolean);
        const all = Array.from(new Set([...fromClasses, ...fromStudents])) as string[];
        if (!isTeacher) return all;
        const allowedNames = teacherPedagogyClassKeys?.classNames;
        if (!allowedNames || allowedNames.size === 0) return [];
        return all.filter((name) => allowedNames.has(name));
    }, [classes, students, isTeacher, teacherPedagogyClassKeys]);

    /** Level of the currently selected class (from RDC_LEVELS). Used to fetch subject rows. */
    const selectedClassLevel = useMemo(() => {
        const cls = classes.find((c) => c.name === selectedClass);
        return cls?.level ?? null;
    }, [classes, selectedClass]);

    const selectedStructureId = useMemo(() => {
        const cls = classes.find((c) => c.name === selectedClass);
        return cls?.structureId ?? null;
    }, [classes, selectedClass]);

    const selectedStructure = useMemo(() => {
        if (!selectedStructureId) return null;
        return structures.find((s) => s.id === selectedStructureId) ?? null;
    }, [structures, selectedStructureId]);

    const selectedLevelConfig = useMemo(() => {
        // If the class is attached to a custom structure, use that structure base level
        // to keep domain ordering/subtotals consistent.
        const baseLevel = selectedStructure?.baseLevel ?? null;
        return getLevelConfig(baseLevel || selectedClassLevel);
    }, [selectedStructure, selectedClassLevel]);

    const studentsInClass = useMemo(() => students.filter((s) => s.className === selectedClass), [students, selectedClass]);
    const visibleStudents = useMemo(() => {
        const term = search.trim().toLowerCase();
        if (!term) return studentsInClass;
        return studentsInClass.filter((s) => (s.name || "").toLowerCase().includes(term));
    }, [studentsInClass, search]);

    // Subjects by configuration:
    // 1) If the class is linked to a custom "structure pédagogique", use its subjects + maxima.
    // 2) Else use RDC level (class.level) -> standard curriculum maxima.
    // 3) Legacy fallback: try "Armoire à Modèles" by class name, then Firestore subjects, then minimal hardcoded set.
    const activeSubjects = useMemo(() => {
        if (selectedStructureId && selectedStructure?.baseLevel) {
            const structForClass = structureSubjects.filter((ss) => ss.structureId === selectedStructureId);
            const bySubjectId = new Map<string, any>(structForClass.map((ss) => [ss.subjectId, ss]));
            const orderSubjects = getSubjectsForLevel(selectedStructure.baseLevel) ?? [];

            const filtered = orderSubjects.filter((s) => bySubjectId.has(s.id));
            if (filtered.length) {
                return filtered.map((s) => {
                    const ss = bySubjectId.get(s.id);
                    return {
                        id: s.id,
                        name: ss?.name ?? s.name,
                        weight: ss?.weight ?? s.weight ?? 1,
                        maxPoints: ss?.maxPoints ?? s.maxPoints ?? 20,
                        domainId: ss?.domainId ?? s.domainId,
                    } as SchoolSubject;
                });
            }
        }

        const levelSubjects = getSubjectsForLevel(selectedClassLevel);
        if (levelSubjects?.length) {
            return levelSubjects.map((s) => ({
                id: s.id,
                name: s.name,
                weight: s.weight ?? 1,
                maxPoints: s.maxPoints ?? 20,
                domainId: s.domainId,
            })) as SchoolSubject[];
        }

        const templateSubjects = getSubjectsForClass(selectedClass || "");
        if (templateSubjects?.length) {
            return templateSubjects.map((s) => ({
                id: s.id,
                name: s.name,
                weight: s.weight ?? 1,
                maxPoints: s.maxPoints ?? 20,
            })) as SchoolSubject[];
        }

        if (subjects.length) return subjects;

        // fallback for first-time setup (no level/template, no Firestore subjects)
        return [
            { id: "m", name: "Mathématiques", weight: 1, maxPoints: 20 },
            { id: "f", name: "Français", weight: 1, maxPoints: 20 },
            { id: "s", name: "Sciences", weight: 1, maxPoints: 20 },
            { id: "h", name: "Histoire-Géo", weight: 1, maxPoints: 20 },
            { id: "a", name: "Anglais", weight: 1, maxPoints: 20 },
        ] as SchoolSubject[];
    }, [selectedStructureId, selectedStructure, structureSubjects, selectedClassLevel, selectedClass, subjects]);

    const visibleSubjects = useMemo(() => {
        if (!isTeacher) return activeSubjects;
        const allowed = teacherScope?.assignedSubjects || [];
        if (!allowed.length) return [];
        // Primary mapping: assignedSubjects = subjectIds
        const byId = activeSubjects.filter((s) => allowed.includes(s.id));
        if (byId.length > 0) return byId;
        // Fallback: assignedSubjects stocke les noms
        return activeSubjects.filter((s) => allowed.includes(s.name));
    }, [activeSubjects, isTeacher, teacherScope]);

    const isLockedForTeacher = isTeacher && (activePeriodStatus?.isValidated === true);
    const canEditSubject = useCallback(
        (subject: SchoolSubject) => {
            if (isAdminEcole) return true;
            if (!isTeacher || !user?.uid) return false;
            const assigned = teacherScope?.assignedSubjects || [];
            const teacherId = (subject as any).teacherId || (subject as any).teacherUid || (subject as any).assignedTeacherId;
            if (teacherId) return teacherId === user.uid;
            return assigned.includes(subject.id) || assigned.includes(subject.name);
        },
        [isAdminEcole, isTeacher, teacherScope, user?.uid]
    );
    const canEditAnyGrade = useMemo(
        () => visibleSubjects.some((s) => canEditSubject(s)),
        [visibleSubjects, canEditSubject]
    );

    // Local visual feedback for cells (auto-save/draft indicator)
    const [touchedCells, setTouchedCells] = useState<Record<string, number>>({});

    const setGrade = (studentId: string, subject: string, value: number) => {
        setGrades((prev) => ({
            ...prev,
            [studentId]: {
                ...(prev[studentId] || {}),
                [subject]: value,
            },
        }));
        const key = `${studentId}__${subject}`;
        setTouchedCells((prev) => ({ ...prev, [key]: Date.now() }));
    };

    const saveStudentGrades = async (studentId: string) => {
        if (!schoolId) return;
        if (isLockedForTeacher || !canEditAnyGrade) return;
        setSaving(studentId);
        try {
            const ref = doc(db, "grades", `${schoolId}_${period}_${studentId}`.replace(/\s/g, "_"));
            const full = grades[studentId] || {};
            let subjectGrades: Record<string, number> = full;
            if (!isAdminEcole) {
                const allowedNames = new Set(
                    visibleSubjects.filter((s) => canEditSubject(s)).map((s) => s.name)
                );
                subjectGrades = Object.fromEntries(
                    Object.entries(full).filter(([subjectName]) => allowedNames.has(subjectName))
                ) as Record<string, number>;
            }
            await setDoc(
                ref,
                {
                    schoolId,
                    period,
                    studentId,
                    className: selectedClass,
                    subjectGrades,
                    updatedBy: user?.uid || "",
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
        } catch (e) {
            console.error(e);
        } finally {
            setSaving(null);
        }
    };

    const openNewModal = (kind: "class" | "subject" | "period") => {
        setModalKind(kind);
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setModalKind(null);
    };

    const createClass = async () => {
        if (!canCreateClassesAndSubjects) return;
        if (!schoolId || !newClassName.trim()) return;
        const levelToSet = newClassLevel || null;

        await addDoc(collection(db, "school_classes"), {
            schoolId,
            name: newClassName.trim(),
            level: levelToSet || undefined,
            createdAt: serverTimestamp(),
        });

        // Auto-link subjects for this RDC level (creates/merges school_subjects).
        if (levelToSet) {
            const rdcSubjects = getSubjectsForLevel(levelToSet) ?? [];
            for (const s of rdcSubjects) {
                await setDoc(
                    doc(db, "school_subjects", s.id),
                    {
                        schoolId,
                        name: s.name,
                        weight: s.weight ?? 1,
                        maxPoints: s.maxPoints,
                        level: levelToSet,
                        domainId: s.domainId ?? null,
                        subGroup: s.subGroup ?? null,
                        subjectId: s.id,
                        createdAt: serverTimestamp(),
                    },
                    { merge: true }
                );
            }
        }
        setNewClassName("");
        closeModal();
    };

    const createSubject = async () => {
        if (!canCreateClassesAndSubjects) return;
        if (!schoolId || !newSubject.name.trim()) return;
        await addDoc(collection(db, "school_subjects"), {
            schoolId,
            name: newSubject.name.trim(),
            weight: Number(newSubject.weight) || 1,
            maxPoints: Number(newSubject.maxPoints) || 20,
            createdAt: serverTimestamp(),
        });
        setNewSubject({ name: "", weight: 1, maxPoints: 20 });
        closeModal();
    };

    const createPeriod = async () => {
        if (!isAdminEcole) return;
        if (!schoolId || !newPeriod.name.trim()) return;
        await addDoc(collection(db, "school_periods"), {
            schoolId,
            name: newPeriod.name.trim(),
            order: Number(newPeriod.order) || 1,
            createdAt: serverTimestamp(),
        });
        setNewPeriod({ name: "", order: 1 });
        closeModal();
    };

    const tabItems: { key: TabKey; label: string; icon: any }[] = [
        { key: "eleves", label: "ÉLÈVES", icon: Users },
        { key: "classes", label: "CLASSES", icon: Layers },
        { key: "matieres", label: "MATIÈRES", icon: BookOpen },
        { key: "periodes", label: "PÉRIODES", icon: FileText },
    ];

    const validatePeriod = async () => {
        if (!schoolId || !selectedClass || !period) return;
        if (!isAdminEcole) return;
        if (!confirm(`Valider et verrouiller la période \"${period}\" pour la classe \"${selectedClass}\" ?`)) return;
        setIsValidating(true);
        try {
            const statusId = `${schoolId}__${selectedClass}__${period}`;
            await setDoc(
                doc(db, "period_status", statusId),
                {
                    schoolId,
                    className: selectedClass,
                    period,
                    isValidated: true,
                    validatedAt: serverTimestamp(),
                    validatedBy: user?.uid || "",
                    updatedAt: serverTimestamp(),
                    createdAt: serverTimestamp(),
                },
                { merge: true }
            );
        } catch (e) {
            console.error(e);
        } finally {
            setIsValidating(false);
        }
    };

    const unlockPeriod = async () => {
        if (!schoolId || !selectedClass || !period) return;
        if (!isAdminEcole) return;
        if (!confirm(`Déverrouiller la période \"${period}\" pour la classe \"${selectedClass}\" ?`)) return;
        setIsValidating(true);
        try {
            const statusId = `${schoolId}__${selectedClass}__${period}`;
            await setDoc(
                doc(db, "period_status", statusId),
                {
                    schoolId,
                    className: selectedClass,
                    period,
                    isValidated: false,
                    updatedAt: serverTimestamp(),
                    createdAt: serverTimestamp(),
                },
                { merge: true }
            );
        } catch (e) {
            console.error(e);
        } finally {
            setIsValidating(false);
        }
    };

    // Financial guardrail: student must have no remaining fees (amountRemaining <= 0) to access bulletin
    const canAccessReport = useCallback((student: any) => {
        const remaining = typeof student?.amountRemaining === "number" ? student.amountRemaining : (student?.detteRestante ?? 0);
        return remaining <= 0;
    }, []);

    const generateStudentReport = useCallback(
        (
            student: any,
            subjectList: SchoolSubject[],
            gradesByPeriod: GradesByPeriod,
            orderedPeriodNames: string[]
        ) => {
            const pdfDoc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
            const pageWidth = pdfDoc.internal.pageSize.getWidth();
            const pageHeight = pdfDoc.internal.pageSize.getHeight();
            const mx = BULLETIN_PDF_MARGIN_MM;
            const slots = periodSlotsSix(orderedPeriodNames);

            const province =
                (user as any)?.province ||
                (user as any)?.assignedProvince ||
                "___________________________";
            const sousDivision =
                (user as any)?.city || (user as any)?.assignedCity || "___________________________";
            const ecole =
                (user as any)?.businessName || user?.name || "___________________________";

            pdfDoc.setTextColor(0, 0, 0);
            pdfDoc.setFont("helvetica", "bold");
            pdfDoc.setFontSize(11);
            pdfDoc.text("R\u00C9PUBLIQUE D\u00C9MOCRATIQUE DU CONGO", pageWidth / 2, 12, { align: "center" });
            pdfDoc.setFontSize(10);
            pdfDoc.text("BULLETIN DE NOTES", pageWidth / 2, 18, { align: "center" });

            pdfDoc.setFont("helvetica", "normal");
            pdfDoc.setFontSize(9);
            pdfDoc.text(`PROVINCE : ${province}`, mx, 26);
            pdfDoc.text(`SOUS-DIVISION : ${sousDivision}`, mx, 31);
            pdfDoc.text(`\u00C9COLE : ${ecole}`, mx, 36);

            pdfDoc.setFontSize(8.5);
            const infoY = 40;
            pdfDoc.text(`Nom et post-nom : ${student?.name ?? "\u2014"}`, mx, infoY);
            pdfDoc.text(`Classe : ${selectedClass || "\u2014"}`, mx + 72, infoY);
            pdfDoc.text(`Ann\u00E9e scolaire : ${schoolYearLabelRdc()}`, mx + 128, infoY);
            pdfDoc.setFontSize(8);
            pdfDoc.text(`P\u00E9riode de saisie affich\u00E9e : ${period}`, mx, infoY + 5);
            const matricule =
                student?.matricule ?? student?.code ?? student?.studentCode ?? student?.registrationNumber;
            const dossierRef = String(student?.id || "").replace(/\s/g, "");
            pdfDoc.setFont("helvetica", "italic");
            pdfDoc.setFontSize(7.5);
            pdfDoc.text(
                "Document personnel : il ne concerne que l'\u00E9l\u00E8ve d\u00E9sign\u00E9 ci-dessus.",
                mx,
                infoY + 10
            );
            pdfDoc.setFont("helvetica", "normal");
            pdfDoc.text(
                matricule
                    ? `Matricule / N\u00B0 dossier : ${matricule}`
                    : `R\u00E9f. dossier \u00E9l\u00E8ve : ${dossierRef ? dossierRef.slice(-10) : "\u2014"}`,
                mx,
                infoY + 14.5
            );
            const emisLe = new Date().toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
            const docRef = `BUL-${schoolYearLabelRdc()}-${dossierRef ? dossierRef.slice(-6) : "XXXXXX"}`;
            pdfDoc.text(`\u00C9mis le : ${emisLe}`, mx, infoY + 19);
            pdfDoc.text(`R\u00E9f. document : ${docRef}`, mx + 92, infoY + 19);

            const tableStartY = infoY + 24;

            const headRow1: any[] = [
                { content: "BRANCHE / MATI\u00C8RE", rowSpan: 2, styles: { valign: "middle", halign: "left" } },
                { content: "MAXIMA", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
                { content: "1er SEMESTRE", colSpan: 3, styles: { halign: "center", fontStyle: "bold" } },
                { content: "2e SEMESTRE", colSpan: 3, styles: { halign: "center", fontStyle: "bold" } },
                { content: "TOTAL ANNUEL", rowSpan: 2, styles: { valign: "middle", halign: "center", fontStyle: "bold" } },
                { content: "%", rowSpan: 2, styles: { valign: "middle", halign: "center", fontStyle: "bold" } },
            ];
            const headRow2: any[] = [
                { content: "P1", styles: { halign: "center", fontStyle: "bold" } },
                { content: "P2", styles: { halign: "center", fontStyle: "bold" } },
                { content: "EXAM", styles: { halign: "center", fontStyle: "bold" } },
                { content: "P3", styles: { halign: "center", fontStyle: "bold" } },
                { content: "P4", styles: { halign: "center", fontStyle: "bold" } },
                { content: "EXAM", styles: { halign: "center", fontStyle: "bold" } },
            ];

            const body: string[][] = [];
            const fmt = (v: string) => (v === "" ? "—" : v);

            const pushSubjectRow = (s: SchoolSubject) => {
                const maxPts = s.maxPoints ?? 20;
                const cells = slots.map((p) => fmt(gradeCell(gradesByPeriod, p, s.name)));
                const { earned, maxDenom } = subjectAnnualTotals(gradesByPeriod, slots, s.name, maxPts);
                const hasAny = cells.some((c) => c !== "—");
                const pct = maxDenom > 0 ? ((100 * earned) / maxDenom).toFixed(1) : "—";
                body.push([
                    s.name,
                    String(maxPts),
                    ...cells,
                    hasAny || earned > 0 ? earned.toFixed(1) : "—",
                    pct,
                ]);
            };

            const dash = "—";
            if (selectedLevelConfig?.domains?.length) {
                selectedLevelConfig.domains.forEach((d) => {
                    const domainSubjects = subjectList.filter((sub) => sub.domainId === d.id);
                    if (!domainSubjects.length) return;
                    body.push([d.label, dash, dash, dash, dash, dash, dash, dash, dash, dash]);
                    domainSubjects.forEach((s) => pushSubjectRow(s));
                    const { perPeriod, earned, maxDenom } = domainColumnSums(gradesByPeriod, slots, domainSubjects);
                    const domMax = domainSubjects.reduce((sum, s) => sum + (s.maxPoints ?? 20), 0);
                    const pct = maxDenom > 0 ? ((100 * earned) / maxDenom).toFixed(1) : "—";
                    body.push([
                        `Sous-total (${d.label})`,
                        String(domMax),
                        ...perPeriod.map((n) => (n > 0 ? n.toFixed(1) : "—")),
                        earned > 0 ? earned.toFixed(1) : "—",
                        pct,
                    ]);
                });
            } else {
                subjectList.forEach((s) => pushSubjectRow(s));
            }

            let grandEarned = 0;
            let grandMax = 0;
            subjectList.forEach((s) => {
                const t = subjectAnnualTotals(gradesByPeriod, slots, s.name, s.maxPoints ?? 20);
                grandEarned += t.earned;
                grandMax += t.maxDenom;
            });
            const grandPct = grandMax > 0 ? ((100 * grandEarned) / grandMax).toFixed(1) : "—";
            body.push([
                "TOTAL GENERAL",
                "",
                "—",
                "—",
                "—",
                "—",
                "—",
                "—",
                grandEarned > 0 ? grandEarned.toFixed(1) : "—",
                grandPct,
            ]);

            autoTable(pdfDoc, {
                startY: tableStartY,
                head: [headRow1, headRow2],
                body,
                theme: "plain",
                styles: {
                    fontSize: 7.5,
                    cellPadding: 1.2,
                    textColor: [0, 0, 0],
                    lineColor: [0, 0, 0],
                    lineWidth: 0.1,
                },
                headStyles: {
                    fillColor: [255, 255, 255],
                    textColor: [0, 0, 0],
                    fontStyle: "bold",
                    lineColor: [0, 0, 0],
                    lineWidth: 0.1,
                },
                bodyStyles: {
                    fillColor: [255, 255, 255],
                    lineColor: [0, 0, 0],
                    lineWidth: 0.1,
                },
                alternateRowStyles: { fillColor: [255, 255, 255] },
                margin: { left: mx, right: mx },
                tableLineColor: [0, 0, 0],
                tableLineWidth: 0.15,
            });

            const finalY = Math.max(((pdfDoc as any).lastAutoTable?.finalY as number) || 50, 50);
            let sigY = finalY + 14;
            if (sigY > pageHeight - 28) {
                pdfDoc.addPage();
                sigY = 40;
            }

            const colW = (pageWidth - 2 * mx) / 3;
            pdfDoc.setDrawColor(0, 0, 0);
            pdfDoc.setLineWidth(0.2);
            pdfDoc.setFontSize(8);
            pdfDoc.setFont("helvetica", "normal");
            const labels = [
                "Signature du parent",
                "Le Titulaire",
                "Le Chef d'\u00C9tablissement (Sceau)",
            ];
            for (let i = 0; i < 3; i++) {
                const x0 = mx + i * colW;
                const lineY = sigY + 10;
                pdfDoc.line(x0 + 2, lineY, x0 + colW - 6, lineY);
                pdfDoc.text(labels[i], x0 + colW / 2, sigY + 16, { align: "center", maxWidth: colW - 8 });
            }

            pdfDoc.setFontSize(6.8);
            pdfDoc.setTextColor(70, 70, 70);
            pdfDoc.text(
                "Ce document est strictement personnel. Reproduction ou communication non autoris\u00E9es interdites.",
                mx,
                pageHeight - 11,
                { maxWidth: pageWidth - 2 * mx }
            );
            pdfDoc.text(
                `\u00C9tablissement (ERP) : ${ecole} \u2014 Identifiant : ${String(schoolId || "").slice(0, 12)}${String(schoolId || "").length > 12 ? "\u2026" : ""}`,
                mx,
                pageHeight - 6.5
            );
            pdfDoc.text("Document g\u00E9n\u00E9r\u00E9 par BIZAFLOW ERP", mx, pageHeight - 2);

            const safeName = (student?.name ?? "eleve").replace(/\s+/g, "_").replace(/[^\w\-]/g, "");
            const filename = `Bulletin_${safeName}_${period.replace(/\s+/g, "_")}_${docRef.replace(/[^\w\-]/g, "_")}.pdf`;
            pdfDoc.save(filename);
        },
        [selectedClass, period, selectedLevelConfig, user, schoolId]
    );

    const handleViewBulletin = useCallback(
        async (student: any) => {
            if (!canAccessReport(student)) {
                const remaining = student?.amountRemaining ?? student?.detteRestante ?? 0;
                setToastBulletin({ show: true, error: true, message: "Frais non réglés : accès au bulletin refusé." });
                setPaymentBlockModalStudent({ name: student?.name ?? "Élève", amountRemaining: remaining });
                return;
            }
            if (!schoolId || !selectedClass) return;
            setReportGeneratingStudentId(student.id);
            try {
                const periodOrder = orderedSchoolPeriodNames(periods);
                const snap = await getDocs(
                    query(
                        collection(db, "grades"),
                        where("schoolId", "==", schoolId),
                        where("className", "==", selectedClass),
                        where("studentId", "==", student.id)
                    )
                );
                const gradesByPeriod: GradesByPeriod = {};
                snap.docs.forEach((d) => {
                    const dta = d.data() as any;
                    if (dta.period && dta.subjectGrades && typeof dta.subjectGrades === "object") {
                        gradesByPeriod[dta.period] = { ...dta.subjectGrades };
                    }
                });
                const draft = grades[student.id] || {};
                gradesByPeriod[period] = { ...(gradesByPeriod[period] || {}), ...draft };

                generateStudentReport(student, activeSubjects, gradesByPeriod, periodOrder);
                setToastBulletin({ show: true, error: false, message: "Bulletin téléchargé." });
                setTimeout(() => setToastBulletin((p) => ({ ...p, show: false })), 3000);
            } catch (e) {
                console.error(e);
                setToastBulletin({ show: true, error: true, message: "Erreur lors de la génération du bulletin." });
                setTimeout(() => setToastBulletin((p) => ({ ...p, show: false })), 3000);
            } finally {
                setReportGeneratingStudentId(null);
            }
        },
        [canAccessReport, grades, activeSubjects, generateStudentReport, schoolId, selectedClass, period, periods]
    );

    if (!user) return null;
    if (!isSchool) {
        router.replace("/dashboard");
        return null;
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Bulletin toast (success / error) */}
            <AnimatePresence>
                {toastBulletin.show && (
                    <motion.div
                        initial={{ opacity: 0, y: -12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        className={`fixed top-20 right-8 z-[100] px-6 py-4 rounded-2xl shadow-2xl border flex items-center gap-3 ${
                            toastBulletin.error ? "bg-red-500/95 text-white border-red-400/30" : "bg-emerald-500/95 text-white border-emerald-400/30"
                        }`}
                    >
                        <p className="font-black text-sm">{toastBulletin.error ? "Accès refusé" : "Succès"}</p>
                        <p className="text-[10px] font-bold opacity-90 uppercase tracking-widest">{toastBulletin.message}</p>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Payment-block modal (frais non réglés) */}
            <AnimatePresence>
                {paymentBlockModalStudent && (
                    <motion.div
                        className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#0A192F]/90 backdrop-blur-md"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setPaymentBlockModalStudent(null)}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.98 }}
                            transition={{ type: "spring", stiffness: 260, damping: 22 }}
                            className="w-full max-w-md bg-[#112240] rounded-[2rem] border border-red-500/30 shadow-2xl overflow-hidden"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="px-7 py-6 border-b border-blue-900/20">
                                <p className="text-[10px] uppercase tracking-[0.28em] text-red-400 font-black">Frais scolaires</p>
                                <h3 className="text-white font-black text-lg mt-1">Bulletin non accessible</h3>
                                <p className="text-slate-400 text-sm mt-3">
                                    L&apos;élève <strong className="text-white">{paymentBlockModalStudent.name}</strong> a encore un solde de{" "}
                                    <strong className="text-amber-300">{paymentBlockModalStudent.amountRemaining} FC</strong>. Réglez les frais pour débloquer le bulletin.
                                </p>
                            </div>
                            <div className="px-7 py-4 flex justify-end">
                                <button
                                    onClick={() => setPaymentBlockModalStudent(null)}
                                    className="px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest bg-slate-600 hover:bg-slate-500 text-white transition-all"
                                >
                                    Fermer
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* NextAdmin-style header */}
            <div className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                            <span className="text-slate-500">Dashboard</span>
                            <span className="opacity-50">/</span>
                            <span className="text-slate-400">Administration</span>
                            <span className="opacity-50">/</span>
                            <span className="text-amber-400">Bulletins</span>
                        </div>
                        <h1 className="mt-2 text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                            <Sparkles className="text-amber-500" />
                            Bulletins & Notes
                        </h1>
                        <p className="text-slate-400 text-sm mt-1">High-end school dashboard: encodage des points, classes, matières et périodes</p>
                    </div>

                    <div className="flex items-center gap-3">
                        {isAdminEcole && (
                            <>
                                {activePeriodStatus?.isValidated ? (
                                    <button
                                        onClick={unlockPeriod}
                                        disabled={isValidating || !selectedClass || !period}
                                        className="px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all border bg-red-500/10 hover:bg-red-500/15 text-red-300 border-red-500/20 disabled:opacity-60"
                                        title="Réactiver la saisie pour les enseignants"
                                    >
                                        DÉVERROUILLER
                                    </button>
                                ) : (
                                    <button
                                        onClick={validatePeriod}
                                        disabled={isValidating || !selectedClass || !period}
                                        className="px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all border bg-blue-500/10 hover:bg-blue-500/15 text-blue-300 border-blue-500/20 disabled:opacity-60"
                                        title="Verrouiller la saisie pour les enseignants"
                                    >
                                        VALIDER LA PÉRIODE
                                    </button>
                                )}
                            </>
                        )}
                        {!canCreateClassesAndSubjects ? (
                            <button
                                disabled
                                className="bg-white/5 text-slate-500 border border-blue-900/20 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 cursor-not-allowed opacity-70"
                                title="Création réservée à l'ADMIN_ECOLE"
                            >
                                <Plus className="w-4 h-4" />
                                New
                            </button>
                        ) : activeTab === "eleves" ? (
                            <Link
                                href="/dashboard/school/students"
                                className="bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/25 hover:border-amber-500/40 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2"
                            >
                                <Plus className="w-4 h-4" />
                                New
                            </Link>
                        ) : activeTab === "periodes" && !isAdminEcole ? (
                            <button
                                disabled
                                className="bg-white/5 text-slate-500 border border-blue-900/20 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 cursor-not-allowed opacity-70"
                                title="Création réservée à l'ADMIN_ECOLE"
                            >
                                <Plus className="w-4 h-4" />
                                New
                            </button>
                        ) : (
                            <button
                                onClick={() => openNewModal(activeTab === "classes" ? "class" : activeTab === "matieres" ? "subject" : "period")}
                                className="bg-amber-500 hover:bg-amber-400 text-slate-900 shadow-lg shadow-amber-500/15 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2"
                            >
                                <Plus className="w-4 h-4" />
                                New
                            </button>
                        )}
                    </div>
                </div>

                {/* Tabs */}
                <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-2 overflow-x-auto">
                    <div className="flex items-center gap-2 min-w-max">
                        {tabItems.map((t) => {
                            const Icon = t.icon;
                            const selected = activeTab === t.key;
                            return (
                                <button
                                    key={t.key}
                                    onClick={() => setActiveTab(t.key)}
                                    className={`relative px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all flex items-center gap-2 ${selected ? "text-white" : "text-slate-400 hover:text-slate-100"}`}
                                >
                                    {selected && (
                                        <motion.div
                                            layoutId="tab-pill"
                                            className="absolute inset-0 rounded-xl bg-amber-500/15 border border-amber-500/20 shadow-[0_0_18px_rgba(245,158,11,0.10)]"
                                            transition={{ type: "spring", stiffness: 380, damping: 30 }}
                                        />
                                    )}
                                    <span className="relative z-10 flex items-center gap-2">
                                        <Icon className={`w-4 h-4 ${selected ? "text-amber-400" : ""}`} />
                                        {t.label}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-[2rem] p-6 shadow-2xl">
                {loading ? (
                    <div className="flex items-center justify-center py-14 text-slate-400">
                        <Loader2 className="w-8 h-8 animate-spin" />
                    </div>
                ) : (
                    <AnimatePresence mode="wait">
                        {activeTab === "eleves" && (
                            <motion.div
                                key="eleves"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 8 }}
                                transition={{ duration: 0.18 }}
                                className="space-y-5"
                            >
                                <div className="flex flex-wrap items-end gap-4">
                                    <div className="flex-1 min-w-[240px]">
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.28em] mb-2">Classe</label>
                                        <div className="relative">
                                            <select
                                                value={selectedClass}
                                                onChange={(e) => setSelectedClass(e.target.value)}
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl pl-4 pr-10 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold"
                                            >
                                                <option value="">Choisir une classe</option>
                                                {classList.map((c) => (
                                                    <option key={c} value={c}>{c}</option>
                                                ))}
                                            </select>
                                            <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 pointer-events-none" />
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-[220px]">
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.28em] mb-2">Période</label>
                                        <div className="relative">
                                            <select
                                                value={period}
                                                onChange={(e) => setPeriod(e.target.value)}
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl pl-4 pr-10 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold"
                                            >
                                                {(periods.length ? periods.map((p) => p.name) : ["Trimestre 1", "Trimestre 2", "Trimestre 3"]).map((p) => (
                                                    <option key={p} value={p}>{p}</option>
                                                ))}
                                            </select>
                                            <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 pointer-events-none" />
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-[220px]">
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.28em] mb-2">Recherche</label>
                                        <FloatingInput value={search} onChange={setSearch} label="Rechercher un élève…" />
                                    </div>
                                    <div className="min-w-[180px]">
                                        <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.28em] mb-2">Statut</label>
                                        <div className="flex items-center gap-2">
                                            <span className={`inline-flex items-center px-3 py-2 rounded-2xl text-[10px] font-black uppercase tracking-widest border ${
                                                activePeriodStatus?.isValidated
                                                    ? "bg-green-500/10 text-green-300 border-green-500/20 shadow-[0_0_18px_rgba(34,197,94,0.12)]"
                                                    : "bg-amber-500/10 text-amber-300 border-amber-500/20 shadow-[0_0_18px_rgba(245,158,11,0.10)]"
                                            }`}>
                                                {activePeriodStatus?.isValidated ? "Validé & Verrouillé" : "Saisie en cours"}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {!selectedClass ? (
                                    <div className="text-center py-12 text-slate-400">
                                        <GraduationCap className="w-12 h-12 mx-auto mb-3 opacity-60" />
                                        <p className="font-black uppercase tracking-widest text-xs">Aucune classe sélectionnée</p>
                                        <p className="text-sm mt-1">Choisissez une classe, ou allez à l&apos;inscription des élèves.</p>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto rounded-2xl border border-blue-900/20 bg-[#0A192F]/60">
                                        <table className="w-full text-left border-collapse">
                                            <thead>
                                                <tr className="text-[10px] uppercase tracking-[0.25em] text-slate-500 border-b border-blue-900/20">
                                                    <th className="py-4 px-4 font-black">Élève</th>
                                                    {visibleSubjects.map((sub) => (
                                                        <th key={sub.id} className="py-4 px-3 font-black text-center min-w-[110px]">
                                                            <div className="flex flex-col items-center">
                                                                <span className="text-slate-300">{sub.name}</span>
                                                                <span className="text-[9px] text-slate-600 normal-case tracking-normal">/{sub.maxPoints ?? 20}</span>
                                                            </div>
                                                        </th>
                                                    ))}
                                                    <th className="py-4 px-4 font-black text-right">Action</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {visibleStudents.map((student) => {
                                                    const studentGrades = grades[student.id] || {};
                                                    const hasAtLeastOneGrade = visibleSubjects.some((s) => typeof studentGrades[s.name] === "number");
                                                    const showViewBulletin =
                                                        (isAdminEcole && hasAtLeastOneGrade) ||
                                                        (isTeacher && activePeriodStatus?.isValidated === true);
                                                    const domainTotals =
                                                        selectedLevelConfig?.domains?.map((d) => {
                                                            const domainSubjects = activeSubjects.filter((s) => s.domainId === d.id);
                                                            const hasAny = domainSubjects.some((s) => typeof studentGrades[s.name] === "number");
                                                            const points = domainSubjects.reduce((sum, s) => {
                                                                const v = studentGrades[s.name];
                                                                return sum + (typeof v === "number" ? v : 0);
                                                            }, 0);
                                                            const max = domainSubjects.reduce((sum, s) => sum + (s.maxPoints ?? 0), 0);
                                                            return { id: d.id, label: d.label, hasAny, points, max };
                                                        }) ?? [];

                                                    return (
                                                    <>
                                                    <tr key={student.id} className="border-b border-blue-900/10 hover:bg-white/5 transition-colors">
                                                        <td className="py-4 px-4" title={showViewBulletin ? "Cliquez pour voir le bulletin" : undefined}>
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/40 to-orange-600/30 border border-amber-500/20 flex items-center justify-center text-white font-black">
                                                                    {(student.name || "?").charAt(0).toUpperCase()}
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <p className="font-black text-white truncate" title={showViewBulletin ? "Cliquez pour voir le bulletin" : undefined}>{student.name}</p>
                                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest bg-blue-500/10 text-blue-300 border border-blue-500/20">
                                                                        {student.className}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        {visibleSubjects.map((sub) => {
                                                            const key = `${student.id}__${sub.name}`;
                                                            const rawVal = grades[student.id]?.[sub.name];
                                                            const subjectMax = sub.maxPoints ?? 20;
                                                            const numericVal = typeof rawVal === "number" ? rawVal : NaN;
                                                            const isFail = !Number.isNaN(numericVal) && numericVal < subjectMax * 0.5;
                                                            const isTouched = !!touchedCells[key];
                                                            const canEditThisSubject = canEditSubject(sub);
                                                            const isGradeInputDisabled = isLockedForTeacher || !canEditThisSubject || isReadOnlyGrades;
                                                            return (
                                                                <td key={sub.id} className="py-3 px-2">
                                                                    <div className="flex flex-col items-center gap-1">
                                                                        <input
                                                                            type="number"
                                                                            min={0}
                                                                            max={subjectMax}
                                                                            step={0.5}
                                                                            value={Number.isNaN(numericVal) ? "" : numericVal}
                                                                            onChange={(e) => {
                                                                                if (isGradeInputDisabled) return;
                                                                                let v = parseFloat(e.target.value);
                                                                                if (Number.isNaN(v)) v = 0;
                                                                                if (v < 0) v = 0;
                                                                                if (v > subjectMax) v = subjectMax;
                                                                                setGrade(student.id, sub.name, v);
                                                                            }}
                                                                            disabled={isGradeInputDisabled}
                                                                            title={isGradeInputDisabled ? "Seul l'enseignant de ce cours peut modifier les notes" : undefined}
                                                                            className={`w-16 py-1.5 px-2 bg-[#112240] border border-blue-900/25 rounded-xl text-center font-black focus:outline-none focus:border-amber-500/45 transition-colors text-xs ${
                                                                                isGradeInputDisabled ? "opacity-50 cursor-not-allowed" : ""
                                                                            } ${isFail ? "text-red-400" : "text-white"}`}
                                                                        />
                                                                        <div className="h-3 flex items-center justify-center">
                                                                            {!isGradeInputDisabled && (
                                                                                <span
                                                                                    className={`inline-block w-2 h-2 rounded-full transition-all ${
                                                                                        isTouched ? "bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.7)]" : "bg-slate-600"
                                                                                    }`}
                                                                                />
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                            );
                                                        })}
                                                        <td className="py-4 px-4 text-right">
                                                            {showViewBulletin ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleViewBulletin(student)}
                                                                    disabled={reportGeneratingStudentId === student.id}
                                                                    className="bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/20 hover:border-blue-500/35 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all inline-flex items-center gap-2 disabled:opacity-70 disabled:cursor-wait"
                                                                    title="Voir le bulletin"
                                                                >
                                                                    {reportGeneratingStudentId === student.id ? (
                                                                        <>
                                                                            <Loader2 className="w-4 h-4 animate-spin" />
                                                                            Loading...
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <Eye className="w-4 h-4" />
                                                                            VOIR BULLETIN
                                                                        </>
                                                                    )}
                                                                </button>
                                                            ) : canEditAnyGrade && !isReadOnlyGrades ? (
                                                                <button
                                                                    onClick={() => saveStudentGrades(student.id)}
                                                                    disabled={saving === student.id || isLockedForTeacher}
                                                                    className={`bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/20 hover:border-amber-500/35 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all inline-flex items-center gap-2 ${
                                                                        isLockedForTeacher ? "opacity-50 cursor-not-allowed hover:bg-amber-500/15" : ""
                                                                    }`}
                                                                >
                                                                    {saving === student.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                                                    Enregistrer
                                                                </button>
                                                            ) : (
                                                                <span
                                                                    className="text-[10px] font-black uppercase tracking-widest text-slate-500"
                                                                    title="Seul l'enseignant de ce cours peut modifier les notes"
                                                                >
                                                                    Lecture seule
                                                                </span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {domainTotals.length > 0 ? (
                                                        <tr key={`${student.id}__domains`} className="border-b border-blue-900/10 bg-[#0A192F]/20">
                                                            <td colSpan={visibleSubjects.length + 2} className="px-4 py-2">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    {domainTotals.map((d) => (
                                                                        <span
                                                                            key={d.id}
                                                                            className="inline-flex items-center px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border bg-blue-500/10 text-blue-300 border-blue-500/20"
                                                                        >
                                                                            {d.label}: {d.hasAny ? d.points.toFixed(1) : "-"} / {d.max}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    ) : null}
                                                    </>
                                                );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </motion.div>
                        )}

                        {activeTab === "classes" && (
                            <motion.div
                                key="classes"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 8 }}
                                transition={{ duration: 0.18 }}
                            >
                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                                    {(classList.length ? classList : ["Aucune classe"]).map((c) => {
                                        const count = students.filter((s) => s.className === c).length;
                                        const status = periodStatusByClass[c]?.isValidated ? "valid" : "in_progress";
                                        const classMeta = classes.find((cl) => cl.name === c);
                                        const levelLabel = classMeta?.level ? getLevelLabel(classMeta.level) : null;
                                        const subjectCount = classMeta?.level ? (getSubjectsForLevel(classMeta.level)?.length ?? 0) : subjects.length;
                                        return (
                                            <div key={c} className="bg-[#0A192F]/60 border border-blue-900/20 rounded-[2rem] p-6 hover:border-amber-500/25 transition-all shadow-xl">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div>
                                                        <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Classe</p>
                                                        <h3 className="text-xl font-black text-white mt-2">{c}</h3>
                                                    </div>
                                                    <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/20 flex items-center justify-center">
                                                        <Layers className="w-5 h-5 text-amber-400" />
                                                    </div>
                                                </div>
                                                <div className="mt-4 flex flex-wrap items-center gap-2">
                                                    <span className={`inline-flex items-center px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${
                                                        status === "valid"
                                                            ? "bg-green-500/10 text-green-300 border-green-500/20 shadow-[0_0_18px_rgba(34,197,94,0.12)]"
                                                            : "bg-amber-500/10 text-amber-300 border-amber-500/20 shadow-[0_0_18px_rgba(245,158,11,0.10)]"
                                                    }`}>
                                                        {status === "valid" ? "Validé & Verrouillé" : "Saisie en cours"}
                                                    </span>
                                                    {levelLabel && (
                                                        <span className="inline-flex items-center px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border bg-blue-500/10 text-blue-300 border-blue-500/20">
                                                            {levelLabel}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-5 grid grid-cols-2 gap-3">
                                                    <StatPill label="Élèves" value={count.toString()} />
                                                    <StatPill label="Matières" value={subjectCount.toString()} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </motion.div>
                        )}

                        {activeTab === "matieres" && (
                            <motion.div
                                key="matieres"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 8 }}
                                transition={{ duration: 0.18 }}
                                className="space-y-4"
                            >
                                <div className="overflow-x-auto rounded-2xl border border-blue-900/20 bg-[#0A192F]/60">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="text-[10px] uppercase tracking-[0.25em] text-slate-500 border-b border-blue-900/20">
                                                <th className="py-4 px-4 font-black">Matière</th>
                                                <th className="py-4 px-4 font-black">Poids</th>
                                                <th className="py-4 px-4 font-black">Max Points</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(isTeacher ? visibleSubjects : activeSubjects).map((s) => (
                                                <tr key={s.id} className="border-b border-blue-900/10 hover:bg-white/5 transition-colors">
                                                    <td className="py-4 px-4">
                                                        <p className="font-black text-white">{s.name}</p>
                                                    </td>
                                                    <td className="py-4 px-4 text-amber-300 font-black">{s.weight ?? 1}</td>
                                                    <td className="py-4 px-4 text-slate-300 font-black">{s.maxPoints ?? 20}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </motion.div>
                        )}

                        {activeTab === "periodes" && (
                            <motion.div
                                key="periodes"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 8 }}
                                transition={{ duration: 0.18 }}
                                className="space-y-4"
                            >
                                <div className="space-y-3">
                                    {(periods.length ? periods : [{ id: "t1", name: "Trimestre 1", order: 1 }, { id: "t2", name: "Trimestre 2", order: 2 }, { id: "t3", name: "Trimestre 3", order: 3 }]).map((p: any) => (
                                        <div key={p.id} className="bg-[#0A192F]/60 border border-blue-900/20 rounded-2xl p-5 flex items-center justify-between hover:border-amber-500/25 transition-all">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                                                    <FileText className="w-5 h-5 text-blue-300" />
                                                </div>
                                                <div>
                                                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Période</p>
                                                    <p className="text-white font-black mt-1">{p.name}</p>
                                                </div>
                                            </div>
                                            <span className="text-[10px] font-black uppercase tracking-widest bg-amber-500/10 text-amber-300 border border-amber-500/20 px-3 py-1 rounded-full">
                                                Ordre: {p.order ?? 1}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                )}
            </div>

            {/* NextAdmin-style modal */}
            <AnimatePresence>
                {isModalOpen && modalKind && (
                    <motion.div
                        className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#0A192F]/90 backdrop-blur-md"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96, y: 10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.98, y: 10 }}
                            transition={{ type: "spring", stiffness: 260, damping: 22 }}
                            className="w-full max-w-md bg-[#112240] rounded-[2rem] border border-amber-500/20 shadow-2xl overflow-hidden"
                        >
                            <div className="px-7 py-6 border-b border-blue-900/20 flex items-center justify-between">
                                <div>
                                    <p className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black">Créer</p>
                                    <h3 className="text-white font-black text-lg mt-1">
                                        {modalKind === "class" ? "Nouvelle classe" : modalKind === "subject" ? "Nouvelle matière" : "Nouvelle période"}
                                    </h3>
                                </div>
                                <button onClick={closeModal} className="text-slate-400 hover:text-white font-black px-3 py-2 rounded-xl hover:bg-white/5">×</button>
                            </div>

                            <div className="p-7 space-y-4">
                                {modalKind === "class" && (
                                    <>
                                        <FloatingInput value={newClassName} onChange={setNewClassName} label="Nom de la classe" />
                                        <div>
                                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.28em] mb-2">Niveau (RDC)</label>
                                            <div className="relative">
                                                <select
                                                    value={newClassLevel}
                                                    onChange={(e) => setNewClassLevel(e.target.value)}
                                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl pl-4 pr-10 py-3 text-white focus:outline-none focus:border-amber-500/45 transition-colors font-bold"
                                                >
                                                    {RDC_LEVEL_IDS.map((id) => (
                                                        <option key={id} value={id}>{getLevelLabel(id)}</option>
                                                    ))}
                                                </select>
                                                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500 pointer-events-none" />
                                            </div>
                                            <p className="text-[10px] text-slate-500 mt-1.5">Les matières seront liées automatiquement à ce niveau.</p>
                                        </div>
                                    </>
                                )}
                                {modalKind === "subject" && (
                                    <>
                                        <FloatingInput value={newSubject.name} onChange={(v) => setNewSubject((p) => ({ ...p, name: v }))} label="Nom de la matière" />
                                        <div className="grid grid-cols-2 gap-3">
                                            <FloatingInput
                                                value={String(newSubject.weight)}
                                                onChange={(v) => setNewSubject((p) => ({ ...p, weight: Number(v) || 1 }))}
                                                label="Poids"
                                                inputMode="numeric"
                                            />
                                            <FloatingInput
                                                value={String(newSubject.maxPoints)}
                                                onChange={(v) => setNewSubject((p) => ({ ...p, maxPoints: Number(v) || 20 }))}
                                                label="Max points"
                                                inputMode="numeric"
                                            />
                                        </div>
                                    </>
                                )}
                                {modalKind === "period" && (
                                    <>
                                        <FloatingInput value={newPeriod.name} onChange={(v) => setNewPeriod((p) => ({ ...p, name: v }))} label="Nom de la période" />
                                        <FloatingInput
                                            value={String(newPeriod.order)}
                                            onChange={(v) => setNewPeriod((p) => ({ ...p, order: Number(v) || 1 }))}
                                            label="Ordre (1,2,3...)"
                                            inputMode="numeric"
                                        />
                                    </>
                                )}
                            </div>

                            <div className="px-7 py-6 border-t border-blue-900/20 flex items-center justify-end gap-3">
                                <button onClick={closeModal} className="px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest text-slate-300 border border-blue-900/30 hover:bg-white/5 transition-all">
                                    Annuler
                                </button>
                                <button
                                    onClick={modalKind === "class" ? createClass : modalKind === "subject" ? createSubject : createPeriod}
                                    className="px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest bg-amber-500 text-slate-900 hover:bg-amber-400 transition-all shadow-lg shadow-amber-500/15"
                                >
                                    Créer
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

function FloatingInput(props: { value: string; onChange: (v: string) => void; label: string; inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"] }) {
    const { value, onChange, label, inputMode } = props;
    const hasValue = (value ?? "").length > 0;
    return (
        <div className="relative">
            <input
                value={value}
                onChange={(e) => onChange(e.target.value)}
                inputMode={inputMode}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 pt-5 pb-3 text-white font-bold focus:outline-none focus:border-amber-500/45 transition-colors"
            />
            <span
                className={`absolute left-4 transition-all pointer-events-none font-black uppercase tracking-widest text-[10px] ${hasValue ? "top-2 text-amber-400/80" : "top-1/2 -translate-y-1/2 text-slate-500"}`}
            >
                {label}
            </span>
        </div>
    );
}

function StatPill({ label, value }: { label: string; value: string }) {
    return (
        <div className="bg-[#112240] border border-blue-900/20 rounded-2xl px-4 py-3">
            <p className="text-[10px] uppercase tracking-[0.28em] text-slate-600 font-black">{label}</p>
            <p className="text-white font-black text-lg mt-1">{value}</p>
        </div>
    );
}
