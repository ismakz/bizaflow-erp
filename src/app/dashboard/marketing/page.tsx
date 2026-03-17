'use client';

import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import { Play, Share2, Download, Info, CheckCircle, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PromoVideo } from "@/components/sections/PromoVideo";

export default function MarketingToolsPage() {
    const { t } = useTranslation();
    const { profile: user } = useAuth();

    // Official Video URL (to be updated by user or found)
    const videoUrl = "https://www.youtube.com/embed/zMTBejFDw28";

    if (!user) return null;

    return (
        <div className="space-y-10 animate-in fade-in duration-700 pb-20">
            {/* Header */}
            <div>
                <div className="flex items-center gap-2 mb-1">
                    <ShieldCheck size={14} className="text-[#F59E0B]" />
                    <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{t('sales_enablement')}</span>
                </div>
                <h1 className="text-3xl font-black text-white tracking-tight italic uppercase">{t('marketing_tools_title')}</h1>
                <p className="text-gray-400 mt-2 font-medium">{t('marketing_tools_desc')}</p>
            </div>

            {/* Video Showcase Section */}
            <section className="bg-gradient-to-br from-[#112240] to-[#0A192F] rounded-[3rem] border border-blue-900/30 overflow-hidden shadow-2xl">
                <div className="p-8 md:p-12">
                    <div className="max-w-4xl mx-auto">
                        <div className="flex flex-col md:flex-row gap-12 items-center">
                            <div className="flex-1 space-y-6">
                                <div className="inline-block px-4 py-2 bg-[#F59E0B]/10 border border-[#F59E0B]/20 rounded-full text-[#F59E0B] text-[10px] font-black uppercase tracking-widest">
                                    {t('centerpiece_badge')}
                                </div>
                                <h2 className="text-3xl md:text-5xl font-black text-white leading-tight uppercase tracking-tighter italic">
                                    {t('official_video_title')} <br /> <span className="text-[#14B8A6]">{t('pitch_expert_subtitle')}</span>
                                </h2>
                                <p className="text-gray-400 text-lg leading-relaxed">
                                    {t('video_pitch_desc')}
                                </p>
                                <div className="flex flex-wrap gap-4 pt-4">
                                    <button className="bg-[#14B8A6] hover:bg-[#0D9488] text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-2 transition-all">
                                        <Share2 size={16} /> {t('share_link_btn')}
                                    </button>
                                    <button className="bg-white/5 hover:bg-white/10 text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center gap-2 border border-white/10 transition-all">
                                        <Download size={16} /> {t('pdf_support_btn')}
                                    </button>
                                </div>
                            </div>
                            <div className="w-full md:w-1/2 aspect-video bg-black rounded-3xl overflow-hidden border-2 border-white/5 relative group">
                                <iframe
                                    src={videoUrl}
                                    className="w-full h-full"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Sales Arguments Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <ArgumentCard
                    title={t('time_saving_title')}
                    description={t('time_saving_desc')}
                    detail={t('smart_stock_mgmt')}
                />
                <ArgumentCard
                    title={t('total_security_title')}
                    description={t('total_security_desc')}
                    detail={t('encrypted_data_detail')}
                />
                <ArgumentCard
                    title={t('profit_boost_title')}
                    description={t('profit_boost_desc')}
                    detail={t('real_time_analysis')}
                />
            </div>

            {/* Pro Tips Section */}
            <section className="bg-blue-900/5 p-10 rounded-[2.5rem] border border-blue-900/10">
                <h3 className="text-xl font-black text-white uppercase tracking-widest mb-6 flex items-center gap-3">
                    <Info className="text-[#14B8A6]" size={24} />
                    {t('pro_tips_title')}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <ul className="space-y-4">
                        <li className="flex items-start gap-3">
                            <CheckCircle size={18} className="text-green-500 mt-1 shrink-0" />
                            <p className="text-gray-300 text-sm">{t('pro_tip_1')}</p>
                        </li>
                        <li className="flex items-start gap-3">
                            <CheckCircle size={18} className="text-green-500 mt-1 shrink-0" />
                            <p className="text-gray-300 text-sm">{t('pro_tip_2')}</p>
                        </li>
                    </ul>
                    <ul className="space-y-4">
                        <li className="flex items-start gap-3">
                            <CheckCircle size={18} className="text-green-500 mt-1 shrink-0" />
                            <p className="text-gray-300 text-sm">{t('pro_tip_3')}</p>
                        </li>
                        <li className="flex items-start gap-3">
                            <CheckCircle size={18} className="text-green-500 mt-1 shrink-0" />
                            <p className="text-gray-300 text-sm">{t('pro_tip_4')}</p>
                        </li>
                    </ul>
                </div>
            </section>
        </div>
    );
}

function ArgumentCard({ title, description, detail }: { title: string, description: string, detail: string }) {
    return (
        <div className="bg-[#112240] p-8 rounded-3xl border border-blue-900/20 hover:border-[#14B8A6]/30 transition-all group">
            <h4 className="text-[#14B8A6] font-black uppercase tracking-widest text-xs mb-4">{title}</h4>
            <p className="text-white font-bold text-lg leading-tight mb-4">{description}</p>
            <div className="pt-4 border-t border-blue-900/10 flex items-center gap-2">
                <div className="w-1 h-1 rounded-full bg-[#F59E0B]" />
                <span className="text-[10px] text-gray-500 font-black uppercase tracking-widest">{detail}</span>
            </div>
        </div>
    );
}
