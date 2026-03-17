'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import {
    fetchStaff,
    recordStaff,
    updateStaff,
    deleteStaff,
    fetchBranches,
    Branch,
    Staff
} from '@/lib/firebase';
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
    Mail
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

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
        password: ''
    });

    const schoolOwnerId =
        user?.businessType === 'school'
            ? ((user as any).schoolId || user.uid)
            : user?.uid;

    useEffect(() => {
        if (schoolOwnerId) {
            loadStaff();
            loadBranches();
        }
    }, [schoolOwnerId]);

    const loadBranches = async () => {
        if (!user) return;
        try {
            const data = await fetchBranches(schoolOwnerId!);
            setBranches(data);
        } catch (err) {
            console.error(err);
        }
    };

    const loadStaff = async () => {
        if (!user) return;
        setLoading(true);
        try {
            const data =
                user.businessType === 'school'
                    ? await fetchStaff(schoolOwnerId!, { schoolId: (user as any).schoolId })
                    : await fetchStaff(user.uid);
            setStaff(data);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setIsSaving(true);
        try {
            const roleLC = ((formData.role as any) || '').toString().toLowerCase().trim();
            const newStaff = await recordStaff({
                merchantId: schoolOwnerId!,
                name: formData.name,
                email: formData.email,
                phone: formData.phone,
                role: formData.role,
                branchId: formData.branchId,
                category: user.businessType === 'school' ? formData.category : '',
                className: roleLC === 'enseignant' ? formData.className : '',
                subject: roleLC === 'enseignant' ? formData.subject : '',
                businessType: user.businessType === 'school' ? 'school' : user.businessType
            }, formData.password);
            setCreatedCredentials({ email: newStaff.email!, pass: newStaff.password! });
            await loadStaff();
            setIsModalOpen(false);
            setFormData({ name: '', email: '', phone: '', role: user?.businessType === 'school' ? '' : 'Vendeur', branchId: '', category: '', className: '', subject: '', password: '' });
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
            password: '' // Don't show password for editing
        });
        setIsEditModalOpen(true);
    };

    const handleUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingStaff) return;
        setIsSaving(true);
        try {
            const roleLC = ((formData.role as any) || '').toString().toLowerCase().trim();
            await updateStaff(editingStaff.id, {
                name: formData.name,
                phone: formData.phone,
                role: formData.role,
                branchId: formData.branchId,
                category: user?.businessType === 'school' ? formData.category : '',
                className: roleLC === 'enseignant' ? formData.className : '',
                subject: roleLC === 'enseignant' ? formData.subject : ''
            });
            await loadStaff();
            setEditingStaff(null);
            setFormData({ name: '', email: '', phone: '', role: user?.businessType === 'school' ? '' : 'Vendeur', branchId: '', category: '', className: '', subject: '', password: '' });
        } catch (err) {
            alert(t('error'));
        } finally {
            setIsSaving(false);
        }
    };

    // Allow School Owner/Admin to manage staff as well
    const roleLC = ((user as any)?.role || '').toString().toLowerCase().trim();
    const isSchool = user?.businessType === 'school' || !!(user as any)?.schoolId;
    const canManageStaff = user?.role === 'merchant' || (isSchool && roleLC === 'admin_ecole');

    if (!user || !canManageStaff) return (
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
                        {user.businessType === 'school' ? "Gérez vos enseignants, administratifs et agents de service pour le suivi de l'établissement" : t('manage_staff_desc')}
                    </p>
                </div>

                <button
                    onClick={() => setIsModalOpen(true)}
                    className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(255,140,0,0.3)] flex items-center justify-center gap-3"
                >
                    <UserPlus size={20} />
                    {user.businessType === 'school' ? "Ajouter un Membre du Personnel" : t('add_employee')}
                </button>
            </div>

            {/* Staff List */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {loading ? (
                    <div className="col-span-full py-20 flex justify-center">
                        <Loader2 className="animate-spin text-[#FF8C00]" size={40} />
                    </div>
                ) : staff.length === 0 ? (
                    <div className="col-span-full bg-[#112240]/40 rounded-3xl border border-blue-900/20 p-20 text-center">
                        <Users size={40} className="mx-auto text-gray-600 mb-4" />
                        <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">
                            {user.businessType === 'school' ? "Aucun membre du personnel enregistré" : t('no_employee_recorded')}
                        </p>
                    </div>
                ) : (
                    staff.map((member) => (
                        <motion.div
                            key={member.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/10 hover:border-[#FF8C00]/30 transition-all group relative overflow-hidden shadow-xl"
                        >
                            <div className="absolute top-0 right-0 p-6 opacity-[0.03] scale-[2.5] pointer-events-none group-hover:scale-[2.8] transition-transform text-white">
                                <Users />
                            </div>

                            <div className="flex items-start justify-between mb-6 relative z-10">
                                <div className="w-12 h-12 bg-gradient-to-br from-[#FF8C00] to-orange-600 rounded-xl flex items-center justify-center text-white font-black shadow-lg shadow-orange-900/20">
                                    <span className="text-lg">{member.name.charAt(0).toUpperCase()}</span>
                                </div>
                                    <div className="flex items-center gap-2">
                                        {user.businessType === 'school' && member.category && (
                                            <div className="bg-purple-900/30 px-3 py-1.5 rounded-lg border border-purple-500/20">
                                                <span className="text-[9px] font-black uppercase tracking-widest text-purple-400">
                                                    {member.category}
                                                </span>
                                            </div>
                                        )}
                                        <div className="bg-[#0A192F] px-4 py-1.5 rounded-lg border border-blue-900/30">
                                            <span className="text-[10px] font-black uppercase tracking-tighter text-white">
                                                {user.businessType === 'school' 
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
                                            user.businessType !== 'school' && (
                                                <div className="bg-blue-500/10 px-4 py-1.5 rounded-lg border border-blue-500/10">
                                                    <span className="text-[10px] font-black uppercase tracking-tighter text-blue-400">
                                                        {member.branchId ? (branches.find(b => b.id === member.branchId)?.name || t('branch_badge')) : t('main_office')}
                                                    </span>
                                                </div>
                                            )
                                        )}
                                    </div>
                                <div className="flex gap-2 relative z-10 transition-opacity">
                                    <button
                                        onClick={() => handleEdit(member)}
                                        className="p-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 rounded-lg transition-colors"
                                    >
                                        <Edit size={14} />
                                    </button>
                                    <button
                                        onClick={() => handleDelete(member.id)}
                                        disabled={isDeleting === member.id}
                                        className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg transition-colors"
                                    >
                                        {isDeleting === member.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                    </button>
                                </div>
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
                            </div>
                        </motion.div>
                    ))
                )}
            </div>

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
                                    {user?.businessType === 'school' ? "Nouveau Membre du Personnel" : t('new_employee')}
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

                                    {user?.businessType !== 'school' && (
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

                                    {user?.businessType === 'school' && (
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

                                    {(!user?.businessType || user.businessType !== 'school' || formData.category) && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{user?.businessType === 'school' ? 'Fonction' : t('role_label')}</label>
                                            <div className="flex flex-wrap gap-4">
                                                {(user?.businessType === 'school'
                                                    ? (formData.category === 'Direction' ? [{ v: 'directeur', l: 'Directeur' }, { v: 'proviseur adjoint', l: 'Proviseur adjoint' }]
                                                        : formData.category === 'Administration' ? [{ v: 'comptable', l: 'Comptable' }, { v: 'secrétaire', l: 'Secrétaire' }]
                                                            : formData.category === 'Pédagogie' ? [{ v: 'préfet des études', l: 'Préfet des études' }, { v: 'coordinateur', l: 'Coordinateur' }, { v: 'enseignant', l: 'Enseignant' }]
                                                                : formData.category === 'Vie Scolaire' ? [{ v: 'surveillant', l: 'Surveillant' }, { v: 'gardien de sécurité', l: 'Gardien de sécurité' }]
                                                                    : formData.category === 'Services' ? [{ v: 'bibliothécaire', l: 'Bibliothécaire' }, { v: 'laborantin', l: 'Laborantin' }, { v: 'agent de maintenance', l: 'Agent de maintenance' }]
                                                                        : [])
                                                    : [{ v: 'Vendeur', l: 'Vendeur' }, { v: 'Gérant', l: 'Gérant' }, { v: 'agent', l: 'agent' }]
                                                ).map(({ v, l }: any) => (
                                                    <button
                                                        key={v}
                                                        type="button"
                                                        onClick={() => setFormData({ ...formData, role: v as any, className: '', subject: '' })}
                                                        className={cn(
                                                            "px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                                                            formData.role === v
                                                                ? "bg-[#FF8C00] text-white"
                                                                : "bg-[#0A192F] text-gray-400 hover:text-white border border-blue-900/30"
                                                        )}
                                                    >
                                                        {l}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {((formData.role as any) || '').toString().toLowerCase().trim() === 'enseignant' && (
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
                                    {user?.businessType === 'school' ? "Modifier le Membre" : t('edit_employee')}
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

                                    {user?.businessType !== 'school' && (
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

                                    {user?.businessType === 'school' && (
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

                                    {(!user?.businessType || user.businessType !== 'school' || formData.category) && (
                                        <div>
                                            <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{user?.businessType === 'school' ? 'Fonction' : t('role_label')}</label>
                                            <div className="flex flex-wrap gap-4">
                                                {(user?.businessType === 'school' 
                                                    ? (formData.category === 'Direction' ? ['Directeur', 'Proviseur adjoint']
                                                    : formData.category === 'Administration' ? ['Comptable', 'Secrétaire']
                                                    : formData.category === 'Pédagogie' ? ['Préfet des études', 'Coordinateur', 'Enseignant']
                                                    : formData.category === 'Vie Scolaire' ? ['Surveillant', 'Gardien de sécurité']
                                                    : formData.category === 'Services' ? ['Bibliothécaire', 'Laborantin', 'Agent de maintenance']
                                                    : [])
                                                    : ['Vendeur', 'Gérant', 'agent']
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
