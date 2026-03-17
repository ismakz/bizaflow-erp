'use client';

import React, { useState, useEffect } from 'react';
import {
    collection,
    query,
    where,
    onSnapshot,
    orderBy,
    limit,
    doc,
    updateDoc,
    addDoc,
    serverTimestamp
} from 'firebase/firestore';
import { db, recordExpense, fetchMerchantExpenses, Sale, ACCOUNTS } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import {
    Plus,
    TrendingUp,
    TrendingDown,
    Wallet,
    ArrowUpCircle,
    ArrowDownCircle,
    Calendar,
    Zap,
    Home,
    Globe,
    MoreHorizontal,
    CheckCircle,
    Loader2,
    ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

export default function AccountingPage() {
    const { profile } = useAuth();
    const { t } = useTranslation();
    const [expenses, setExpenses] = useState<any[]>([]);
    const [sales, setSales] = useState<Sale[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [showSuccessToast, setShowSuccessToast] = useState(false);

    const [newExpense, setNewExpense] = useState({
        amount: '',
        category: '62', // Default to Services Extérieurs
        description: '',
        date: new Date().toISOString().split('T')[0],
        treasuryAccount: ACCOUNTS.CASH_MAIN
    });

    useEffect(() => {
        if (!profile?.uid) return;

        // Listen for expenses
        const qExpenses = query(
            collection(db, 'expenses'),
            where('merchantId', '==', profile.uid),
            orderBy('timestamp', 'desc'),
            limit(50)
        );

        const unsubscribeExpenses = onSnapshot(qExpenses, (snapshot) => {
            const docs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            setExpenses(docs);
        });

        // Listen for sales to get profit
        const qSales = query(
            collection(db, 'sales'),
            where('merchantId', '==', profile.uid),
            orderBy('timestamp', 'desc')
        );

        const unsubscribeSales = onSnapshot(qSales, (snapshot) => {
            const docs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            } as any));
            setSales(docs);
            setLoading(false);
        });

        return () => {
            unsubscribeExpenses();
            unsubscribeSales();
        };
    }, [profile?.uid]);

    const handleAddExpense = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!profile?.uid) return;

        try {
            await recordExpense({
                merchantId: profile.uid,
                amount: parseFloat(newExpense.amount),
                description: newExpense.description,
                category: newExpense.category as any, // Legacy category field (keep for UI)
                chargeAccount: newExpense.category, // Use category as the charge account code
                treasuryAccount: newExpense.treasuryAccount,
                date: newExpense.date
            });
            setIsModalOpen(false);
            setNewExpense({
                amount: '',
                category: '62',
                description: '',
                date: new Date().toISOString().split('T')[0],
                treasuryAccount: ACCOUNTS.CASH_MAIN
            });
            setShowSuccessToast(true);
            setTimeout(() => setShowSuccessToast(false), 3000);
        } catch (error) {
            console.error("Error adding expense:", error);
            alert(t('error'));
        }
    };

    const totalProfitFromSales = sales.reduce((sum, s) => {
        if (s.profit !== undefined) return sum + s.profit;
        // Fallback calculation for older sales
        const profit = s.total * 0.15;
        return sum + profit;
    }, 0);

    const totalExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const netProfit = totalProfitFromSales - totalExpenses;

    const getCategoryIcon = (category: string) => {
        switch (category) {
            case 'loyer':
            case 'rent': return <Home size={16} />;
            case 'électricité':
            case 'electricity': return <Zap size={16} />;
            case 'internet': return <Globe size={16} />;
            default: return <MoreHorizontal size={16} />;
        }
    };

    if (!profile) return null;

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <TrendingUp size={14} className="text-[#FF8C00]" />
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{t('finance_benefits')}</span>
                    </div>
                    <h1 className="text-3xl font-black text-white tracking-tight">{t('store_accounting')}</h1>
                    <p className="text-gray-400 mt-2 font-medium">{t('profitability_desc')}</p>
                </div>

                <button
                    onClick={() => setIsModalOpen(true)}
                    className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(255,140,0,0.3)] flex items-center justify-center gap-3"
                >
                    <Plus size={20} />
                    {t('new_expense')}
                </button>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <MetricCard
                    title={t('sales_profit')}
                    value={`${totalProfitFromSales.toFixed(2)}$`}
                    icon={<TrendingUp size={24} />}
                    color="border-l-blue-500"
                    subtitle={t('cumulative_sales_desc')}
                />
                <MetricCard
                    title={t('fixed_charges')}
                    value={`${totalExpenses.toFixed(2)}$`}
                    icon={<TrendingDown size={24} />}
                    color="border-l-red-500"
                    subtitle={t('fixed_charges_desc')}
                />
                <MetricCard
                    title={t('net_profit_card')}
                    value={`${netProfit.toFixed(2)}$`}
                    icon={<Wallet size={24} />}
                    color="border-l-green-500"
                    subtitle={t('after_charges_desc')}
                    isMain
                />
            </div>

            {/* Transactions Table */}
            <div className="bg-[#112240]/40 rounded-3xl border border-blue-900/20 backdrop-blur-sm p-8 shadow-xl">
                <div className="flex items-center justify-between mb-8 border-b border-blue-900/10 pb-6">
                    <h2 className="text-xl font-black flex items-center gap-3 text-white">
                        <Calendar size={22} className="text-[#FF8C00]" />
                        {t('expense_history')}
                    </h2>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="text-[10px] text-gray-500 uppercase font-black tracking-widest border-b border-blue-900/10">
                                <th className="px-4 py-4">{t('category_th')}</th>
                                <th className="px-4 py-4">{t('description_th')}</th>
                                <th className="px-4 py-4">{t('date_th')}</th>
                                <th className="px-4 py-4 text-right">{t('amount_th')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {expenses.map((exp) => (
                                <tr key={exp.id} className="border-b border-blue-900/5 hover:bg-white/5 transition-colors group">
                                    <td className="px-4 py-4">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-blue-500/10 rounded-lg text-blue-400">
                                                {getCategoryIcon(exp.category)}
                                            </div>
                                            <span className="text-xs font-black uppercase text-gray-300">{t(`cat_${exp.category}`)}</span>
                                        </div>
                                    </td>
                                    <td className="px-4 py-4 text-sm font-medium text-white">{exp.description}</td>
                                    <td className="px-4 py-4 text-xs text-gray-500">{exp.date}</td>
                                    <td className="px-4 py-4 text-right font-black text-red-400">
                                        -{exp.amount?.toFixed(2)}$
                                    </td>
                                </tr>
                            ))}
                            {expenses.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="py-20 text-center text-gray-500 italic text-sm">
                                        {t('no_expense_recorded')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Success Toast */}
            <AnimatePresence>
                {showSuccessToast && (
                    <motion.div
                        initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
                        className="fixed top-20 right-8 z-[100] bg-green-500 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/10"
                    >
                        <CheckCircle size={20} />
                        <div>
                            <p className="font-black text-sm">{t('expense_recorded_toast')}</p>
                            <p className="text-[10px] font-bold opacity-90 uppercase tracking-widest">{t('ledger_updated_desc')}</p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* CEO Only Section: AVEC Activations */}
            {profile.role === 'CEO' && (
                <AvecActivationRequestsList />
            )}

            {/* Add Expense Modal */}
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
                                    <TrendingDown size={24} className="text-red-500" />
                                    {t('add_charge')}
                                </h2>

                                <form onSubmit={handleAddExpense} className="space-y-6">
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('charge_type')}</label>
                                        <select
                                            value={newExpense.category}
                                            onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                        >
                                            <option value="60">{t('raw_materials')} (60)</option>
                                            <option value="61">{t('cat_transport')} (61)</option>
                                            <option value="62">Services Extérieurs (62)</option>
                                            <option value="63">Impôts et Taxes (63)</option>
                                            <option value="66">Charges de personnel (66)</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('treasury')}</label>
                                        <select
                                            value={newExpense.treasuryAccount}
                                            onChange={(e) => setNewExpense({ ...newExpense, treasuryAccount: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                        >
                                            <option value={ACCOUNTS.CASH_MAIN}>{t('cash_main_label')} (5711)</option>
                                            <option value={ACCOUNTS.MOBILE_MONEY}>{t('momo_label')} (552)</option>
                                            <option value={ACCOUNTS.BANK_LOCAL}>{t('bank_local_label')} (5211)</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('amount_label')}</label>
                                        <input
                                            type="number" step="0.01" required
                                            value={newExpense.amount}
                                            onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-black text-xl outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder="0.00"
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('description_label')}</label>
                                        <input
                                            type="text" required
                                            value={newExpense.description}
                                            onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                            placeholder={t('description_placeholder')}
                                        />
                                    </div>

                                    <div>
                                        <label className="text-[10px] font-black uppercase text-gray-500 mb-2 block tracking-widest">{t('date_label')}</label>
                                        <input
                                            type="date" required
                                            value={newExpense.date}
                                            onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-5 py-4 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                        />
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
                                            className="flex-2 bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-10 py-4 rounded-2xl transition-all shadow-lg active:scale-95"
                                        >
                                            {t('record_btn')}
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

function MetricCard({ title, value, icon, color, subtitle, isMain }: { title: string, value: string, icon: any, color: string, subtitle: string, isMain?: boolean }) {
    return (
        <div className={cn(
            "p-8 rounded-3xl border border-l-[6px] shadow-2xl relative overflow-hidden group transition-all duration-500",
            isMain ? "bg-gradient-to-br from-[#1e3a8a]/20 to-[#1e3a8a]/5 border-green-500" : "bg-[#112240] " + color
        )}>
            <div className="absolute top-0 right-0 p-8 opacity-[0.03] scale-[2.5] pointer-events-none group-hover:scale-[3] transition-transform duration-700">
                {icon}
            </div>
            <div className="relative z-10">
                <p className="text-gray-500 text-[10px] font-black uppercase tracking-[0.2em] mb-4 opacity-80">{title}</p>
                <h3 className={cn(
                    "text-4xl font-black tracking-tighter mb-2",
                    isMain ? "text-green-400" : "text-white"
                )}>{value}</h3>
                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest leading-relaxed">
                    {subtitle}
                </p>
            </div>
        </div>
    );
}

function AvecActivationRequestsList() {
    const { t } = useTranslation();
    const [requests, setRequests] = useState<any[]>([]);
    const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});

    useEffect(() => {
        const q = query(
            collection(db, "avec_activation_requests"),
            where("status", "==", "pending"),
            orderBy("date", "desc")
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const docs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            setRequests(docs);
        });

        return () => unsubscribe();
    }, []);

    const handleActivate = async (reqId: string, userId: string, businessName: string) => {
        setLoadingMap(prev => ({ ...prev, [reqId]: true }));
        try {
            // 1. Update user to grant AVEC premium
            await updateDoc(doc(db, "users", userId), {
                hasAvecPremium: true
            });

            // 2. Update request status
            await updateDoc(doc(db, "avec_activation_requests", reqId), {
                status: "completed"
            });

            // 3. Send success notification to the user
            await addDoc(collection(db, "notifications"), {
                userId: userId, // Target user
                type: "success_activation_avec",
                title: "Module AVEC Activé",
                message: "Félicitations ! Votre module AVEC est désormais actif.",
                senderId: "CEO",
                senderName: "L'équipe Bizaflow",
                read: false,
                timestamp: serverTimestamp(),
            });

        } catch (error) {
            console.error("Error activating AVEC module: ", error);
            alert("Une erreur est survenue lors de l'activation.");
        } finally {
            setLoadingMap(prev => ({ ...prev, [reqId]: false }));
        }
    };

    if (requests.length === 0) return null;

    return (
        <div className="bg-[#1C212E] rounded-3xl border border-blue-900/40 p-8 shadow-2xl mt-10">
            <h2 className="text-xl font-black text-white mb-6 flex items-center gap-3">
                <ShieldCheck className="text-[#F59E0B]" size={24} />
                Demandes d'activation Module AVEC ({requests.length})
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {requests.map(req => (
                    <div key={req.id} className="bg-[#131720] border border-blue-900/30 p-5 rounded-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:border-[#F59E0B]/50 transition-colors">
                        <div>
                            <p className="font-bold text-white text-sm">{req.businessName}</p>
                            <p className="text-xs text-gray-500 mt-1">ID Utilisateur: {req.userId}</p>
                            <p className="text-xs text-gray-400 mt-1">Date: {req.date ? new Date(req.date.seconds * 1000).toLocaleDateString() : 'En cours...'}</p>
                        </div>
                        <button
                            onClick={() => handleActivate(req.id, req.userId, req.businessName)}
                            disabled={loadingMap[req.id]}
                            className="bg-[#F59E0B] hover:bg-[#F59E0B]/90 text-black px-4 py-2 rounded-lg font-bold text-sm transition-all shadow-lg flex items-center gap-2 disabled:opacity-50 min-w-[200px] justify-center"
                        >
                            {loadingMap[req.id] ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                "Confirmer et Activer"
                            )}
                        </button>
                    </div>
                ))}
            </div>
        </div>
    );
}
