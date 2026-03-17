'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import { requestWithdrawal } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Smartphone,
    Building2,
    CreditCard,
    CheckCircle2,
    Loader2,
    AlertCircle,
    Info
} from 'lucide-react';
import Sidebar from '@/components/layout/sidebar';

type WithdrawalMethod = 'mpesa' | 'airtel' | 'orange' | 'bank';

export default function WithdrawPage() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();
    const [step, setStep] = useState(1);
    const [method, setMethod] = useState<WithdrawalMethod | null>(null);
    const [amount, setAmount] = useState('');
    const [details, setDetails] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const methods = [
        { id: 'mpesa', name: 'M-Pesa', icon: <Smartphone className="text-red-600" />, color: 'hover:border-red-500' },
        { id: 'airtel', name: 'Airtel Money', icon: <Smartphone className="text-red-500" />, color: 'hover:border-red-400' },
        { id: 'orange', name: 'Orange Money', icon: <Smartphone className="text-orange-500" />, color: 'hover:border-orange-400' },
        { id: 'bank', name: t('bank_transfer'), icon: <Building2 className="text-blue-500" />, color: 'hover:border-blue-400' },
    ];

    const handleSubmit = async () => {
        if (!user || !method || !amount || !details) return;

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
            await requestWithdrawal(user.uid, numAmount, method, { phoneNumber: details, accountNumber: details });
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
                        <h2 className="text-2xl font-black text-white mb-2">{t('withdrawal_sent_title')}</h2>
                        <p className="text-gray-400 text-sm mb-8">
                            {t('withdrawal_sent_desc', { amount, method: method?.toUpperCase() })}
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
                <div className="max-w-2xl mx-auto">
                    <button
                        onClick={() => step > 1 ? setStep(step - 1) : router.back()}
                        className="flex items-center gap-2 text-gray-500 hover:text-white transition-colors mb-8 group"
                    >
                        <ArrowLeft size={20} className="group-hover:-translate-x-1 transition-transform" />
                        <span className="text-xs font-black uppercase tracking-widest">{t('back')}</span>
                    </button>

                    <div className="mb-12">
                        <h1 className="text-4xl font-black text-white tracking-tighter mb-2">{t('funds_withdrawal_title')}</h1>
                        <p className="text-gray-400">{t('funds_withdrawal_desc')}</p>
                    </div>

                    <div className="bg-[#112240] rounded-[2.5rem] p-8 border border-white/5 shadow-2xl relative overflow-hidden">
                        {/* Step 1: Select Method */}
                        {step === 1 && (
                            <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                                <h2 className="text-sm font-black text-blue-400 uppercase tracking-[0.2em] mb-6">1. {t('choose_method')}</h2>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {methods.map((m) => (
                                        <button
                                            key={m.id}
                                            onClick={() => { setMethod(m.id as WithdrawalMethod); setStep(2); }}
                                            className={`p-6 bg-white/5 border border-white/10 rounded-3xl flex items-center gap-4 transition-all ${m.color} hover:bg-white/10 group text-left`}
                                        >
                                            <div className="w-12 h-12 bg-[#0A192F] rounded-2xl flex items-center justify-center border border-white/5 group-hover:scale-110 transition-transform">
                                                {m.icon}
                                            </div>
                                            <span className="font-bold text-white uppercase tracking-tight">{m.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Step 2: Amount & Details */}
                        {step === 2 && (
                            <div className="animate-in fade-in slide-in-from-right-4 duration-500">
                                <div className="flex justify-between items-center mb-8">
                                    <h2 className="text-sm font-black text-blue-400 uppercase tracking-[0.2em]">2. {t('withdrawal_details')}</h2>
                                    <span className="bg-[#14B8A6]/10 text-[#14B8A6] px-3 py-1 rounded-full text-[10px] font-black uppercase border border-[#14B8A6]/20">
                                        {method?.toUpperCase()}
                                    </span>
                                </div>

                                <div className="space-y-6">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 ml-1">{t('amount_th')} ($)</label>
                                        <input
                                            type="number"
                                            value={amount}
                                            onChange={(e) => setAmount(e.target.value)}
                                            placeholder="0.00"
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl px-6 py-4 text-3xl font-black text-white placeholder-white/10 focus:border-[#14B8A6] outline-none transition-all"
                                        />
                                        <div className="flex justify-between mt-2 px-1">
                                            <span className="text-[10px] text-gray-500 font-bold uppercase">{t('available_balance')} {(user?.solde_actuel || 0).toFixed(2)}$</span>
                                            <button
                                                onClick={() => setAmount((user?.solde_actuel || 0).toString())}
                                                className="text-[10px] text-[#14B8A6] font-black uppercase hover:underline"
                                            >
                                                {t('withdraw_all')}
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2 ml-1">
                                            {method === 'bank' ? t('account_number_iban') : t('phone_label')}
                                        </label>
                                        <input
                                            type="text"
                                            value={details}
                                            onChange={(e) => setDetails(e.target.value)}
                                            placeholder={method === 'bank' ? t('placeholder_bank') : t('placeholder_phone')}
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl px-6 py-4 text-white font-bold placeholder-white/10 focus:border-[#14B8A6] outline-none transition-all"
                                        />
                                    </div>

                                    {error && (
                                        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-3 text-red-500 text-xs font-bold animate-shake">
                                            <AlertCircle size={16} />
                                            {error}
                                        </div>
                                    )}

                                    <div className="p-4 bg-blue-500/5 border border-blue-500/10 rounded-2xl flex items-start gap-4">
                                        <Info className="text-blue-400 mt-0.5" size={16} />
                                        <p className="text-[10px] text-gray-400 font-medium leading-relaxed uppercase tracking-wider">
                                            {t('withdrawal_info_disclaimer')}
                                        </p>
                                    </div>

                                    <button
                                        onClick={handleSubmit}
                                        disabled={isLoading || !amount || !details}
                                        className="w-full py-5 bg-[#14B8A6] hover:bg-[#0D9488] disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-2xl transition-all shadow-xl shadow-[#14B8A6]/10 uppercase tracking-[0.2em] flex items-center justify-center gap-3"
                                    >
                                        {isLoading ? <Loader2 className="animate-spin" size={20} /> : t('confirm_withdrawal_btn')}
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
