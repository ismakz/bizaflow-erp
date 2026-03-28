"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import { motion, AnimatePresence } from "framer-motion";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import {
    db,
    ACCOUNTS,
    updateTreasuryBalance,
    recordInternalTransfer
} from "@/lib/firebase";
import {
    collection,
    query,
    orderBy,
    limit,
    onSnapshot,
    doc
} from "firebase/firestore";
import {
    Wallet,
    ArrowRightLeft,
    TrendingUp,
    TrendingDown,
    Clock,
    ShieldCheck,
    Loader2,
    CheckCircle,
    X,
    Banknote,
    Smartphone,
    Building2,
    RefreshCw
} from "lucide-react";

interface TreasuryAccount {
    accountCode: string;
    balance: number;
    updatedAt: any;
}

export default function TreasuryPage() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const [accounts, setAccounts] = useState<Record<string, TreasuryAccount>>({});
    const [movements, setMovements] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
    const [showSuccessToast, setShowSuccessToast] = useState(false);

    // Transfer State
    const [transferData, setTransferData] = useState({
        from: ACCOUNTS.CASH_MAIN,
        to: ACCOUNTS.MOBILE_MONEY,
        amount: ""
    });
    const [isTransferLoading, setIsTransferLoading] = useState(false);

    useEffect(() => {
        if (!user?.uid) return;

        // Listen for treasury accounts
        const unsubAccounts = onSnapshot(
            collection(db, "users", user.uid, "treasury"),
            (snap) => {
                const accs: Record<string, TreasuryAccount> = {};
                snap.docs.forEach(d => {
                    accs[d.id] = d.data() as TreasuryAccount;
                });
                setAccounts(accs);
                setLoading(false);
            }
        );

        // Listen for recent movements
        const qMovements = query(
            collection(db, "users", user.uid, "treasury_movements"),
            orderBy("timestamp", "desc"),
            limit(20)
        );
        const unsubMovements = onSnapshot(qMovements, (snap) => {
            setMovements(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        });

        return () => {
            unsubAccounts();
            unsubMovements();
        };
    }, [user?.uid]);

    const handleInternalTransfer = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user?.uid) return;

        const amount = parseFloat(transferData.amount);
        if (isNaN(amount) || amount <= 0) return;

        const fromBalance = accounts[transferData.from]?.balance || 0;
        if (amount > fromBalance) {
            alert(t('insufficient_balance'));
            return;
        }

        setIsTransferLoading(true);
        try {
            await recordInternalTransfer(user.uid, transferData.from, transferData.to, amount);
            setIsTransferModalOpen(false);
            setTransferData({ ...transferData, amount: "" });
            setShowSuccessToast(true);
            setTimeout(() => setShowSuccessToast(false), 3000);
        } catch (error) {
            console.error("Transfer error:", error);
            alert(t('error'));
        } finally {
            setIsTransferLoading(false);
        }
    };

    const accountList = [
        { code: ACCOUNTS.CASH_MAIN, label: t('cash_main_label'), icon: Banknote, color: 'text-green-400' },
        { code: ACCOUNTS.MOBILE_MONEY, label: t('momo_label'), icon: Smartphone, color: 'text-blue-400' },
        { code: ACCOUNTS.BANK_LOCAL, label: t('bank_local_label'), icon: Building2, color: 'text-purple-400' },
        { code: ACCOUNTS.INTERNAL_TRANSFER, label: t('transfer_pivot_label'), icon: RefreshCw, color: 'text-orange-400' }
    ];

    if (!user) return null;

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <ShieldCheck size={14} className="text-[#FF8C00]" />
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{t('treasury_management')}</span>
                    </div>
                    <h1 className="text-3xl font-black text-white tracking-tight">{t('treasury')}</h1>
                    <p className="text-gray-400 mt-2 font-medium">{t('treasury_desc')}</p>
                </div>

                <button
                    onClick={() => setIsTransferModalOpen(true)}
                    className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(255,140,0,0.3)] flex items-center justify-center gap-3"
                >
                    <ArrowRightLeft size={20} />
                    {t('internal_transfer_btn')}
                </button>
            </div>

            {/* Account Cards */}
            <CollapsibleSection
                title="Comptes de Trésorerie"
                icon={<Wallet size={16} />}
                defaultOpen={true}
            >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {accountList.map((acc) => (
                    <motion.div
                        key={acc.code}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-[#112240]/40 rounded-3xl p-6 border border-blue-900/10 backdrop-blur-sm relative overflow-hidden group"
                    >
                        <div className="flex justify-between items-start relative z-10">
                            <div className={`p-3 rounded-2xl bg-blue-500/10 ${acc.color}`}>
                                <acc.icon size={24} />
                            </div>
                            <div className="text-[10px] font-black text-gray-500 uppercase tracking-widest bg-blue-900/10 px-2 py-1 rounded">
                                {acc.code}
                            </div>
                        </div>
                        <div className="mt-6 relative z-10">
                            <p className="text-gray-400 text-xs font-bold uppercase tracking-wider">{acc.label}</p>
                            <h3 className="text-2xl font-black text-white mt-1">
                                {(accounts[acc.code]?.balance || 0).toFixed(2)}$
                            </h3>
                        </div>
                    </motion.div>
                ))}
            </div>
            </CollapsibleSection>

            {/* Movements & Balance View */}
            <CollapsibleSection
                title="Activité Récente"
                icon={<Clock size={16} />}
                defaultOpen={false}
                badge={
                    movements.length > 0
                        ? <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-gray-300 font-bold">{movements.length}</span>
                        : undefined
                }
            >
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Recent Movements */}
                <div className="lg:col-span-2 bg-[#112240]/40 rounded-3xl border border-blue-900/20 p-8 shadow-xl">
                    <div className="flex items-center justify-between mb-8 border-b border-blue-900/10 pb-6">
                        <h2 className="text-xl font-black flex items-center gap-3 text-white">
                            <Clock size={22} className="text-[#FF8C00]" />
                            {t('recent_activities')}
                        </h2>
                    </div>

                    <div className="space-y-4">
                        {loading ? (
                            <div className="flex justify-center py-10">
                                <Loader2 className="animate-spin text-[#FF8C00]" size={32} />
                            </div>
                        ) : movements.length === 0 ? (
                            <div className="text-center py-10 border-2 border-dashed border-blue-900/10 rounded-3xl">
                                <p className="text-gray-500 font-bold">{t('no_flow_detected')}</p>
                            </div>
                        ) : (
                            movements.map((mov) => (
                                <div key={mov.id} className="flex items-center justify-between p-4 rounded-2xl bg-blue-900/5 border border-blue-900/5 hover:bg-blue-900/10 transition-all">
                                    <div className="flex items-center gap-4">
                                        <div className={`p-2 rounded-xl ${mov.direction === 'debit' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                                            {mov.direction === 'debit' ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                                        </div>
                                        <div>
                                            <p className="text-white font-bold text-sm">
                                                {mov.accountCode} - {mov.direction === 'debit' ? 'Entrée' : 'Sortie'}
                                            </p>
                                            <p className="text-gray-500 text-[10px] font-bold">
                                                {mov.timestamp?.toDate() ? new Intl.DateTimeFormat('fr-FR', {
                                                    day: '2-digit', month: '2-digit', year: 'numeric',
                                                    hour: '2-digit', minute: '2-digit'
                                                }).format(mov.timestamp.toDate()) : '--:--'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className={`text-sm font-black ${mov.direction === 'debit' ? 'text-green-400' : 'text-red-400'}`}>
                                        {mov.direction === 'debit' ? '+' : '-'}{mov.amount.toFixed(2)}$
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* Quick Info / Tips */}
                <div className="space-y-6">
                    <div className="bg-gradient-to-br from-[#FF8C00] to-[#E67E00] rounded-3xl p-8 text-white relative overflow-hidden shadow-2xl">
                        <div className="relative z-10">
                            <Wallet size={32} className="mb-4 opacity-50" />
                            <h3 className="text-lg font-black mb-2">{t('pro_tips_title')}</h3>
                            <p className="text-white/80 text-sm font-medium leading-relaxed">
                                Les virements de fonds (585) permettent de sécuriser vos transferts entre caisse et mobile money. Utilisez-les pour garder une traçabilité parfaite.
                            </p>
                        </div>
                        <div className="absolute -bottom-10 -right-10 w-40 h-40 bg-white/10 rounded-full blur-3xl"></div>
                    </div>
                </div>
            </div>
            </CollapsibleSection>

            {/* Internal Transfer Modal */}
            <AnimatePresence>
                {isTransferModalOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="bg-[#0D192E] border border-blue-900/30 rounded-[2.5rem] w-full max-w-lg overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.5)]"
                        >
                            <div className="p-8 border-b border-blue-900/10 flex justify-between items-center bg-blue-900/5">
                                <div>
                                    <h2 className="text-2xl font-black text-white">{t('internal_transfer_title')}</h2>
                                    <p className="text-gray-400 text-xs font-bold uppercase mt-1 tracking-widest">{t('secure_sync')}</p>
                                </div>
                                <button onClick={() => setIsTransferModalOpen(false)} className="text-gray-500 hover:text-white transition-colors">
                                    <X size={24} />
                                </button>
                            </div>

                            <form onSubmit={handleInternalTransfer} className="p-8 space-y-6">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest">{t('recipient_agent_code')} (De)</label>
                                        <select
                                            value={transferData.from}
                                            onChange={(e) => setTransferData({ ...transferData, from: e.target.value })}
                                            className="w-full bg-blue-900/10 border border-blue-900/20 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#FF8C00] transition-colors"
                                        >
                                            {accountList.map(a => (
                                                <option key={a.code} value={a.code} className="bg-[#0D192E]">{a.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest">A</label>
                                        <select
                                            value={transferData.to}
                                            onChange={(e) => setTransferData({ ...transferData, to: e.target.value })}
                                            className="w-full bg-blue-900/10 border border-blue-900/20 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#FF8C00] transition-colors"
                                        >
                                            {accountList.map(a => (
                                                <option key={a.code} value={a.code} className="bg-[#0D192E]">{a.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <div className="flex justify-between items-center px-1">
                                        <label className="text-[10px] font-black text-gray-500 uppercase tracking-widest">{t('amount_to_send_label')}</label>
                                        <span className="text-[10px] font-bold text-blue-400">{t('available_balance')} {(accounts[transferData.from]?.balance || 0).toFixed(2)}$</span>
                                    </div>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            step="0.01"
                                            required
                                            value={transferData.amount}
                                            onChange={(e) => setTransferData({ ...transferData, amount: e.target.value })}
                                            placeholder="0.00"
                                            className="w-full bg-blue-900/20 border-2 border-blue-900/10 rounded-2xl px-6 py-4 text-2xl font-black text-white focus:outline-none focus:border-[#FF8C00] transition-all"
                                        />
                                        <div className="absolute right-6 top-1/2 -translate-y-1/2 text-gray-500 font-black">USD</div>
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={isTransferLoading || parseFloat(transferData.amount) <= 0 || parseFloat(transferData.amount) > (accounts[transferData.from]?.balance || 0)}
                                    className="w-full bg-[#FF8C00] hover:bg-[#E67E00] disabled:bg-gray-700 disabled:cursor-not-allowed text-white font-black py-5 rounded-2xl transition-all shadow-[0_10px_30px_rgba(255,140,0,0.2)] flex items-center justify-center gap-3 active:scale-[0.98]"
                                >
                                    {isTransferLoading ? <Loader2 className="animate-spin" size={20} /> : <CheckCircle size={20} />}
                                    {t('confirm_transfer_btn')}
                                </button>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Success Toast */}
            <AnimatePresence>
                {showSuccessToast && (
                    <motion.div
                        initial={{ opacity: 0, y: 50 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 50 }}
                        className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[100] bg-green-500 text-white px-8 py-4 rounded-2xl font-black shadow-2xl flex items-center gap-3"
                    >
                        <CheckCircle size={24} />
                        {t('transfer_success_title')}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
