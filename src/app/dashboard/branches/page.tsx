'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import {
    fetchBranches,
    recordBranch,
    Branch
} from '@/lib/firebase';
import {
    MapPin,
    Plus,
    Store,
    Trash2,
    CheckCircle,
    Loader2,
    ArrowRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

import { useTranslation } from "@/lib/i18n-context";

export default function BranchesPage() {
    const { t } = useTranslation();
    const { profile: user } = useAuth();
    const [branches, setBranches] = useState<Branch[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    const [formData, setFormData] = useState({
        name: '',
        location: ''
    });

    useEffect(() => {
        if (user?.uid) {
            loadBranches();
        }
    }, [user]);

    const loadBranches = async () => {
        if (!user) return;
        setLoading(true);
        try {
            const data = await fetchBranches(user.uid);
            setBranches(data);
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
            await recordBranch({
                merchantId: user.uid,
                ...formData
            });
            await loadBranches();
            setIsModalOpen(false);
            setFormData({ name: '', location: '' });
        } catch (err) {
            alert(t('error_saving'));
        } finally {
            setIsSaving(false);
        }
    };

    if (!user) return null;

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <MapPin size={14} className="text-[#FF8C00]" />
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{t('sales_network')}</span>
                    </div>
                    <h1 className="text-3xl font-black text-[#FFFFFF] tracking-tight">{t('my_branches_title')}</h1>
                    <p className="text-[#E0E0E0] mt-2 font-medium">{t('my_branches_desc')}</p>
                </div>

                <div className="flex flex-col items-end gap-3">
                    <button
                        onClick={() => setIsModalOpen(true)}
                        className="bg-gradient-to-r from-[#FF8C00] to-orange-600 hover:from-orange-600 hover:to-[#FF8C00] text-white font-black px-10 py-5 rounded-[2rem] transition-all transform active:scale-95 shadow-[0_15px_40px_rgba(255,140,0,0.3)] flex items-center justify-center gap-3 border border-orange-400/20"
                    >
                        <Plus size={24} />
                        {t('open_branch_btn')}
                    </button>
                    <div className="bg-[#0A192F] px-4 py-2 rounded-xl border border-blue-900/30 flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                        <p className="text-[10px] text-white font-black uppercase tracking-[0.2em]">{t('pricing_badge')}</p>
                    </div>
                </div>
            </div>

            {/* Branch Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {/* Main Branch (Implicit) */}
                <div className="bg-gradient-to-br from-[#112240] to-[#0A192F] p-8 rounded-[3rem] border border-blue-500/30 shadow-2xl relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-8 opacity-[0.05] group-hover:rotate-12 transition-transform duration-1000 text-white">
                        <Store size={150} />
                    </div>
                    <div className="relative z-10">
                        <div className="bg-[#F59E0B]/10 border border-[#F59E0B]/20 px-4 py-1.5 rounded-lg inline-block mb-6">
                            <span className="text-[10px] font-black uppercase tracking-widest text-[#F59E0B]">{t('main_office')}</span>
                        </div>
                        <h3 className="text-3xl font-black text-[#FFFFFF] uppercase tracking-tighter mb-2 leading-none">{user.businessName || "BIZAFLOW"}</h3>
                        <div className="h-1.5 w-16 bg-[#FF8C00] mb-6 rounded-full" />

                        <p className="text-gray-400 text-xs font-black uppercase tracking-[0.2em] flex items-center gap-2">
                            <MapPin size={14} className="text-[#FF8C00]" />
                            {user.city || "Emplacement d'origine"}
                        </p>

                        <div className="mt-10 pt-8 border-t border-blue-900/20 flex justify-between items-center">
                            <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Abonnement</span>
                            <div className="bg-white/5 px-3 py-1 rounded-md border border-white/10">
                                <span className="text-[10px] font-black text-white uppercase">Inclus (2.00$)</span>
                            </div>
                        </div>
                    </div>
                </div>

                {loading ? (
                    <div className="col-span-1 py-10 flex justify-center items-center">
                        <Loader2 className="animate-spin text-[#FF8C00]" size={32} />
                    </div>
                ) : branches.map((branch) => (
                    <motion.div
                        key={branch.id}
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className={`p-8 rounded-[3rem] border transition-all group relative overflow-hidden shadow-xl ${branch.isApproved
                            ? "bg-[#112240]/40 border-blue-900/20 hover:border-[#FF8C00]/30"
                            : "bg-red-500/5 border-red-500/20 grayscale-[0.5] hover:grayscale-0 shadow-red-500/5"
                            }`}
                    >
                        <div className="absolute top-0 right-0 p-8 opacity-[0.03] scale-[2] pointer-events-none group-hover:scale-[2.2] transition-transform text-white">
                            <Store />
                        </div>

                        <div className="relative z-10">
                            <div className="flex justify-between items-start mb-6">
                                <div className={`${branch.isApproved ? "bg-[#FF8C00]/10 border-[#FF8C00]/20" : "bg-red-500/10 border-red-500/20"} border px-4 py-1.5 rounded-lg inline-block`}>
                                    <span className={`text-[10px] font-black uppercase tracking-widest ${branch.isApproved ? "text-[#FF8C00]" : "text-red-400"}`}>
                                        {branch.isApproved ? t('active_branch') : t('waiting_validation_branch')}
                                    </span>
                                </div>
                                {!branch.isApproved && (user.role === 'agent' || user.role === 'director' || user.role === 'CEO') && (
                                    <button
                                        onClick={async () => {
                                            if (confirm(t('activate_branch_confirm'))) {
                                                try {
                                                    const { activateBranchWithWallet } = await import('@/lib/firebase');
                                                    await activateBranchWithWallet(branch.id, user.uid);
                                                    alert(t('branch_activated_success'));
                                                    loadBranches();
                                                } catch (err: any) {
                                                    alert(err.message);
                                                }
                                            }
                                        }}
                                        className="bg-green-500 hover:bg-green-600 text-white text-[10px] font-black px-4 py-2 rounded-xl transition-all shadow-lg active:scale-95 flex items-center gap-2"
                                    >
                                        <Plus size={14} />
                                        {t('activate_branch_btn')}
                                    </button>
                                )}
                            </div>

                            <h3 className="text-3xl font-black text-[#FFFFFF] uppercase tracking-tighter mb-2 leading-none">{branch.name}</h3>
                            <div className={`h-1.5 w-16 mb-6 rounded-full ${branch.isApproved ? "bg-[#F59E0B]" : "bg-gray-600"}`} />

                            <p className="text-[#E0E0E0] text-xs font-semibold uppercase tracking-[0.2em] flex items-center gap-2">
                                <MapPin size={14} className={branch.isApproved ? "text-[#F59E0B]" : "text-gray-500"} />
                                {branch.location}
                            </p>

                            <div className="mt-10 pt-8 border-t border-blue-900/20 flex justify-between items-center">
                                <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">{t('additional_cost')}</span>
                                <div className={`${branch.isApproved ? "bg-green-500/10 border-green-500/20" : "bg-white/5 border-white/10"} px-3 py-1 rounded-md border text-right`}>
                                    <span className={`text-[10px] font-black uppercase ${branch.isApproved ? "text-green-500" : "text-gray-400"}`}>
                                        {branch.isApproved ? t('per_month') : t('activation_fee')}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                ))}
            </div>

            {/* Modal */}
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
                                    <Store size={24} className="text-[#FF8C00]" />
                                    Nouvelle Succursale
                                </h2>

                                <form onSubmit={handleSave} className="space-y-6">
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('shop_name_label')}</label>
                                        <input
                                            type="text" required
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder="Ex: Succursale Nord"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('location_address_label')}</label>
                                        <input
                                            type="text" required
                                            value={formData.location}
                                            onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder="Ex: Avenue de la Paix, Goma"
                                        />
                                    </div>

                                    <div className="bg-blue-500/5 p-4 rounded-2xl border border-blue-500/10">
                                        <p className="text-[10px] text-blue-400 font-bold uppercase leading-relaxed">
                                            {t('branch_note')}
                                        </p>
                                    </div>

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
                                            {isSaving ? <Loader2 className="animate-spin" size={20} /> : t('confirm_opening')}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
