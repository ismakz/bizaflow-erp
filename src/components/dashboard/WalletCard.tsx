'use client';

import { Wallet, ArrowUpRight, ArrowDownRight, RefreshCw, Loader2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n-context';
import Link from 'next/link';
import { useState } from 'react';

interface WalletCardProps {
    balance: number;
    gainsTotaux?: number;
    isLoading?: boolean;
}

export default function WalletCard({ balance, gainsTotaux, isLoading }: WalletCardProps) {
    const { t } = useTranslation();

    return (
        <div className="relative overflow-hidden bg-gradient-to-br from-[#1E293B] to-[#0F172A] rounded-[2.5rem] p-8 border border-white/10 shadow-2xl group">
            {/* Background Decorative Element */}
            <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl group-hover:bg-blue-500/20 transition-all duration-700"></div>

            <div className="relative z-10 flex flex-col h-full">
                <div className="flex justify-between items-start mb-8">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-white/5 backdrop-blur-xl rounded-2xl flex items-center justify-center border border-white/10 shadow-inner group-hover:scale-110 transition-transform duration-500">
                            <Wallet className="text-[#F59E0B]" size={24} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E0E0E0] mb-0.5">{t('wallet')}</p>
                            <h3 className="text-[#FFFFFF] font-black text-sm tracking-tight">BIZAFLOW Pay</h3>
                        </div>
                    </div>
                </div>

                <div className="flex flex-col mb-10">
                    <span className="text-[10px] font-bold text-[#E0E0E0]/60 uppercase tracking-widest mb-1">{t('current_balance')}</span>
                    <div className="flex items-baseline gap-2">
                        {isLoading ? (
                            <Loader2 className="animate-spin text-[#FFFFFF] opacity-20" size={32} />
                        ) : (
                            <>
                                <span className="text-5xl font-black text-[#FFFFFF] tracking-tighter">
                                    {(balance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                                <span className="text-xl font-bold text-[#F59E0B]">$</span>
                            </>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mt-auto">
                    <Link
                        href="/dashboard/wallet/transfer"
                        className="flex items-center justify-center gap-2 px-4 py-3 bg-white/5 hover:bg-white/10 border border-white/10 backdrop-blur-md rounded-2xl text-white text-xs font-black uppercase tracking-widest transition-all transform active:scale-95 group/btn"
                    >
                        <ArrowUpRight className="text-blue-400 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 transition-transform" size={16} />
                        {t('transfer')}
                    </Link>
                    <Link
                        href="/dashboard/wallet/withdraw"
                        className="flex items-center justify-center gap-2 px-4 py-3 bg-[#F59E0B] hover:bg-[#D97706] rounded-2xl text-[#FFFFFF] text-xs font-black uppercase tracking-widest transition-all transform active:scale-95 shadow-lg shadow-[#F59E0B]/20"
                    >
                        <ArrowDownRight size={16} />
                        {t('withdraw')}
                    </Link>
                </div>
            </div>

            {/* Glossy Overlay */}
            <div className="absolute inset-0 pointer-events-none bg-gradient-to-tr from-transparent via-white/5 to-transparent skew-x-[-20deg] translate-x-[-150%] group-hover:translate-x-[150%] transition-transform duration-1000"></div>
        </div>
    );
}
