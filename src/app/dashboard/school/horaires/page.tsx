"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { db, fetchStaff, type Staff } from "@/lib/firebase";
import {
    canAccessSchoolModule,
    canEditSchoolTimetable,
    getSchoolId,
    isClassScopedTeacher,
} from "@/lib/school-logic";
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
    where,
    writeBatch,
} from "firebase/firestore";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, Download, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import Link from "next/link";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const DAY_OPTIONS: { value: number; label: string }[] = [
    { value: 1, label: "Lundi" },
    { value: 2, label: "Mardi" },
    { value: 3, label: "Mercredi" },
    { value: 4, label: "Jeudi" },
    { value: 5, label: "Vendredi" },
    { value: 6, label: "Samedi" },
    { value: 7, label: "Dimanche" },
];

const TABLE_DAYS = DAY_OPTIONS.filter((d) => d.value <= 6);

function schoolYearLabelRdc(d = new Date()): string {
    const m = d.getMonth();
    const y = d.getFullYear();
    const start = m >= 8 ? y : y - 1;
    return `${start}-${start + 1}`;
}

function dayLabel(v: number): string {
    return DAY_OPTIONS.find((d) => d.value === v)?.label ?? String(v);
}

function parseTimeToMinutes(t: string): number {
    const [h, m] = t.split(":").map((x) => parseInt(x, 10));
    if (Number.isNaN(h) || Number.isNaN(m)) return 0;
    return h * 60 + m;
}

export type TimetableSlot = {
    id: string;
    schoolId: string;
    schoolYear: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    classId: string;
    className?: string;
    teacherId: string;
    teacherName?: string;
    subjectLabel?: string;
    room?: string;
};

const TIMETABLE_TEACHER_STAFF_ROLES = new Set(["Enseignant", "Coordinateur", "Préfet des études"]);

function isTimetableTeacherStaff(s: Staff): boolean {
    return TIMETABLE_TEACHER_STAFF_ROLES.has(String(s.role || ""));
}

export default function SchoolHorairesPage() {
    const { profile: user } = useAuth();
    const schoolId = user ? getSchoolId(user) : "";
    const canEdit = canEditSchoolTimetable(user);
    const isTeacherScoped = isClassScopedTeacher(user);
    const roleLC = (user?.role || "").toLowerCase();
    const isAdminEcole = roleLC === "admin_ecole" || roleLC === "admin ecole";

    const [schoolYear, setSchoolYear] = useState(() => schoolYearLabelRdc());
    const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
    const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
    const [staffTeachers, setStaffTeachers] = useState<Staff[]>([]);
    const [slots, setSlots] = useState<TimetableSlot[]>([]);
    const [loading, setLoading] = useState(true);
    const [staffLoading, setStaffLoading] = useState(false);

    // Slot form modal
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({
        dayOfWeek: 1,
        startTime: "08:00",
        endTime: "09:00",
        classId: "",
        teacherId: "",
        subjectLabel: "",
        room: "",
    });

    // Replace teacher modal (admin_ecole)
    const [replaceModalOpen, setReplaceModalOpen] = useState(false);
    const [replaceSourceId, setReplaceSourceId] = useState("");
    const [replaceTargetId, setReplaceTargetId] = useState("");
    const [replacing, setReplacing] = useState(false);

    const allowedHere = user && canAccessSchoolModule(user) && schoolId;

    const filteredSlots = useMemo(() => {
        const byYear = slots.filter((s) => s.schoolYear === schoolYear);
        if (!isTeacherScoped || !user?.uid) return byYear;
        return byYear.filter((s) => s.teacherId === user.uid);
    }, [slots, schoolYear, isTeacherScoped, user?.uid]);

    const classNameById = useMemo(
        () => Object.fromEntries(classes.map((c) => [c.id, c.name])),
        [classes]
    );

    const teacherOptions = useMemo(() => {
        const byId = new Map<string, { id: string; name: string; role: string }>();
        for (const s of staffTeachers) {
            byId.set(s.id, { id: s.id, name: s.name || s.email || s.id, role: String(s.role) });
        }
        for (const sl of slots) {
            if (!byId.has(sl.teacherId)) {
                byId.set(sl.teacherId, {
                    id: sl.teacherId,
                    name: sl.teacherName || sl.teacherId,
                    role: "—",
                });
            }
        }
        return Array.from(byId.values());
    }, [staffTeachers, slots]);

    const teacherNameById = useMemo(() => {
        const m: Record<string, string> = {};
        for (const o of teacherOptions) m[o.id] = o.name;
        return m;
    }, [teacherOptions]);

    // Teachers present in filteredSlots (at least 1 créneau)
    const activeTeachers = useMemo(() => {
        const seen = new Map<string, { id: string; name: string; role: string }>();
        for (const s of filteredSlots) {
            if (!seen.has(s.teacherId)) {
                seen.set(s.teacherId, {
                    id: s.teacherId,
                    name: s.teacherName || teacherNameById[s.teacherId] || s.teacherId,
                    role: teacherOptions.find((t) => t.id === s.teacherId)?.role || "—",
                });
            }
        }
        return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
    }, [filteredSlots, teacherNameById, teacherOptions]);

    // Cross-table: slotsByTeacherAndDay[teacherId][dayOfWeek] = TimetableSlot[]
    const slotsByTeacherAndDay = useMemo(() => {
        const map: Record<string, Record<number, TimetableSlot[]>> = {};
        for (const s of filteredSlots) {
            if (!map[s.teacherId]) map[s.teacherId] = {};
            if (!map[s.teacherId][s.dayOfWeek]) map[s.teacherId][s.dayOfWeek] = [];
            map[s.teacherId][s.dayOfWeek].push(s);
        }
        for (const tid of Object.keys(map)) {
            for (const day of Object.keys(map[tid])) {
                map[tid][Number(day)].sort(
                    (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
                );
            }
        }
        return map;
    }, [filteredSlots]);

    // Load classes
    useEffect(() => {
        if (!allowedHere) return;
        setLoading(true);
        const qClasses = query(
            collection(db, "school_classes"),
            where("schoolId", "==", schoolId),
            orderBy("createdAt", "desc")
        );
        const unsub = onSnapshot(
            qClasses,
            (snap) => {
                setClasses(snap.docs.map((d) => ({ id: d.id, name: String((d.data() as Record<string, unknown>).name ?? "") })));
                setLoading(false);
            },
            (e) => { console.error(e); setLoading(false); }
        );
        return () => unsub();
    }, [allowedHere, schoolId]);

    // Load subjects
    useEffect(() => {
        if (!allowedHere) return;
        const qSubjects = query(
            collection(db, "school_subjects"),
            where("schoolId", "==", schoolId),
            orderBy("createdAt", "desc")
        );
        const unsub = onSnapshot(qSubjects, (snap) => {
            setSubjects(snap.docs.map((d) => ({ id: d.id, name: String((d.data() as Record<string, unknown>).name ?? "") })));
        }, console.error);
        return () => unsub();
    }, [allowedHere, schoolId]);

    // Load staff teachers (for edit modal)
    useEffect(() => {
        if (!allowedHere || !canEdit) return;
        setStaffLoading(true);
        fetchStaff(schoolId)
            .then((list) => setStaffTeachers(list.filter(isTimetableTeacherStaff)))
            .catch(console.error)
            .finally(() => setStaffLoading(false));
    }, [allowedHere, schoolId, canEdit]);

    // Load slots (realtime)
    useEffect(() => {
        if (!allowedHere) return;
        const qSlots = query(collection(db, "school_timetable_slots"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(qSlots, (snap) => {
            setSlots(snap.docs.map((d) => {
                const x = d.data() as Record<string, unknown>;
                return {
                    id: d.id,
                    schoolId: String(x.schoolId ?? ""),
                    schoolYear: String(x.schoolYear ?? ""),
                    dayOfWeek: typeof x.dayOfWeek === "number" ? x.dayOfWeek : Number(x.dayOfWeek) || 1,
                    startTime: String(x.startTime ?? ""),
                    endTime: String(x.endTime ?? ""),
                    classId: String(x.classId ?? ""),
                    className: x.className != null ? String(x.className) : undefined,
                    teacherId: String(x.teacherId ?? ""),
                    teacherName: x.teacherName != null ? String(x.teacherName) : undefined,
                    subjectLabel: x.subjectLabel != null ? String(x.subjectLabel) : undefined,
                    room: x.room != null ? String(x.room) : undefined,
                };
            }));
        }, console.error);
        return () => unsub();
    }, [allowedHere, schoolId]);

    const openCreate = () => {
        setEditingId(null);
        setForm({
            dayOfWeek: 1,
            startTime: "08:00",
            endTime: "09:00",
            classId: classes[0]?.id ?? "",
            teacherId: teacherOptions[0]?.id ?? "",
            subjectLabel: "",
            room: "",
        });
        setModalOpen(true);
    };

    const openEdit = (s: TimetableSlot) => {
        setEditingId(s.id);
        setForm({
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            classId: s.classId,
            teacherId: s.teacherId,
            subjectLabel: s.subjectLabel ?? "",
            room: s.room ?? "",
        });
        setModalOpen(true);
    };

    const closeModal = () => { setModalOpen(false); setEditingId(null); };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !schoolId || !canEdit) return;
        if (!form.classId || !form.teacherId) { alert("Classe et enseignant sont obligatoires."); return; }
        if (parseTimeToMinutes(form.startTime) >= parseTimeToMinutes(form.endTime)) {
            alert("L'heure de fin doit être après l'heure de début."); return;
        }
        const clsName = classNameById[form.classId] || "";
        const tName = teacherNameById[form.teacherId] || "";
        setSaving(true);
        try {
            const base = {
                schoolId, schoolYear,
                dayOfWeek: form.dayOfWeek,
                startTime: form.startTime,
                endTime: form.endTime,
                classId: form.classId,
                className: clsName,
                teacherId: form.teacherId,
                teacherName: tName,
                subjectLabel: form.subjectLabel.trim(),
                room: form.room.trim(),
                updatedAt: serverTimestamp(),
            };
            if (editingId) {
                await updateDoc(doc(db, "school_timetable_slots", editingId), base);
            } else {
                await addDoc(collection(db, "school_timetable_slots"), { ...base, createdAt: serverTimestamp() });
            }
            closeModal();
        } catch (err: unknown) {
            console.error(err);
            alert(err instanceof Error ? err.message : "Erreur à l'enregistrement");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = useCallback(async (id: string) => {
        if (!canEdit) return;
        if (!confirm("Supprimer ce créneau ?")) return;
        try { await deleteDoc(doc(db, "school_timetable_slots", id)); }
        catch (err) { console.error(err); alert("Suppression impossible"); }
    }, [canEdit]);

    // Supprimer tous les créneaux d'un enseignant (admin_ecole)
    const handleDeleteTeacherSlots = useCallback(async (teacherId: string, teacherName: string) => {
        if (!isAdminEcole) return;
        if (!confirm(`Supprimer tous les créneaux de ${teacherName} pour l'année ${schoolYear} ?`)) return;
        try {
            const snap = await getDocs(query(
                collection(db, "school_timetable_slots"),
                where("schoolId", "==", schoolId),
                where("schoolYear", "==", schoolYear),
                where("teacherId", "==", teacherId)
            ));
            const batch = writeBatch(db);
            snap.docs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
        } catch (err) { console.error(err); alert("Suppression impossible"); }
    }, [isAdminEcole, schoolId, schoolYear]);

    // Remplacer l'enseignant X par Y sur tous ses créneaux (admin_ecole)
    const handleReplaceTeacher = async () => {
        if (!isAdminEcole || !replaceSourceId || !replaceTargetId || replaceSourceId === replaceTargetId) return;
        setReplacing(true);
        try {
            const snap = await getDocs(query(
                collection(db, "school_timetable_slots"),
                where("schoolId", "==", schoolId),
                where("schoolYear", "==", schoolYear),
                where("teacherId", "==", replaceSourceId)
            ));
            const newName = teacherNameById[replaceTargetId] || replaceTargetId;
            const batch = writeBatch(db);
            snap.docs.forEach((d) => batch.update(d.ref, {
                teacherId: replaceTargetId,
                teacherName: newName,
                updatedAt: serverTimestamp(),
            }));
            await batch.commit();
            setReplaceModalOpen(false);
            setReplaceSourceId("");
            setReplaceTargetId("");
        } catch (err) { console.error(err); alert("Remplacement impossible"); }
        finally { setReplacing(false); }
    };

    // Export PDF
    const handleExportPDF = () => {
        const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
        doc.setFontSize(14);
        doc.text(`Emploi du temps — ${schoolYear}`, 14, 15);
        doc.setFontSize(8);
        doc.text(`Établissement : ${schoolId}   |   Imprimé le ${new Date().toLocaleDateString("fr-FR")}`, 14, 22);

        const head = [["Enseignant", ...TABLE_DAYS.map((d) => d.label)]];
        const body = activeTeachers.map((teacher) => {
            const row: string[] = [teacher.name];
            for (const day of TABLE_DAYS) {
                const daySlots = slotsByTeacherAndDay[teacher.id]?.[day.value] ?? [];
                if (daySlots.length === 0) {
                    row.push("Journée pédagogique");
                } else {
                    row.push(daySlots.map((s) =>
                        `${s.startTime}–${s.endTime}  ${s.subjectLabel || "—"}  (${s.className || classNameById[s.classId] || ""})`
                    ).join("\n"));
                }
            }
            return row;
        });

        autoTable(doc, {
            startY: 28,
            head,
            body,
            styles: { fontSize: 7, cellPadding: 2, overflow: "linebreak", valign: "top" },
            headStyles: { fillColor: [15, 42, 102], textColor: 255, fontStyle: "bold" },
            columnStyles: { 0: { cellWidth: 38, fontStyle: "bold" } },
            alternateRowStyles: { fillColor: [245, 247, 250] },
        });

        doc.save(`emploi-du-temps-${schoolYear}.pdf`);
    };

    if (!user) return null;

    if (!allowedHere) {
        return (
            <div className="p-8 text-center text-slate-400">
                <p>Accès réservé au personnel de l'établissement.</p>
                <Link href="/dashboard" className="mt-4 inline-block text-amber-400 hover:underline text-sm font-bold">Retour</Link>
            </div>
        );
    }

    return (
        <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500">
            {/* ── Header ── */}
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
                <div>
                    <div className="flex items-center gap-3 text-amber-400 mb-2">
                        <CalendarClock className="w-8 h-8" />
                        <span className="text-[10px] font-black uppercase tracking-[0.2em]">Vie scolaire</span>
                    </div>
                    <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">Emploi du temps</h1>
                    <p className="text-slate-400 text-sm mt-2 max-w-xl">
                        {canEdit
                            ? "Gérez les créneaux hebdomadaires. Préfet, secrétaire et admin école peuvent modifier."
                            : "Consultation des créneaux. Les enseignants ne voient que leurs propres cours."}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <label className="flex flex-col gap-1 text-[10px] font-black uppercase text-slate-500 tracking-widest">
                        Année scolaire
                        <input
                            type="text"
                            value={schoolYear}
                            onChange={(e) => setSchoolYear(e.target.value.trim())}
                            className="bg-slate-900/80 border border-white/10 rounded-xl px-3 py-2 text-white text-sm font-bold min-w-[8rem]"
                            placeholder="2024-2025"
                        />
                    </label>
                    {activeTeachers.length > 0 && (
                        <button
                            type="button"
                            onClick={handleExportPDF}
                            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs uppercase tracking-widest px-4 py-2.5 rounded-xl transition-colors"
                        >
                            <Download className="w-4 h-4" />
                            Imprimer PDF
                        </button>
                    )}
                    {isAdminEcole && activeTeachers.length > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                setReplaceSourceId(activeTeachers[0]?.id ?? "");
                                setReplaceTargetId("");
                                setReplaceModalOpen(true);
                            }}
                            className="inline-flex items-center gap-2 bg-purple-700 hover:bg-purple-600 text-white font-black text-xs uppercase tracking-widest px-4 py-2.5 rounded-xl transition-colors"
                        >
                            <RefreshCw className="w-4 h-4" />
                            Remplacer un enseignant
                        </button>
                    )}
                    {canEdit && (
                        <button
                            type="button"
                            onClick={openCreate}
                            disabled={loading || !classes.length || staffLoading || !teacherOptions.length}
                            className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-xs uppercase tracking-widest px-4 py-2.5 rounded-xl disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                            <Plus className="w-4 h-4" />
                            Ajouter un créneau
                        </button>
                    )}
                </div>
            </div>

            {/* ── Warnings ── */}
            {!canEdit && isTeacherScoped && (
                <p className="text-xs text-slate-500 border border-white/5 rounded-xl px-4 py-3 bg-white/[0.02]">
                    Affichage filtré sur vos cours uniquement (compte enseignant).
                </p>
            )}
            {canEdit && !staffLoading && !staffTeachers.length && (
                <p className="text-amber-200/90 text-sm border border-amber-500/20 rounded-xl px-4 py-3 bg-amber-500/5">
                    Aucun personnel pédagogique trouvé. Ajoutez-les dans{" "}
                    <Link href="/dashboard/staff" className="underline font-bold">Personnel</Link>.
                </p>
            )}
            {canEdit && !loading && !classes.length && (
                <p className="text-slate-400 text-sm">
                    Créez d'abord des classes pour planifier l'emploi du temps.
                </p>
            )}

            {/* ── Tableau croisé enseignants × jours ── */}
            <div className="rounded-[1.5rem] border border-white/[0.06] bg-slate-900/40 backdrop-blur-xl overflow-hidden shadow-[0_20px_50px_-20px_rgba(0,0,0,0.5)]">
                {loading ? (
                    <div className="flex items-center justify-center py-24 text-slate-500 gap-2">
                        <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
                    </div>
                ) : activeTeachers.length === 0 ? (
                    <div className="py-16 text-center text-slate-500 text-sm">
                        Aucun créneau pour {schoolYear}{canEdit ? ". Utilisez « Ajouter un créneau »." : "."}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm min-w-[900px]">
                            <thead>
                                <tr className="border-b border-white/[0.06]">
                                    <th className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500 min-w-[160px] sticky left-0 bg-slate-900/95">
                                        Enseignant
                                    </th>
                                    {TABLE_DAYS.map((d) => (
                                        <th key={d.value} className="px-3 py-3 text-[10px] font-black uppercase tracking-widest text-amber-400 text-center">
                                            {d.label}
                                        </th>
                                    ))}
                                    {isAdminEcole && <th className="px-3 py-3 w-16" />}
                                </tr>
                            </thead>
                            <tbody>
                                {activeTeachers.map((teacher) => (
                                    <tr key={teacher.id} className="border-b border-white/[0.04] hover:bg-white/[0.02] transition-colors align-top">
                                        {/* Nom enseignant */}
                                        <td className="px-4 py-3 sticky left-0 bg-slate-900/95">
                                            <p className="font-black text-white text-sm">{teacher.name}</p>
                                            <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-0.5">{teacher.role}</p>
                                        </td>
                                        {/* Cellules par jour */}
                                        {TABLE_DAYS.map((day) => {
                                            const daySlots = slotsByTeacherAndDay[teacher.id]?.[day.value] ?? [];
                                            return (
                                                <td key={day.value} className="px-2 py-3 align-top min-w-[130px]">
                                                    {daySlots.length === 0 ? (
                                                        <span className="block text-center text-[10px] font-bold text-slate-600 italic py-1">
                                                            Journée pédagogique
                                                        </span>
                                                    ) : (
                                                        <div className="space-y-1.5">
                                                            {daySlots.map((s) => (
                                                                <div
                                                                    key={s.id}
                                                                    className="bg-amber-500/10 border border-amber-500/20 rounded-xl px-2 py-1.5 relative group"
                                                                >
                                                                    <p className="text-[10px] font-black text-amber-300 tabular-nums">
                                                                        {s.startTime}–{s.endTime}
                                                                    </p>
                                                                    <p className="text-[11px] font-bold text-white mt-0.5">
                                                                        {s.subjectLabel || "—"}
                                                                    </p>
                                                                    <p className="text-[9px] text-slate-400 mt-0.5">
                                                                        {s.className || classNameById[s.classId] || s.classId}
                                                                        {s.room ? ` · ${s.room}` : ""}
                                                                    </p>
                                                                    {canEdit && (
                                                                        <div className="absolute top-1 right-1 hidden group-hover:flex gap-0.5">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => openEdit(s)}
                                                                                className="p-1 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-white/10"
                                                                                title="Modifier"
                                                                            >
                                                                                <Pencil className="w-3 h-3" />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleDelete(s.id)}
                                                                                className="p-1 rounded-lg text-slate-400 hover:text-red-400 hover:bg-white/10"
                                                                                title="Supprimer"
                                                                            >
                                                                                <Trash2 className="w-3 h-3" />
                                                                            </button>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </td>
                                            );
                                        })}
                                        {/* Action suppression enseignant (admin_ecole) */}
                                        {isAdminEcole && (
                                            <td className="px-2 py-3 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteTeacherSlots(teacher.id, teacher.name)}
                                                    className="p-2 rounded-xl text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                                    title={`Supprimer tous les créneaux de ${teacher.name}`}
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* ── Modal : ajouter / modifier créneau ── */}
            <AnimatePresence>
                {modalOpen && canEdit && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                        onClick={closeModal}
                    >
                        <motion.div
                            initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-md rounded-[1.5rem] border border-white/10 bg-slate-900/95 backdrop-blur-xl p-6 shadow-2xl overflow-y-auto max-h-[90vh]"
                        >
                            <div className="flex items-center justify-between mb-6">
                                <h2 className="text-lg font-black text-white">
                                    {editingId ? "Modifier le créneau" : "Nouveau créneau"}
                                </h2>
                                <button type="button" onClick={closeModal} className="p-2 rounded-xl text-slate-400 hover:bg-white/5">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <form onSubmit={handleSave} className="space-y-4">
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Jour
                                    <select
                                        value={form.dayOfWeek}
                                        onChange={(e) => setForm((f) => ({ ...f, dayOfWeek: Number(e.target.value) }))}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                    >
                                        {DAY_OPTIONS.map((d) => (
                                            <option key={d.value} value={d.value}>{d.label}</option>
                                        ))}
                                    </select>
                                </label>
                                <div className="grid grid-cols-2 gap-3">
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Début
                                        <input type="time" value={form.startTime}
                                            onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                        />
                                    </label>
                                    <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                        Fin
                                        <input type="time" value={form.endTime}
                                            onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                                            className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                        />
                                    </label>
                                </div>
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Classe
                                    <select value={form.classId}
                                        onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                        required
                                    >
                                        <option value="">— Choisir une classe —</option>
                                        {classes.map((c) => (
                                            <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Enseignant
                                    <select value={form.teacherId}
                                        onChange={(e) => setForm((f) => ({ ...f, teacherId: e.target.value }))}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                        required
                                    >
                                        <option value="">— Choisir un enseignant —</option>
                                        {teacherOptions.map((s) => (
                                            <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Matière
                                    <select value={form.subjectLabel}
                                        onChange={(e) => setForm((f) => ({ ...f, subjectLabel: e.target.value }))}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                    >
                                        <option value="">— Aucune matière —</option>
                                        {subjects.map((s) => (
                                            <option key={s.id} value={s.name}>{s.name}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Salle (classe)
                                    <select value={form.room}
                                        onChange={(e) => setForm((f) => ({ ...f, room: e.target.value }))}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                    >
                                        <option value="">— Sans salle —</option>
                                        {classes.map((c) => (
                                            <option key={c.id} value={c.name}>{c.name}</option>
                                        ))}
                                    </select>
                                </label>
                                <div className="flex gap-3 pt-4">
                                    <button type="button" onClick={closeModal}
                                        className="flex-1 py-3 rounded-xl border border-white/10 text-slate-300 font-bold text-sm hover:bg-white/5">
                                        Annuler
                                    </button>
                                    <button type="submit" disabled={saving}
                                        className="flex-1 py-3 rounded-xl bg-amber-500 text-slate-900 font-black text-sm uppercase tracking-widest disabled:opacity-50">
                                        {saving ? "…" : "Enregistrer"}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ── Modal : remplacer enseignant (admin_ecole) ── */}
            <AnimatePresence>
                {replaceModalOpen && isAdminEcole && (
                    <motion.div
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
                        onClick={() => setReplaceModalOpen(false)}
                    >
                        <motion.div
                            initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full max-w-md rounded-[1.5rem] border border-purple-500/20 bg-slate-900/95 backdrop-blur-xl p-6 shadow-2xl"
                        >
                            <div className="flex items-center justify-between mb-6">
                                <h2 className="text-lg font-black text-white">Remplacer un enseignant</h2>
                                <button type="button" onClick={() => setReplaceModalOpen(false)}
                                    className="p-2 rounded-xl text-slate-400 hover:bg-white/5">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                            <div className="space-y-4">
                                <p className="text-sm text-slate-400">
                                    Tous les créneaux de l'enseignant sélectionné seront transférés au remplaçant pour{" "}
                                    <strong className="text-white">{schoolYear}</strong>.
                                </p>
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Enseignant à remplacer (X)
                                    <select value={replaceSourceId}
                                        onChange={(e) => setReplaceSourceId(e.target.value)}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                    >
                                        {activeTeachers.map((t) => (
                                            <option key={t.id} value={t.id}>{t.name}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="block text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                    Remplaçant (Y)
                                    <select value={replaceTargetId}
                                        onChange={(e) => setReplaceTargetId(e.target.value)}
                                        className="mt-1 w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm font-bold"
                                    >
                                        <option value="">— Choisir le remplaçant —</option>
                                        {teacherOptions
                                            .filter((t) => t.id !== replaceSourceId)
                                            .map((t) => (
                                                <option key={t.id} value={t.id}>{t.name} ({t.role})</option>
                                            ))}
                                    </select>
                                </label>
                                <div className="flex gap-3 pt-2">
                                    <button type="button" onClick={() => setReplaceModalOpen(false)}
                                        className="flex-1 py-3 rounded-xl border border-white/10 text-slate-300 font-bold text-sm hover:bg-white/5">
                                        Annuler
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!replaceTargetId || replaceSourceId === replaceTargetId || replacing}
                                        onClick={handleReplaceTeacher}
                                        className="flex-1 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-sm uppercase tracking-widest disabled:opacity-40 disabled:pointer-events-none transition-colors"
                                    >
                                        {replacing ? "…" : "Confirmer"}
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
