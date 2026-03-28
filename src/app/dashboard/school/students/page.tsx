"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, addDoc, doc, updateDoc, serverTimestamp, onSnapshot } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import Link from "next/link";
import { Users, Plus, Edit, Search, GraduationCap, Printer, CreditCard, Shield } from "lucide-react";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { QRCodeSVG } from "qrcode.react";
import { StudentForm, type StudentFormData } from "@/components/forms/StudentForm";
import FeeExemptionModal from "@/components/forms/FeeExemptionModal";
import { syncParentPortalMirror } from "@/lib/syncParentPortalMirror";
import {
    buildTeacherPedagogicalScopeKeys,
    canManageStudentRecords,
    canViewSchoolStudents,
    getSchoolId,
    isClassScopedTeacher,
    studentInTeacherClassScope,
    type SchoolClassPedagogy,
} from "@/lib/school-logic";
import { useTeacherScope } from "@/hooks/useTeacherScope";
import { useSchoolPedagogyForTeacherScope } from "@/hooks/useSchoolPedagogyForTeacherScope";

export default function StudentsPage() {
    const { profile: user, employerName } = useAuth();
    const financeDeniedHandled = useRef(false);
    const [financeAccessDeniedMessage, setFinanceAccessDeniedMessage] = useState("");
    const [students, setStudents] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [printingStudent, setPrintingStudent] = useState<any | null>(null);
    
    const [formData, setFormData] = useState({
        name: "",
        className: "",
        contact: "",
        matricule: "",
        totalFees: 0,
        initialPayment: 0,
    });
    const [isSaving, setIsSaving] = useState(false);
    const [editStudent, setEditStudent] = useState<any | null>(null);
    const [exemptionStudent, setExemptionStudent] = useState<any | null>(null);
    const roleLC = ((user?.role as string) || "").toLowerCase();
    const canAccessCards = roleLC === "admin_ecole" || roleLC === "comptable";
    const teacherScoped = isClassScopedTeacher(user);
    const schoolId = user ? getSchoolId(user) : "";
    const { data: teacherScope, isLoading: teacherScopeLoading } = useTeacherScope(user, teacherScoped);
    const needsSubjectPedagogy =
        teacherScoped && (teacherScope?.assignedSubjects?.length ?? 0) > 0;
    const { data: pedagogyBundle, loading: pedagogyLoading } = useSchoolPedagogyForTeacherScope(
        schoolId,
        teacherScoped
    );
    const canManage = canManageStudentRecords(user);

    const [schoolClasses, setSchoolClasses] = useState<SchoolClassPedagogy[]>([]);

    const pedagogyBlocking = needsSubjectPedagogy && pedagogyLoading;

    useEffect(() => {
        if (!user || !canViewSchoolStudents(user)) return;
        fetchStudents();
    }, [user]);

    useEffect(() => {
        if (typeof window === "undefined" || financeDeniedHandled.current) return;
        const sp = new URLSearchParams(window.location.search);
        if (sp.get("financeAccessDenied") !== "1") return;
        financeDeniedHandled.current = true;
        setFinanceAccessDeniedMessage("Accès refusé : Section réservée à la comptabilité");
        sp.delete("financeAccessDenied");
        const qs = sp.toString();
        const path = window.location.pathname + (qs ? `?${qs}` : "");
        window.history.replaceState(null, "", path);
    }, []);

    useEffect(() => {
        if (!user || !canViewSchoolStudents(user) || !schoolId) return;

        const q = query(collection(db, "school_classes"), where("schoolId", "==", schoolId));
        const unsubscribe = onSnapshot(
            q,
            (snap) =>
                setSchoolClasses(
                    snap.docs.map((d) => {
                        const x = d.data() as Record<string, unknown>;
                        return {
                            id: d.id,
                            name: String(x.name ?? ""),
                            level: x.level != null ? String(x.level) : null,
                            structureId: x.structureId != null ? String(x.structureId) : null,
                        };
                    })
                ),
            console.error
        );
        return () => unsubscribe();
    }, [user, schoolId]);

    const fetchStudents = async () => {
        setLoading(true);
        try {
            const sid = getSchoolId(user!);
            const q = query(collection(db, "students"), where("schoolId", "==", sid));
            const snap = await getDocs(q);
            setStudents(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleAddStudent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name || !formData.className) return;
        setIsSaving(true);
        const schoolId = getSchoolId(user);
        const totalFees = Number(formData.totalFees) || 0;
        const initialPayment = Math.max(0, Number(formData.initialPayment) || 0);
        const amountPaid = Math.min(initialPayment, totalFees);
        const amountRemaining = Math.max(0, totalFees - amountPaid);
        const detteRestante = amountRemaining;
        try {
            const payload = {
                schoolId,
                name: formData.name,
                classId: formData.className.toLowerCase().replace(/\s+/g, '-'),
                className: formData.className,
                contact: formData.contact,
                matricule: (formData.matricule || "").trim() || null,
                totalFees,
                amountPaid,
                amountRemaining,
                detteRestante,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };
            const ref = await addDoc(collection(db, "students"), payload);
            // Guardrail métier: seuls ADMIN_ECOLE et COMPTABLE doivent écrire dans `school_transactions`.
            if (amountPaid > 0 && (roleLC === "admin_ecole" || roleLC === "comptable")) {
                try {
                    await addDoc(collection(db, "school_transactions"), {
                        schoolId,
                        studentId: ref.id,
                        studentName: formData.name,
                        className: formData.className,
                        amount: amountPaid,
                        type: "RECETTE",
                        category: "Frais d'inscription/Minerval",
                        date: serverTimestamp(),
                        createdAt: serverTimestamp()
                    });
                } catch (txErr) {
                    console.error("Enrollment transaction create failed:", txErr);
                }
            }
            try {
                await syncParentPortalMirror(ref.id);
            } catch (e) {
                console.error("syncParentPortalMirror:", e);
            }
            setIsAddModalOpen(false);
            setFormData({ name: "", className: "", contact: "", matricule: "", totalFees: 0, initialPayment: 0 });
            fetchStudents();
        } catch (error) {
            console.error(error);
        } finally {
            setIsSaving(false);
        }
    };

    const handlePrintClick = (student: any) => {
        setPrintingStudent(student);
        setTimeout(() => {
            window.print();
            setPrintingStudent(null);
        }, 500); // Small delay to let QR render before print dialogue opens
    };

    const openEditModal = (student: any) => setEditStudent(student);

    const handleEditSave = async (data: StudentFormData) => {
        if (!editStudent) return;
        const schoolId = getSchoolId(user);
        await updateDoc(doc(db, "students", editStudent.id), {
            name: data.name.trim(),
            className: data.className.trim(),
            contact: data.contact.trim() || null,
            matricule: (data.matricule || "").trim() || null,
            totalFees: Number(data.totalFees) || 0,
            updatedAt: serverTimestamp(),
        });
        setStudents((prev) =>
            prev.map((s) =>
                s.id === editStudent.id
                    ? { ...s, ...data, totalFees: Number(data.totalFees) || 0 }
                    : s
            )
        );
        try {
            await syncParentPortalMirror(editStudent.id);
        } catch (e) {
            console.error("syncParentPortalMirror:", e);
        }
        fetchStudents();
    };

    const handlePhotoUpdated = (studentId: string, photoURL: string) => {
        setStudents((prev) =>
            prev.map((s) => (s.id === studentId ? { ...s, photoURL } : s))
        );
    };

    const teacherClassKeys = useMemo(() => {
        if (!teacherScoped || !teacherScope) return null;
        return buildTeacherPedagogicalScopeKeys(
            teacherScope,
            schoolClasses,
            pedagogyBundle.structures,
            pedagogyBundle.structureSubjects,
            pedagogyBundle.subjects
        );
    }, [teacherScoped, teacherScope, schoolClasses, pedagogyBundle]);

    const studentsInScope = useMemo(() => {
        if (!teacherScoped) return students;
        if (!teacherClassKeys || teacherClassKeys.classDocIds.size === 0) return [];
        return students.filter((s) => studentInTeacherClassScope(s, teacherClassKeys));
    }, [students, teacherScoped, teacherClassKeys]);

    const filteredStudents = useMemo(() => {
        const q = searchTerm.toLowerCase();
        return studentsInScope.filter(
            (s) =>
                s.name.toLowerCase().includes(q) ||
                (s.className || "").toLowerCase().includes(q) ||
                String(s.matricule || "")
                    .toLowerCase()
                    .includes(q)
        );
    }, [studentsInScope, searchTerm]);

    const studentsByClass = useMemo(() => {
        const groups = new Map<string, typeof filteredStudents>();
        for (const s of filteredStudents) {
            const label = ((s.className || "") as string).trim() || "Sans classe";
            const arr = groups.get(label) ?? [];
            arr.push(s);
            groups.set(label, arr);
        }
        return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
    }, [filteredStudents]);

    if (!user || !canViewSchoolStudents(user)) return null;

    const noTeacherAssignment =
        (teacherScope?.assignedClasses?.length ?? 0) === 0 && (teacherScope?.assignedSubjects?.length ?? 0) === 0;

    const teacherKeysEmpty =
        teacherClassKeys &&
        teacherClassKeys.classNames.size === 0 &&
        teacherClassKeys.classDocIds.size === 0;

    const teacherListBlocked =
        teacherScoped &&
        (teacherScopeLoading ||
            pedagogyBlocking ||
            noTeacherAssignment ||
            (!teacherScopeLoading && !pedagogyBlocking && teacherKeysEmpty));

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Standard View - Hidden when printing */}
            <div className="print:hidden space-y-6">
                {financeAccessDeniedMessage && (
                    <div
                        role="alert"
                        className="rounded-2xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                        <span>{financeAccessDeniedMessage}</span>
                        <button
                            type="button"
                            onClick={() => setFinanceAccessDeniedMessage("")}
                            className="text-[10px] font-black uppercase tracking-widest text-red-300 hover:text-white shrink-0"
                        >
                            Fermer
                        </button>
                    </div>
                )}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-white flex items-center gap-3">
                            <Users className="text-blue-400" />
                            Gestion Scolaire
                        </h1>
                        <p className="text-gray-400 text-sm">
                            {teacherScoped
                                ? "Élèves des classes qui vous sont assignées ou dont le programme inclut vos matières (affichage par classe)."
                                : "Gérez vos effectifs, ajoutez des élèves et imprimez des cartes QR."}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        {canAccessCards && (
                            <Link
                                href="/dashboard/school/students/cards"
                                className="bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 font-black py-3 px-5 rounded-xl flex items-center gap-2 transition-all uppercase tracking-widest text-xs shadow-[0_0_20px_rgba(245,158,11,0.1)]"
                            >
                                <CreditCard size={18} /> Générer Cartes QR
                            </Link>
                        )}
                        {canManage && (
                            <button
                                onClick={() => setIsAddModalOpen(true)}
                                className="bg-[#14B8A6] hover:bg-[#0D9488] shadow-lg shadow-teal-500/20 text-white font-black py-3 px-6 rounded-xl flex items-center gap-2 transition-all uppercase tracking-widest text-xs"
                            >
                                <Plus size={18} /> Nouvel Élève
                            </button>
                        )}
                    </div>
                </div>

                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl">
                    <div className="flex items-center gap-3 mb-6 bg-[#0A192F] p-4 rounded-2xl border border-blue-900/30">
                        <Search className="text-gray-500" />
                        <input 
                            type="text"
                            placeholder="Rechercher un élève, une classe..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="bg-transparent border-none text-white outline-none w-full font-medium"
                        />
                    </div>

                    {loading ? (
                        <div className="text-center py-10 text-blue-500 font-black animate-pulse">Synchronisation...</div>
                    ) : teacherListBlocked ? (
                        <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
                            <GraduationCap size={48} className="mx-auto text-blue-500/30 mb-4" />
                            <p className="text-gray-400 font-bold max-w-lg mx-auto px-4">
                                {teacherScopeLoading
                                    ? "Chargement de votre affectation…"
                                    : pedagogyBlocking
                                      ? "Chargement du programme pédagogique (matières par classe)…"
                                      : noTeacherAssignment
                                        ? "Aucune classe ni matière ne vous est assignée. L’administration peut vous affecter des classes et/ou des matières depuis Gestion du personnel."
                                        : "Aucune classe de l’établissement ne correspond à votre affectation (classes ou matières). Vérifiez la configuration ou les intitulés des matières."}
                            </p>
                        </div>
                    ) : filteredStudents.length === 0 ? (
                        <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
                            <GraduationCap size={48} className="mx-auto text-blue-500/30 mb-4" />
                            <p className="text-gray-400 font-bold">
                                {searchTerm.trim()
                                    ? "Aucun résultat pour cette recherche."
                                    : teacherScoped
                                      ? "Aucun élève dans vos classes pour le moment."
                                      : "Aucun élève enregistré."}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {studentsByClass.map(([classLabel, classStudents]) => (
                                <CollapsibleSection
                                    key={classLabel}
                                    title={classLabel}
                                    icon={<GraduationCap size={16} className="text-teal-400" />}
                                    defaultOpen={true}
                                    badge={
                                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 font-bold">
                                            {classStudents.length} élève{classStudents.length > 1 ? "s" : ""}
                                        </span>
                                    }
                                    variant="subtle"
                                >
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="text-[10px] uppercase text-gray-500 tracking-widest border-b border-blue-900/30">
                                                <th className="pb-4 px-4 font-black">Identité</th>
                                                <th className="pb-4 px-4 font-black">Classe</th>
                                                <th className="pb-4 px-4 font-black">Frais Restants</th>
                                                <th className="pb-4 px-4 font-black text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {classStudents.map((student) => (
                                                <tr
                                                    key={student.id}
                                                    className="border-b border-blue-900/10 hover:bg-white/5 transition-colors group"
                                                >
                                                    <td className="py-4 px-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="w-10 h-10 rounded-full flex items-center justify-center text-blue-400 font-black shrink-0 border-2 border-amber-500/40 bg-amber-500/10 overflow-hidden">
                                                                {student.photoURL || student.photoUrl ? (
                                                                    <img
                                                                        src={student.photoURL || student.photoUrl}
                                                                        alt=""
                                                                        className="w-full h-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <span>{(student.name || "?").charAt(0).toUpperCase()}</span>
                                                                )}
                                                            </div>
                                                            <div>
                                                                <p className="font-bold text-white uppercase tracking-tight">{student.name}</p>
                                                                <p className="text-[10px] text-gray-400 uppercase tracking-widest">
                                                                    ID: {student.id.substring(0, 6)}
                                                                    {student.matricule ? (
                                                                        <span className="text-amber-500/90 ml-2">· Mat. {student.matricule}</span>
                                                                    ) : null}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-4 px-4">
                                                        <span className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest whitespace-nowrap">
                                                            {student.className}
                                                        </span>
                                                    </td>
                                                    <td className="py-4 px-4">
                                                        <span
                                                            className={`font-black ${student.amountRemaining > 0 ? "text-red-400" : "text-green-400"}`}
                                                        >
                                                            {student.amountRemaining}$
                                                        </span>
                                                    </td>
                                                    <td className="py-4 px-4 text-right">
                                                        <div className="flex items-center justify-end gap-2 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                                                            <button
                                                                onClick={() => handlePrintClick(student)}
                                                                className="bg-[#112240] hover:bg-gray-100 text-gray-400 hover:text-gray-900 border border-gray-600 hover:border-transparent px-3 py-2 rounded-lg text-[10px] font-black flex items-center gap-2 uppercase tracking-widest transition-all"
                                                                title="Imprimer Carte QR"
                                                            >
                                                                <Printer size={14} /> Carte
                                                            </button>
                                                            {canManage && (
                                                                <>
                                                                    <button
                                                                        onClick={() => setExemptionStudent(student)}
                                                                        className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 p-2 rounded-lg transition-all border border-transparent hover:border-amber-500/30"
                                                                        title="Gérer les exemptions de frais"
                                                                    >
                                                                        <Shield size={16} />
                                                                    </button>
                                                                    <button
                                                                        onClick={() => openEditModal(student)}
                                                                        className="bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 p-2 rounded-lg transition-all border border-transparent hover:border-blue-500/30"
                                                                        title="Modifier l'élève"
                                                                    >
                                                                        <Edit size={16} />
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                </CollapsibleSection>
                            ))}
                        </div>
                    )}
                </div>

                {/* Add Student Modal */}
                {isAddModalOpen && (
                    <div className="fixed inset-0 bg-[#0A192F]/90 backdrop-blur-md flex items-center justify-center z-50 p-4">
                        <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-500/30 w-full max-w-md shadow-2xl animate-in zoom-in-95">
                            <div className="flex items-center gap-3 mb-6">
                                <div className="bg-teal-500/20 p-2 rounded-xl text-teal-400"><Plus size={24} /></div>
                                <h2 className="text-xl font-black text-white uppercase tracking-tight">Inscription</h2>
                            </div>
                            <form onSubmit={handleAddStudent} className="space-y-5">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Nom Complet de l'Élève</label>
                                    <input 
                                        type="text" 
                                        required 
                                        value={formData.name} 
                                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        placeholder="Ex: John Doe"
                                    />
                                </div>
                                <div className="grid grid-cols-3 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Classe</label>
                                        <select
                                            value={formData.className}
                                            required
                                            onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium appearance-none cursor-pointer"
                                        >
                                            <option value="">Choisir une classe</option>
                                            {schoolClasses
                                                .slice()
                                                .sort((a, b) => a.name.localeCompare(b.name))
                                                .map((c) => (
                                                    <option key={c.id} value={c.name}>
                                                        {c.name}
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Frais Totaux ($)</label>
                                        <input 
                                            type="number" 
                                            min="0"
                                            required 
                                            value={formData.totalFees} 
                                            onChange={(e) => setFormData({...formData, totalFees: Number(e.target.value)})}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                            placeholder="Ex: 500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Paiement Initial ($)</label>
                                        <input 
                                            type="number" 
                                            min="0"
                                            value={formData.initialPayment} 
                                            onChange={(e) => setFormData({...formData, initialPayment: Number(e.target.value)})}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                            placeholder="Ex: 50"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">
                                        Matricule (portail parent)
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.matricule}
                                        onChange={(e) => setFormData({ ...formData, matricule: e.target.value })}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium uppercase"
                                        placeholder="Ex : ECO-2024-001"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Contact Tuteur (Optionnel)</label>
                                    <input 
                                        type="text" 
                                        value={formData.contact} 
                                        onChange={(e) => setFormData({...formData, contact: e.target.value})}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        placeholder="+243..."
                                    />
                                </div>
                                
                                <div className="flex gap-4 mt-8 pt-4 border-t border-blue-900/30">
                                    <button 
                                        type="button" 
                                        onClick={() => setIsAddModalOpen(false)}
                                        className="flex-1 bg-transparent border border-blue-900/50 text-gray-400 text-xs tracking-widest uppercase font-black py-4 rounded-xl hover:bg-white/5 transition-all"
                                    >
                                        Annuler
                                    </button>
                                    <button 
                                        type="submit" 
                                        disabled={isSaving}
                                        className="flex-1 bg-[#14B8A6] hover:bg-[#0D9488] shadow-lg shadow-teal-500/20 text-white text-xs tracking-widest uppercase font-black py-4 rounded-xl disabled:opacity-50 flex justify-center items-center"
                                    >
                                        {isSaving ? "Chargement..." : "Valider"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* Edit Student Modal */}
                {editStudent && (
                    <StudentForm
                        student={editStudent}
                        schoolId={getSchoolId(user)}
                        classes={schoolClasses}
                        onSave={handleEditSave}
                        onClose={() => setEditStudent(null)}
                        onPhotoUpdated={handlePhotoUpdated}
                    />
                )}

                {/* Fee Exemption Modal */}
                {exemptionStudent && (
                    <FeeExemptionModal
                        student={exemptionStudent}
                        schoolId={getSchoolId(user)}
                        currentUser={user}
                        onClose={() => setExemptionStudent(null)}
                        onSaved={() => {
                            fetchStudents();
                            setExemptionStudent(null);
                        }}
                    />
                )}
            </div>

            {/* Printable ID Card - A4, 8 cards per page (2x4), DRC model with photo */}
            {printingStudent && (
                <>
                    <style dangerouslySetInnerHTML={{ __html: `
                        @media print {
                            @page { size: A4; margin: 8mm; }
                            body * { visibility: hidden; }
                            .print-id-root, .print-id-root * { visibility: visible; }
                            .print-id-root { position: absolute; left: 0; top: 0; width: 100%; min-height: 100%; background: #fff; padding: 0; margin: 0; }
                            .print-sheet { width: 100%; height: 100%; }
                            .print-grid { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(4, 1fr); gap: 2mm; width: 100%; height: 100%; }
                            .print-card-wrap { width: 86mm; height: 54mm; justify-self: center; align-self: center; border: 1px dashed #ccc; box-sizing: border-box; }
                            .print-card { width: 86mm; height: 54mm; box-sizing: border-box; border: 1px solid #333; border-radius: 4px; overflow: hidden; background: #fafafa; display: flex; flex-direction: column; }
                            .print-card-header { background: #1e3a5f; color: #fff; padding: 3px 6px; text-align: center; font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
                            .print-card-body { flex: 1; display: flex; padding: 4px; gap: 4px; min-height: 0; }
                            .print-card-photo { width: 36px; height: 36px; flex-shrink: 0; border: 1px solid #999; border-radius: 2px; overflow: hidden; background: #e5e7eb; }
                            .print-card-photo img { width: 100%; height: 100%; object-fit: cover; }
                            .print-card-info { flex: 1; display: flex; flex-direction: column; justify-content: center; text-align: center; }
                            .print-card-name { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #111; line-height: 1.2; }
                            .print-card-class { font-size: 8px; font-weight: 700; color: #555; }
                            .print-card-qr { padding: 2px; background: #fff; border: 1px solid #ddd; border-radius: 2px; }
                            .print-card-footer { background: #1e3a5f; color: #fff; padding: 2px 4px; text-align: center; font-size: 6px; font-weight: 700; text-transform: uppercase; }
                        ` }} />
                    <div className="hidden print:block print-id-root" style={{ padding: 0 }}>
                        <div className="print-sheet">
                            <div className="print-grid">
                                {[printingStudent, null, null, null, null, null, null, null].map((s, i) => (
                                    <div key={i} className="print-card-wrap">
                                        {s ? (
                                            <div className="print-card">
                                                <div className="print-card-header">Rép. Dém. du Congo — Carte Scolaire — {employerName || user?.businessName || user?.name || "Établissement"}</div>
                                                <div className="print-card-body">
                                                    <div className="print-card-photo" style={{ border: '1px solid #d97706', borderRadius: '4px', background: 'rgba(245,158,11,0.1)' }}>
                                                        {(s.photoURL || s.photoUrl) ? <img src={s.photoURL || s.photoUrl} alt="" /> : <span style={{ fontSize: '9px', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#b45309', textAlign: 'center' }}>{(s.name || '?').charAt(0).toUpperCase()}</span>}
                                                    </div>
                                                    <div className="print-card-info">
                                                        <div className="print-card-name">{s.name}</div>
                                                        <div className="print-card-class">{s.className}</div>
                                                    </div>
                                                    <div className="print-card-qr">
                                                        <QRCodeSVG value={s.id} size={40} level="H" includeMargin={false} />
                                                    </div>
                                                </div>
                                                <div className="print-card-footer">ID: {s.id.substring(0, 8)} — Bizaflow Education</div>
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

