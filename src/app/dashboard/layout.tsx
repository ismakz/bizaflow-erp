'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import Sidebar from '@/components/layout/sidebar';
import { auth, touchMicrofinanceLastActive } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import {
    Bell,
    Search,
    User,
    Sun,
    Moon,
    AlertTriangle,
    CreditCard,
    ArrowRight,
    Globe,
    Menu,
    Landmark,
    LogOut,
} from 'lucide-react';
import { useState } from 'react';
import WaitingPage from '@/components/dashboard/WaitingPage';
import PWAGuide from '@/components/dashboard/PWAGuide';
import { PWABanner } from "@/components/dashboard/PWABanner";
import SchoolWaitingPage from '@/components/dashboard/SchoolWaitingPage';
import { useTranslation } from '@/lib/i18n-context';
import LanguageSelector from '@/components/LanguageSelector';
import ThemeSwitcher from '@/components/dashboard/ThemeSwitcher';
import { useTheme } from '@/lib/theme-context';

import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import CallListener from '@/components/dashboard/CallListener';
import { initOfflineQueueReplay } from '@/lib/offline-queue';
import { isAvecCommerceUser, isDashboardPathAllowedForAvecCommerceUser } from '@/lib/dashboard-modules';
import {
    getDashboardHeaderRoleLabel,
    getDashboardWorkspaceFallbackLabel,
} from '@/lib/dashboard-role-labels';
import {
    isMicrofinanceDashboardPathAllowed,
    isMicrofinanceMemberPortalUser,
    isMicrofinancePlanUser,
} from '@/lib/microfinance-rbac';
import { ExchangeRateProvider } from '@/lib/exchange-rate-context';
import ExchangeRateManager from '@/components/dashboard/ExchangeRateManager';

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const { user, loading, profile, tenantData, employerName, isMerchantApproved, isAbonnementActif } = useAuth();
    const { appearance } = useTheme();
    const router = useRouter();
    const pathname = usePathname();
    const { t } = useTranslation();
    const [showForceLogin, setShowForceLogin] = useState(false);
    const [schoolTheme, setSchoolTheme] = useState<{ primaryColor: string; secondaryColor: string }>({
        primaryColor: "#0A192F",
        secondaryColor: "#F59E0B",
    });

    // Initialize offline queue replay when the app is mounted
    useEffect(() => {
        const cleanup = initOfflineQueueReplay();
        return cleanup;
    }, []);

    // 3s timeout for infinite loading
    useEffect(() => {
        if (loading || !profile) {
            const timer = setTimeout(() => {
                setShowForceLogin(true);
            }, 3000);
            return () => clearTimeout(timer);
        } else {
            setShowForceLogin(false);
        }
    }, [loading, profile]);

    // FORCE RESET AGENT ycMNMbnASHW2OIsfW7Y1 (One-time)
    useEffect(() => {
        if (user?.uid === 'ycMNMbnASHW2OIsfW7Y1' && !localStorage.getItem('agent_reset_v3')) {
            const resetAgent = async () => {
                try {
                    const agentRef = doc(db, 'users', 'ycMNMbnASHW2OIsfW7Y1');
                    await updateDoc(agentRef, {
                        solde_actuel: 0.00,
                        balance: 0.00,
                        gains_totaux: 0.20 // For LAVIE and KAKULE
                    });
                    localStorage.setItem('agent_reset_v3', 'done');
                    window.location.reload();
                } catch (e) {
                    // Silent fail
                }
            };
            resetAgent();
        }
    }, [user]);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    useEffect(() => {
        if (!loading && !user) {
            router.push('/login');
        }
    }, [user, loading, router]);

    useEffect(() => {
        if (!profile || typeof document === 'undefined') return;
        const root = document.documentElement;
        const p = profile.merchantBrandPrimaryColor?.trim();
        const a = profile.merchantBrandAccentColor?.trim();
        if (p && /^#[0-9A-Fa-f]{6}$/.test(p)) root.style.setProperty('--merchant-primary', p);
        else root.style.removeProperty('--merchant-primary');
        if (a && /^#[0-9A-Fa-f]{6}$/.test(a)) root.style.setProperty('--merchant-accent', a);
        else root.style.removeProperty('--merchant-accent');
    }, [profile?.merchantBrandPrimaryColor, profile?.merchantBrandAccentColor]);

    useEffect(() => {
        if (loading || !profile) return;
        if (!isAvecCommerceUser(profile)) return;
        if (!pathname.startsWith('/dashboard')) return;
        if (isDashboardPathAllowedForAvecCommerceUser(pathname)) return;
        router.replace('/dashboard');
    }, [profile, pathname, loading, router]);

    useEffect(() => {
        if (loading || !profile) return;
        if (!isMicrofinanceMemberPortalUser(profile)) return;
        if (!pathname.startsWith('/dashboard')) return;
        const allowed =
            pathname.startsWith('/dashboard/microfinance/member')
            || pathname.startsWith('/dashboard/profile');
        if (!allowed) {
            router.replace('/dashboard/microfinance/member');
        }
    }, [profile, pathname, loading, router]);

    useEffect(() => {
        if (loading || !profile) return;
        if ((profile.role || '').toLowerCase() !== 'employee') return;
        if (!pathname.startsWith('/dashboard')) return;
        const allowed =
            pathname.startsWith('/dashboard/my-space') || pathname.startsWith('/dashboard/profile');
        if (!allowed) {
            router.replace('/dashboard/my-space');
        }
    }, [profile, pathname, loading, router]);

    useEffect(() => {
        if (loading || !profile) return;
        if (!pathname.startsWith('/dashboard/microfinance')) return;
        if (isMicrofinanceMemberPortalUser(profile)) {
            if (!pathname.startsWith('/dashboard/microfinance/member')) {
                router.replace('/dashboard/microfinance/member');
            }
            return;
        }
        if (!isMicrofinancePlanUser(profile)) {
            router.replace('/dashboard');
            return;
        }
        if (!isMicrofinanceDashboardPathAllowed(profile, pathname)) {
            router.replace('/dashboard/microfinance');
        }
    }, [profile, pathname, loading, router]);

    useEffect(() => {
        if (loading || !user || !profile) return;
        if (!pathname.startsWith('/dashboard/microfinance')) return;
        if (!isMicrofinancePlanUser(profile) && !isMicrofinanceMemberPortalUser(profile)) return;
        const key = 'mf_last_activity_ping';
        const now = Date.now();
        const prev = typeof window !== 'undefined' ? Number(sessionStorage.getItem(key) || '0') : 0;
        if (now - prev < 5 * 60 * 1000) return;
        if (typeof window !== 'undefined') sessionStorage.setItem(key, String(now));
        touchMicrofinanceLastActive(user.uid);
    }, [loading, user, profile, pathname]);

    useEffect(() => {
        const loadSchoolTheme = async () => {
            const schoolId = (profile as any)?.schoolId || profile?.uid;
            const roleLC = (profile?.role || "").toLowerCase();
            const isSchoolProfile =
                profile?.businessType === "school" ||
                ["admin_ecole", "enseignant", "titulaire", "surveillant", "comptable", "secrétaire", "directeur", "proviseur adjoint"].includes(roleLC);
            if (!schoolId || !isSchoolProfile) {
                setSchoolTheme({ primaryColor: "#0A192F", secondaryColor: "#F59E0B" });
                return;
            }
            try {
                const snap = await getDoc(doc(db, "schools", schoolId));
                const data = snap.exists() ? (snap.data() as any) : {};
                setSchoolTheme({
                    primaryColor: data?.primaryColor || "#0A192F",
                    secondaryColor: data?.secondaryColor || "#F59E0B",
                });
            } catch {
                setSchoolTheme({ primaryColor: "#0A192F", secondaryColor: "#F59E0B" });
            }
        };
        if (profile) loadSchoolTheme();
    }, [profile]);

    // FORCE REDIRECTION POUR ENSEIGNANT ET ROLES SCOLAIRES
    useEffect(() => {
        if (!loading && profile) {
            const roleLC = profile.role?.toLowerCase() || '';
            const isStrictSchoolRole = ['enseignant', 'titulaire', 'préfet des études', 'coordinateur'].includes(roleLC);
            if (isStrictSchoolRole && pathname === '/dashboard') {
                router.replace('/dashboard/school/bulletins'); // Use replace to prevent back navigation loop
            } else if (['surveillant', 'gardien de sécurité'].includes(roleLC) && pathname === '/dashboard') {
                router.replace('/dashboard/school/scanner');
            } else if (['comptable', 'secrétaire', 'secretaire'].includes(roleLC) && pathname === '/dashboard') {
                router.replace('/dashboard/school/frais-scolaires');
            }
        }
    }, [profile, pathname, loading, router]);

    // Full screen loader only if we have NO user yet (initial auth check) OR NO profile yet
    // Added 3s timeout escape hatch
    if ((loading && !user) || (!profile && !showForceLogin && user)) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-transparent">
                <div className="flex flex-col items-center gap-8">
                    <div className="relative">
                        <img
                            src={appearance.branding?.backendLogo || appearance.branding?.frontendLogo || "/logo_final_complet.png"}
                            alt="Logo"
                            style={{
                                height: appearance.branding?.backendLogoHeight ? `${appearance.branding.backendLogoHeight}px` : '60px',
                                width: appearance.branding?.backendLogoWidth ? `${appearance.branding.backendLogoWidth}px` : 'auto'
                            }}
                            className="object-contain animate-pulse"
                        />
                    </div>
                    <div className="flex flex-col items-center text-center">
                        <h2 className="text-[#FF8C00] font-black tracking-tighter text-2xl uppercase">{employerName || tenantData?.name || 'BIZAFLOW'}</h2>
                        <div className="h-0.5 w-12 bg-blue-500/20 my-2 rounded-full"></div>
                        <p className="text-gray-400 text-[10px] font-black uppercase tracking-[0.3em]">{t('secure_init')}</p>
                    </div>
                </div>
            </div>
        );
    }
    
    // IF stuck for more than 3s but user exists, force show layout with a warning
    if (showForceLogin && !profile && user) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-transparent">
                <div className="flex flex-col items-center gap-8 text-center glass-card p-10 rounded-[20px] border border-white/[0.08] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]">
                    <AlertTriangle size={48} className="text-[#FF8C00] animate-bounce" />
                    <div>
                        <h2 className="text-white font-black text-xl mb-2 uppercase tracking-tight">Connexion Lente</h2>
                        <p className="text-gray-400 text-sm mb-6 max-w-sm">
                            La synchronisation de votre profil prend plus de temps que prévu en raison de la connexion réseau.
                        </p>
                        
                        <div className="flex flex-col gap-3">
                            <button
                                onClick={() => window.location.reload()}
                                className="bg-[#FF8C00] hover:bg-orange-600 text-white px-8 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all shadow-lg shadow-orange-500/20"
                            >
                                Recharger la page
                            </button>
                            <button
                                onClick={() => {
                                    signOut(auth).then(() => {
                                        router.push('/login');
                                    });
                                }}
                                className="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 px-6 py-2.5 rounded-[20px] text-xs font-black uppercase tracking-widest transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.02] mt-2"
                            >
                                Déconnexion
                            </button>
                        </div>
                    </div>
                </div>
            </div>
         );
    } else if (showForceLogin && !user) {
         return (
             <div className="min-h-screen flex items-center justify-center bg-transparent">
                <div className="flex flex-col items-center gap-8 text-center">
                    <AlertTriangle size={48} className="text-[#FF8C00]" />
                    <div>
                        <h2 className="text-white font-bold mb-2">Délai dépassé</h2>
                        <p className="text-gray-400 text-sm mb-6">La synchronisation prend plus de temps que prévu.</p>
                        
                        <div className="flex flex-col gap-3">
                            <button
                                onClick={() => window.location.reload()}
                                className="bg-[#FF8C00] hover:bg-orange-600 text-white px-6 py-2.5 rounded-[20px] text-xs font-black uppercase tracking-widest transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] shadow-[0_0_15px_rgba(249,115,22,0.3)] hover:scale-[1.03]"
                            >
                                Rafraîchir la page
                            </button>
                            <button
                                onClick={() => {
                                    signOut(auth).then(() => {
                                        router.push('/login');
                                    });
                                }}
                                className="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 px-6 py-2.5 rounded-[20px] text-xs font-black uppercase tracking-widest transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.02]"
                            >
                                Déconnexion
                            </button>
                        </div>
                    </div>
                </div>
            </div>
         );
    }

    // If still loading profile but we have the user, we can still show the layout shell
    // This allows branding to appear faster
    const isAuthenticating = loading && user;

    if (!user && !loading) return null;

    const isSchoolRoleLayout = ['enseignant', 'surveillant', 'comptable', 'secrétaire', 'directeur', 'proviseur adjoint', 'préfet des études', 'coordinateur', 'gardien de sécurité', 'bibliothécaire', 'laborantin', 'agent de maintenance'].includes(profile?.role?.toLowerCase() || '');
    const isSchool = profile?.businessType === 'school' || isSchoolRoleLayout;

    if (!isAbonnementActif && profile?.role === 'merchant') {
        if (isSchool) {
            return <SchoolWaitingPage />;
        }
        return <WaitingPage />;
    }

    // Simplified layout for AVEC members
    if (profile?.role === 'member') {
        return (
            <ExchangeRateProvider>
                <div className="flex h-screen overflow-hidden bg-transparent text-white">
                    <main className="flex-1 overflow-y-auto">
                        {children}
                    </main>
                </div>
            </ExchangeRateProvider>
        );
    }

    if (isMicrofinanceMemberPortalUser(profile)) {
        return (
            <ExchangeRateProvider>
                <div className="flex h-screen overflow-hidden bg-slate-950 text-white">
                    <aside className="w-56 shrink-0 border-r border-white/10 flex flex-col py-6 px-3 gap-1 bg-slate-900/80">
                        <p className="px-3 text-[10px] font-black text-emerald-500/90 uppercase tracking-widest mb-2">
                            Bizaflow MF
                        </p>
                        <Link
                            href="/dashboard/microfinance/member"
                            className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                                pathname.startsWith('/dashboard/microfinance/member')
                                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                                    : 'text-slate-400 hover:bg-white/5 hover:text-white border border-transparent'
                            }`}
                        >
                            <Landmark className="w-4 h-4 shrink-0" />
                            Mon compte
                        </Link>
                        <Link
                            href="/dashboard/profile"
                            className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                                pathname.startsWith('/dashboard/profile')
                                    ? 'bg-white/10 text-white border border-white/10'
                                    : 'text-slate-400 hover:bg-white/5 hover:text-white border border-transparent'
                            }`}
                        >
                            <User className="w-4 h-4 shrink-0" />
                            Profil
                        </Link>
                        <button
                            type="button"
                            onClick={() => void signOut(auth).then(() => router.push('/login'))}
                            className="mt-auto flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-rose-400 hover:bg-rose-500/10 border border-transparent"
                        >
                            <LogOut className="w-4 h-4 shrink-0" />
                            Déconnexion
                        </button>
                    </aside>
                    <main className="flex-1 overflow-y-auto min-h-0">{children}</main>
                </div>
            </ExchangeRateProvider>
        );
    }

    return (
        <ExchangeRateProvider>
        <div
            className="flex h-screen overflow-hidden bg-transparent text-white"
            style={
                {
                    "--school-primary": schoolTheme.primaryColor,
                    "--school-secondary": schoolTheme.secondaryColor,
                } as React.CSSProperties
            }
        >
            <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

            <div className="flex-1 flex flex-col min-w-0 h-full relative">
                {/* Topbar */}
                <header className="h-16 bg-slate-900/35 border-b border-white/[0.05] flex items-center justify-between px-6 sticky top-0 z-40 backdrop-blur-2xl shadow-[0_10px_30px_-10px_rgba(0,0,0,0.4)] transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => setIsSidebarOpen(true)}
                            className="p-2 text-gray-400 hover:bg-white/5 rounded-xl md:hidden transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.03]"
                        >
                            <Menu size={24} />
                        </button>
                        <h2 className="text-lg font-black text-[#FF8C00] hidden md:block italic tracking-tighter uppercase">
                            {employerName || tenantData?.name || 'BIZAFLOW'}
                        </h2>
                    </div>

                    <div className="flex items-center gap-4 ml-auto">
                        <div className="relative hidden sm:block">
                            <input
                                type="text"
                                placeholder={t('search_placeholder')}
                                className="pl-10 pr-4 py-2 bg-[#0A192F] border border-white/[0.08] rounded-[20px] text-sm focus:outline-none focus:ring-2 focus:ring-orange-500/25 w-64 text-white font-bold transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
                            />
                            <Search className="absolute left-3 top-2.5 text-gray-500" size={16} />
                        </div>

                        <LanguageSelector />

                        <ExchangeRateManager />

                        <ThemeSwitcher />

                        {profile && isAvecCommerceUser(profile) && (
                            <Link
                                href="/dashboard/subscription"
                                title={t("subscription_title")}
                                className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-amber-300 bg-amber-500/10 border border-amber-500/25 hover:bg-amber-500/15 transition-all shrink-0"
                            >
                                <CreditCard size={14} className="shrink-0" />
                                <span className="max-[400px]:sr-only">{t("subscription_title")}</span>
                            </Link>
                        )}

                        <button className="p-2 text-gray-400 hover:bg-white/5 rounded-xl relative transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.03]">
                            <Bell size={20} />
                            <span className="absolute top-2 right-2 w-2 h-2 bg-orange-500 rounded-full border-2 border-slate-900/80 shadow-[0_0_10px_rgba(249,115,22,0.5)]"></span>
                        </button>

                        <Link href="/dashboard/profile" className="flex items-center gap-3 pl-4 border-l border-white/[0.05] hover:opacity-90 transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.02]">
                            <div className="text-right hidden sm:block">
                                <p className="text-xs font-black text-white truncate max-w-[200px] uppercase tracking-tight">
                                    {employerName ||
                                        profile?.businessName ||
                                        getDashboardWorkspaceFallbackLabel(profile, t)}
                                </p>
                                <p className="text-[9px] text-[#FF8C00] uppercase font-black tracking-widest mt-0.5">
                                    {getDashboardHeaderRoleLabel(profile, t)}
                                </p>
                            </div>
                            <div className="w-10 h-10 bg-gradient-to-br from-orange-500 to-orange-600 text-white rounded-[20px] flex items-center justify-center font-black shadow-[0_0_15px_rgba(249,115,22,0.35)] uppercase transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]">
                                {(employerName || profile?.businessName || profile?.name || 'B').charAt(0)}
                            </div>
                        </Link>
                    </div>
                </header>

                {/* Subscription / Approval Alert */}
                {/* Subscription / Approval Alert for Merchants/Staff only - Exclusion for Agent, Director, CEO */}
                {['merchant', 'staff'].includes(profile?.role?.toLowerCase() || '') &&
                    !['agent', 'director', 'ceo'].includes(profile?.role?.toLowerCase() || '') &&
                    !isSchool &&
                    (!isMerchantApproved || profile?.subscriptionStatus !== 'active' || profile?.paymentStatus === 'pending') && (
                        <div className={`${profile?.paymentStatus === 'pending' ? 'bg-[#FF8C00]' : 'bg-red-600'} text-white px-6 py-4 flex flex-col md:flex-row items-center justify-between gap-4 animate-in slide-in-from-top duration-500 shadow-2xl relative z-30`}>
                            <div className="flex items-center gap-4">
                                <div className="bg-white/20 p-2 rounded-xl border border-white/30 animate-pulse">
                                    <AlertTriangle size={20} className="text-white" />
                                </div>
                                <div>
                                    <p className="text-sm font-black uppercase tracking-tight italic">
                                        {profile?.paymentStatus === 'pending' ? t('payment_verifying') : (!isMerchantApproved ? t('account_pending') : t('subscription_suspended'))}
                                    </p>
                                    <p className="text-[10px] font-bold opacity-90 uppercase tracking-widest mt-0.5">
                                        {profile?.paymentStatus === 'pending'
                                            ? t('payment_pending_msg')
                                            : (!isMerchantApproved
                                                ? t('account_pending_msg')
                                                : t('subscription_suspended_msg'))}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="text-[10px] font-black uppercase bg-black/20 px-3 py-1 rounded-lg border border-white/10">
                                    {profile?.paymentStatus === 'pending' ? t('validation_time') : t('contact_agency')}
                                </div>
                                {profile?.role === 'merchant' && profile?.paymentStatus !== 'pending' && (
                                    <button
                                        className="bg-white text-red-600 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 hover:bg-white/90 transition-all border border-white active:scale-95 whitespace-nowrap"
                                        onClick={() => window.location.href = '/dashboard/subscription'}
                                    >
                                        <CreditCard size={14} />
                                        {t('regularize')} ({profile.monthlySubscriptionAmount || profile.totalDue || 100}.00$)
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                {/* Agent Commission Summary Bar (Teal & Gold) */}
                {profile?.role === 'agent' && isMerchantApproved && (
                    <div className="bg-gradient-to-r from-[#112240] to-[#0A192F] text-white px-6 py-3 flex items-center justify-between border-b border-blue-500/20 animate-in fade-in duration-500 shadow-xl relative z-30">
                        <div className="flex items-center gap-4">
                            <div className="bg-[#FF8C00]/20 p-2 rounded-xl border border-[#FF8C00]/30 shadow-[0_0_15px_rgba(255,140,0,0.1)]">
                                <CreditCard size={18} className="text-[#FF8C00]" />
                            </div>
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#FF8C00]">{t('referral_gains')}</p>
                                <p className="text-lg font-black text-white tracking-tighter italic">
                                    {(profile?.gains_totaux || 0).toFixed(2)}$ <span className="text-[10px] text-gray-500 not-italic font-bold ml-1 uppercase tracking-widest">{t('accumulated')}</span>
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-6">
                            <div className="text-right hidden sm:block">
                                <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mb-0.5">{t('current_balance')}</p>
                                <p className="text-sm font-black text-green-500">{(profile?.solde_actuel || 0).toFixed(2)}$</p>
                            </div>
                            <button
                                onClick={() => router.push('/dashboard')}
                                className="bg-[#FF8C00] hover:bg-orange-600 text-white px-5 py-2 rounded-xl text-[9px] font-black uppercase tracking-[0.2em] transition-all shadow-lg active:scale-95"
                            >
                                {t('see_details')}
                            </button>
                        </div>
                    </div>
                )}

                {/* Legacy Subscription Alert (Removed in favor of unified banner above) */}

                {/* Content */}
                <main className="p-4 md:p-6 flex-1 overflow-y-auto">
                    {children}
                </main>
                <PWAGuide />
                <PWABanner />
                <CallListener currentUser={user} />
            </div>
        </div>
        </ExchangeRateProvider>
    );
}
