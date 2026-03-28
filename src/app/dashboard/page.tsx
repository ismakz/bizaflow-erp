"use client";

import { useEffect, useState } from "react";
import { auth, db, UserProfile, getGlobalStats } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc, collection, query, where, getDocs, orderBy, limit, onSnapshot } from "firebase/firestore";
import Sidebar from "@/components/layout/sidebar";
import GenerateInvite from "@/components/dashboard/GenerateInvite";
import MasterDirectory from "@/components/dashboard/MasterDirectory";
import ReferralShare from "@/components/dashboard/ReferralShare";
import WeeklyReport from "@/components/dashboard/WeeklyReport";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MerchantSubscription from "@/components/dashboard/MerchantSubscription";
import SchoolSubscription from "@/components/dashboard/school/SchoolSubscription";
import NewSaleModal from "@/components/dashboard/NewSaleModal";
import LocalCurrencyAmountInputs from "@/components/dashboard/LocalCurrencyAmountInputs";
import ReceiptModal from "@/components/dashboard/ReceiptModal";
import ClosingReportModal from "@/components/dashboard/ClosingReportModal";
import WalletCard from "@/components/dashboard/WalletCard";
import SalesPieChart from "@/components/dashboard/SalesPieChart";
import MemberDashboard from "@/components/dashboard/avec/MemberDashboard";
import AvecDashboard from "@/components/dashboard/avec/AvecDashboard";
import { useTheme } from "@/lib/theme-context";
import {
    fetchTopSellingProducts,
    upsertProduct,
    recordNewSale,
    fetchSystemSettings,
    updateSystemSettings,
    SystemSettings,
    fetchAppearanceSettings,
    updateAppearanceSettings,
    fetchMerchantProducts,
    settleSaleDebt,
    fetchStaff,
    Sale,
    UserRole,
    uploadBrandingFile
} from "@/lib/firebase";
import { ThemeSettings } from "@/lib/theme-config";
import {
    Users,
    MapPin,
    ShoppingBag,
    TrendingUp,
    Wallet,
    ArrowUpRight,
    ArrowRight,
    ShieldCheck,
    Zap,
    LayoutGrid,
    CheckCircle,
    Store,
    Plus,
    User,
    Loader2,
    AlertCircle,
    Printer,
    ArrowDownRight,
    Upload,
    Trash2,
    Banknote,
    Smartphone,
    GraduationCap,
    BookOpen,
    Percent,
    Monitor,
    Landmark,
    UserCheck,
} from "lucide-react";
import { ACCOUNTS } from "@/lib/firebase";

import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from "recharts";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import { getDashboardSchoolContext, isSchoolLayoutRole } from "@/lib/dashboard-modules";
import { getMicrofinanceInstitutionId, isMerchantInstitutionOwnerRole, isMicrofinancePlanUser } from "@/lib/microfinance-rbac";

interface DashboardStats {
    agents?: number;
    totalMerchants?: number;
    merchants?: number;
    performance?: number;
    balance?: number;
    solde_actuel?: number;
    gains_totaux?: number;
    activeSubscriptions?: number;
    potentialMonthly?: number;
    totalVentes?: number;
    ventesJour?: number;
    cashJour?: number;
    creditJour?: number;
    ventesMois?: number;
    profitTotal?: number;
    profitJour?: number;
    alertCount?: number;
    effectifGlobal?: number;
    totalAttendu?: number;
    totalPercu?: number;
    mfPendingKycCount?: number;
    mfTotalMembers?: number;
}

interface GlobalStats {
    totalDirectors: number;
    totalAgents: number;
    totalMerchants: number;
    grossRevenue: number;
    totalCommissions: number;
    netCeoProfit: number;
}

export default function DashboardPage() {
    const router = useRouter();
    const { user: authUser, profile: authProfile, employerName, loading: authLoading } = useAuth();
    const { appearance } = useTheme();
    const { t } = useTranslation();
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null);
    const [loadingStats, setLoadingStats] = useState(true);
    const [directors, setDirectors] = useState<UserProfile[]>([]);
    const [cities, setCities] = useState<string[]>([]);
    const [transactions, setTransactions] = useState<any[]>([]);
    const [chartData, setChartData] = useState<any[]>([]);
    const [recruitedMerchants, setRecruitedMerchants] = useState<UserProfile[]>([]);
    const [recruitingAgent, setRecruitingAgent] = useState<UserProfile | null>(null);
    const [topProducts, setTopProducts] = useState<{ name: string, qty: number }[]>([]);
    const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
    const [shopEditMode, setShopEditMode] = useState(false);
    const [shopName, setShopName] = useState("");
    const [showSuccessToast, setShowSuccessToast] = useState(false);
    const [systemSettings, setSystemSettings] = useState<SystemSettings | null>(null);
    const [error, setError] = useState<string | React.ReactNode>("");
    const [newPrice, setNewPrice] = useState("");
    const [isSavingSettings, setIsSavingSettings] = useState(false);
    const [subscriptionPayments, setSubscriptionPayments] = useState<any[]>([]);
    const [activeCeoTab, setActiveCeoTab] = useState<'config' | 'hierarchy' | 'appearance'>('config');
    const [appearanceSettings, setAppearanceSettings] = useState<ThemeSettings | null>(null);
    const [isSavingAppearance, setIsSavingAppearance] = useState(false);
    const [toastInfo, setToastInfo] = useState({ title: "", msg: "", color: "bg-green-500" });
    const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
    const [lastSale, setLastSale] = useState<any>(null);
    const [pendingDebts, setPendingDebts] = useState<any[]>([]);
    const [isClosingReportOpen, setIsClosingReportOpen] = useState(false);
    const [criticalProducts, setCriticalProducts] = useState<any[]>([]);
    const [todayTopProducts, setTodayTopProducts] = useState<{ name: string, qty: number }[]>([]);
    const [merchantStaff, setMerchantStaff] = useState<any[]>([]);
    const [treasuryBalances, setTreasuryBalances] = useState<Record<string, number>>({});
    const [selectedStaffFilter, setSelectedStaffFilter] = useState("");
    const [isUploading, setIsUploading] = useState<string | null>(null);
    const [selectedDebt, setSelectedDebt] = useState<any | null>(null);
    const [settleAmount, setSettleAmount] = useState("");
    const [settleMethod, setSettleMethod] = useState<'cash' | 'bank'>('cash');
    const [isSettling, setIsSettling] = useState(false);
    const [pendingApplications, setPendingApplications] = useState<any[]>([]);

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'frontend' | 'backend') => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(type);
        try {
            const path = `branding/${type}_logo_${Date.now()}`;
            const url = await uploadBrandingFile(file, path);

            if (appearanceSettings) {
                setAppearanceSettings({
                    ...appearanceSettings,
                    branding: {
                        ...(appearanceSettings.branding || {}),
                        [type === 'frontend' ? 'frontendLogo' : 'backendLogo']: url
                    }
                });
            }
        } catch (error) {
            console.error("Upload error:", error);
            alert("Erreur lors de l'envoi de l'image.");
        } finally {
            setIsUploading(null);
        }
    };

    useEffect(() => {
        let unsubscribeSubs: (() => void) | undefined;

        if (authUser && authProfile) {
            setLoadingStats(true);
            fetchStats(authProfile);
            // Specific CEO or Director logic
            if (authProfile?.role?.toLowerCase() === "ceo" || authProfile?.role?.toLowerCase() === "admin" || authProfile?.role?.toLowerCase() === "director") {
                const subsQuery = query(
                    collection(db, "subscription_payments"),
                    orderBy("timestamp", "desc"),
                    limit(20)
                );
                unsubscribeSubs = onSnapshot(subsQuery, (snap) => {
                    const subs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                    setSubscriptionPayments(subs);

                    // Prepare CEO Revenue Trend Chart Data (Last 30 days)
                    const last30Days = Array.from({ length: 30 }, (_, i) => {
                        const d = new Date();
                        d.setDate(d.getDate() - (29 - i));
                        d.setHours(0, 0, 0, 0);
                        return d;
                    });

                    const trend = last30Days.map(date => {
                        const daySubs = subs.filter(s => {
                            const sDate = (s as any).timestamp?.toDate ? (s as any).timestamp.toDate() : null;
                            return sDate &&
                                sDate.getFullYear() === date.getFullYear() &&
                                sDate.getMonth() === date.getMonth() &&
                                sDate.getDate() === date.getDate();
                        });
                        return {
                            name: date.getDate().toString(),
                            revenue: daySubs.reduce((acc, s: any) => acc + (s.ceoShare || (s.amount * 0.9)), 0),
                            date: date.toLocaleDateString()
                        };
                    });
                    setChartData(trend);
                });

                fetchAppearanceSettings().then(setAppearanceSettings);
            }
        }

        const isMerchant =
            isMerchantInstitutionOwnerRole(authProfile?.role) || authProfile?.role === 'staff';
        const merchantId = isMerchantInstitutionOwnerRole(authProfile?.role)
            ? authUser?.uid
            : authProfile?.merchantId;

        let unsubTreasury: () => void = () => { };

        if (isMerchant && merchantId) {
            unsubTreasury = onSnapshot(collection(db, "users", merchantId, "treasury"), (snap) => {
                const balances: Record<string, number> = {};
                snap.docs.forEach(d => {
                    balances[d.id] = d.data().balance || 0;
                });
                setTreasuryBalances(balances);
            });
        }

        return () => {
            if (unsubscribeSubs) unsubscribeSubs();
            unsubTreasury();
        };
    }, [authUser?.uid, authProfile?.role]);

    useEffect(() => {
        if (!authProfile) return;
        const roleLC = authProfile.role?.toLowerCase() || '';
        if (roleLC === 'employee') {
            router.replace('/dashboard/my-space');
            return;
        }
        if (['enseignant', 'titulaire', 'préfet des études', 'coordinateur'].includes(roleLC)) {
            router.push('/dashboard/school/bulletins');
        } else if (['surveillant', 'gardien de sécurité'].includes(roleLC)) {
            router.push('/dashboard/school/scanner');
        } else if (['comptable', 'secrétaire'].includes(roleLC)) {
            router.push('/dashboard/school/frais-scolaires');
        }
    }, [authProfile, router]);

    useEffect(() => {
        if (authProfile) {
            fetchStats(authProfile);
        }
    }, [authProfile?.uid, authUser]);

    const fetchStats = async (profile: UserProfile) => {
        if (profile.role === 'member') {
            setLoadingStats(false);
            return;
        }

        const isCEO = profile.role?.toUpperCase() === 'CEO';
        const isDirector = profile.role?.toLowerCase() === 'director';

        try {
            if (isCEO) {
                const gs = await getGlobalStats();
                setGlobalStats(gs);
            } else if (isDirector) {
                const agentsQuery = query(
                    collection(db, "users"),
                    where("role", "==", "agent"),
                    where("city", "==", profile.assignedCity)
                );
                const agentsSnap = await getDocs(agentsQuery);

                const merchantsQuery = query(
                    collection(db, "users"),
                    where("role", "==", "merchant"),
                    where("city", "==", profile.assignedCity)
                );
                const merchantsSnap = await getDocs(merchantsQuery);

                setStats({
                    agents: agentsSnap.size,
                    totalMerchants: merchantsSnap.size,
                    performance: profile.solde_performance || 0,
                    balance: profile.balance || 0
                });
            } else if (profile.role === "agent") {

                const q1 = query(collection(db, "users"), where("role", "==", "merchant"), where("agentId", "==", profile.uid));
                const q2 = query(collection(db, "users"), where("role", "==", "merchant"), where("recruitedBy", "==", profile.uid));

                const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);

                // Merge documents and remove duplicates
                const merchantsMap = new Map();
                snap1.docs.forEach(doc => merchantsMap.set(doc.id, doc));
                snap2.docs.forEach(doc => {
                    if (!merchantsMap.has(doc.id)) merchantsMap.set(doc.id, doc);
                });

                const merchantsDocs = Array.from(merchantsMap.values());

                // HARD DEBUG: sum ALL transactions with positive amount (bypass commission type filter)
                let finalGains = profile.gains_totaux || 0;
                if (finalGains === 0) {
                    const transQuery = query(
                        collection(db, "transactions"),
                        where("userId", "==", profile.uid)
                    );
                    try {
                        const transSnap = await getDocs(transQuery);
                        finalGains = transSnap.docs.reduce((acc, d) => {
                            const data = d.data();
                            // Broad fallback: any positive amount is considered a gain
                            if (data.amount > 0) {
                                return acc + (data.amount || 0);
                            }
                            return acc;
                        }, 0);
                    } catch (e) {
                        // Silent fail
                    }
                }

                setStats({
                    merchants: merchantsDocs.length,
                    balance: profile.balance || 0,
                    solde_actuel: profile.solde_actuel || 0,
                    gains_totaux: finalGains,
                    activeSubscriptions: merchantsDocs.filter(d => d.data().subscriptionStatus === 'active').length,
                    potentialMonthly: merchantsDocs.reduce((acc, d) => {
                        const data = d.data();
                        return acc + (data.monthlySubscriptionAmount || 100) * 0.10;
                    }, 0)
                });
                setRecruitedMerchants(merchantsDocs.map(d => ({ uid: d.id, ...d.data() } as any)));
            } else if (isMerchantInstitutionOwnerRole(profile.role) || profile.role === 'staff') {
                if (profile.recruitedBy) {
                    const agentSnap = await getDoc(doc(db, 'users', profile.recruitedBy));
                    if (agentSnap.exists()) {
                        setRecruitingAgent({ uid: agentSnap.id, ...agentSnap.data() } as UserProfile);
                    }
                }
                const tp = await fetchTopSellingProducts(profile.uid);
                setTopProducts(tp);
                setShopName(profile.businessName || employerName || "SYSTÈME ERP");

                const staffData = await fetchStaff(profile.uid);
                setMerchantStaff(staffData);

                const recentSalesQuery = query(
                    collection(db, "sales"),
                    where("merchantId", "==", profile.merchantId || profile.uid),
                    orderBy("timestamp", "desc"),
                    limit(5)
                );
                const recentSalesSnap = await getDocs(recentSalesQuery);
                setTransactions(recentSalesSnap.docs.map(d => ({ id: d.id, ...d.data() })));

                const salesQuery = query(collection(db, "sales"), where("merchantId", "==", profile.merchantId || profile.uid));
                const salesSnap = await getDocs(salesQuery);
                let sales = salesSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));

                // IF STAFF: Filter all sales to only show theirs
                if (profile.role === 'staff') {
                    sales = sales.filter(s => s.staffId === profile.uid);
                }

                const now = new Date();
                const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

                // Prepare 30-day chart data
                const last30Days = Array.from({ length: 30 }, (_, i) => {
                    const d = new Date();
                    d.setDate(d.getDate() - (29 - i));
                    d.setHours(0, 0, 0, 0);
                    return d;
                });

                const chartTrend = last30Days.map(date => {
                    const daySales = sales.filter(s => {
                        const sDate = s.timestamp?.toDate ? s.timestamp.toDate() : null;
                        return sDate &&
                            sDate.getFullYear() === date.getFullYear() &&
                            sDate.getMonth() === date.getMonth() &&
                            sDate.getDate() === date.getDate();
                    });
                    return {
                        name: date.getDate().toString(),
                        ventes: daySales.reduce((acc, s) => acc + (s.total || 0), 0),
                        profit: daySales.reduce((acc, s) => {
                            if (s.profit !== undefined) return acc + s.profit;
                            const total = s.total || 0;
                            const cost = s.purchasePrice ? (s.purchasePrice * (s.quantity || 0)) : (total * 0.85);
                            return acc + (total - cost);
                        }, 0),
                        date: date.toLocaleDateString()
                    };
                });
                setChartData(chartTrend);

                const productsData = await fetchMerchantProducts(profile.uid);
                const critical = productsData.filter(p => p.quantity <= (p.alertLevel || 5));
                setCriticalProducts(critical);
                const alertCount = critical.length;

                // Fetch pending debts
                const debtsQuery = query(
                    collection(db, "sales"),
                    where("merchantId", "==", profile.uid),
                    where("amountRemaining", ">", 0),
                    orderBy("amountRemaining", "desc")
                );
                const debtsSnap = await getDocs(debtsQuery);
                setPendingDebts(debtsSnap.docs.map(d => ({ id: d.id, ...d.data() })));

                const todaySales = sales.filter(s => s.timestamp?.toDate() >= today);

                const profitReel = sales.reduce((acc, s) => {
                    if (s.profit !== undefined) return acc + s.profit;
                    const cost = s.purchasePrice ? (s.purchasePrice * s.quantity) : (s.total * 0.85); // fallback to 15% margin
                    return acc + (s.total - cost);
                }, 0);

                const profitJour = todaySales.reduce((acc, s) => {
                    if (s.profit !== undefined) return acc + s.profit;
                    const cost = s.purchasePrice ? (s.purchasePrice * s.quantity) : (s.total * 0.85);
                    return acc + (s.total - cost);
                }, 0);

                // Aggregate today's top products
                const todayTopAggregation: { [key: string]: number } = {};
                todaySales.forEach(s => {
                    (s.items || []).forEach((item: any) => {
                        const name = item.productName || "Inconnu";
                        todayTopAggregation[name] = (todayTopAggregation[name] || 0) + (item.quantity || 0);
                    });
                });
                const todayTop = Object.entries(todayTopAggregation)
                    .sort((a, b) => b[1] - a[1])
                    .map(([name, qty]) => ({ name, qty }));
                setTodayTopProducts(todayTop);

                const stats: DashboardStats = {
                    totalVentes: sales.reduce((acc, s) => acc + s.total, 0),
                    ventesJour: todaySales.reduce((acc, s) => acc + s.total, 0),
                    cashJour: todaySales.reduce((acc, s) => acc + (s.amountPaid || 0), 0),
                    creditJour: todaySales.reduce((acc, s) => acc + (s.amountRemaining || 0), 0),
                    ventesMois: sales.filter(s => s.timestamp?.toDate() >= monthStart).reduce((acc, s) => acc + s.total, 0),
                    profitTotal: profitReel,
                    profitJour,
                    alertCount
                };
                if (isMicrofinancePlanUser(profile) && isMerchantInstitutionOwnerRole(profile.role)) {
                    const mfInstId = getMicrofinanceInstitutionId(profile);
                    if (mfInstId) {
                        try {
                            const mSnap = await getDocs(
                                query(collection(db, 'mf_members'), where('institutionId', '==', mfInstId))
                            );
                            let mfPendingKyc = 0;
                            mSnap.forEach((docSnap) => {
                                const m = docSnap.data();
                                const verified = m.kycVerified === true || m.kycStatus === 'verified';
                                const rejected = m.kycStatus === 'rejected';
                                if (!verified && !rejected) mfPendingKyc++;
                            });
                            stats.mfPendingKycCount = mfPendingKyc;
                            stats.mfTotalMembers = mSnap.size;
                        } catch (e) {
                            console.error('MF members fetch (dashboard):', e);
                        }
                    }
                }
                setStats(stats);
            }

            if (profile.businessType === 'school') {
                const studentsQuery = query(collection(db, "students"), where("schoolId", "==", profile.uid));
                const studentsSnap = await getDocs(studentsQuery);
                let effectifGlobal = 0;
                let totalAttendu = 0;
                let totalPercu = 0;
                studentsSnap.forEach(d => {
                    effectifGlobal++;
                    const data = d.data();
                    totalAttendu += ((data.amountPaid || 0) + (data.amountRemaining || 0));
                    totalPercu += (data.amountPaid || 0);
                });
                setStats((prev: any) => ({
                    ...prev,
                    effectifGlobal,
                    totalAttendu,
                    totalPercu
                }));
            }

            if (isCEO) {
                const gStats = await getGlobalStats();
                setGlobalStats(gStats);
            }

            const settings = await fetchSystemSettings();
            setSystemSettings(settings);
            setNewPrice(settings.current_price.toString());

            if (!isMerchantInstitutionOwnerRole(profile.role)) {
                const txQuery = query(
                    collection(db, "transactions"),
                    where(profile.role === "director" ? "directorId" : "agentId", "==", profile.uid),
                    orderBy("timestamp", "desc"),
                    limit(5)
                );
                const txSnap = await getDocs(txQuery);
                setTransactions(txSnap.docs.map(d => ({ id: d.id, ...d.data() })));
            }

            if (profile.role?.toUpperCase() === "CEO") {
                const directorsQuery = query(collection(db, "users"), where("role", "==", "director"));
                const directorsSnap = await getDocs(directorsQuery);
                const directorsList = directorsSnap.docs.map(doc => doc.data() as UserProfile);
                setDirectors(directorsList);
                const citiesList = Array.from(new Set(directorsList.map(d => d.assignedCity).filter(Boolean))) as string[];
                setCities(citiesList);
            }

            // Fetch Pending Agent Applications for CEO/Director
            if (profile.role?.toLowerCase() === 'ceo' || profile.role?.toLowerCase() === 'director') {
                let qApp;
                if (profile.role?.toLowerCase() === 'ceo') {
                    qApp = query(collection(db, "agent_applications"), where("status", "==", "pending"), limit(5));
                } else {
                    qApp = query(
                        collection(db, "agent_applications"),
                        where("city", "==", profile.assignedCity),
                        where("status", "==", "pending"),
                        limit(5)
                    );
                }
                const unsubApps = onSnapshot(qApp, (snap) => {
                    setPendingApplications(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                });
                return () => unsubApps();
            }
        } catch (err) {
            console.error("Error fetching stats:", err);
        } finally {
            setLoadingStats(false);
        }
    };

    if (authLoading || (loadingStats && !authProfile)) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <div className="flex flex-col items-center gap-6">
                    <div className="relative w-32 h-32 animate-pulse">
                        <img
                            src={appearance.branding?.backendLogo || appearance.branding?.frontendLogo || "/logo_final_complet.png"}
                            alt="Logo"
                            className="w-full h-full object-contain"
                        />
                    </div>
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest text-center">{t('secure_sync')}</p>
                </div>
            </div>
        );
    }

    if (!authProfile) return null;
    const user = authProfile;
    const isCEO = user.role?.toUpperCase() === 'CEO';
    const showMicrofinancePilotageDashboard =
        isMerchantInstitutionOwnerRole(user.role) && isMicrofinancePlanUser(user);

    if (user.role === 'member') {
        return <MemberDashboard user={user} />;
    }

    const roleLC = user.role?.toLowerCase() || '';
    const isSchoolRoleLayout = ['enseignant', 'surveillant', 'comptable', 'secrétaire', 'directeur', 'proviseur adjoint', 'préfet des études', 'coordinateur', 'gardien de sécurité', 'bibliothécaire', 'laborantin', 'agent de maintenance'].includes(roleLC);
    const isSchool = user.businessType === 'school' || isSchoolRoleLayout || roleLC === 'enseignant';
    const isSchoolExpired = isSchool && (!user.subscriptionExpiresAt || user.subscriptionExpiresAt.toDate() <= new Date());

    if (isSchoolExpired) {
        return <SchoolSubscription />;
    }

    if (user.businessType === 'avec') {
        return <AvecDashboard user={user} />;
    }

    const isSupermarket = user.businessType === 'supermarket' || user.plan_type === 'supermarket';

    return (
        <div className="space-y-10 animate-in fade-in duration-700">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-6">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <Zap size={14} className="text-[#F59E0B]" />
                        <span className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">{t('live_system')}</span>
                    </div>
                    <div className="flex flex-col">
                        <h1 className="text-3xl font-black text-[#FFFFFF] tracking-tight">
                            {showMicrofinancePilotageDashboard
                                ? t('dashboard_title_microfinance')
                                : isMerchantInstitutionOwnerRole(user.role)
                                  ? t('dashboard_title_merchant')
                                  : isCEO
                                    ? t('dashboard_title_ceo')
                                    : t('dashboard_title_default')}
                        </h1>
                        <p className="text-[#E0E0E0] mt-2 font-medium">
                            {showMicrofinancePilotageDashboard
                                ? `${t('dashboard_subtitle_microfinance')} ${shopName}`
                                : isMerchantInstitutionOwnerRole(user.role)
                                  ? `${t('manage_sales_stock')} ${shopName}`
                                  : isCEO
                                    ? `${t('total_ecosystem_management')} ${shopName}`
                                    : `${t('supervision_scope')} ${shopName}`}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    {isMerchantInstitutionOwnerRole(user.role) && !isSchool && (
                        <div className="flex flex-wrap gap-4">
                            <button
                                onClick={() => setIsClosingReportOpen(true)}
                                className="flex-1 md:flex-none bg-[#112240] hover:bg-white/5 text-blue-400 font-black px-6 py-4 rounded-2xl border border-blue-900/30 transition-all transform active:scale-95 flex items-center justify-center gap-3"
                            >
                                <TrendingUp size={20} />
                                {t('end_of_day')}
                            </button>
                            {showMicrofinancePilotageDashboard ? (
                                <button
                                    type="button"
                                    onClick={() => router.push('/dashboard/microfinance/teller')}
                                    className="flex-1 md:flex-none bg-[#F59E0B] hover:bg-[#D97706] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(245,158,11,0.3)] flex items-center justify-center gap-3"
                                >
                                    <Landmark size={20} />
                                    {t('mf_new_operation_btn')}
                                </button>
                            ) : (
                                <button
                                    onClick={() => setIsSaleModalOpen(true)}
                                    className="flex-1 md:flex-none bg-[#F59E0B] hover:bg-[#D97706] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(245,158,11,0.3)] flex items-center justify-center gap-3"
                                >
                                    <ShoppingBag size={20} />
                                    {t('new_sale')}
                                </button>
                            )}
                        </div>
                    )}
                    {isSchool && (
                        <div className="flex flex-wrap gap-4 w-full">
                            <div className="flex-1 md:flex-none bg-indigo-900/20 text-indigo-400 font-extrabold px-6 py-4 rounded-2xl border border-indigo-500/30 flex items-center justify-center gap-3">
                                <GraduationCap size={20} />
                                <span>Session {user.role === 'Enseignant' ? 'Enseignant' : user.role === 'Surveillant' ? 'Surveillant' : 'Scolaire'} : Prêt pour l'encadrement {user.role === 'Enseignant' ? 'de votre classe' : 'de l\'établissement'}</span>
                            </div>
                            {(user.role === 'Enseignant' || user.role === 'Surveillant' || user.role === 'Directeur' || isMerchantInstitutionOwnerRole(user.role)) && (
                                <button
                                    onClick={() => router.push('/dashboard/presence')}
                                    className="flex-1 md:flex-none bg-purple-600 hover:bg-purple-700 text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(147,51,234,0.3)] flex items-center justify-center gap-3"
                                >
                                    <CheckCircle size={20} />
                                    Enregistrer Présence
                                </button>
                            )}
                            {user.role === 'Enseignant' && (
                                <button
                                    onClick={() => router.push('/dashboard/bulletins')}
                                    className="flex-1 md:flex-none bg-[#F59E0B] hover:bg-[#D97706] text-white font-black px-8 py-4 rounded-2xl transition-all transform active:scale-95 shadow-[0_10px_30px_rgba(245,158,11,0.3)] flex items-center justify-center gap-3"
                                >
                                    <BookOpen size={20} />
                                    Nouvelle Note
                                </button>
                            )}
                        </div>
                    )}

            {/* Pending Applications Quick View (CEO / Director) */}
            {(user.role?.toLowerCase() === 'ceo' || user.role?.toLowerCase() === 'director') && pendingApplications.length > 0 && (
                <div className="bg-gradient-to-br from-blue-900/20 to-transparent p-8 rounded-[2.5rem] border border-blue-500/20 mb-10 animate-in slide-in-from-top-4 duration-700">
                    <div className="flex items-center justify-between mb-6">
                        <div>
                            <h2 className="text-xl font-black text-white flex items-center gap-3">
                                <Users size={22} className="text-blue-400" />
                                Candidatures en attente
                            </h2>
                            <p className="text-xs text-gray-400 font-bold uppercase tracking-widest mt-1">Nouvelles demandes de recrutement d'agents</p>
                        </div>
                        <Link href="/dashboard/candidatures" className="text-[10px] font-black uppercase text-blue-400 hover:text-blue-300 transition-colors border-b border-blue-400/30 pb-1">
                            Tout voir
                        </Link>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {pendingApplications.map(app => (
                            <div key={app.id} className="bg-[#112240] p-4 rounded-2xl border border-blue-900/30 flex items-center justify-between group hover:border-blue-500/50 transition-all">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center text-blue-400 font-black">
                                        {app.name?.charAt(0)}
                                    </div>
                                    <div>
                                        <p className="text-sm font-black text-white uppercase italic">{app.name}</p>
                                        <p className="text-[9px] text-gray-500 font-bold uppercase">{app.city}</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => router.push('/dashboard/candidatures')}
                                    className="p-2 bg-blue-500/10 text-blue-400 rounded-lg group-hover:bg-blue-500 group-hover:text-white transition-all"
                                >
                                    <ArrowRight size={16} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
                    <button className="bg-[#112240] p-4 rounded-2xl border border-blue-900/30 text-gray-400 hover:text-white transition-colors">
                        <LayoutGrid size={20} />
                    </button>
                </div>
            </div>

            {/* Global Master Counters (CEO) */}
            {isCEO && globalStats && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6 mb-12">
                    <StatCard title={t('city_pacts')} value={globalStats.totalDirectors} icon={<ShieldCheck size={24} />} color="border-l-blue-500" trend={t('active')} />
                    <StatCard title={t('agent_squads')} value={globalStats.totalAgents} icon={<Users size={24} />} color="border-l-indigo-500" trend="+2" />
                    <StatCard title={t('merchants')} value={globalStats.totalMerchants} icon={<ShoppingBag size={24} />} color="border-l-[#F59E0B]" trend="+14%" />
                    <StatCard title={t('ceo_net_revenue')} value={`${globalStats.netCeoProfit.toFixed(2)}$`} icon={<Wallet size={24} />} color="border-l-[#F59E0B]" trend="Live" isGold={true} />
                </div>
            )}

            {/* Director / Agent / Merchant / Staff Stats */}
            {(user.role === "director" || user.role === "agent" || isMerchantInstitutionOwnerRole(user.role) || user.role === "staff") && (
                <div className={`grid grid-cols-1 ${isMerchantInstitutionOwnerRole(user.role) ? 'sm:grid-cols-2 md:grid-cols-4' : (user.role === 'staff' ? '' : 'sm:grid-cols-2 md:grid-cols-3')} gap-6 mb-12`}>
                    {user.role === "director" && (
                        <>
                            <StatCard title={`${t('agents')} ${user.assignedCity}`} value={stats?.agents || 0} icon={<Users size={24} />} color="border-l-blue-500" trend="+0" />
                            <StatCard title={t('city_ecosystem')} value={stats?.totalMerchants || 0} icon={<ShoppingBag size={24} />} color="border-l-[#F59E0B]" trend="+12" />
                            <StatCard title={t('performance_commission')} value={`${(stats?.performance || 0).toFixed(2)}$`} icon={<TrendingUp size={24} />} color="border-l-green-500" trend="Live" />
                        </>
                    )}
                    {user.role === "agent" && (
                        <>
                            <StatCard title={t('my_recruitments')} value={stats?.merchants || 0} icon={<ShoppingBag size={24} />} color="border-l-blue-500" trend="+0" />
                            <StatCard title={t('recurring_revenue')} value={`${(stats?.potentialMonthly || 0).toFixed(2)}$`} icon={<TrendingUp size={24} />} color="border-l-[#F59E0B]" trend={`${stats?.activeSubscriptions || 0} ${t('active')}`} isGold={true} />
                            <StatCard title={t('my_commissions')} value={`${(user.gains_totaux || 0).toFixed(2)}$`} icon={<Wallet size={24} />} color="border-l-[#F59E0B]" trend="+0$" isGold={true} />
                        </>
                    )}
                    {isMerchantInstitutionOwnerRole(user.role) && isSchool && (
                        <>
                            <StatCard
                                title="Effectif Global"
                                value={stats?.effectifGlobal || 0}
                                icon={<GraduationCap size={24} />}
                                color="border-l-blue-500"
                                trend="Élèves inscrits"
                                isGold={true}
                            />
                            <StatCard
                                title="Taux de Recouvrement"
                                value={stats?.totalAttendu ? `${((stats.totalPercu || 0) / stats.totalAttendu * 100).toFixed(1)}%` : '0%'}
                                icon={<Percent size={24} />}
                                color="border-l-green-500"
                                trend={`${stats?.totalPercu || 0}$ / ${stats?.totalAttendu || 0}$`}
                                isGold={true}
                            />
                        </>
                    )}
                    {/* Supermarket stat cards */}
                    {isMerchantInstitutionOwnerRole(user.role) && isSupermarket && (
                        <>
                            <StatCard
                                title="Caisses Ouvertes"
                                value={String(stats?.ventesJour ?? 0)}
                                icon={<Monitor size={24} />}
                                color="border-l-emerald-400"
                                trend="Temps réel"
                            />
                            <StatCard
                                title="Ventes du Jour"
                                value={`$${(stats?.cashJour ?? 0).toFixed(2)}`}
                                icon={<ShoppingBag size={24} />}
                                color="border-l-emerald-500"
                                trend="Toutes caisses"
                            />
                            <StatCard
                                title="Alertes Stock Rayon"
                                value={String(criticalProducts.length)}
                                icon={<AlertCircle size={24} />}
                                color="border-l-red-400"
                                trend="Ruptures critiques"
                            />
                        </>
                    )}

                    {isMerchantInstitutionOwnerRole(user.role) && !isSchool && !isSupermarket && (
                        <>
                            <StatCard
                                title={t('cash_main_label')}
                                value={`${(treasuryBalances[ACCOUNTS.CASH_MAIN] || 0).toFixed(2)}$`}
                                icon={<Banknote size={24} />}
                                color="border-l-green-500"
                                trend="5711"
                                isGold={true}
                            />
                            <StatCard
                                title={t('momo_label')}
                                value={`${(treasuryBalances[ACCOUNTS.MOBILE_MONEY] || 0).toFixed(2)}$`}
                                icon={<Smartphone size={24} />}
                                color="border-l-blue-500"
                                trend="552"
                                isGold={true}
                            />
                            <StatCard
                                title={showMicrofinancePilotageDashboard ? t('mf_real_profit') : t('real_profit')}
                                value={`${(stats?.profitJour || 0).toFixed(2)}$`}
                                icon={<TrendingUp size={24} />}
                                color="border-l-[#F59E0B]"
                                trend="Aujourd'hui"
                                isGold={true}
                            />
                            {showMicrofinancePilotageDashboard ? (
                                <StatCard
                                    title={t('mf_dashboard_kyc_pending')}
                                    value={stats?.mfPendingKycCount ?? 0}
                                    icon={<UserCheck size={24} />}
                                    color={(stats?.mfPendingKycCount ?? 0) > 0 ? 'border-l-amber-500' : 'border-l-gray-500'}
                                    trend={(stats?.mfPendingKycCount ?? 0) > 0 ? t('action_required') : t('mf_kyc_trend_ok')}
                                />
                            ) : (
                                <StatCard
                                    title={t('stock_alerts')}
                                    value={stats?.alertCount || 0}
                                    icon={<AlertCircle size={24} />}
                                    color={(stats?.alertCount || 0) > 0 ? "border-l-red-500" : "border-l-gray-500"}
                                    trend={(stats?.alertCount || 0) > 0 ? t('action_required') : t('ok_status')}
                                />
                            )}
                        </>
                    )}
                    {user.role === 'staff' && !isSchool && (
                        <div className="col-span-full bg-gradient-to-r from-[#112240] to-blue-900/10 p-12 rounded-[3rem] border border-blue-500/20 text-center animate-in zoom-in-95 duration-700">
                            <div className="w-24 h-24 bg-[#F59E0B]/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-[#F59E0B]/20">
                                <User size={48} className="text-[#F59E0B]" />
                            </div>
                            <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-4">{t('welcome')}, {user.name}</h2>
                            <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-xs mb-10">{t('sales_space')} {user.businessName || 'BIZAFLOW'} - {t('ready_for_sale')}</p>

                            <button
                                onClick={() => setIsSaleModalOpen(true)}
                                className="bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black px-12 py-6 rounded-3xl transition-all transform active:scale-95 shadow-[0_20px_50px_rgba(20,184,166,0.3)] flex items-center justify-center gap-4 mx-auto text-xl uppercase tracking-widest"
                            >
                                <Plus size={28} />
                                {t('launch_sale')}
                            </button>
                        </div>
                    )}
                    {isSchool && isSchoolRoleLayout && (
                        <div className="col-span-full bg-gradient-to-r from-[#112240] to-blue-900/10 p-12 rounded-[3rem] border border-blue-500/20 text-center animate-in zoom-in-95 duration-700">
                            <div className="w-24 h-24 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-blue-500/20">
                                <Users size={48} className="text-blue-400" />
                            </div>
                            <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-4">Bienvenue, {user.name}</h2>
                            <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-xs mb-10">Session {user.role} : Prêt pour l'encadrement de votre classe</p>
                        </div>
                    )}
                </div>
            )}

            {/* Main Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Primary Area (Left 2/3) */}
                <div className="lg:col-span-2 space-y-10">
                    {isCEO ? (
                        <div className="space-y-10">
                            <section className="bg-gradient-to-br from-[#112240] to-blue-900/10 p-8 rounded-3xl border border-blue-500/20 shadow-2xl relative overflow-hidden group">
                                <div className="absolute top-0 right-0 p-10 opacity-[0.05] group-hover:rotate-12 transition-transform duration-1000">
                                    <ShieldCheck size={200} className="text-blue-400" />
                                </div>
                                <div className="flex items-center justify-between mb-8">
                                    <h2 className="text-xl font-black text-white flex items-center gap-3">
                                        <ShieldCheck size={22} className="text-blue-400" />
                                        {t('infrastructure_management')}
                                    </h2>
                                    <div className="bg-blue-500/10 px-4 py-1.5 rounded-full border border-blue-500/20">
                                        <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest leading-none">{t('root_access')}</span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-4 mb-8 border-b border-blue-900/10 pb-4 relative z-10">
                                    <button onClick={() => setActiveCeoTab('config')} className={`text-xs font-black uppercase tracking-widest transition-all ${activeCeoTab === 'config' ? 'text-blue-400 border-b-2 border-blue-400 pb-4' : 'text-gray-500 hover:text-gray-300 pb-4'}`}>{t('configuration')}</button>
                                    <button onClick={() => setActiveCeoTab('appearance')} className={`text-xs font-black uppercase tracking-widest transition-all ${activeCeoTab === 'appearance' ? 'text-blue-400 border-b-2 border-blue-400 pb-4' : 'text-gray-500 hover:text-gray-300 pb-4'}`}>{t('appearance')}</button>
                                    <button onClick={() => setActiveCeoTab('hierarchy')} className={`text-xs font-black uppercase tracking-widest transition-all ${activeCeoTab === 'hierarchy' ? 'text-blue-400 border-b-2 border-blue-400 pb-4' : 'text-gray-500 hover:text-gray-300 pb-4'}`}>{t('hierarchy')}</button>
                                </div>

                                <div className="relative z-10">
                                    {activeCeoTab === 'config' && (
                                        <div className="grid grid-cols-1 gap-8 animate-in fade-in duration-500">
                                            <div className="bg-[#0A192F]/50 p-6 rounded-2xl border border-blue-900/20">
                                                <h3 className="text-[10px] font-black uppercase text-blue-400 mb-6 tracking-widest flex items-center gap-2">
                                                    <TrendingUp size={14} />
                                                    Gestion des Packs & Tarification
                                                </h3>
                                                <div className="space-y-6">
                                                    {systemSettings?.plans?.map((plan: any, idx: number) => (
                                                        <div key={plan.id} className="flex flex-col md:flex-row items-center justify-between p-4 bg-[#112240] rounded-xl border border-blue-900/10 gap-4 group/plan hover:border-blue-500/30 transition-all">
                                                            <div className="flex-1">
                                                                <span className="text-xs font-black text-white block mb-1 uppercase tracking-tighter">{plan.name}</span>
                                                                <span className="text-[10px] text-gray-400 font-medium italic leading-tight">{plan.description}</span>
                                                            </div>
                                                            <div className="flex items-center gap-3 w-full md:w-auto">
                                                                <div className="relative flex-1 md:flex-none">
                                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-bold text-xs">$</span>
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        className="bg-[#0A192F] border border-blue-900/30 rounded-lg pl-6 pr-3 py-2 text-white font-bold w-full md:w-24 text-sm"
                                                                        value={plan.price}
                                                                        onChange={(e) => {
                                                                            const updatedPlans = [...(systemSettings?.plans || [])];
                                                                            updatedPlans[idx] = { ...plan, price: parseFloat(e.target.value) || 0 };
                                                                            setSystemSettings((prev: any) => prev ? { ...prev, plans: updatedPlans } : null);
                                                                        }}
                                                                    />
                                                                </div>
                                                                <button
                                                                    onClick={async () => {
                                                                        setIsSavingSettings(true);
                                                                        try {
                                                                            const updateData: any = { plans: systemSettings?.plans };
                                                                            if (plan.id === 'basic') updateData.current_price = plan.price;
                                                                            await updateSystemSettings(updateData);
                                                                            alert(`${plan.name} mis à jour !`);
                                                                        } catch { alert("Erreur de mise à jour."); } finally { setIsSavingSettings(false); }
                                                                    }}
                                                                    disabled={isSavingSettings}
                                                                    className="bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-white p-2 rounded-lg border border-blue-500/20 transition-all active:scale-95"
                                                                >
                                                                    {isSavingSettings ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle size={16} />}
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {activeCeoTab === 'appearance' && appearanceSettings && (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in fade-in duration-500">
                                            <div className="space-y-4 bg-[#0A192F]/50 p-6 rounded-2xl border border-blue-900/20 flex flex-col justify-between">
                                                <div>
                                                    <h3 className="text-[10px] font-black uppercase text-blue-400 mb-4 tracking-widest">{t('global_colors')}</h3>
                                                    <div className="flex items-center justify-between p-3 bg-[#112240] rounded-xl border border-blue-900/10 mb-3">
                                                        <span className="text-xs font-bold text-gray-300">{t('accent_action')}</span>
                                                        <input type="color" value={appearanceSettings.primaryColor} onChange={(e) => setAppearanceSettings({ ...appearanceSettings, primaryColor: e.target.value })} className="w-10 h-10 rounded-lg cursor-pointer bg-[#0A192F] p-1 border border-blue-900/20" />
                                                    </div>
                                                    <div className="flex items-center justify-between p-3 bg-[#112240] rounded-xl border border-blue-900/10">
                                                        <span className="text-xs font-bold text-gray-300">{t('menus_sidebar')}</span>
                                                        <input type="color" value={appearanceSettings.sidebarBg} onChange={(e) => setAppearanceSettings({ ...appearanceSettings, sidebarBg: e.target.value })} className="w-10 h-10 rounded-lg cursor-pointer bg-[#0A192F] p-1 border border-blue-900/20" />
                                                    </div>
                                                </div>

                                                <button onClick={async () => {
                                                    setIsSavingAppearance(true);
                                                    try {
                                                        await updateAppearanceSettings(appearanceSettings);
                                                        alert("Modifications enregistrées !");
                                                        window.location.reload(); // Refresh to apply all context changes
                                                    } catch { alert("Erreur."); } finally { setIsSavingAppearance(false); }
                                                }} disabled={isSavingAppearance} className="w-full bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black py-4 rounded-xl transition-all uppercase tracking-widest text-xs flex items-center justify-center gap-2 mt-4 shadow-lg shadow-teal-900/20">
                                                    {isSavingAppearance ? <Loader2 className="animate-spin" size={16} /> : t('apply_globally')}
                                                </button>
                                            </div>

                                            <div className="space-y-4 bg-[#0A192F]/50 p-6 rounded-2xl border border-blue-900/20">
                                                <h3 className="text-[10px] font-black uppercase text-[#FF8C00] mb-4 tracking-widest">Logo & Branding</h3>
                                                <div className="space-y-4">
                                                    {/* Frontend Logo */}
                                                    <div className="p-4 bg-[#112240] rounded-2xl border border-blue-900/10">
                                                        <label className="text-[10px] font-black uppercase text-blue-400 mb-3 block tracking-widest">Logo Frontend (Login/Register)</label>

                                                        {appearanceSettings.branding?.frontendLogo ? (
                                                            <div className="relative group mb-4 inline-block">
                                                                <img src={appearanceSettings.branding.frontendLogo} className="h-20 w-auto object-contain rounded-lg border border-blue-900/20 p-2 bg-[#0A192F]" alt="Frontend Logo" />
                                                                <button
                                                                    onClick={() => setAppearanceSettings({ ...appearanceSettings, branding: { ...appearanceSettings.branding, frontendLogo: "" } })}
                                                                    className="absolute -top-2 -right-2 bg-red-500 text-white p-1.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
                                                                >
                                                                    <Trash2 size={12} />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="mb-4">
                                                                <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-blue-900/30 rounded-xl cursor-pointer hover:bg-blue-500/5 transition-colors">
                                                                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                                                        {isUploading === 'frontend' ? <Loader2 className="animate-spin text-blue-400" size={20} /> : <Upload className="text-gray-500 mb-1" size={20} />}
                                                                        <p className="text-[10px] text-gray-500 uppercase font-black">{isUploading === 'frontend' ? 'Envoi...' : 'Choisir un logo'}</p>
                                                                    </div>
                                                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleLogoUpload(e, 'frontend')} disabled={isUploading !== null} />
                                                                </label>
                                                            </div>
                                                        )}

                                                        <div className="grid grid-cols-2 gap-4">
                                                            <div>
                                                                <label className="text-[9px] font-black text-gray-600 block uppercase tracking-tighter">Largeur (px)</label>
                                                                <input type="number" value={appearanceSettings.branding?.frontendLogoWidth || 200} onChange={(e) => setAppearanceSettings({ ...appearanceSettings, branding: { ...(appearanceSettings.branding || {}), frontendLogoWidth: parseInt(e.target.value) } })} className="w-full bg-[#0A192F] border border-blue-900/10 rounded-lg px-3 py-2 text-white text-[10px] font-bold" />
                                                            </div>
                                                            <div>
                                                                <label className="text-[9px] font-black text-gray-600 block uppercase tracking-tighter">Hauteur (px)</label>
                                                                <input type="number" value={appearanceSettings.branding?.frontendLogoHeight || 60} onChange={(e) => setAppearanceSettings({ ...appearanceSettings, branding: { ...(appearanceSettings.branding || {}), frontendLogoHeight: parseInt(e.target.value) } })} className="w-full bg-[#0A192F] border border-blue-900/10 rounded-lg px-3 py-2 text-white text-[10px] font-bold" />
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Backend Logo */}
                                                    <div className="p-4 bg-[#112240] rounded-2xl border border-blue-900/10">
                                                        <label className="text-[10px] font-black uppercase text-[#FF8C00] mb-3 block tracking-widest">Logo Backend (Sidebar/Loaders)</label>

                                                        {appearanceSettings.branding?.backendLogo ? (
                                                            <div className="relative group mb-4 inline-block">
                                                                <img src={appearanceSettings.branding.backendLogo} className="h-16 w-auto object-contain rounded-lg border border-blue-900/20 p-2 bg-[#0A192F]" alt="Backend Logo" />
                                                                <button
                                                                    onClick={() => setAppearanceSettings({ ...appearanceSettings, branding: { ...appearanceSettings.branding, backendLogo: "" } })}
                                                                    className="absolute -top-2 -right-2 bg-red-500 text-white p-1.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity shadow-lg"
                                                                >
                                                                    <Trash2 size={12} />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="mb-4">
                                                                <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-blue-900/30 rounded-xl cursor-pointer hover:bg-blue-500/5 transition-colors">
                                                                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                                                                        {isUploading === 'backend' ? <Loader2 className="animate-spin text-[#FF8C00]" size={20} /> : <Upload className="text-gray-500 mb-1" size={20} />}
                                                                        <p className="text-[10px] text-gray-500 uppercase font-black">{isUploading === 'backend' ? 'Envoi...' : 'Choisir un logo'}</p>
                                                                    </div>
                                                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => handleLogoUpload(e, 'backend')} disabled={isUploading !== null} />
                                                                </label>
                                                            </div>
                                                        )}

                                                        <div className="grid grid-cols-2 gap-4">
                                                            <div>
                                                                <label className="text-[9px] font-black text-gray-600 block uppercase tracking-tighter">Largeur (px)</label>
                                                                <input type="number" value={appearanceSettings.branding?.backendLogoWidth || 150} onChange={(e) => setAppearanceSettings({ ...appearanceSettings, branding: { ...(appearanceSettings.branding || {}), backendLogoWidth: parseInt(e.target.value) } })} className="w-full bg-[#0A192F] border border-blue-900/10 rounded-lg px-3 py-2 text-white text-[10px] font-bold" />
                                                            </div>
                                                            <div>
                                                                <label className="text-[9px] font-black text-gray-600 block uppercase tracking-tighter">Hauteur (px)</label>
                                                                <input type="number" value={appearanceSettings.branding?.backendLogoHeight || 40} onChange={(e) => setAppearanceSettings({ ...appearanceSettings, branding: { ...(appearanceSettings.branding || {}), backendLogoHeight: parseInt(e.target.value) } })} className="w-full bg-[#0A192F] border border-blue-900/10 rounded-lg px-3 py-2 text-white text-[10px] font-bold" />
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {activeCeoTab === 'hierarchy' && (
                                        <div className="space-y-6 animate-in fade-in duration-500">
                                            <div className="bg-[#0A192F]/50 rounded-2xl border border-blue-900/20 overflow-hidden">
                                                <div className="overflow-x-auto">
                                                    <table className="w-full text-left border-collapse">
                                                        <thead>
                                                            <tr className="border-b border-blue-900/30 text-gray-500 text-[10px] uppercase font-black tracking-widest">
                                                                <th className="px-6 py-4">{t('city_manager')}</th>
                                                                <th className="px-6 py-4">{t('city_territory')}</th>
                                                                <th className="px-6 py-4 text-right">{t('collections')}</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {directors.map((director) => (
                                                                <tr key={director.uid} className="border-b border-blue-900/10 hover:bg-blue-900/5 transition-colors group">
                                                                    <td className="px-6 py-4 font-bold text-white uppercase tracking-tighter">{director.name}</td>
                                                                    <td className="px-6 py-4"><span className="text-blue-400 text-[10px] font-black uppercase tracking-widest bg-blue-400/5 px-2 py-1 rounded-md border border-blue-400/20">{director.assignedCity || 'Non assigné'}</span></td>
                                                                    <td className="px-6 py-4 text-right font-black text-green-500">{(director.balance || 0).toFixed(2)}$</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                            <div className="pt-4"><MasterDirectory /></div>
                                        </div>
                                    )}
                                </div>
                            </section>

                            <CollapsibleSection
                                title={t('recurring_revenue')}
                                icon={<TrendingUp size={16} className="text-amber-400" />}
                                defaultOpen={true}
                            >
                                <div className="h-[300px] w-full p-6 bg-[#0A192F]/40 rounded-3xl border border-blue-900/10">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <AreaChart data={chartData}>
                                            <defs>
                                                <linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#F59E0B" stopOpacity={0.3} /><stop offset="95%" stopColor="#F59E0B" stopOpacity={0} /></linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#1d4ed810" vertical={false} />
                                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }} />
                                            <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }} tickFormatter={(val) => `${val}$`} />
                                            <Tooltip contentStyle={{ backgroundColor: '#0A192F', border: '1px solid #1d4ed830', borderRadius: '16px' }} />
                                            <Area type="monotone" dataKey="revenue" stroke="#F59E0B" strokeWidth={3} fillOpacity={1} fill="url(#revenue)" />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            </CollapsibleSection>

                            <CollapsibleSection
                                title={t('weekly_report') || 'Rapport Hebdomadaire'}
                                icon={<TrendingUp size={16} />}
                                defaultOpen={false}
                            >
                                <WeeklyReport />
                            </CollapsibleSection>
                        </div>
                    ) : (
                        <div className="space-y-10">
                            {/* Supermarket widgets */}
                            {isMerchantInstitutionOwnerRole(user.role) && isSupermarket && (
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* Performance par Caissier */}
                                    <section className="bg-gradient-to-br from-[#112240] to-emerald-900/10 p-6 rounded-3xl border border-emerald-500/20 shadow-2xl">
                                        <h2 className="text-lg font-black text-white flex items-center gap-3 mb-5">
                                            <Monitor size={20} className="text-emerald-400" /> Performance par Caissier
                                        </h2>
                                        <a href="/dashboard/pos" className="flex items-center justify-center gap-2 w-full bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-black py-3 rounded-2xl text-xs uppercase tracking-widest border border-emerald-500/20 transition-all">
                                            Voir les sessions Multi-POS →
                                        </a>
                                    </section>
                                    {/* Alerte Stock Rayon */}
                                    <section className="bg-gradient-to-br from-[#112240] to-red-900/10 p-6 rounded-3xl border border-red-500/20 shadow-2xl">
                                        <h2 className="text-lg font-black text-white flex items-center gap-3 mb-5">
                                            <AlertCircle size={20} className="text-red-400" /> Alertes Stock Rayon
                                        </h2>
                                        {criticalProducts.length === 0 ? (
                                            <p className="text-gray-500 text-sm font-medium text-center py-4">Aucune alerte de rupture.</p>
                                        ) : (
                                            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                                {criticalProducts.slice(0, 6).map((p: any) => (
                                                    <div key={p.id} className="flex items-center justify-between bg-[#0A192F] rounded-xl px-4 py-2.5 border border-red-500/10">
                                                        <div>
                                                            <p className="text-white font-black text-xs uppercase">{p.name}</p>
                                                            {p.aisle && <p className="text-[10px] text-emerald-400 font-bold">{p.aisle}</p>}
                                                        </div>
                                                        <span className="text-red-400 font-black text-sm">{p.quantity} u.</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                </div>
                            )}

                            {isMerchantInstitutionOwnerRole(user.role) && !isSchool && !isSupermarket && (
                                <>
                                    <CollapsibleSection
                                        title={showMicrofinancePilotageDashboard ? t('mf_operations_trend') : t('sales_trend')}
                                        icon={<TrendingUp size={16} className="text-amber-400" />}
                                        defaultOpen={true}
                                    >
                                    <div className="h-[300px] w-full p-6 bg-[#0A192F]/40 rounded-3xl border border-blue-900/10">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <AreaChart data={chartData}>
                                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} />
                                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} />
                                                    <Tooltip contentStyle={{ backgroundColor: '#0A192F', border: 'none', borderRadius: '16px' }} />
                                                    <Area
                                                        type="monotone"
                                                        dataKey="ventes"
                                                        name={showMicrofinancePilotageDashboard ? t('mf_chart_operations_series') : t('total_sales')}
                                                        stroke="#F59E0B"
                                                        fillOpacity={0.2}
                                                        fill="#F59E0B"
                                                    />
                                                </AreaChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </CollapsibleSection>

                                    {showMicrofinancePilotageDashboard ? (
                                        <CollapsibleSection
                                            title={t('mf_dashboard_activity_title')}
                                            icon={<Landmark size={16} className="text-violet-400" />}
                                            defaultOpen={false}
                                        >
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                                <Link
                                                    href="/dashboard/microfinance/members"
                                                    className="flex flex-col gap-2 p-6 rounded-2xl bg-[#0A192F]/80 border border-violet-500/20 hover:border-violet-400/50 transition-colors"
                                                >
                                                    <span className="text-[10px] font-black uppercase tracking-widest text-violet-400">{t('mf_quick_members')}</span>
                                                    <span className="text-2xl font-black text-white">{stats?.mfTotalMembers ?? '—'}</span>
                                                    <span className="text-[10px] text-gray-500 font-bold">{t('see_details')} →</span>
                                                </Link>
                                                <Link
                                                    href="/dashboard/microfinance/teller"
                                                    className="flex flex-col gap-2 p-6 rounded-2xl bg-[#0A192F]/80 border border-emerald-500/20 hover:border-emerald-400/50 transition-colors"
                                                >
                                                    <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">{t('mf_quick_teller')}</span>
                                                    <span className="text-sm font-bold text-gray-300">{t('mf_new_operation_btn')}</span>
                                                    <span className="text-[10px] text-gray-500 font-bold">{t('see_details')} →</span>
                                                </Link>
                                                <Link
                                                    href="/dashboard/microfinance/loans"
                                                    className="flex flex-col gap-2 p-6 rounded-2xl bg-[#0A192F]/80 border border-amber-500/20 hover:border-amber-400/50 transition-colors"
                                                >
                                                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">{t('mf_quick_loans')}</span>
                                                    <span className="text-sm font-bold text-gray-300">{t('mf_quick_loans_sub')}</span>
                                                    <span className="text-[10px] text-gray-500 font-bold">{t('see_details')} →</span>
                                                </Link>
                                            </div>
                                        </CollapsibleSection>
                                    ) : (
                                        <CollapsibleSection
                                            title={t('top_items') || 'Top Produits & Répartition'}
                                            icon={<ShoppingBag size={16} />}
                                            defaultOpen={false}
                                        >
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                                <SalesPieChart merchantId={user.uid} />
                                                <div className="space-y-8">
                                                    <div className="bg-[#112240] p-8 rounded-3xl border border-blue-500/10 shadow-xl h-full">
                                                        <h3 className="text-white font-black text-sm uppercase tracking-widest mb-6">{t('top_items')}</h3>
                                                        <div className="space-y-4">
                                                            {topProducts.map((p, i) => (
                                                                <div key={i} className="flex items-center justify-between p-4 bg-[#0A192F] rounded-xl border border-blue-900/10">
                                                                    <span className="text-gray-300 font-bold text-xs">{p.name}</span>
                                                                    <span className="bg-blue-500/10 text-blue-400 px-3 py-1 rounded-lg text-[10px] font-black">{p.qty} {t('sold')}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </CollapsibleSection>
                                    )}

                                    {!showMicrofinancePilotageDashboard && (
                                    <CollapsibleSection
                                        title={t('pending_debts')}
                                        icon={<Wallet size={16} className="text-red-400" />}
                                        defaultOpen={false}
                                        badge={
                                            pendingDebts.length > 0
                                                ? <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold">{pendingDebts.length}</span>
                                                : undefined
                                        }
                                    >
                                        <div className="space-y-4">
                                            {pendingDebts.slice(0, 5).map((d, i) => (
                                                <div key={i} className="flex items-center justify-between p-4 bg-red-500/5 rounded-xl border border-red-500/10 group/debt">
                                                    <div>
                                                        <p className="text-white text-xs font-black">{d.clientName}</p>
                                                        <p className="text-[10px] text-gray-500">{d.invoiceNumber}</p>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <span className="text-red-400 font-black text-sm">{d.amountRemaining.toFixed(2)}$</span>
                                                        <button
                                                            onClick={() => {
                                                                setSelectedDebt(d);
                                                                setSettleAmount(d.amountRemaining.toString());
                                                            }}
                                                            className="opacity-0 group-hover/debt:opacity-100 bg-green-500/10 hover:bg-green-500 text-green-400 hover:text-white px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all"
                                                        >
                                                            Valider
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </CollapsibleSection>
                                    )}
                                </>
                            )}

                            {(user.role === 'agent' || user.role === 'director') && (
                                <CollapsibleSection
                                    title={t('recent_activities')}
                                    icon={<Wallet size={16} className="text-amber-400" />}
                                    defaultOpen={false}
                                >
                                    <div className="space-y-4">
                                        {transactions.map((tx, i) => (
                                            <div key={i} className="p-6 bg-[#0A192F] rounded-2xl border border-blue-900/10 flex items-center justify-between group hover:border-[#F59E0B]/30 transition-all">
                                                <div className="flex items-center gap-4">
                                                    <div className="w-12 h-12 bg-[#F59E0B]/10 rounded-xl flex items-center justify-center border border-[#F59E0B]/20">
                                                        <Wallet size={20} className="text-[#F59E0B]" />
                                                    </div>
                                                    <div><p className="text-white text-sm font-black uppercase tracking-tighter">{tx.type.replace('_', ' ')}</p><p className="text-[10px] text-gray-500 font-bold">{tx.timestamp?.toDate().toLocaleDateString()}</p></div>
                                                </div>
                                                <span className="text-green-500 font-black text-lg">+{tx.amount.toFixed(2)}$</span>
                                            </div>
                                        ))}
                                    </div>
                                </CollapsibleSection>
                            )}
                            {user.role?.toLowerCase() === 'director' && <WeeklyReport cityFilter={user.assignedCity} />}
                            
                            {isSchool && !isMerchantInstitutionOwnerRole(user.role) && !['staff', 'agent'].includes(user.role as string) && (
                                <section className="bg-gradient-to-br from-[#112240] to-blue-900/10 p-12 rounded-[3rem] border border-blue-500/20 text-center animate-in zoom-in-95 duration-700 shadow-2xl">
                                    <div className="w-24 h-24 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-blue-500/20 shadow-inner">
                                        {user.role === 'Enseignant' ? <BookOpen size={48} className="text-blue-400" /> : 
                                         ['Surveillant', 'Gardien de sécurité'].includes(user.role as string) ? <ShieldCheck size={48} className="text-blue-400" /> :
                                         <Users size={48} className="text-blue-400" />}
                                    </div>
                                    <h2 className="text-4xl font-black text-white uppercase tracking-tighter mb-4">{t('welcome')}, {user.name}</h2>
                                    
                                    {user.role === 'Enseignant' && (
                                        <>
                                            <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-xs mb-10">Session Enseignant : Prêt pour l'encadrement de votre classe</p>
                                            <button
                                                onClick={() => router.push('/dashboard/school/bulletins')}
                                                className="bg-blue-600 hover:bg-blue-500 text-white font-black px-12 py-6 rounded-3xl transition-all transform active:scale-95 shadow-[0_20px_50px_rgba(37,99,235,0.3)] flex items-center justify-center gap-4 mx-auto text-xl uppercase tracking-widest"
                                            >
                                                <GraduationCap size={28} />
                                                Gérer ma classe
                                            </button>
                                        </>
                                    )}

                                    {['Surveillant', 'Gardien de sécurité'].includes(user.role as string) && (
                                        <>
                                            <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-xs mb-10">Session Sécurité : Contrôle des accès et présences</p>
                                            <button
                                                onClick={() => router.push('/dashboard/school/scanner')}
                                                className="bg-blue-600 hover:bg-blue-500 text-white font-black px-12 py-6 rounded-3xl transition-all transform active:scale-95 shadow-[0_20px_50px_rgba(37,99,235,0.3)] flex items-center justify-center gap-4 mx-auto text-xl uppercase tracking-widest"
                                            >
                                                <Smartphone size={28} />
                                                Ouvrir le Scanner
                                            </button>
                                        </>
                                    )}

                                    {['Comptable', 'Intendant'].includes(user.role as string) && (
                                        <>
                                            <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-xs mb-10">Session Financière : Gestion des frais scolaires</p>
                                            <button
                                                onClick={() => router.push('/dashboard/school/frais-scolaires')}
                                                className="bg-blue-600 hover:bg-blue-500 text-white font-black px-12 py-6 rounded-3xl transition-all transform active:scale-95 shadow-[0_20px_50px_rgba(37,99,235,0.3)] flex items-center justify-center gap-4 mx-auto text-xl uppercase tracking-widest"
                                            >
                                                <Banknote size={28} />
                                                Gérer les frais
                                            </button>
                                        </>
                                    )}

                                    {!['Enseignant', 'Surveillant', 'Gardien de sécurité', 'Comptable', 'Intendant'].includes(user.role as string) && (
                                        <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-xs mb-10">Session Administration : Prêt pour la gestion scolaire</p>
                                    )}
                                </section>
                            )}
                        </div>
                    )}
                </div>

                {/* Secondary Area (Sidebar Info) */}
                <div className="space-y-8">
                    {/* Internal Wallet Card (NEW) */}
                    {(user.role === 'agent' || user.role === 'director' || isCEO) && (
                        <WalletCard
                            balance={user.solde_actuel || 0}
                            isLoading={authLoading}
                        />
                    )}

                    {!isCEO && user.role !== 'staff' && (
                        <div className="bg-[#112240] p-8 rounded-[2.5rem] border border-blue-500/10 shadow-2xl relative overflow-hidden group">
                            <div className="flex items-center gap-4 mb-6">
                                <div className="w-12 h-12 bg-blue-500/10 rounded-2xl flex items-center justify-center border border-blue-500/20">
                                    <ShieldCheck className="text-blue-400" size={24} />
                                </div>
                                <h3 className="text-white font-black text-sm tracking-tight uppercase">{t('support_help')}</h3>
                            </div>
                            <p className="text-gray-400 text-xs font-bold uppercase tracking-widest leading-relaxed mb-6">{t('need_help')}</p>
                            <button className="w-full py-4 bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[10px] font-black uppercase tracking-[0.2em] rounded-2xl transition-all">{t('consult_guide')}</button>
                        </div>
                    )}
                </div>
            </div>

            {showSuccessToast && (
                <div className={`fixed top-20 right-8 z-[100] ${toastInfo.color} text-white px-6 py-4 rounded-2xl shadow-2xl animate-in slide-in-from-right-8 duration-500 flex items-center gap-3 border border-white/10`}>
                    <CheckCircle size={20} />
                    <div>
                        <p className="font-black text-sm">{toastInfo.title}</p>
                        <p className="text-[10px] font-bold opacity-90 uppercase tracking-widest">{toastInfo.msg}</p>
                    </div>
                </div>
            )}

            {isSaleModalOpen && (
                <NewSaleModal
                    onClose={() => setIsSaleModalOpen(false)}
                    merchantId={isMerchantInstitutionOwnerRole(user.role) ? user.uid : (user.merchantId || '')}
                    onSuccess={async (saleData, alertMsg?: string) => {
                        setIsSaleModalOpen(false);
                        setLastSale(saleData);
                        setIsReceiptModalOpen(true);
                        setToastInfo(alertMsg
                            ? { title: "Stock Critique", msg: alertMsg, color: "bg-orange-500" }
                            : { title: "Action réussie !", msg: "Vente enregistrée en stock.", color: "bg-green-500" }
                        );
                        setShowSuccessToast(true);
                        setTimeout(() => setShowSuccessToast(false), 5000);
                        await fetchStats(user);
                    }}
                />
            )}

            {isReceiptModalOpen && (
                <ReceiptModal
                    businessName={user.businessName || shopName}
                    sale={lastSale}
                    onClose={() => setIsReceiptModalOpen(false)}
                />
            )}

            {isClosingReportOpen && stats && (
                <ClosingReportModal
                    onClose={() => setIsClosingReportOpen(false)}
                    stats={{
                        ventesJour: stats.ventesJour || 0,
                        cashJour: stats.cashJour || 0,
                        creditJour: stats.creditJour || 0,
                    }}
                    criticalProducts={criticalProducts}
                    topProducts={todayTopProducts}
                />
            )}

            {selectedDebt && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-[#0A192F]/90 backdrop-blur-md">
                    <div className="bg-[#112240] w-full max-w-md rounded-[2.5rem] border border-blue-900/30 shadow-2xl overflow-hidden p-8 space-y-6">
                        <div className="flex items-center gap-4 mb-2">
                            <div className="p-3 bg-green-500/10 rounded-2xl border border-green-500/20">
                                <CheckCircle className="text-green-400" size={24} />
                            </div>
                            <div>
                                <h2 className="text-xl font-black text-white uppercase tracking-tighter">Recouvrement</h2>
                                <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Client: {selectedDebt.clientName}</p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <LocalCurrencyAmountInputs
                                    usdString={settleAmount}
                                    onUsdStringChange={setSettleAmount}
                                    className="[&_label]:text-gray-400"
                                    usdHint={
                                        <span className="text-gray-500">
                                            Reste à payer total : <b>{selectedDebt.amountRemaining.toFixed(2)} $</b>
                                        </span>
                                    }
                                />
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Mode de Versement</label>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        onClick={() => setSettleMethod('cash')}
                                        className={`py-4 rounded-2xl font-black uppercase text-[10px] tracking-widest border transition-all ${settleMethod === 'cash' ? 'bg-green-500 border-green-500 text-white shadow-lg' : 'bg-[#0A192F] border-blue-900/30 text-gray-500'}`}
                                    >
                                        Espèces (571)
                                    </button>
                                    <button
                                        onClick={() => setSettleMethod('bank')}
                                        className={`py-4 rounded-2xl font-black uppercase text-[10px] tracking-widest border transition-all ${settleMethod === 'bank' ? 'bg-blue-500 border-blue-500 text-white shadow-lg' : 'bg-[#0A192F] border-blue-900/30 text-gray-500'}`}
                                    >
                                        Banque (521)
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-4 pt-4">
                            <button onClick={() => setSelectedDebt(null)} className="flex-1 py-4 text-gray-500 font-bold uppercase text-[10px] tracking-widest hover:text-white transition-colors">Annuler</button>
                            <button
                                disabled={isSettling || !settleAmount || parseFloat(settleAmount) <= 0}
                                onClick={async () => {
                                    setIsSettling(true);
                                    try {
                                        await settleSaleDebt(selectedDebt.id, user.uid, parseFloat(settleAmount), settleMethod);
                                        setToastInfo({ title: "Paiement validé !", msg: "Journal OHADA mis à jour.", color: "bg-green-500" });
                                        setShowSuccessToast(true);
                                        setSelectedDebt(null);
                                        setTimeout(() => setShowSuccessToast(false), 3000);
                                        await fetchStats(authProfile!);
                                    } catch (err: any) {
                                        alert(err.message);
                                    } finally {
                                        setIsSettling(false);
                                    }
                                }}
                                className="flex-1 py-4 bg-green-500 text-white font-black rounded-2xl uppercase text-[10px] tracking-widest shadow-lg shadow-green-500/20 hover:bg-green-400 transition-all active:scale-95 disabled:opacity-50"
                            >
                                {isSettling ? <Loader2 className="animate-spin mx-auto" size={16} /> : "Confirmer"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {user.role === 'staff' && (
                <style jsx global>{`
                    .lg\\:col-span-2, .lg\\:grid-cols-3 > div:last-child {
                        display: none !important;
                    }
                `}</style>
            )}
        </div>
    );
}

function StatCard({ title, value, color, icon, trend, isGold }: { title: string, value: string | number, color: string, icon: any, trend?: string, isGold?: boolean }) {
    return (
        <div className={`bg-[#112240] p-8 rounded-3xl border ${color} border-l-[6px] shadow-2xl hover:translate-y-[-6px] transition-all duration-500 group relative overflow-hidden`}>
            <div className="absolute top-0 right-0 p-8 opacity-[0.03] scale-[2] pointer-events-none group-hover:scale-[2.2] transition-transform duration-700">
                {icon}
            </div>
            <div className="flex justify-between items-start relative z-10">
                <div>
                    <p className="text-[#E0E0E0] text-[10px] font-black uppercase tracking-[0.2em] mb-3 leading-none opacity-80">{title || 'Statistique'}</p>
                    <h3 className={`text-4xl font-black ${isGold ? 'text-[#F59E0B]' : 'text-[#FFFFFF]'} tracking-tighter leading-none`}>{value ?? 0}</h3>
                </div>
                <div className={`p-3 bg-[#0A192F] rounded-2xl ${isGold ? 'text-[#F59E0B]' : 'text-gray-300'} border border-blue-900/30 group-hover:border-[#F59E0B]/40 transition-colors shadow-inner`}>
                    {icon}
                </div>
            </div>
            {trend && (
                <div className="mt-10 flex items-center gap-2 relative z-10 animate-in fade-in slide-in-from-left-2 duration-700">
                    <div className={`flex items-center text-[10px] ${isGold ? 'text-[#F59E0B] bg-[#F59E0B]/10 border-[#F59E0B]/20' : 'text-[#14B8A6] bg-[#14B8A6]/10 border-[#14B8A6]/20'} font-black px-3 py-1.5 rounded-xl border`}>
                        <ArrowUpRight size={14} className="mr-1" />
                        <span>{trend}</span>
                    </div>
                    <span className="text-[9px] text-[#E0E0E0]/60 font-bold uppercase tracking-widest">Live</span>
                </div>
            )}
        </div>
    );
}

function HelpLink({ title }: { title: string }) {
    return (
        <a href="#" className="flex items-center justify-between group py-1">
            <span className="text-gray-400 group-hover:text-white font-bold transition-colors text-sm">{title}</span>
            <div className="w-8 h-8 rounded-lg bg-blue-900/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all group-hover:translate-x-1">
                <ArrowUpRight size={16} className="text-[#FF8C00]" />
            </div>
        </a>
    );
}