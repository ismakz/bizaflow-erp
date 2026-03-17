'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import Sidebar from '@/components/layout/sidebar';
import { auth } from '@/lib/firebase';
import { signOut } from 'firebase/auth';
import { Bell, Search, User, Sun, Moon, AlertTriangle, CreditCard, ArrowRight, Globe, Menu } from 'lucide-react';
import { useState } from 'react';
import WaitingPage from '@/components/dashboard/WaitingPage';
import PWAGuide from '@/components/dashboard/PWAGuide';
import { PWABanner } from "@/components/dashboard/PWABanner";
import SchoolWaitingPage from '@/components/dashboard/SchoolWaitingPage';
import { useTranslation } from '@/lib/i18n-context';
import LanguageSelector from '@/components/LanguageSelector';
import ThemeSwitcher from '@/components/dashboard/ThemeSwitcher';
import { useTheme } from '@/lib/theme-context';

import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import CallListener from '@/components/dashboard/CallListener';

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

    // FORCE REDIRECTION POUR ENSEIGNANT ET ROLES SCOLAIRES
    useEffect(() => {
        if (!loading && profile) {
            const roleLC = profile.role?.toLowerCase() || '';
            const isStrictSchoolRole = ['enseignant', 'titulaire', 'préfet des études', 'coordinateur'].includes(roleLC);
            if (isStrictSchoolRole && pathname === '/dashboard') {
                router.replace('/dashboard/bulletins'); // Use replace to prevent back navigation loop
            } else if (['surveillant', 'gardien de sécurité'].includes(roleLC) && pathname === '/dashboard') {
                router.replace('/dashboard/scan-qr');
            } else if (['comptable', 'secrétaire'].includes(roleLC) && pathname === '/dashboard') {
                router.replace('/dashboard/frais-scolaires');
            }
        }
    }, [profile, pathname, loading, router]);

    // HARD GUARD: never allow school profiles to land on commercial sales pages
    useEffect(() => {
        if (!loading && profile) {
            const roleLC = profile.role?.toLowerCase() || "";
            const isSchoolRoleLayout = ['enseignant', 'surveillant', 'comptable', 'secrétaire', 'directeur', 'proviseur adjoint', 'préfet des études', 'coordinateur', 'gardien de sécurité', 'bibliothécaire', 'laborantin', 'agent de maintenance'].includes(roleLC);
            const isSchool = profile.businessType === "school" || isSchoolRoleLayout || !!(profile as any).schoolId;
            if (isSchool && pathname?.startsWith("/dashboard/sales")) {
                router.replace("/dashboard");
            }
        }
    }, [loading, profile, pathname, router]);

    // Full screen loader only if we have NO user yet (initial auth check) OR NO profile yet
    // Added 3s timeout escape hatch
    if ((loading && !user) || (!profile && !showForceLogin && user)) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-[#0A192F]">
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
            <div className="min-h-screen flex items-center justify-center bg-[#0A192F]">
                <div className="flex flex-col items-center gap-8 text-center bg-[#112240] p-10 rounded-2xl border border-blue-500/30 shadow-2xl">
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
                                className="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all mt-2"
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
             <div className="min-h-screen flex items-center justify-center bg-[#0A192F]">
                <div className="flex flex-col items-center gap-8 text-center">
                    <AlertTriangle size={48} className="text-[#FF8C00]" />
                    <div>
                        <h2 className="text-white font-bold mb-2">Délai dépassé</h2>
                        <p className="text-gray-400 text-sm mb-6">La synchronisation prend plus de temps que prévu.</p>
                        
                        <div className="flex flex-col gap-3">
                            <button
                                onClick={() => window.location.reload()}
                                className="bg-[#FF8C00] hover:bg-orange-600 text-white px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
                            >
                                Rafraîchir la page
                            </button>
                            <button
                                onClick={() => {
                                    signOut(auth).then(() => {
                                        router.push('/login');
                                    });
                                }}
                                className="bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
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
            <div className="flex h-screen overflow-hidden bg-[#0A192F] text-white">
                <main className="flex-1 overflow-y-auto">
                    {children}
                </main>
            </div>
        );
    }

    return (
        <div className="flex h-screen overflow-hidden bg-[#0A192F] text-white">
            <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

            <div className="flex-1 flex flex-col min-w-0 h-full relative">
                {/* Topbar */}
                <header className="h-16 bg-[#112240]/80 border-b border-blue-900/20 flex items-center justify-between px-6 sticky top-0 z-40 backdrop-blur-xl">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => setIsSidebarOpen(true)}
                            className="p-2 text-gray-400 hover:bg-white/5 rounded-xl md:hidden"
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
                                className="pl-10 pr-4 py-2 bg-[#0A192F] border border-blue-900/30 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#FF8C00]/20 w-64 text-white font-bold"
                            />
                            <Search className="absolute left-3 top-2.5 text-gray-500" size={16} />
                        </div>

                        <LanguageSelector />

                        <ThemeSwitcher />

                        <button className="p-2 text-gray-400 hover:bg-white/5 rounded-xl relative">
                            <Bell size={20} />
                            <span className="absolute top-2 right-2 w-2 h-2 bg-[#FF8C00] rounded-full border-2 border-[#112240]"></span>
                        </button>

                        <Link href="/dashboard/profile" className="flex items-center gap-3 pl-4 border-l border-blue-900/20 hover:opacity-80 transition-opacity">
                            <div className="text-right hidden sm:block">
                                <p className="text-xs font-black text-white truncate max-w-[200px] uppercase tracking-tight">
                                    {employerName || profile?.businessName || (profile?.businessType === 'school' ? 'Espace Scolaire' : t('sales_space'))}
                                </p>
                                <p className="text-[9px] text-[#FF8C00] uppercase font-black tracking-widest mt-0.5">
                                    {profile?.role?.toLowerCase() === 'merchant' ? t('merchant_role') :
                                        profile?.role?.toLowerCase() === 'staff' ? t('agent_role') :
                                            profile?.role?.toLowerCase() === 'ceo' ? t('ceo_role') :
                                                profile?.role?.toLowerCase() === 'director' ? t('director_role') :
                                                    profile?.role?.toUpperCase() || t('user_role')}
                                </p>
                            </div>
                            <div className="w-10 h-10 bg-gradient-to-br from-[#FF8C00] to-orange-600 text-white rounded-xl flex items-center justify-center font-black shadow-lg shadow-orange-900/20 uppercase">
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
    );
}
