'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import { internalTransfer, db } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Send,
    Search,
    CheckCircle2,
    Loader2,
    AlertCircle,
    User
} from 'lucide-react';
import Sidebar from '@/components/layout/sidebar';
import { query, collection, where, getDocs, limit } from 'firebase/firestore';

export default function TransferPage() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();
    const [step, setStep] = useState(1);
    const [targetCode, setTargetCode] = useState('');
    const [foundUser, setFoundUser] = useState<any>(null);
    const [amount, setAmount] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const handleSearch = async () => {
        if (!targetCode) return;
        setIsSearching(true);
        setError('');
        try {
            const q = query(
                collection(db, "users"),
                where("agentCode", "==", targetCode.toUpperCase()),
                limit(1)
            );
            const snap = await getDocs(q);
            if (!snap.empty) {
                const u = snap.docs[0].data();
                if (snap.docs[0].id === user?.uid) {
                    setError(t('self_transfer_error'));
                } else {
                    setFoundUser({ uid: snap.docs[0].id, ...u });
                    setStep(2);
                }
            } else {
                setError(t('user_not_found_agent_code'));
            }
        } catch (err) {
            setError(t('search_error'));
        } finally {
            setIsSearching(false);
        }
    };

    const handleTransfer = async () => {
        if (!user || !foundUser || !amount) return;

        const numAmount = parseFloat(amount);
        if (isNaN(numAmount) || numAmount <= 0) {
            setError(t('invalid_amount_error'));
            return;
        }

        if (numAmount > (user.solde_actuel || 0)) {
            setError(t('insufficient_balance'));
            return;
        }

        setIsLoading(true);
        setError('');
        try {
            await internalTransfer(user.uid, foundUser.uid, numAmount);
            setSuccess(true);
        } catch (err: any) {
            setError(err.message || t('unknown_error'));
        } finally {
            setIsLoading(false);
        }
    };

    if (success) {
        return (
            <div className="flex h-screen bg-[#0A192F]">
                <Sidebar />
                <main className="flex-1 p-8 flex items-center justify-center">
                    <div className="max-w-md w-full bg-[#112240] rounded-[2.5rem] p-10 border border-green-500/20 text-center animate-in zoom-in duration-500">
                        <div className="w-20 h-20 bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
                            <CheckCircle2 className="text-green-500" size={40} />
                        </div>
                        <h2 className="text-2xl font-black text-white mb-2">{t('transfer_success_title')}</h2>
                        <p className="text-gray-400 text-sm mb-8">
                            {t('transfer_success_desc', { amount, name: foundUser.name })}
                        </p>
                        <button
                            onClick={() => router.push('/dashboard')}
                            className="w-full py-4 bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black rounded-2xl transition-all uppercase tracking-widest"
                        >
                            {t('return_to_dashboard')}
                        </button>
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div className="flex h-screen bg-[#0A192F]">
            <Sidebar />
            <main className="flex-1 p-8 overflow-y-auto">
                <div className="max-w-xl mx-auto">
                    <button
                        onClick={() => step > 1 ? setStep(step - 1) : router.back()}
                        className="flex items-center gap-2 text-gray-500 hover:text-white transition-colors mb-8 group"
                    >
                        <ArrowLeft size={20} className="group-hover:-translate-x-1 transition-transform" />
                        <span className="text-xs font-black uppercase tracking-widest">{t('back')}</span>
                    </button>

                    <div className="mb-12">
                        <h1 className="text-4xl font-black text-white tracking-tighter mb-2">{t('internal_transfer_title')}</h1>
                        <p className="text-gray-400">{t('internal_transfer_desc')}</p>
                    </div>

                    <div className="bg-[#112240] rounded-[2.5rem] p-8 border border-white/5 shadow-2xl relative overflow-hidden">
                        {step === 1 && (
                            <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                                <h2 className="text-sm font-black text-blue-400 uppercase tracking-[0.2em] mb-6">1. {t('recipient')}</h2>
                                <div className="space-y-6">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 ml-1">{t('recipient_agent_code')}</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={targetCode}
                                                onChange={(e) => setTargetCode(e.target.value)}
                                                placeholder={t('placeholder_agent_code')}
                                                className="flex-1 bg-[#0A192F] border border-blue-900/50 rounded-2xl px-6 py-4 text-white font-bold placeholder-white/10 focus:border-[#14B8A6] outline-none transition-all uppercase"
                                            />
                                            <button
                                                onClick={handleSearch}
                                                disabled={isSearching || !targetCode}
                                                className="px-6 bg-[#14B8A6] hover:bg-[#0D9488] text-white rounded-2xl transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center p-4"
                                            >
                                                {isSearching ? <Loader2 className="animate-spin" size={24} /> : <Search size={24} />}
                                            </button>
                                        </div>
                                    </div>
                                    {error && (
                                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-3 text-red-500 text-xs font-bold animate-shake">
                                            <AlertCircle size={16} />
                                            {error}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {step === 2 && (
                            <div className="animate-in fade-in slide-in-from-right-4 duration-500 text-center">
                                <div className="w-20 h-20 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-4 border border-blue-500/20">
                                    <User className="text-blue-400" size={32} />
                                </div>
                                <h3 className="text-xl font-black text-white mb-1">{foundUser?.name}</h3>
                                <p className="text-[10px] text-gray-500 font-black uppercase tracking-widest mb-8">{foundUser?.role} • {foundUser?.agentCode}</p>

                                <div className="space-y-6 text-left">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 ml-1">{t('amount_to_send_label')}</label>
                                        <input
                                            type="number"
                                            value={amount}
                                            onChange={(e) => setAmount(e.target.value)}
                                            placeholder="0.00"
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl px-6 py-4 text-3xl font-black text-white text-center placeholder-white/10 focus:border-[#14B8A6] outline-none transition-all"
                                        />
                                        <p className="text-center mt-2 text-[10px] text-gray-500 font-bold uppercase tracking-widest">
                                            {t('available_balance')}{(user?.solde_actuel || 0).toFixed(2)}$
                                        </p>
                                    </div>

                                    {error && (
                                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-3 text-red-500 text-xs font-bold animate-shake">
                                            <AlertCircle size={16} />
                                            {error}
                                        </div>
                                    )}

                                    <button
                                        onClick={handleTransfer}
                                        disabled={isLoading || !amount}
                                        className="w-full py-5 bg-[#14B8A6] hover:bg-[#0D9488] disabled:opacity-50 text-white font-black rounded-2xl transition-all shadow-xl shadow-[#14B8A6]/10 uppercase tracking-[0.2em] flex items-center justify-center gap-3"
                                    >
                                        {isLoading ? <Loader2 className="animate-spin" size={20} /> : <><Send size={20} /> {t('confirm_transfer_btn')}</>}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}
