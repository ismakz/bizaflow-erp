'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ShoppingBag, Plus, User, CheckCircle } from 'lucide-react';
import NewSaleModal from '@/components/dashboard/NewSaleModal';
import { useTranslation } from '@/lib/i18n-context';
import { useRouter } from 'next/navigation';

export default function AgentSalesPage() {
    const { t } = useTranslation();
    const { profile, user, employerName } = useAuth();
    const router = useRouter();
    const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);

    useEffect(() => {
        if (profile?.businessType === 'school' || !!(profile as any)?.schoolId) {
            router.push('/dashboard');
        }
    }, [profile, router]);

    if (!user || !profile || profile.businessType === 'school' || !!(profile as any)?.schoolId) return null;

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-6">
                <div>
                    <h1 className="text-3xl font-black text-white tracking-tight uppercase">
                        {t('sales_area_title')}
                    </h1>
                    <p className="text-gray-400 mt-2 font-medium uppercase text-xs tracking-widest">
                        {employerName || 'BIZAFLOW'} - {t('active_session_label')}: {profile.name}
                    </p>
                </div>
            </div>

            {/* Main Action Card */}
            <div className="bg-gradient-to-r from-[#112240] to-blue-900/10 p-12 rounded-[3rem] border border-blue-500/20 text-center shadow-2xl">
                <div className="w-24 h-24 bg-[#FF8C00]/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-[#FF8C00]/20">
                    <User size={48} className="text-[#FF8C00]" />
                </div>
                <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-4">{t('ready_for_sale_title')}</h2>
                <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-[10px] mb-10">{t('ready_for_sale_desc')}</p>

                <button
                    onClick={() => setIsSaleModalOpen(true)}
                    className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-12 py-6 rounded-3xl transition-all transform active:scale-95 shadow-[0_20px_50px_rgba(255,140,0,0.3)] flex items-center justify-center gap-4 mx-auto text-xl uppercase tracking-widest"
                >
                    <Plus size={28} />
                    {t('new_sale_btn')}
                </button>
            </div>

            {/* Sales Stats Summary (Simplified) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-900/30 flex items-center gap-6">
                    <div className="w-16 h-16 bg-blue-500/10 rounded-2xl flex items-center justify-center border border-blue-500/20 text-blue-400">
                        <ShoppingBag size={32} />
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">{t('network_label')}</p>
                        <p className="text-xl font-black text-white">{employerName || 'BIZAFLOW'}</p>
                    </div>
                </div>
                <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-900/30 flex items-center gap-6">
                    <div className="w-16 h-16 bg-green-500/10 rounded-2xl flex items-center justify-center border border-green-500/20 text-green-400">
                        <CheckCircle size={32} />
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">{t('account_status_label')}</p>
                        <p className="text-xl font-black text-white">{t('sales_agent_role')}</p>
                    </div>
                </div>
            </div>

            {isSaleModalOpen && (
                <NewSaleModal
                    onClose={() => setIsSaleModalOpen(false)}
                    onSuccess={() => setIsSaleModalOpen(false)}
                    merchantId={profile?.role === 'merchant' ? profile.uid : ((profile as any).merchantId || '')}
                />
            )}
        </div>
    );
}
