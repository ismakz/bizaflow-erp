"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { jsPDF } from "jspdf";
import "jspdf-autotable";
import {
    db,
    getGlobalStats,
    topupUserWallet,
    updateTransactionStatus,
    validateTransaction,
    requestDeposit,
    UserProfile
} from "@/lib/firebase";
import {
    collection,
    query,
    orderBy,
    limit,
    getDocs,
    onSnapshot,
    where,
    doc,
    getDoc
} from "firebase/firestore";
import {
    Wallet,
    TrendingUp,
    Users,
    ArrowUpRight,
    ArrowDownRight,
    Zap,
    ShieldCheck,
    Loader2,
    Briefcase,
    Globe,
    MapPin,
    Download,
    PlusCircle,
    CheckCircle,
    Eye,
    X,
    Search as SearchIcon
} from "lucide-react";
import * as XLSX from 'xlsx';

export default function WalletPage() {
    const { profile: user, loading: authLoading } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();
    const isCEO = user?.role?.toLowerCase() === 'ceo' || user?.role?.toLowerCase() === 'admin';
    const [stats, setStats] = useState<any>(null);
    const [payments, setPayments] = useState<any[]>([]);
    const [transactions, setTransactions] = useState<any[]>([]);
    const [pendingWithdrawals, setPendingWithdrawals] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    // Injection State
    const [targetUserId, setTargetUserId] = useState("");
    const [topupAmount, setTopupAmount] = useState("");
    const [isTopupLoading, setIsTopupLoading] = useState(false);
    const [foundUser, setFoundUser] = useState<UserProfile | null>(null);
    const [isSearching, setIsSearching] = useState(false);

    // Deposit State
    const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
    const [depositAmount, setDepositAmount] = useState("");
    const [depositMethod, setDepositMethod] = useState("Mobile Money");
    const [depositRef, setDepositRef] = useState("");
    const [depositProof, setDepositProof] = useState<string | null>(null);
    const [isDepositLoading, setIsDepositLoading] = useState(false);
    const [selectedProof, setSelectedProof] = useState<string | null>(null);

    useEffect(() => {
        if (!authLoading && user) {
            // Redirect merchants away from wallet page
            if (user.role?.toLowerCase() === 'merchant') {
                router.push("/dashboard");
                return;
            }

            setLoading(true);

            let unsubTransactions: () => void = () => { };
            let unsubWithdrawals: () => void = () => { };

            if (isCEO) {
                // CEO sees everything real-time
                const qGlobal = query(
                    collection(db, "transactions"),
                    orderBy("timestamp", "desc"),
                    limit(100)
                );
                unsubTransactions = onSnapshot(qGlobal, (snap) => {
                    setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                    setLoading(false);
                });

                // Specifically for Pending Withdrawals
                const qPending = query(
                    collection(db, "transactions"),
                    where("type", "==", "WITHDRAWAL"),
                    where("status", "==", "PENDING"),
                    orderBy("timestamp", "desc")
                );
                unsubWithdrawals = onSnapshot(qPending, (snap) => {
                    setPendingWithdrawals(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                });

                // Other CEO Data (Stats, Payments) - still async fetch for now or keep as is
                const fetchCEOExtra = async () => {
                    const s = await getGlobalStats();
                    setStats(s);

                    const paymentsQuery = query(
                        collection(db, "subscription_payments"),
                        orderBy("timestamp", "desc"),
                        limit(50)
                    );
                    const pSnap = await getDocs(paymentsQuery);
                    setPayments(pSnap.docs.map(d => ({ id: d.id, ...d.data() })));
                };
                fetchCEOExtra();

            } else {
                // Others see only their related transactions (Real-time)
                // Simplified query: only transactions where they are the primary user
                const q = query(collection(db, "transactions"), where("userId", "==", user.uid));

                const unsubscribe = onSnapshot(q, (snapshot) => {
                    const txs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
                    txs.sort((a: any, b: any) => {
                        const dateA = a.timestamp?.toDate ? a.timestamp.toDate() : 0;
                        const dateB = b.timestamp?.toDate ? b.timestamp.toDate() : 0;
                        return dateB - dateA;
                    });
                    setTransactions(txs);
                    setLoading(false);
                });
                unsubTransactions = unsubscribe; // Assign the unsubscribe function
            }

            return () => {
                unsubTransactions();
                unsubWithdrawals();
            };
        } else if (!authLoading && !user) {
            router.push("/login");
        }
    }, [user, authLoading, router]);

    const handleSearchUser = async () => {
        if (!targetUserId) return;
        setIsSearching(true);
        setFoundUser(null);
        try {
            const userDoc = await getDoc(doc(db, "users", targetUserId));
            if (userDoc.exists()) {
                setFoundUser({ uid: userDoc.id, ...userDoc.data() } as UserProfile);
            } else {
                const q = query(
                    collection(db, "users"),
                    where("agentCode", "==", targetUserId.toUpperCase()),
                    limit(1)
                );
                const snap = await getDocs(q);
                if (!snap.empty) {
                    setFoundUser({ uid: snap.docs[0].id, ...snap.docs[0].data() } as UserProfile);
                } else {
                    alert(t('user_not_found'));
                }
            }
        } catch (err) {
            console.error(err);
        } finally {
            setIsSearching(false);
        }
    };

    const handleTopup = async () => {
        if (!foundUser || !topupAmount || isNaN(parseFloat(topupAmount))) return;
        if (!user) return;

        setIsTopupLoading(true);
        try {
            await topupUserWallet(foundUser.uid, parseFloat(topupAmount), user.uid);
            alert(t('topup_success', { amount: topupAmount, name: foundUser.name }));
            setTargetUserId("");
            setTopupAmount("");
            setFoundUser(null);
            router.refresh();
        } catch (err: any) {
            alert(t('error') + ": " + err.message);
        } finally {
            setIsTopupLoading(false);
        }
    };

    const handleValidate = async (txId: string) => {
        if (!confirm(t('confirm_validation'))) return;
        try {
            await validateTransaction(txId);
            // Real-time onSnapshot will update the record
        } catch (err: any) {
            alert(t('error_updating_status') + ": " + err.message);
        }
    };

    const handleExportExcel = () => {
        const dataToExport = transactions.map(tx => ({
            [t('transaction_date_th')]: tx.timestamp?.toDate ? tx.timestamp.toDate().toLocaleString() : '',
            [t('transaction_origin_th')]: tx.originName || '-',
            [t('transaction_type_th')]: t(`type_${tx.type}`) || tx.type,
            [t('transaction_amount_th')]: tx.amount,
            [t('transaction_status_th')]: tx.status || 'PENDING'
        }));

        const ws = XLSX.utils.json_to_sheet(dataToExport);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Journal Flux");
        XLSX.writeFile(wb, `Bizaflow_Journal_Flux_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    const handleExportCSV = () => {
        const dataToExport = transactions.map(tx => ({
            date: tx.timestamp?.toDate ? tx.timestamp.toDate().toLocaleString() : '',
            origin: tx.originName || '-',
            type: t(`type_${tx.type}`) || tx.type,
            amount: tx.amount,
            status: tx.status || 'PENDING'
        }));
        const ws = XLSX.utils.json_to_sheet(dataToExport);
        const csv = XLSX.utils.sheet_to_csv(ws);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.setAttribute("download", `Bizaflow_History_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleExportPDF = () => {
        const doc = new jsPDF() as any;
        doc.text("BIZAFLOW ERP - Wallet History", 14, 15);

        const tableData = transactions.map(tx => [
            tx.timestamp?.toDate ? tx.timestamp.toDate().toLocaleString() : '-',
            tx.originName || '-',
            t(`type_${tx.type}`) || tx.type,
            `${tx.amount}$`,
            tx.status || 'PENDING'
        ]);

        doc.autoTable({
            head: [[t('transaction_date_th'), t('transaction_origin_th'), t('transaction_type_th'), t('transaction_amount_th'), t('transaction_status_th')]],
            body: tableData,
            startY: 25,
            theme: 'grid',
            styles: { fontSize: 8 }
        });

        doc.save(`Bizaflow_Report_${new Date().toISOString().split('T')[0]}.pdf`);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            const reader = new FileReader();
            reader.onloadend = () => {
                setDepositProof(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleDeposit = async () => {
        if (!depositAmount || isNaN(parseFloat(depositAmount))) return;
        if (!depositRef) {
            alert(t('receipt_required'));
            return;
        }
        if (!user) return;

        if (!confirm(t('confirm_deposit', { amount: depositAmount }))) return;

        setIsDepositLoading(true);
        try {
            await requestDeposit(user.uid, parseFloat(depositAmount), depositMethod, depositRef, depositProof || undefined);
            alert(t('deposit_request_success', { amount: depositAmount }));
            setIsDepositModalOpen(false);
            setDepositAmount("");
            setDepositRef("");
            setDepositProof(null);
        } catch (err: any) {
            alert(t('error') + ": " + err.message);
        } finally {
            setIsDepositLoading(false);
        }
    };

    if (authLoading || loading) {
        return (
            <div className="flex h-screen bg-[#0A192F] items-center justify-center">
                <Loader2 className="animate-spin text-[#14B8A6]" size={40} />
            </div>
        );
    }

    if (!user) return null;

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className="space-y-10"
        >
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <Wallet size={14} className="text-blue-400" />
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{isCEO ? t('central_treasury') : t('my_wallet')}</span>
                    </div>
                    <h1 className="text-3xl font-black text-white tracking-tight">{isCEO ? t('national_wallet') : t('wallet')}</h1>
                    <p className="text-gray-400 mt-2 font-medium">{isCEO ? t('wallet_flux_desc') : t('personal_wallet_desc')}</p>
                </div>
                <div className="flex items-center gap-3">
                    {isCEO && (
                        <div className="flex gap-2">
                            <button
                                onClick={handleExportPDF}
                                className="bg-red-600 hover:bg-red-700 text-white font-black px-4 py-2 rounded-xl transition-all transform active:scale-95 shadow-lg flex items-center gap-2 text-xs"
                            >
                                <Download size={14} />
                                PDF
                            </button>
                            <button
                                onClick={handleExportCSV}
                                className="bg-green-600 hover:bg-green-700 text-white font-black px-4 py-2 rounded-xl transition-all transform active:scale-95 shadow-lg flex items-center gap-2 text-xs"
                            >
                                <Download size={14} />
                                CSV
                            </button>
                            <button
                                onClick={handleExportExcel}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-black px-4 py-2 rounded-xl transition-all transform active:scale-95 shadow-lg flex items-center gap-2 text-xs"
                            >
                                <Download size={14} />
                                EXCEL
                            </button>
                        </div>
                    )}
                    <div className="flex gap-3">
                        <button
                            onClick={() => setIsDepositModalOpen(true)}
                            className="bg-blue-600 hover:bg-blue-700 text-white font-black px-6 py-3 rounded-2xl transition-all transform active:scale-95 shadow-lg flex items-center gap-2"
                        >
                            <PlusCircle size={18} />
                            {t('deposit')}
                        </button>
                        <button
                            onClick={() => router.push('/dashboard/wallet/withdraw')}
                            className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-6 py-3 rounded-2xl transition-all transform active:scale-95 shadow-lg flex items-center gap-2"
                        >
                            <ArrowUpRight size={18} />
                            {t('withdraw')}
                        </button>
                    </div>
                    <div className="bg-blue-500/10 px-6 py-3 rounded-2xl border border-blue-500/20 flex items-center gap-4">
                        <div className="flex flex-col items-end">
                            <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest">{t('current_balance')}</span>
                            <span className="text-lg font-black text-white italic tracking-tighter">{(user.solde_actuel || user.balance || 0).toFixed(2)}$</span>
                        </div>
                        <div className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.6)]"></div>
                    </div>
                </div>
            </div>

            {/* CEO Tools: Wallet Injection */}
            {isCEO && (
                <section className="bg-gradient-to-br from-[#112240] to-[#0A192F] p-8 rounded-3xl border border-[#FF8C00]/20 shadow-2xl relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-8 opacity-5">
                        <PlusCircle size={120} className="text-[#FF8C00]" />
                    </div>

                    <div className="relative z-10">
                        <div className="flex items-center gap-3 mb-8">
                            <div className="w-10 h-10 bg-[#FF8C00]/10 rounded-xl flex items-center justify-center border border-[#FF8C00]/20">
                                <PlusCircle className="text-[#FF8C00]" size={20} />
                            </div>
                            <div>
                                <h2 className="text-xl font-black text-white uppercase tracking-tighter">{t('credit_injection_tool')}</h2>
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-1">{t('manual_recharge_desc')}</p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-end p-6 rounded-2xl bg-white/5 border border-white/5 shadow-inner">
                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('user_id_or_code_label')}</label>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        className="flex-1 bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3 text-white font-bold outline-none focus:border-[#FF8C00] transition-colors"
                                        placeholder={t('placeholder_user_search')}
                                        value={targetUserId}
                                        onChange={(e) => setTargetUserId(e.target.value)}
                                    />
                                    <button
                                        onClick={handleSearchUser}
                                        disabled={isSearching}
                                        className="bg-blue-600 hover:bg-blue-500 p-3 rounded-xl transition-all active:scale-95 disabled:opacity-50"
                                    >
                                        {isSearching ? <Loader2 className="animate-spin" size={20} /> : <SearchIcon size={20} />}
                                    </button>
                                </div>
                            </div>

                            {foundUser && (
                                <div className="space-y-2 animate-in fade-in slide-in-from-left-4">
                                    <p className="text-[10px] font-black text-green-500 uppercase tracking-widest ml-1">{t('user_identified')}</p>
                                    <div className="bg-[#0A192F] border border-green-500/20 rounded-xl px-4 py-3 flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-green-500/10 flex items-center justify-center text-green-500 font-black text-xs">
                                            {foundUser.name?.charAt(0)}
                                        </div>
                                        <div className="overflow-hidden">
                                            <p className="text-white font-bold text-sm truncate">{foundUser.name}</p>
                                            <p className="text-[9px] text-gray-500 uppercase font-bold">{foundUser.role} • {foundUser.city || foundUser.assignedCity}</p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className={`space-y-2 transition-all duration-500 ${foundUser ? 'opacity-100 translate-y-0' : 'opacity-30 pointer-events-none translate-y-2'}`}>
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('amount_to_inject_label')}</label>
                                <div className="flex gap-2">
                                    <input
                                        type="number"
                                        className="flex-1 bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3 text-white font-black text-xl outline-none focus:border-green-500 transition-colors"
                                        placeholder="0.00"
                                        value={topupAmount}
                                        onChange={(e) => setTopupAmount(e.target.value)}
                                    />
                                    <button
                                        onClick={handleTopup}
                                        disabled={isTopupLoading || !topupAmount}
                                        className="bg-green-600 hover:bg-green-500 px-6 py-3 rounded-xl font-black text-white transition-all active:scale-95 disabled:opacity-50 shadow-lg shadow-green-900/20"
                                    >
                                        {isTopupLoading ? <Loader2 className="animate-spin" /> : t('inject_btn')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            )}

            {/* Financial Overview Cards (CEO Only) */}
            {isCEO && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <FinanceCard
                        title={t('gross_revenue')}
                        value={`${(stats?.grossRevenue || 0).toFixed(2)}$`}
                        icon={<Globe size={24} />}
                        color="border-l-blue-500"
                        subtext={t('total_collected_national')}
                    />
                    <FinanceCard
                        title={t('commissions_paid')}
                        value={`${(stats?.totalCommissions || 0).toFixed(2)}$`}
                        icon={<ArrowDownRight size={24} />}
                        color="border-l-red-500"
                        subtext={t('agents_directors')}
                    />
                    <FinanceCard
                        title={t('net_profit_ceo')}
                        value={`${(stats?.netCeoProfit || 0).toFixed(2)}$`}
                        icon={<TrendingUp size={24} />}
                        color="border-l-green-500"
                        subtext={t('net_after_royalties')}
                        isHighlight
                    />
                </div>
            )}
            {/* Pending Withdrawals (CEO ONLY) - NEW TABLE SECTION */}
            {isCEO && pendingWithdrawals.length > 0 && (
                <section className="mb-10 bg-red-500/5 rounded-3xl border border-red-500/20 backdrop-blur-sm shadow-xl overflow-hidden">
                    <div className="p-8 border-b border-red-500/10 flex items-center justify-between bg-red-500/10">
                        <h2 className="text-xl font-black text-white flex items-center gap-3">
                            <Zap size={22} className="text-red-500 animate-pulse" />
                            {t('pending_withdrawals_title')}
                        </h2>
                        <span className="bg-red-500 text-white text-[10px] font-black px-3 py-1 rounded-full uppercase">
                            {pendingWithdrawals.length} {t('to_validate')}
                        </span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="text-[10px] text-gray-500 uppercase font-black tracking-widest border-b border-red-500/10">
                                    <th className="px-8 py-4">{t('transaction_date_th')}</th>
                                    <th className="px-8 py-4">{t('transaction_origin_th')}</th>
                                    <th className="px-8 py-4">{t('withdrawal_method_th')}</th>
                                    <th className="px-8 py-4 text-right">{t('transaction_amount_th')}</th>
                                    <th className="px-8 py-4 text-center">{t('action_th')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-red-500/5">
                                {pendingWithdrawals.map((tx) => (
                                    <tr key={tx.id} className="hover:bg-red-500/[0.02] transition-colors">
                                        <td className="px-8 py-6">
                                            <p className="font-bold text-white text-xs">{tx.timestamp?.toDate ? tx.timestamp.toDate().toLocaleString() : t('unknown_date')}</p>
                                        </td>
                                        <td className="px-8 py-6">
                                            <div className="flex flex-col">
                                                <span className="text-xs font-bold text-white">{tx.originName || '-'}</span>
                                                <span className="text-[10px] text-gray-400 uppercase">{tx.originCity || '-'}</span>
                                            </div>
                                        </td>
                                        <td className="px-8 py-6">
                                            <p className="text-sm font-medium text-gray-300 capitalize">{tx.method || '-'}</p>
                                            <p className="text-[10px] text-gray-500">{tx.withdrawalDetails?.phone || tx.withdrawalDetails?.account || '-'}</p>
                                        </td>
                                        <td className="px-8 py-6 text-right">
                                            <span className="text-lg font-black text-red-500">
                                                -{(tx.amount || 0).toFixed(2)}$
                                            </span>
                                        </td>
                                        <td className="px-8 py-6 text-center">
                                            <button
                                                onClick={async () => {
                                                    if (confirm(t('confirm_mark_as_completed'))) {
                                                        try {
                                                            await updateTransactionStatus(tx.id, 'COMPLETED');
                                                            // onSnapshot will handle UI update
                                                        } catch (err) {
                                                            alert(t('error_updating_status'));
                                                        }
                                                    }
                                                }}
                                                className="bg-[#14B8A6] hover:bg-[#14B8A6]/80 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all flex items-center gap-2 mx-auto"
                                            >
                                                <CheckCircle size={14} />
                                                {t('mark_as_completed')}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
            <section className="bg-[#112240]/40 rounded-3xl border border-blue-900/20 backdrop-blur-sm shadow-xl overflow-hidden">
                <div className="p-8 border-b border-blue-900/10 flex items-center justify-between">
                    <h2 className="text-xl font-black text-white flex items-center gap-3">
                        <Briefcase size={22} className="text-[#FF8C00]" />
                        {t('wallet_history_title')}
                    </h2>
                    <div className="flex gap-2 text-[10px] font-black uppercase text-gray-500">
                        {transactions.length} {t('transactions')}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="text-[10px] text-gray-500 uppercase font-black tracking-widest border-b border-blue-900/10">
                                <th className="px-8 py-4">{t('transaction_date_th')}</th>
                                <th className="px-8 py-4">{t('transaction_origin_th')}</th>
                                <th className="px-8 py-4">{t('transaction_type_th')}</th>
                                <th className="px-8 py-4">{t('transaction_desc_th')}</th>
                                <th className="px-8 py-4 text-right">{t('transaction_amount_th')}</th>
                                <th className="px-8 py-4 text-center">{t('transaction_status_th')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-900/5">
                            {transactions.map((tx) => (
                                <tr key={tx.id} className="hover:bg-white/[0.02] transition-colors group">
                                    <td className="px-8 py-6">
                                        <p className="font-bold text-white text-xs">{tx.timestamp?.toDate ? tx.timestamp.toDate().toLocaleString() : t('unknown_date')}</p>
                                    </td>
                                    <td className="px-8 py-6">
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-white">{tx.originName || '-'}</span>
                                            <span className="text-[10px] text-gray-500 uppercase">{tx.originCity || '-'}</span>
                                        </div>
                                    </td>
                                    <td className="px-8 py-6">
                                        <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${['manual_topup', 'subscription_payment', 'internal_transfer_received', 'deposit', 'activation'].includes(tx.type?.toLowerCase()) ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
                                            ['commission', 'commission_agent', 'commission_director', 'subscription_commission_agent', 'subscription_commission_director'].includes(tx.type?.toLowerCase()) ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' :
                                                tx.type?.toLowerCase() === 'withdrawal' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
                                                    'bg-green-500/10 text-green-400 border-green-500/20'
                                            }`}>
                                            {t(`type_${tx.type}`) || tx.type}
                                        </span>
                                    </td>
                                    <td className="px-8 py-6">
                                        <p className="text-sm font-medium text-gray-300">
                                            {tx.description || t(tx.type) || tx.type}
                                        </p>
                                        {tx.transactionRef && (
                                            <p className="text-[10px] text-[#FF8C00] font-black mt-1 bg-[#FF8C00]/10 px-2 py-0.5 rounded w-fit">
                                                REF: {tx.transactionRef}
                                            </p>
                                        )}
                                        {tx.relatedSaleId && <p className="text-[10px] text-gray-400 font-mono mt-1 opacity-50">ID: {tx.relatedSaleId.substring(0, 8)}...</p>}
                                    </td>
                                    <td className="px-8 py-6 text-right">
                                        <span className={`text-lg font-black tracking-tighter ${['manual_topup', 'sale', 'commission', 'commission_agent', 'commission_director', 'subscription_commission_agent', 'subscription_commission_director', 'internal_transfer_received', 'deposit'].includes(tx.type?.toLowerCase())
                                            ? 'text-green-500' : 'text-red-500'
                                            }`}>
                                            {['manual_topup', 'sale', 'commission', 'commission_agent', 'commission_director', 'subscription_commission_agent', 'subscription_commission_director', 'internal_transfer_received', 'deposit'].includes(tx.type?.toLowerCase()) ? '+' : '-'}
                                            {(tx.amount || 0).toFixed(2)}$
                                        </span>
                                    </td>
                                    <td className="px-8 py-6 text-center">
                                        <div className="flex flex-col items-center gap-2">
                                            {(!tx.status || tx.status === 'UNDEFINED' || tx.status === 'PENDING') && isCEO ? (
                                                <div className="flex flex-col gap-2">
                                                    <button
                                                        onClick={() => handleValidate(tx.id)}
                                                        className="bg-[#14B8A6] hover:bg-[#14B8A6]/80 text-white px-3 py-1 rounded-full text-[10px] font-black uppercase transition-all flex items-center gap-1 shadow-lg shadow-[#14B8A6]/10"
                                                    >
                                                        <CheckCircle size={10} />
                                                        {t('validate_btn')}
                                                    </button>
                                                    {tx.proofBase64 && (
                                                        <button
                                                            onClick={() => setSelectedProof(tx.proofBase64)}
                                                            className="text-[9px] font-black text-blue-400 hover:text-white transition-colors flex items-center gap-1 justify-center"
                                                        >
                                                            <Eye size={10} />
                                                            {t('view_proof')}
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border transition-all duration-500 shadow-lg ${tx.status?.toUpperCase() === 'COMPLETED'
                                                    ? 'bg-green-500/20 text-green-400 border-green-500/40 shadow-[0_0_15px_rgba(34,197,94,0.3)]'
                                                    : tx.status?.toUpperCase() === 'REJECTED'
                                                        ? 'bg-red-500/10 text-red-500 border-red-500/20'
                                                        : 'bg-amber-500/10 text-amber-500 border-amber-500/20 shadow-[0_0_15px_rgba(245,158,11,0.2)] animate-pulse'
                                                    }`}>
                                                    {(tx.status?.toUpperCase() === 'UNDEFINED' || !tx.status) ? t('status_pending') : (t(`status_${tx.status}`) || t(tx.status?.toLowerCase()) || tx.status)}
                                                </span>
                                            )}
                                            {isCEO && tx.type?.toLowerCase() === 'withdrawal' && tx.status?.toLowerCase() === 'pending' && (
                                                <button
                                                    onClick={async () => {
                                                        if (confirm(t('confirm_mark_as_completed'))) {
                                                            await updateTransactionStatus(tx.id, 'COMPLETED');
                                                            router.refresh();
                                                        }
                                                    }}
                                                    className="flex items-center gap-1 text-[9px] font-bold text-[#14B8A6] hover:text-white transition-colors"
                                                >
                                                    <CheckCircle size={10} />
                                                    {t('mark_as_completed')}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {transactions.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="py-20 text-center text-gray-500 italic">
                                        {t('no_transactions_detected')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* National Flow Journal (CEO ONLY) */}
            {isCEO && (
                <section className="bg-[#112240]/40 rounded-3xl border border-blue-900/20 backdrop-blur-sm shadow-xl overflow-hidden mt-10">
                    <div className="p-8 border-b border-blue-900/10 flex items-center justify-between">
                        <h2 className="text-xl font-black text-white flex items-center gap-3">
                            <Briefcase size={22} className="text-[#F59E0B]" />
                            {t('national_flow_journal')}
                        </h2>
                        <div className="flex gap-2">
                            <span className="bg-[#F59E0B]/10 text-[#F59E0B] text-[10px] font-black px-3 py-1 rounded-full border border-[#F59E0B]/20 uppercase">{t('subscriptions_badge')}</span>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="text-[10px] text-gray-500 uppercase font-black tracking-widest border-b border-blue-900/10">
                                    <th className="px-8 py-4">{t('merchant_partner_th')}</th>
                                    <th className="px-8 py-4">{t('location_th')}</th>
                                    <th className="px-8 py-4">{t('responsible_th')}</th>
                                    <th className="px-8 py-4 text-right">{t('amount_th')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-blue-900/5">
                                {payments.map((pay) => (
                                    <tr key={pay.id} className="hover:bg-white/[0.02] transition-colors group">
                                        <td className="px-8 py-6">
                                            <p className="font-bold text-white group-hover:text-[#FF8C00] transition-colors">{pay.merchantName}</p>
                                            <p className="text-[9px] text-gray-500 font-mono">{pay.merchantId}</p>
                                        </td>
                                        <td className="px-8 py-6">
                                            <div className="flex items-center gap-2">
                                                <MapPin size={12} className="text-blue-400" />
                                                <span className="text-[10px] font-black uppercase text-gray-400">{pay.city}</span>
                                            </div>
                                        </td>
                                        <td className="px-8 py-6">
                                            <div className="flex flex-col">
                                                <span className="text-[10px] text-gray-500 uppercase font-bold">{t('agent_th')}</span>
                                                <span className="text-xs text-white font-medium">{pay.agentId === "Direct" ? t('direct_recruitment') : (pay.agentId ? t('assigned') : t('not_specified'))}</span>
                                            </div>
                                        </td>
                                        <td className="px-8 py-6 text-right">
                                            <span className="text-lg font-black text-white tracking-tighter">
                                                {(pay.amount || 0).toFixed(2)}$
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {/* Deposit Modal */}
            {isDepositModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#0A192F]/80 backdrop-blur-sm animate-in fade-in duration-300">
                    <div className="bg-[#112240] w-full max-w-md rounded-3xl border border-blue-900/30 p-8 shadow-2xl animate-in zoom-in-95 duration-300">
                        <div className="flex justify-between items-start mb-8">
                            <div>
                                <h2 className="text-2xl font-black text-white">{t('deposit_modal_title')}</h2>
                                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-1">{t('deposit_request_desc') || "Soumettez une preuve de paiement au siège"}</p>
                            </div>
                            <button
                                onClick={() => setIsDepositModalOpen(false)}
                                className="text-gray-500 hover:text-white transition-colors p-2"
                            >
                                <PlusCircle className="rotate-45" size={24} />
                            </button>
                        </div>

                        <div className="space-y-6">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('deposit_amount_label')}</label>
                                    <div className="relative">
                                        <span className="absolute left-4 top-3.5 text-[#FF8C00] font-black">$</span>
                                        <input
                                            type="number"
                                            value={depositAmount}
                                            onChange={(e) => setDepositAmount(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl pl-8 pr-4 py-3.5 text-white font-black text-xl outline-none focus:border-[#FF8C00] transition-all"
                                            placeholder="0.00"
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('deposit_method_label')}</label>
                                    <select
                                        value={depositMethod}
                                        onChange={(e) => setDepositMethod(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all appearance-none cursor-pointer"
                                    >
                                        <option value="Mobile Money">Mobile Money (Orange/Airtel/Mpesa)</option>
                                        <option value="Cash">Cash (Agence)</option>
                                        <option value="Bank">Virement Bancaire</option>
                                    </select>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('transaction_ref_label')}</label>
                                <input
                                    type="text"
                                    value={depositRef}
                                    onChange={(e) => setDepositRef(e.target.value)}
                                    className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl px-4 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                    placeholder={t('transaction_ref_placeholder')}
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">{t('receipt_upload_label')}</label>
                                <div className="relative">
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handleFileChange}
                                        className="hidden"
                                        id="receipt-upload"
                                    />
                                    <label
                                        htmlFor="receipt-upload"
                                        className="w-full bg-[#0A192F] border border-dashed border-blue-900/50 rounded-xl px-4 py-8 text-gray-400 flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-[#FF8C00] hover:text-white transition-all"
                                    >
                                        {depositProof ? (
                                            <div className="flex items-center gap-3">
                                                <img src={depositProof} alt="Proof" className="w-12 h-12 object-cover rounded-lg border border-white/10" />
                                                <span className="text-xs font-bold text-green-500">{t('image_ready') || "Image prête"}</span>
                                            </div>
                                        ) : (
                                            <>
                                                <TrendingUp size={24} className="opacity-50" />
                                                <span className="text-xs font-black uppercase tracking-widest">{t('choose_file') || "Choisir un fichier"}</span>
                                            </>
                                        )}
                                    </label>
                                </div>
                            </div>

                            <button
                                onClick={handleDeposit}
                                disabled={isDepositLoading || !depositAmount || !depositRef}
                                className="w-full bg-blue-600 hover:bg-blue-500 text-white font-black py-4 rounded-xl shadow-lg shadow-blue-900/20 transition-all active:scale-[0.98] flex items-center justify-center gap-3 disabled:opacity-50 mt-4"
                            >
                                {isDepositLoading ? <Loader2 className="animate-spin" size={20} /> : <CheckCircle size={20} />}
                                {t('deposit_btn')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Proof Modal */}
            {selectedProof && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-300">
                    <div className="relative max-w-2xl w-full bg-[#0D1B2A] rounded-3xl border border-white/10 overflow-hidden shadow-2xl">
                        <div className="p-6 border-b border-white/5 flex items-center justify-between">
                            <h3 className="text-white font-black uppercase tracking-widest text-sm">{t('payment_proof')}</h3>
                            <button onClick={() => setSelectedProof(null)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                                <X className="text-gray-400" size={20} />
                            </button>
                        </div>
                        <div className="p-4 flex justify-center bg-black/20">
                            <img src={selectedProof} alt="Proof" className="max-h-[70vh] w-auto rounded-xl shadow-lg object-contain" />
                        </div>
                        <div className="p-6 border-t border-white/5 flex justify-end">
                            <button
                                onClick={() => setSelectedProof(null)}
                                className="bg-white/5 hover:bg-white/10 text-white font-black py-2 px-6 rounded-xl transition-all"
                            >
                                {t('close')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </motion.div>
    );
}

function FinanceCard({ title, value, icon, color, subtext, isHighlight }: { title: string, value: string, icon: any, color: string, subtext: string, isHighlight?: boolean }) {
    return (
        <div className={`bg-[#112240] p-8 rounded-3xl border ${color} border-l-[6px] shadow-2xl relative overflow-hidden group hover:translate-y-[-4px] transition-all duration-300`}>
            <div className="absolute top-0 right-0 p-8 opacity-[0.03] scale-[2] group-hover:scale-[2.2] transition-transform duration-700 pointer-events-none">
                {icon}
            </div>
            <div className="relative z-10">
                <div className="flex justify-between items-start mb-6">
                    <div>
                        <p className="text-gray-500 text-[10px] font-black uppercase tracking-[0.2em] mb-1">{title}</p>
                        <h3 className={`text-3xl font-black tracking-tighter ${isHighlight ? 'text-[#FF8C00]' : 'text-white'}`}>{value}</h3>
                    </div>
                    <div className="p-3 bg-[#0A192F] rounded-2xl border border-blue-900/30">
                        {icon}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></div>
                    <span className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">{subtext}</span>
                </div>
            </div>
        </div>
    );
}
