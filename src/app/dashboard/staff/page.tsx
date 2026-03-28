'use client';

import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import {
    db,
    storage,
    fetchStaff,
    recordStaff,
    updateStaff,
    deleteStaff,
    fetchBranches,
    Branch,
    Staff,
    getMerchantPlan,
} from '@/lib/firebase';
import { translateMicrofinanceStaffRole } from '@/lib/dashboard-role-labels';
import { MF_STAFF_ROLES } from '@/lib/microfinance-rbac';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { processImageForUpload } from '@/lib/processImageForUpload';
import {
    Users,
    Plus,
    Phone,
    Shield,
    Trash2,
    Edit,
    CheckCircle,
    UserPlus,
    Loader2,
    AlertTriangle,
    Mail,
    GraduationCap,
    BookOpen,
    Save,
    Upload,
    Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { isSchoolLayoutRole } from '@/lib/dashboard-modules';
import {
    canAccessSchoolStaffPage,
    canAssignTeachersToSchoolClasses,
    canManageSchoolStaffDirectory,
    getSchoolId,
} from '@/lib/school-logic';

/** Rôles du personnel pouvant recevoir classes + matières (bulletins / présence). */
const ASSIGNABLE_SCHOOL_TEACHER_ROLES = new Set(['Enseignant', 'Coordinateur', 'Préfet des études']);

export default function StaffPage() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const [staff, setStaff] = useState<Staff[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [createdCredentials, setCreatedCredentials] = useState<{ email: string, pass: string } | null>(null);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
    const [isDeleting, setIsDeleting] = useState<string | null>(null);
    const [staffPhotoUploading, setStaffPhotoUploading] = useState(false);
    const [staffPhotoUploadSuccess, setStaffPhotoUploadSuccess] = useState(false);
    const staffPhotoInputRef = useRef<HTMLInputElement | null>(null);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        role: 'Vendeur' as any,
        branchId: '',
        category: '',
        className: '',
        subject: '',
        password: '',
        microfinanceRole: 'mf_teller' as string,
    });

    const ownerId = user ? getSchoolId(user) : '';
    const canManageStaff = Boolean(user && canManageSchoolStaffDirectory(user));
    const canAssignTeachers = Boolean(user && canAssignTeachersToSchoolClasses(user));
    const isSchool = Boolean(
        user && (user.businessType === 'school' || isSchoolLayoutRole(user.role))
    );
    const isMicrofinanceMerchant = Boolean(
        user &&
            !isSchool &&
            (getMerchantPlan(user) === 'microfinance' || user.businessType === 'microfinance')
    );

    // Assignment data (Admin Ecole)
    const [schoolClasses, setSchoolClasses] = useState<{ id: string; name: string }[]>([]);
    const [schoolSubjects, setSchoolSubjects] = useState<{ id: string; name: string; weight?: number; maxPoints?: number }[]>([]);
    const [assignmentsByUid, setAssignmentsByUid] = useState<Record<string, { classes: string[]; subjects: string[] }>>({});

    // Assignment modal
    const [isAssignOpen, setIsAssignOpen] = useState(false);
    const [assignTarget, setAssignTarget] = useState<Staff | null>(null);
    const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
    const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
    const [isAssignSaving, setIsAssignSaving] = useState(false);

    useEffect(() => {
        if (user?.uid && ownerId) {
            loadStaff();
            loadBranches();
        }
    }, [user, ownerId]);

    // Load classes & subjects for school assignment interface
    useEffect(() => {
        if (!ownerId || !isSchool) return;
        const qClasses = query(collection(db, 'school_classes'), where('schoolId', '==', ownerId), orderBy('createdAt', 'desc'));
        const qSubjects = query(collection(db, 'school_subjects'), where('schoolId', '==', ownerId), orderBy('createdAt', 'desc'));
        const unsubClasses = onSnapshot(qClasses, (snap) => {
            setSchoolClasses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
        }, console.error);
        const unsubSubjects = onSnapshot(qSubjects, (snap) => {
            setSchoolSubjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
        }, console.error);
        return () => { unsubClasses(); unsubSubjects(); };
    }, [ownerId, isSchool]);

    const loadBranches = async () => {
        if (!user || !ownerId) return;
        try {
            const data = await fetchBranches(ownerId);
            setBranches(data);
        } catch (err) {
            console.error(err);
        }
    };

    const loadStaff = async () => {
        if (!user || !ownerId) return;
        setLoading(true);
        try {
            const data = await fetchStaff(ownerId);
            setStaff(data);

            // Pull assignments from users/{uid} for visual feedback (Admin Ecole view)
            if (isSchool && data.length) {
                const results = await Promise.all(
                    data.map(async (m) => {
                        try {
                            const snap = await getDoc(doc(db, 'users', m.id));
                            const d = snap.data() as any;
                            return [m.id, { classes: Array.isArray(d?.assignedClasses) ? d.assignedClasses : [], subjects: Array.isArray(d?.assignedSubjects) ? d.assignedSubjects : [] }] as const;
                        } catch {
                            return [m.id, { classes: [], subjects: [] }] as const;
                        }
                    })
                );
                setAssignmentsByUid(Object.fromEntries(results));
            }
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const classNameById = useMemo(() => Object.fromEntries(schoolClasses.map((c) => [c.id, c.name])), [schoolClasses]);
    const subjectNameById = useMemo(() => Object.fromEntries(schoolSubjects.map((s) => [s.id, s.name])), [schoolSubjects]);

    const openAssignModal = async (member: Staff) => {
        if (!isSchool || !canAssignTeachers) return;
        setAssignTarget(member);
        setIsAssignOpen(true);
        try {
            const snap = await getDoc(doc(db, 'users', member.id));
            const d = snap.data() as any;
            const cls = Array.isArray(d?.assignedClasses) ? d.assignedClasses : [];
            const subs = Array.isArray(d?.assignedSubjects) ? d.assignedSubjects : [];
            setSelectedClassIds(cls);
            setSelectedSubjectIds(subs);
        } catch (e) {
            setSelectedClassIds([]);
            setSelectedSubjectIds([]);
        }
    };

    const closeAssignModal = () => {
        setIsAssignOpen(false);
        setAssignTarget(null);
        setSelectedClassIds([]);
        setSelectedSubjectIds([]);
    };

    const toggleInArray = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

    const saveAssignment = async () => {
        if (!assignTarget || !ownerId) return;
        setIsAssignSaving(true);
        try {
            await updateDoc(doc(db, 'users', assignTarget.id), {
                assignedClasses: selectedClassIds,
                assignedSubjects: selectedSubjectIds,
                updatedAt: serverTimestamp()
            });
            setAssignmentsByUid((prev) => ({ ...prev, [assignTarget.id]: { classes: selectedClassIds, subjects: selectedSubjectIds } }));
            closeAssignModal();
        } catch (e) {
            console.error(e);
            alert(t('error'));
        } finally {
            setIsAssignSaving(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !ownerId) return;
        setIsSaving(true);
        try {
            const businessType = user.businessType || (canManageStaff && (user.role as string)?.toLowerCase() === 'admin_ecole' ? 'school' : undefined);
            const newStaff = await recordStaff({
                merchantId: ownerId,
                name: formData.name,
                email: formData.email,
                phone: formData.phone,
                role: isMicrofinanceMerchant ? 'Gérant' : formData.role,
                branchId: formData.branchId,
                category: businessType === 'school' ? formData.category : '',
                className: formData.role === 'Enseignant' ? formData.className : '',
                subject: formData.role === 'Enseignant' ? formData.subject : '',
                businessType: businessType || user.businessType,
                ...(isMicrofinanceMerchant ? { microfinanceRole: formData.microfinanceRole } : {}),
            }, formData.password);
            setCreatedCredentials({ email: newStaff.email!, pass: newStaff.password! });
            await loadStaff();
            setIsModalOpen(false);
            setFormData({ name: '', email: '', phone: '', role: isSchool ? '' : 'Vendeur', branchId: '', category: '', className: '', subject: '', password: '', microfinanceRole: 'mf_teller' });
        } catch (err: any) {
            alert(t('error'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async (staffId: string) => {
        if (!window.confirm(t('delete_staff_confirm'))) return;
        setIsDeleting(staffId);
        try {
            await deleteStaff(staffId);
            await loadStaff();
        } catch (err) {
            alert(t('error'));
        } finally {
            setIsDeleting(null);
        }
    };

    const handleEdit = (member: Staff) => {
        setEditingStaff(member);
        setFormData({
            name: member.name,
            email: member.email || '',
            phone: member.phone,
            role: member.role as any,
            branchId: member.branchId || '',
            category: member.category || '',
            className: member.className || '',
            subject: member.subject || '',
            password: '',
            microfinanceRole: (member as Staff & { microfinanceRole?: string }).microfinanceRole || 'mf_teller',
        });
        setIsEditModalOpen(true);
    };

    const handleUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingStaff) return;
        setIsSaving(true);
        try {
            await updateStaff(editingStaff.id, {
                name: formData.name,
                phone: formData.phone,
                role: isMicrofinanceMerchant ? 'Gérant' : formData.role,
                branchId: formData.branchId,
                category: isSchool ? formData.category : '',
                className: formData.role === 'Enseignant' ? formData.className : '',
                subject: formData.role === 'Enseignant' ? formData.subject : '',
                ...(isMicrofinanceMerchant ? { microfinanceRole: formData.microfinanceRole } : {}),
            });
            await loadStaff();
            setEditingStaff(null);
            setFormData({ name: '', email: '', phone: '', role: isSchool ? '' : 'Vendeur', branchId: '', category: '', className: '', subject: '', password: '', microfinanceRole: 'mf_teller' });
        } catch (err) {
            alert(t('error'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleStaffPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !editingStaff || !ownerId || !storage) return;
        setStaffPhotoUploading(true);
        setStaffPhotoUploadSuccess(false);
        if (staffPhotoInputRef.current) staffPhotoInputRef.current.value = '';
        try {
            const compressed = await processImageForUpload(file);
            const path = `staff_photos/${ownerId}/${editingStaff.id}.jpg`;
            const storageRef = ref(storage, path);
            await uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' });
            const photoURL = await getDownloadURL(storageRef);
            await updateStaff(editingStaff.id, { photoURL });
            setEditingStaff((prev) => (prev ? { ...prev, photoURL } : null));
            setStaff((prev) => prev.map((s) => (s.id === editingStaff.id ? { ...s, photoURL } : s)));
            setStaffPhotoUploadSuccess(true);
            setTimeout(() => setStaffPhotoUploadSuccess(false), 2200);
        } catch (err) {
            console.error(err);
        } finally {
            setStaffPhotoUploading(false);
        }
    };

    if (!user || !canAccessSchoolStaffPage(user)) return (
        <div className="h-full flex items-center justify-center">
            <div className="text-center p-12 bg-[#112240] rounded-3xl border border-red-500/20 max-w-md">
                <AlertTriangle size={40} className="mx-auto text-red-500 mb-4" />
                <h2 className="text-xl font-black text-white uppercase tracking-tight">{t('access_denied')}</h2>
                <p className="text-gray-400 mt-2">{t('owner_only_staff_msg')}</p>
            </div>
        </div>
    );

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <Shield size={14} className="text-[#FF8C00]" />
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{t('team_management')}</span>
                    </div>
                    <h1 className="text-3xl font-black text-white tracking-tight">{t('my_personnel')}</h1>
                    <p className="text-gray-400 mt-2 font-medium">
                        {isSchool
                            ? canManageStaff
                                ? "Gérez vos enseignants, administratifs et agents de service pour le suivi de l'établissement"
                                : "Consultez le personnel et attribuez les classes et matières aux enseignants."
                            : t('manage_staff_desc')}
                    </p>
                </div>

                {canManageStaff ? (
                    <button
                        onClick={() => setIsModalOpen(true)}
                        className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(255,140,0,0.3)] flex items-center justify-center gap-3"
                    >
                        <UserPlus size={20} />
                        {isSchool ? "Ajouter un Membre du Personnel" : t('add_employee')}
                    </button>
                ) : null}
            </div>

            {/* Staff List */}
            <CollapsibleSection
                title={isSchool ? "Membres du Personnel" : "Équipe"}
                icon={<Users size={16} />}
                defaultOpen={true}
                badge={
                    staff.length > 0
                        ? <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-gray-300 font-bold">{staff.length}</span>
                        : undefined
                }
            >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {loading ? (
                    <div className="col-span-full py-20 flex justify-center">
                        <Loader2 className="animate-spin text-[#FF8C00]" size={40} />
                    </div>
                ) : staff.length === 0 ? (
                    <div className="col-span-full bg-[#112240]/40 rounded-3xl border border-blue-900/20 p-20 text-center">
                        <Users size={40} className="mx-auto text-gray-600 mb-4" />
                        <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">
                            {isSchool ? "Aucun membre du personnel enregistré" : t('no_employee_recorded')}
                        </p>
                    </div>
                ) : (
                    staff.map((member) => (
                        <motion.div
                            key={member.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            onClick={() => {
                                if (
                                    isSchool &&
                                    canAssignTeachers &&
                                    ASSIGNABLE_SCHOOL_TEACHER_ROLES.has(member.role)
                                ) {
                                    void openAssignModal(member);
                                }
                            }}
                            className={`bg-[#112240] p-6 rounded-[2rem] border border-blue-900/10 hover:border-[#FF8C00]/30 transition-all group relative overflow-hidden shadow-xl ${
                                isSchool && canAssignTeachers && ASSIGNABLE_SCHOOL_TEACHER_ROLES.has(member.role)
                                    ? 'cursor-pointer'
                                    : ''
                            }`}
                        >
                            <div className="absolute top-0 right-0 p-6 opacity-[0.03] scale-[2.5] pointer-events-none group-hover:scale-[2.8] transition-transform text-white">
                                <Users />
                            </div>

                            <div className="flex items-start justify-between mb-6 relative z-10">
                                <div className="w-12 h-12 bg-gradient-to-br from-[#FF8C00] to-orange-600 rounded-xl flex items-center justify-center text-white font-black shadow-lg shadow-orange-900/20">
                                    <span className="text-lg">{member.name.charAt(0).toUpperCase()}</span>
                                </div>
                                    <div className="flex items-center gap-2">
                                        {isSchool && member.category && (
                                            <div className="bg-purple-900/30 px-3 py-1.5 rounded-lg border border-purple-500/20">
                                                <span className="text-[9px] font-black uppercase tracking-widest text-purple-400">
                                                    {member.category}
                                                </span>
                                            </div>
                                        )}
                                        <div className="bg-[#0A192F] px-4 py-1.5 rounded-lg border border-blue-900/30">
                                            <span className="text-[10px] font-black uppercase tracking-tighter text-white">
                                                {isSchool 
                                                    ? member.role
                                                    : member.role === 'Vendeur' ? t('role_seller') : member.role === 'Gérant' ? t('role_manager') : t('role_agent_staff')
                                                }
                                            </span>
                                        </div>
                                        {member.className ? (
                                            <div className="bg-teal-500/10 px-4 py-1.5 rounded-lg border border-teal-500/10 flex items-center gap-1.5">
                                                <span className="text-[10px] font-black uppercase tracking-tighter text-teal-400">
                                                    {member.className}
                                                </span>
                                                {member.subject && (
                                                    <span className="text-[9px] font-bold text-teal-500/80 border-l border-teal-500/20 pl-1.5">
                                                        {member.subject}
                                                    </span>
                                                )}
                                            </div>
                                        ) : (
                                            !isSchool && (
                                                <div className="bg-blue-500/10 px-4 py-1.5 rounded-lg border border-blue-500/10">
                                                    <span className="text-[10px] font-black uppercase tracking-tighter text-blue-400">
                                                        {member.branchId ? (branches.find(b => b.id === member.branchId)?.name || t('branch_badge')) : t('main_office')}
                                                    </span>
                                                </div>
                                            )
                                        )}
                                    </div>
                                {canManageStaff ? (
                                    <div className="flex gap-2 relative z-10 transition-opacity">
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleEdit(member);
                                            }}
                                            className="p-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 rounded-lg transition-colors"
                                        >
                                            <Edit size={14} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                void handleDelete(member.id);
                                            }}
                                            disabled={isDeleting === member.id}
                                            className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors"
                                        >
                                            {isDeleting === member.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                        </button>
                                    </div>
                                ) : null}
                            </div>

                            <div className="relative z-10 space-y-4">
                                <div>
                                    <h3 className="text-2xl font-black text-white uppercase tracking-tighter leading-none">{member.name}</h3>
                                    <div className="h-1 w-12 bg-[#FF8C00] mt-2 rounded-full" />
                                </div>

                                <div className="bg-[#0A192F]/50 p-3 rounded-xl border border-blue-900/10 space-y-2">
                                    <div className="flex items-center gap-3 text-gray-400">
                                        <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
                                            <Phone size={14} className="text-blue-400" />
                                        </div>
                                        <span className="text-sm font-black text-white tracking-widest">{member.phone}</span>
                                    </div>
                                    {member.email && (
                                        <div className="flex items-center gap-3 text-gray-400 pt-2 border-t border-blue-900/10">
                                            <Mail size={14} className="text-[#FF8C00]" />
                                            <span className="text-[9px] font-bold text-gray-500 uppercase tracking-tight truncate">{member.email}</span>
                                        </div>
                                    )}
                                </div>

                                {/* Affectation (Admin Ecole) */}
                                {isSchool && (
                                    <div className="bg-[#0A192F]/40 p-3 rounded-xl border border-blue-900/10">
                                        <div className="flex items-center justify-between gap-3">
                                            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-gray-500">Affectation</p>
                                            {canAssignTeachers && ASSIGNABLE_SCHOOL_TEACHER_ROLES.has(member.role) && (
                                                <span className="text-[9px] font-black uppercase tracking-widest text-[#FF8C00]">Cliquer pour attribuer</span>
                                            )}
                                        </div>
                                        <div className="mt-3 space-y-3">
                                            <div className="flex flex-wrap gap-2">
                                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Classes</span>
                                                {(assignmentsByUid[member.id]?.classes || []).length === 0 ? (
                                                    <span className="text-[10px] font-bold text-gray-500">Aucune</span>
                                                ) : (
                                                    (assignmentsByUid[member.id]?.classes || []).slice(0, 6).map((cid) => (
                                                        <span
                                                            key={cid}
                                                            className="text-[9px] font-black uppercase tracking-widest bg-blue-500/10 text-blue-300 border border-blue-500/20 px-2.5 py-1 rounded-full"
                                                        >
                                                            {classNameById[cid] || cid}
                                                        </span>
                                                    ))
                                                )}
                                                {(assignmentsByUid[member.id]?.classes || []).length > 6 && (
                                                    <span className="text-[9px] font-black uppercase tracking-widest bg-white/5 text-gray-300 border border-white/10 px-2.5 py-1 rounded-full">
                                                        +{(assignmentsByUid[member.id]?.classes || []).length - 6}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap gap-2">
                                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">Matières</span>
                                                {(assignmentsByUid[member.id]?.subjects || []).length === 0 ? (
                                                    <span className="text-[10px] font-bold text-gray-500">Aucune</span>
                                                ) : (
                                                    (assignmentsByUid[member.id]?.subjects || []).slice(0, 6).map((sid) => (
                                                        <span
                                                            key={sid}
                                                            className="text-[9px] font-black uppercase tracking-widest bg-teal-500/10 text-teal-300 border border-teal-500/20 px-2.5 py-1 rounded-full"
                                                        >
                                                            {subjectNameById[sid] || sid}
                                                        </span>
                                                    ))
                                                )}
                                                {(assignmentsByUid[member.id]?.subjects || []).length > 6 && (
                                                    <span className="text-[9px] font-black uppercase tracking-widest bg-white/5 text-gray-300 border border-white/10 px-2.5 py-1 rounded-full">
                                                        +{(assignmentsByUid[member.id]?.subjects || []).length - 6}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </motion.div>
                    ))
                )}
            </div>
            </CollapsibleSection>

            {/* Attribution classes & matières (admin école + préfet des études) */}
            <AnimatePresence>
                {isAssignOpen && assignTarget && (
                    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={closeAssignModal}
                            className="absolute inset-0 bg-[#0A192F]/90 backdrop-blur-xl"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96, y: 16 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: 16 }}
                            className="relative w-full max-w-2xl bg-[#112240] rounded-[2.5rem] shadow-2xl overflow-hidden border border-[#FF8C00]/20"
                        >
                            <div className="p-8 border-b border-blue-900/20 flex items-start justify-between gap-4">
                                <div>
                                    <h2 className="text-xl md:text-2xl font-black text-white uppercase tracking-tight">
                                        Attribution des Classes & Matières
                                    </h2>
                                    <p className="text-gray-400 text-sm mt-2">
                                        <span className="font-black text-white">{assignTarget.name}</span> — {assignTarget.role}
                                    </p>
                                </div>
                                <button
                                    onClick={closeAssignModal}
                                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-black"
                                >
                                    ✕
                                </button>
                            </div>

                            <div className="p-8 space-y-7">
                                <div>
                                    <div className="flex items-center gap-2 mb-3">
                                        <GraduationCap className="text-[#FF8C00]" size={18} />
                                        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">Classes (multi-sélection)</p>
                                    </div>
                                    <div className="bg-[#0A192F]/60 border border-blue-900/30 rounded-2xl p-4 max-h-[220px] overflow-auto">
                                        {schoolClasses.length === 0 ? (
                                            <p className="text-gray-500 font-bold text-sm">Aucune classe trouvée. Créez-les d’abord dans Bulletins.</p>
                                        ) : (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                {schoolClasses.map((c) => {
                                                    const checked = selectedClassIds.includes(c.id);
                                                    return (
                                                        <button
                                                            key={c.id}
                                                            type="button"
                                                            onClick={() => setSelectedClassIds((prev) => toggleInArray(prev, c.id))}
                                                            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border transition-all ${checked ? 'bg-[#FF8C00]/15 border-[#FF8C00]/30' : 'bg-[#112240] border-blue-900/20 hover:border-blue-500/30'}`}
                                                        >
                                                            <span className="text-white font-black">{c.name}</span>
                                                            <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full border ${checked ? 'text-[#FF8C00] border-[#FF8C00]/30 bg-[#FF8C00]/10' : 'text-gray-400 border-white/10 bg-white/5'}`}>
                                                                {checked ? 'OK' : 'Choisir'}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className={`${selectedClassIds.length === 0 ? 'opacity-50 pointer-events-none' : ''}`}>
                                    <div className="flex items-center gap-2 mb-3">
                                        <BookOpen className="text-teal-400" size={18} />
                                        <p className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">Matières (cocher)</p>
                                    </div>
                                    <div className="bg-[#0A192F]/60 border border-blue-900/30 rounded-2xl p-4 max-h-[240px] overflow-auto">
                                        {schoolSubjects.length === 0 ? (
                                            <p className="text-gray-500 font-bold text-sm">Aucune matière trouvée. Créez-les d’abord dans Bulletins.</p>
                                        ) : (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                {schoolSubjects.map((s) => {
                                                    const checked = selectedSubjectIds.includes(s.id);
                                                    return (
                                                        <button
                                                            key={s.id}
                                                            type="button"
                                                            onClick={() => setSelectedSubjectIds((prev) => toggleInArray(prev, s.id))}
                                                            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border transition-all ${checked ? 'bg-teal-500/10 border-teal-500/25' : 'bg-[#112240] border-blue-900/20 hover:border-blue-500/30'}`}
                                                        >
                                                            <div className="text-left">
                                                                <p className="text-white font-black">{s.name}</p>
                                                                <p className="text-[10px] text-gray-500 font-bold">Poids {s.weight ?? 1} • Max {s.maxPoints ?? 20}</p>
                                                            </div>
                                                            <span className={`text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full border ${checked ? 'text-teal-300 border-teal-500/25 bg-teal-500/10' : 'text-gray-400 border-white/10 bg-white/5'}`}>
                                                                {checked ? 'OK' : 'Choisir'}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                    {selectedClassIds.length === 0 && (
                                        <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mt-2">Sélectionnez au moins une classe pour activer les matières.</p>
                                    )}
                                </div>
                            </div>

                            <div className="p-8 border-t border-blue-900/20 flex items-center justify-end gap-3">
                                <button
                                    onClick={closeAssignModal}
                                    className="px-5 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-black uppercase tracking-widest text-xs"
                                >
                                    Annuler
                                </button>
                                <button
                                    onClick={saveAssignment}
                                    disabled={isAssignSaving}
                                    className="px-6 py-3 rounded-2xl bg-[#FF8C00] hover:bg-orange-600 text-white font-black uppercase tracking-widest text-xs shadow-[0_10px_30px_rgba(255,140,0,0.25)] flex items-center gap-2 disabled:opacity-60"
                                >
                                    {isAssignSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                                    Enregistrer
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Create Modal */}
            <AnimatePresence>
                {isModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setIsModalOpen(false)}
                            className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative w-full max-w-md bg-[#112240] rounded-[2.5rem] shadow-2xl overflow-hidden border border-blue-500/20"
                        >
                            <div className="p-8">
                                <h2 className="text-2xl font-black text-white mb-6 flex items-center gap-3">
                                    <UserPlus size={24} className="text-[#FF8C00]" />
                                    {isSchool ? "Nouveau Membre du Personnel" : t('new_employee')}
                                </h2>

                                <form onSubmit={handleSave} className="space-y-6">
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('full_name_label')}</label>
                                        <input
                                            type="text" required
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder={t('placeholder_name')}
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('email_id_label')}</label>
                                        <input
                                            type="email" required
                                            value={formData.email}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder={t('placeholder_email')}
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('phone_label')}</label>
                                        <input
                                            type="tel" required
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder={t('placeholder_phone')}
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('password_agent_label')}</label>
                                        <input
                                            type="password" required
                                            value={formData.password}
                                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder={t('placeholder_password')}
                                        />
                                    </div>

                                    {!isSchool && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('branch_assignment')}</label>
                                            <select
                                                required
                                                value={formData.branchId}
                                                onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors appearance-none cursor-pointer"
                                            >
                                                <option value="">{t('main_office')}</option>
                                                {branches.map(b => (
                                                    <option key={b.id} value={b.id}>{b.name.toUpperCase()}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    {isSchool && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">Catégorie</label>
                                            <select
                                                required
                                                value={formData.category}
                                                onChange={(e) => setFormData({ ...formData, category: e.target.value, role: '' as any })}
                                                className="w-full bg-[#0A192F] border border-purple-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-purple-500 transition-colors appearance-none cursor-pointer"
                                            >
                                                <option value="">Sélectionnez une catégorie</option>
                                                <option value="Direction">Direction</option>
                                                <option value="Administration">Administration</option>
                                                <option value="Pédagogie">Pédagogie</option>
                                                <option value="Vie Scolaire">Vie Scolaire</option>
                                                <option value="Services">Services</option>
                                            </select>
                                        </div>
                                    )}

                                    {(!isSchool || formData.category) && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">
                                                {isSchool ? 'Fonction' : isMicrofinanceMerchant ? 'Rôle microfinance' : t('role_label')}
                                            </label>
                                            {isSchool ? (
                                                <div className="flex flex-wrap gap-4">
                                                    {(formData.category === 'Direction' ? ['Directeur', 'Proviseur adjoint']
                                                        : formData.category === 'Administration' ? ['Comptable', 'Secrétaire']
                                                        : formData.category === 'Pédagogie' ? ['Préfet des études', 'Coordinateur', 'Enseignant']
                                                        : formData.category === 'Vie Scolaire' ? ['Surveillant', 'Gardien de sécurité']
                                                        : formData.category === 'Services' ? ['Bibliothécaire', 'Laborantin', 'Agent de maintenance']
                                                        : []
                                                    ).map((role) => (
                                                        <button
                                                            key={role}
                                                            type="button"
                                                            onClick={() => setFormData({ ...formData, role: role as any, className: '', subject: '' })}
                                                            className={cn(
                                                                "px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                                                formData.role === role
                                                                    ? "bg-[#FF8C00] text-white"
                                                                    : "bg-[#0A192F] text-gray-400 hover:text-white border border-blue-900/30"
                                                            )}
                                                        >
                                                            {role}
                                                        </button>
                                                    ))}
                                                </div>
                                            ) : isMicrofinanceMerchant ? (
                                                <select
                                                    required
                                                    value={formData.microfinanceRole}
                                                    onChange={(e) => setFormData({ ...formData, microfinanceRole: e.target.value })}
                                                    className="w-full bg-[#0A192F] border border-violet-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-violet-500 transition-colors appearance-none cursor-pointer"
                                                >
                                                    {MF_STAFF_ROLES.map((r) => (
                                                        <option key={r} value={r}>{translateMicrofinanceStaffRole(t, r)}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <div className="flex flex-wrap gap-4">
                                                    {(['Vendeur', 'Gérant', 'agent'] as const).map((role) => (
                                                        <button
                                                            key={role}
                                                            type="button"
                                                            onClick={() => setFormData({ ...formData, role: role as any, className: '', subject: '' })}
                                                            className={cn(
                                                                "px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                                                formData.role === role
                                                                    ? "bg-[#FF8C00] text-white"
                                                                    : "bg-[#0A192F] text-gray-400 hover:text-white border border-blue-900/30"
                                                            )}
                                                        >
                                                            {role}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {formData.role === 'Enseignant' && (
                                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="space-y-4 pt-2">
                                            <div>
                                                <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">Classe assignée</label>
                                                <input
                                                    type="text" required
                                                    value={formData.className}
                                                    onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                                                    className="w-full bg-[#0A192F] border border-teal-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-teal-500 transition-colors"
                                                    placeholder="Ex: 3ème Primaire A"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">Matière principale</label>
                                                <input
                                                    type="text" required
                                                    value={formData.subject}
                                                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                                                    className="w-full bg-[#0A192F] border border-purple-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-purple-500 transition-colors"
                                                    placeholder="Ex: Mathématiques"
                                                />
                                            </div>
                                        </motion.div>
                                    )}

                                    <div className="flex gap-4 pt-4">
                                        <button
                                            type="button"
                                            onClick={() => setIsModalOpen(false)}
                                            className="flex-1 px-6 py-4 rounded-2xl font-black text-gray-400 hover:bg-white/5 transition-colors"
                                        >
                                            {t('cancel')}
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={isSaving}
                                            className="flex-2 bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-10 py-4 rounded-2xl transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2"
                                        >
                                            {isSaving ? <Loader2 className="animate-spin" size={20} /> : t('save')}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Edit Modal */}
            <AnimatePresence>
                {isEditModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setIsEditModalOpen(false)}
                            className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-md"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative w-full max-w-md bg-[#112240] rounded-[2.5rem] shadow-2xl overflow-hidden border border-blue-500/20"
                        >
                            <div className="p-8">
                                <h2 className="text-2xl font-black text-white mb-6 flex items-center gap-3">
                                    <Edit size={24} className="text-[#FF8C00]" />
                                    {isSchool ? "Modifier le Membre" : t('edit_employee')}
                                </h2>

                                <form onSubmit={handleUpdate} className="space-y-6">
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('full_name_label')}</label>
                                        <input
                                            type="text" required
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('phone_label')}</label>
                                        <input
                                            type="tel" required
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                        />
                                    </div>

                                    {!isSchool && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('branch_assignment')}</label>
                                            <select
                                                required
                                                value={formData.branchId}
                                                onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors appearance-none cursor-pointer"
                                            >
                                                <option value="">{t('main_office')}</option>
                                                {branches.map(b => (
                                                    <option key={b.id} value={b.id}>{b.name.toUpperCase()}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    {isSchool && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">Catégorie</label>
                                            <select
                                                required
                                                value={formData.category}
                                                onChange={(e) => setFormData({ ...formData, category: e.target.value, role: '' as any })}
                                                className="w-full bg-[#0A192F] border border-purple-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-purple-500 transition-colors appearance-none cursor-pointer"
                                            >
                                                <option value="">Sélectionnez une catégorie</option>
                                                <option value="Direction">Direction</option>
                                                <option value="Administration">Administration</option>
                                                <option value="Pédagogie">Pédagogie</option>
                                                <option value="Vie Scolaire">Vie Scolaire</option>
                                                <option value="Services">Services</option>
                                            </select>
                                        </div>
                                    )}

                                    {(!isSchool || formData.category) && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">
                                                {isSchool ? 'Fonction' : isMicrofinanceMerchant ? 'Rôle microfinance' : t('role_label')}
                                            </label>
                                            {isSchool ? (
                                                <div className="flex flex-wrap gap-4">
                                                    {(formData.category === 'Direction' ? ['Directeur', 'Proviseur adjoint']
                                                        : formData.category === 'Administration' ? ['Comptable', 'Secrétaire']
                                                        : formData.category === 'Pédagogie' ? ['Préfet des études', 'Coordinateur', 'Enseignant']
                                                        : formData.category === 'Vie Scolaire' ? ['Surveillant', 'Gardien de sécurité']
                                                        : formData.category === 'Services' ? ['Bibliothécaire', 'Laborantin', 'Agent de maintenance']
                                                        : []
                                                    ).map((role) => (
                                                        <button
                                                            key={role}
                                                            type="button"
                                                            onClick={() => setFormData({ ...formData, role: role as any, className: '', subject: '' })}
                                                            className={cn(
                                                                "px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                                                formData.role === role
                                                                    ? "bg-[#FF8C00] text-white"
                                                                    : "bg-[#0A192F] text-gray-400 hover:text-white border border-blue-900/30"
                                                            )}
                                                        >
                                                            {role}
                                                        </button>
                                                    ))}
                                                </div>
                                            ) : isMicrofinanceMerchant ? (
                                                <select
                                                    required
                                                    value={formData.microfinanceRole}
                                                    onChange={(e) => setFormData({ ...formData, microfinanceRole: e.target.value })}
                                                    className="w-full bg-[#0A192F] border border-violet-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-violet-500 transition-colors appearance-none cursor-pointer"
                                                >
                                                    {MF_STAFF_ROLES.map((r) => (
                                                        <option key={r} value={r}>{translateMicrofinanceStaffRole(t, r)}</option>
                                                    ))}
                                                </select>
                                            ) : (
                                                <div className="flex flex-wrap gap-4">
                                                    {(['Vendeur', 'Gérant', 'agent'] as const).map((role) => (
                                                        <button
                                                            key={role}
                                                            type="button"
                                                            onClick={() => setFormData({ ...formData, role: role as any, className: '', subject: '' })}
                                                            className={cn(
                                                                "px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                                                formData.role === role
                                                                    ? "bg-[#FF8C00] text-white"
                                                                    : "bg-[#0A192F] text-gray-400 hover:text-white border border-blue-900/30"
                                                            )}
                                                        >
                                                            {role}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {formData.role === 'Enseignant' && (
                                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="space-y-4 pt-2">
                                            <div>
                                                <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">Classe assignée</label>
                                                <input
                                                    type="text" required
                                                    value={formData.className}
                                                    onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                                                    className="w-full bg-[#0A192F] border border-teal-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-teal-500 transition-colors"
                                                    placeholder="Ex: 3ème Primaire A"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">Matière principale</label>
                                                <input
                                                    type="text" required
                                                    value={formData.subject}
                                                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                                                    className="w-full bg-[#0A192F] border border-purple-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-purple-500 transition-colors"
                                                    placeholder="Ex: Mathématiques"
                                                />
                                            </div>
                                        </motion.div>
                                    )}
                                    <div className="flex gap-4 pt-4">
                                        <button
                                            type="button"
                                            onClick={() => setIsEditModalOpen(false)}
                                            className="flex-1 px-6 py-4 rounded-2xl font-black text-gray-400 hover:bg-white/5 transition-colors"
                                        >
                                            {t('cancel')}
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={isSaving}
                                            className="flex-2 bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-10 py-4 rounded-2xl transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2"
                                        >
                                            {isSaving ? <Loader2 className="animate-spin" size={20} /> : t('update_btn')}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Credentials Success Modal */}
            <AnimatePresence>
                {createdCredentials && (
                    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="absolute inset-0 bg-[#0A192F]/90 backdrop-blur-xl"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 20 }}
                            className="relative w-full max-w-sm bg-gradient-to-b from-[#112240] to-[#0A192F] rounded-[3rem] border border-[#FF8C00]/30 p-8 shadow-2xl text-center"
                        >
                            <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6 border border-green-500/30">
                                <CheckCircle className="text-green-500" size={40} />
                            </div>
                            <h2 className="text-2xl font-black text-white uppercase tracking-tighter mb-2">{t('account_created')}</h2>
                            <p className="text-gray-400 text-xs font-bold px-4 leading-relaxed mb-8 uppercase tracking-widest">{t('credentials_agent_msg')}</p>

                            <div className="space-y-3 bg-black/30 p-6 rounded-2xl border border-white/5 mb-8 text-left">
                                <div>
                                    <span className="text-[9px] font-black text-[#FF8C00] uppercase tracking-widest block mb-1">Email</span>
                                    <code className="text-white font-black text-sm block bg-white/5 p-2 rounded-lg">{createdCredentials.email}</code>
                                </div>
                                <div>
                                    <span className="text-[9px] font-black text-[#FF8C00] uppercase tracking-widest block mb-1">{t('password_label')}</span>
                                    <code className="text-white font-black text-sm block bg-white/5 p-2 rounded-lg">{createdCredentials.pass}</code>
                                </div>
                            </div>

                            <button
                                onClick={() => setCreatedCredentials(null)}
                                className="w-full bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 rounded-2xl transition-all shadow-lg active:scale-95 uppercase tracking-widest text-xs"
                            >
                                {t('noted_access_btn')}
                            </button>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div >
    );
}

function cn(...classes: string[]) {
    return classes.filter(Boolean).join(' ');
}
