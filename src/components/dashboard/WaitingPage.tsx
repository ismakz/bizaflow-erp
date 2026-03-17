import { ShieldAlert, LogOut, MessageSquare, CreditCard, Clock, RefreshCcw } from "lucide-react";
import { auth, db } from "@/lib/firebase";
import { signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslation } from "@/lib/i18n-context";

export default function WaitingPage() {
    const { profile } = useAuth();
    const { t } = useTranslation();
    const [secondsLeft, setSecondsLeft] = useState(15);
    const isPending = profile?.paymentStatus === 'pending';

    useEffect(() => {
        if (!profile?.uid) return;

        // Real-time listener for profile changes
        const unsub = onSnapshot(doc(db, "users", profile.uid), (doc) => {
            if (doc.exists()) {
                const data = doc.data();
                if (data.isApproved === true) {
                    window.location.href = "/dashboard";
                }
            }
        });

        const timer = setInterval(() => {
            setSecondsLeft((prev) => (prev <= 1 ? 15 : prev - 1));
        }, 1000);

        return () => {
            unsub();
            clearInterval(timer);
        };
    }, [profile?.uid]);

    return (
        <div className="min-h-screen bg-[#0A192F] flex items-center justify-center p-4">
            <div className="max-w-md w-full text-center space-y-8 animate-in fade-in zoom-in duration-500">
                {/* Large Logo without background */}
                <div className="relative mx-auto w-48 h-48 animate-pulse">
                    <img
                        src="/logo_final_complet.png"
                        alt="Logo"
                        className="w-full h-full object-contain"
                    />
                </div>

                <div className="space-y-3">
                    <h1 className="text-3xl font-black text-white tracking-tighter uppercase">
                        {isPending ? t('verification_in_progress') : (profile?.status === 'PAIEMENT REQUIS' ? t('payment_required') : t('validation_required'))}
                    </h1>
                    <div className="h-1 w-20 bg-[#F59E0B] mx-auto rounded-full" />
                    <p className="text-gray-400 text-sm font-medium leading-relaxed px-4">
                        {isPending
                            ? t('verification_msg')
                            : (profile?.status === 'PAIEMENT REQUIS'
                                ? "Votre compte est prêt. Veuillez procéder au paiement pour activer toutes les fonctionnalités."
                                : t('validation_msg'))}
                    </p>
                </div>

                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 space-y-4 shadow-2xl">
                    <div className="flex items-center justify-center gap-2 mb-2">
                        <RefreshCcw size={12} className="text-blue-400 animate-spin" />
                        <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest">
                            {t('auto_refresh')} {secondsLeft}s
                        </span>
                    </div>

                    {!isPending && profile?.role === 'merchant' && (
                        <Link
                            href="/dashboard/subscription"
                            className="w-full flex items-center justify-center gap-2 bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black py-4 rounded-2xl shadow-lg transition-all active:scale-95 group"
                        >
                            <CreditCard size={18} />
                            {t('choose_plan_pay')}
                        </Link>
                    )}

                    <div className="flex items-start gap-4 text-left">
                        <div className="p-2 bg-blue-500/10 rounded-lg shrink-0">
                            <MessageSquare className="text-blue-400" size={20} />
                        </div>
                        <div>
                            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">{t('need_help')}</p>
                            <p className="text-xs text-gray-300 font-medium leading-relaxed">
                                {isPending
                                    ? t('verification_time_desc')
                                    : t('contact_support_desc')}
                            </p>
                        </div>
                    </div>

                    <button
                        onClick={() => signOut(auth)}
                        className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white font-black py-4 rounded-2xl border border-white/10 transition-all active:scale-95 group"
                    >
                        <LogOut size={18} className="text-gray-500 group-hover:text-white transition-colors" />
                        {t('logout')}
                    </button>
                </div>

                <p className="text-[9px] font-black text-blue-900 uppercase tracking-[0.3em]">{t('powered_by')}</p>
            </div>
        </div>
    );
}
