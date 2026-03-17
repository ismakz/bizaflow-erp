"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    LayoutDashboard,
    Users,
    MapPin,
    Settings,
    LogOut,
    Briefcase,
    Home,
    Globe,
    ShieldCheck,
    Wallet,
    Package,
    IterationCcw,
    Image,
    X,
    TrendingUp,
    MessageSquare,
    Mail,
    FileText,
    GraduationCap,
    QrCode,
    PiggyBank,
    ScanLine
} from "lucide-react";
import { auth, UserProfile, db, getMerchantPlan } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { signOut } from "firebase/auth";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { useTranslation } from "@/lib/i18n-context";
import { TranslationKey } from "@/lib/translations";
import { useTheme } from "@/lib/theme-context";

interface SidebarProps {
    isOpen?: boolean;
    onClose?: () => void;
}

function Divider({ label }: { label: string }) {
    return (
        <p className="px-4 text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] mb-2 mt-6">
            {label}
        </p>
    );
}

function SidebarItem({
    label,
    icon: Icon,
    href,
    isActive,
    badge,
}: {
    label: string;
    icon: any;
    href: string;
    isActive: boolean;
    badge?: number;
}) {
    return (
        <Link
            href={href}
            className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${isActive
                ? "bg-[#F59E0B]/10 text-[#F59E0B]"
                : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                }`}
        >
            <Icon className={`w-5 h-5 transition-colors ${isActive ? "text-[#F59E0B]" : "group-hover:text-white"}`} />
            <span className={`font-semibold text-sm ${isActive ? "text-white" : ""}`}>{label}</span>
            {typeof badge === "number" && badge > 0 && (
                <div className="ml-auto flex items-center gap-1.5">
                    <span className="bg-[#F59E0B] text-black text-[9px] font-black px-1.5 py-0.5 rounded-full shadow-[0_0_8px_rgba(245,158,11,0.5)]">
                        {badge}
                    </span>
                </div>
            )}
            {isActive && (!badge || badge === 0) && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.8)]"></div>}
        </Link>
    );
}

const menuItems: { name: TranslationKey; icon: any; href: string; roles: string[] }[] = [
    { name: "sidebar.overview", icon: LayoutDashboard, href: "/dashboard", roles: ["merchant", "staff", "agent", "director", "ceo", "admin"] },
    // CEO & Director Visibility
    { name: "manage_cities", icon: Globe, href: "/dashboard/villes", roles: ["ceo", "admin"] },
    { name: "activation_requests", icon: ShieldCheck, href: "/dashboard/activations", roles: ["ceo", "admin"] },
    { name: "manage_agents", icon: Users, href: "/dashboard/agents", roles: ["director", "ceo", "admin"] },
    { name: "merchants", icon: Briefcase, href: "/dashboard/merchants", roles: ["agent", "director", "ceo", "admin"] },
    { name: "my_stock", icon: Package, href: "/dashboard/inventaire", roles: ["merchant", "staff", "agent"] },
    { name: "my_staff", icon: Users, href: "/dashboard/staff", roles: ["merchant"] },
    { name: "branches", icon: MapPin, href: "/dashboard/branches", roles: ["merchant"] },
    { name: "logistics", icon: TrendingUp, href: "/dashboard/logistics", roles: ["merchant", "staff"] },
    { name: "accounting", icon: Wallet, href: "/dashboard/accounting", roles: ["ceo", "admin"] },
    { name: "treasury", icon: Wallet, href: "/dashboard/treasury", roles: ["merchant"] },
    { name: "analytic_accounting", icon: TrendingUp, href: "/dashboard/accounting/production", roles: ["merchant"] },
    { name: "my_referrals", icon: Users, href: "/dashboard/referrals", roles: ["agent"] },
    { name: "candidatures", icon: Users, href: "/dashboard/candidatures", roles: ["ceo", "director"] },
    { name: "marketing_tools", icon: Image, href: "/dashboard/marketing", roles: ["agent", "director", "ceo", "admin"] },
    { name: "manage_content", icon: Image, href: "/dashboard/ads", roles: ["ceo", "admin"] },
    { name: "wallet", icon: Wallet, href: "/dashboard/wallet", roles: ["agent", "director", "ceo", "admin"] },
    { name: "caisse_avec", icon: PiggyBank, href: "/dashboard/avec", roles: ["merchant", "commercant"] },
    { name: "messages", icon: MessageSquare, href: "/dashboard/communications", roles: ["merchant", "staff", "agent", "director", "ceo", "admin", "support"] },
];

const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
    const { profile: user, employerName } = useAuth();
    const { t } = useTranslation();
    const { appearance } = useTheme();
    const pathname = usePathname();
    const [hasStockAlert, setHasStockAlert] = useState(false);
    const [alertCount, setAlertCount] = useState(0);
    const [unreadMessages, setUnreadMessages] = useState(0);

    // Close sidebar on route change on mobile
    useEffect(() => {
        if (isOpen && onClose) {
            onClose();
        }
    }, [pathname]);

    useEffect(() => {
        if (user && user.role === 'merchant') {
            const q = query(
                collection(db, "products"),
                where("merchantId", "==", user.uid)
            );

            const unsubscribe = onSnapshot(q, (snapshot) => {
                const alerting = snapshot.docs.filter(doc => {
                    const data = doc.data();
                    return data.quantity <= (data.alertLevel || 5);
                });
                setHasStockAlert(alerting.length > 0);
                setAlertCount(alerting.length);
            });

            return () => unsubscribe();
        }
    }, [user]);

    useEffect(() => {
        if (user) {
            const q = query(
                collection(db, "chats"),
                where("participantIds", "array-contains", user.uid)
            );

            const unsubscribe = onSnapshot(q, (snapshot) => {
                let totalUnread = 0;
                snapshot.docs.forEach(doc => {
                    const data = doc.data();
                    totalUnread += (data.unreadCount?.[user.uid] || 0);
                });
                setUnreadMessages(totalUnread);
            });

            return () => unsubscribe();
        }
    }, [user]);

    if (!user) return null;

    const roleLC = (user.role || '').toLowerCase();
    const isSchoolRoleLayout = ['enseignant', 'surveillant', 'comptable', 'secrétaire', 'directeur', 'proviseur adjoint', 'préfet des études', 'coordinateur', 'gardien de sécurité', 'bibliothécaire', 'laborantin', 'agent de maintenance'].includes(roleLC);
    const isSchool = user.businessType === 'school' || isSchoolRoleLayout || !!(user as any).schoolId;
    const isSchoolAdmin = isSchool && roleLC === 'admin_ecole';

    return (
        <>
            {/* Mobile Backdrop */}
            {isOpen && (
                <div
                    className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-300"
                    onClick={onClose}
                />
            )}

            <div className={`fixed inset-y-0 left-0 z-50 w-64 bg-[var(--sidebar-bg)] border-r border-blue-900/10 flex flex-col text-[var(--text-main)] h-full transition-transform duration-300 ease-in-out md:relative md:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'
                }`}>
                {/* Logo Section */}
                <div className="p-6 border-b border-blue-900/10 flex items-center justify-between">
                    <Link href="/dashboard" className="block transform hover:scale-105 transition-all duration-300">
                        <img
                            src={appearance.branding?.backendLogo || appearance.branding?.frontendLogo || "/logo_final_complet.png"}
                            alt="Logo"
                            style={{
                                height: appearance.branding?.backendLogoHeight ? `${appearance.branding.backendLogoHeight}px` : '50px',
                                width: appearance.branding?.backendLogoWidth ? `${appearance.branding.backendLogoWidth}px` : 'auto'
                            }}
                            className="object-contain"
                        />
                    </Link>
                    {/* Close button for mobile */}
                    <button
                        onClick={onClose}
                        className="md:hidden p-2 text-gray-400 hover:text-white"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Navigation */}
                <nav className="flex-1 px-4 mt-2 space-y-1 overflow-y-auto">
                    {roleLC === 'admin_ecole' ? (
                        <>
                            <SidebarItem label="Mon Établissement" icon={Home} href="/dashboard" isActive={pathname === "/dashboard"} />
                            <SidebarItem label="Mon Personnel" icon={Users} href="/dashboard/staff" isActive={pathname === "/dashboard/staff"} />
                            <SidebarItem label="Trésorerie" icon={Wallet} href="/dashboard/treasury" isActive={pathname === "/dashboard/treasury"} />
                            <SidebarItem label="Messages" icon={Mail} href="/dashboard/messages" isActive={pathname === "/dashboard/messages"} badge={unreadMessages} />
                            <Divider label="ADMINISTRATION SCOLAIRE" />
                            <SidebarItem label="Frais scolaires" icon={FileText} href="/dashboard/frais-scolaires" isActive={pathname === "/dashboard/frais-scolaires"} />
                            <SidebarItem label="Dossiers & Bulletins" icon={GraduationCap} href="/dashboard/bulletins" isActive={pathname === "/dashboard/bulletins"} />
                            <SidebarItem label="Présence Quotidienne" icon={QrCode} href="/dashboard/scan-qr" isActive={pathname === "/dashboard/scan-qr"} />
                        </>
                    ) : (
                    menuItems
                        .filter(item => {
                            let hasRole = true;
                            if (item.roles) {
                                hasRole = item.roles.some(r => r.toUpperCase() === user.role?.toUpperCase());
                                
                                // Map school staff roles to baseline permissions
                                if (isSchool) {
                                    const schoolRoles = ['Directeur', 'Proviseur adjoint', 'Comptable', 'Secrétaire', 'Préfet des études', 'Coordinateur', 'Enseignant', 'Surveillant', 'Gardien de sécurité', 'Bibliothécaire', 'Laborantin', 'Agent de maintenance'].map(r => r.toLowerCase());
                                    const userRoleLC = (user.role as string || '').toLowerCase();
                                    
                                    if (schoolRoles.includes(userRoleLC)) {
                                        if (item.roles.includes('staff')) hasRole = true;
                                        if (['directeur', 'proviseur adjoint'].includes(userRoleLC) && item.roles.includes('merchant')) hasRole = true;
                                    }
                                }
                            }
                            if (!hasRole && user.role !== 'CEO') return false;

                            // Specific Business Plan logic for Analytic Accounting
                            const plan = getMerchantPlan(user);
                            if (item.name === "analytic_accounting") {
                                return plan === 'business';
                            }
                            
                            // Specific logic for AVEC Caisse
                            if (item.name === "caisse_avec") {
                                const businessType = user.businessType || 'standard';
                                return businessType === 'standard' || businessType === 'retail' || businessType === 'business';
                            }

                            // Specific logic for Industry
                            if (user.businessType === 'industry') {
                                const hiddenForIndustry = ['sales', 'my_stock', 'caisse_avec'];
                                if (hiddenForIndustry.includes(item.name as string)) {
                                    return false;
                                }
                            }

                            // Specific logic for School
                            if (isSchool) {
                                // School users should not see any commercial modules
                                const hiddenForSchool = ['my_stock', 'branches', 'logistics', 'analytic_accounting', 'accounting', 'caisse_avec', 'merchants', 'manage_agents', 'manage_cities', 'activation_requests', 'marketing_tools', 'manage_content', 'my_referrals'];
                                if (hiddenForSchool.includes(item.name as string)) {
                                    return false;
                                }
                                // School Admin should retain specific management menus
                                if (!isSchoolAdmin) {
                                    if (['my_staff', 'treasury'].includes(item.name as string)) return false;
                                }

                                // Role-based restrictions inside School
                                if (roleLC === 'enseignant' || roleLC === 'titulaire') {
                                    const allowedForTeacher = ['sidebar.overview', 'dossiers_bulletins', 'messages'];
                                    if (!allowedForTeacher.includes(item.name as string)) return false;
                                }

                                if (['surveillant', 'gardien de sécurité'].includes(roleLC)) {
                                    // Accès restreint uniquement au 'Scanner QR Code' (et au dashboard principal pour fallback).
                                    if (item.name !== 'qr_scanner' && item.name !== 'sidebar.overview') return false;
                                }
                                
                                if (roleLC === 'comptable') {
                                    // Comptable : Accès uniquement au menu 'Frais scolaires' et 'Trésorerie' (+ overview).
                                    const allowedForAccountant = ['school_fees', 'sidebar.overview', 'messages'];
                                    if (!allowedForAccountant.includes(item.name as string)) return false;
                                }

                                if (roleLC === 'secrétaire') {
                                    const hiddenForSecretary = ['school_fees', 'treasury', 'accounting', 'manage_content', 'my_staff', 'marketing_tools'];
                                    if (hiddenForSecretary.includes(item.name as string)) return false;
                                }

                                if (['préfet des études', 'coordinateur'].includes(roleLC)) {
                                    const hiddenForPedagogy = ['school_fees', 'treasury', 'accounting', 'marketing_tools'];
                                    if (hiddenForPedagogy.includes(item.name as string)) return false;
                                }
                                // Directeur has full access by default.
                            }

                            return true;
                        })
                        .map((item) => {
                            const isActive = pathname === item.href;
                            const label = (() => {
                                if (isSchool) {
                                    if (item.name === "sidebar.overview") return "Mon Établissement";
                                    if (item.name === "my_staff") return "Mon Personnel";
                                    if (item.name === "treasury") return "Trésorerie";
                                }
                                if (item.name === "sidebar.overview" && user.role === "merchant") {
                                    return t('my_business');
                                }
                                return t(item.name);
                            })();
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${isActive
                                        ? "bg-[#F59E0B]/10 text-[#F59E0B]"
                                        : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                        }`}
                                >
                                    <item.icon className={`w-5 h-5 transition-colors ${isActive ? "text-[#F59E0B]" : "group-hover:text-white"}`} />
                                    <span className={`font-semibold text-sm ${isActive ? "text-[#FFFFFF]" : ""}`}>{label}</span>
                                    {item.name === "my_stock" && hasStockAlert && (
                                        <div className="ml-auto flex items-center gap-1.5">
                                            <span className="bg-red-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.5)]">
                                                {alertCount}
                                            </span>
                                            {!isActive && <div className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]"></div>}
                                        </div>
                                    )}
                                    {(item.name === "messages" || item.name === "communications") && unreadMessages > 0 && (
                                        <div className="ml-auto flex items-center gap-1.5">
                                            <span className="bg-[#F59E0B] text-black text-[9px] font-black px-1.5 py-0.5 rounded-full shadow-[0_0_8px_rgba(245,158,11,0.5)]">
                                                {unreadMessages}
                                            </span>
                                        </div>
                                    )}
                                    {isActive && !hasStockAlert && unreadMessages === 0 && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.8)]"></div>}
                                </Link>
                            );
                        })
                    )}
                </nav>

                {/* Production Module - Conditional (Industry Plan Only) */}
                {user.role === 'merchant' && (getMerchantPlan(user) === 'industry' || user.businessType === 'industry' || user.businessType === 'production') && (
                    <div className="px-4 mt-6 mb-4">
                        <p className="px-4 text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] mb-3">
                            {t('production_management')}
                        </p>
                        <div className="space-y-1">
                            <Link
                                href="/dashboard/production/matieres"
                                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/production/matieres'
                                    ? "bg-[#FF8C00]/10 text-[#FF8C00]"
                                    : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                    }`}
                            >
                                <Package className={`w-5 h-5 transition-colors ${pathname === '/dashboard/production/matieres' ? "text-[#FF8C00]" : "group-hover:text-white"}`} />
                                <span className={`font-semibold text-sm ${pathname === '/dashboard/production/matieres' ? "text-white" : ""}`}>{t('raw_materials')}</span>
                            </Link>
                            <Link
                                href="/dashboard/production/transformation"
                                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/production/transformation'
                                    ? "bg-[#FF8C00]/10 text-[#FF8C00]"
                                    : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                    }`}
                            >
                                <IterationCcw className={`w-5 h-5 transition-colors ${pathname === '/dashboard/production/transformation' ? "text-[#FF8C00]" : "group-hover:text-white"}`} />
                                <span className={`font-semibold text-sm ${pathname === '/dashboard/production/transformation' ? "text-white" : ""}`}>{t('transformation')}</span>
                            </Link>
                            <Link
                                href="/dashboard/accounting/production"
                                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/accounting/production'
                                    ? "bg-[#FF8C00]/10 text-[#FF8C00]"
                                    : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                    }`}
                            >
                                <TrendingUp className={`w-5 h-5 transition-colors ${pathname === '/dashboard/accounting/production' ? "text-[#FF8C00]" : "group-hover:text-white"}`} />
                                <span className={`font-semibold text-sm ${pathname === '/dashboard/accounting/production' ? "text-white" : ""}`}>{t('analytic_accounting')}</span>
                            </Link>
                        </div>
                    </div>
                )}

                {/* School Module - Conditional */}
                {user.businessType === 'school' && !['surveillant', 'gardien de sécurité'].includes(roleLC) && (
                    <div className="px-4 mt-6 mb-4">
                        <p className="px-4 text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] mb-3">
                            ADMINISTRATION SCOLAIRE
                        </p>
                        <div className="space-y-1">
                            {/* School Admin (admin_ecole) management menus */}
                            {roleLC === 'admin_ecole' && (
                                <>
                                    <Link
                                        href="/dashboard/staff"
                                        className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/staff'
                                            ? "bg-[#F59E0B]/10 text-[#F59E0B]"
                                            : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                            }`}
                                    >
                                        <Users className={`w-5 h-5 transition-colors ${pathname === '/dashboard/staff' ? "text-[#F59E0B]" : "group-hover:text-white"}`} />
                                        <span className={`font-semibold text-sm ${pathname === '/dashboard/staff' ? "text-white" : ""}`}>Mon Personnel</span>
                                    </Link>
                                    <Link
                                        href="/dashboard/treasury"
                                        className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/treasury'
                                            ? "bg-green-500/10 text-green-400"
                                            : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                            }`}
                                    >
                                        <Wallet className={`w-5 h-5 transition-colors ${pathname === '/dashboard/treasury' ? "text-green-400" : "group-hover:text-white"}`} />
                                        <span className={`font-semibold text-sm ${pathname === '/dashboard/treasury' ? "text-white" : ""}`}>Trésorerie</span>
                                    </Link>
                                </>
                            )}
                            {(!user.role || ['merchant', 'directeur', 'proviseur adjoint', 'comptable'].includes(roleLC)) && (
                                <Link
                                    href="/dashboard/frais-scolaires"
                                    className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/frais-scolaires'
                                        ? "bg-[#F59E0B]/10 text-[#F59E0B]"
                                        : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                        }`}
                                >
                                    <Wallet className={`w-5 h-5 transition-colors ${pathname === '/dashboard/frais-scolaires' ? "text-[#F59E0B]" : "group-hover:text-white"}`} />
                                    <span className={`font-semibold text-sm ${pathname === '/dashboard/frais-scolaires' ? "text-white" : ""}`}>Frais scolaires</span>
                                </Link>
                            )}
                            
                            {(!user.role || ['merchant', 'directeur', 'proviseur adjoint', 'préfet des études', 'coordinateur', 'enseignant', 'secrétaire'].includes(roleLC)) && (
                                <Link
                                    href="/dashboard/bulletins"
                                    className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/bulletins'
                                        ? "bg-blue-500/10 text-blue-400"
                                        : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                        }`}
                                >
                                    <Users className={`w-5 h-5 transition-colors ${pathname === '/dashboard/bulletins' ? "text-blue-400" : "group-hover:text-white"}`} />
                                    <span className={`font-semibold text-sm ${pathname === '/dashboard/bulletins' ? "text-white" : ""}`}>Dossiers & Bulletins</span>
                                </Link>
                            )}

                            {(!user.role || ['merchant', 'directeur', 'proviseur adjoint', 'préfet des études', 'coordinateur', 'enseignant'].includes(roleLC)) && (
                                <Link
                                    href="/dashboard/scan-qr"
                                    className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all group ${pathname === '/dashboard/scan-qr'
                                        ? "bg-purple-500/10 text-purple-400"
                                        : "text-gray-400 hover:bg-blue-500/5 hover:text-white"
                                        }`}
                                >
                                    <Briefcase className={`w-5 h-5 transition-colors ${pathname === '/dashboard/scan-qr' ? "text-purple-400" : "group-hover:text-white"}`} />
                                    <span className={`font-semibold text-sm ${pathname === '/dashboard/scan-qr' ? "text-white" : ""}`}>Présence Quotidienne</span>
                                </Link>
                            )}
                        </div>
                    </div>
                )}

                {/* User Account / Logout */}
                <div className="p-4 border-t border-blue-900/30">
                    <Link href="/dashboard/profile" className="p-3 bg-[var(--card-bg)] rounded-xl mb-4 flex items-center gap-3 border border-blue-900/10 hover:bg-blue-500/5 transition-all group/user">
                        <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center text-blue-400 font-bold border border-blue-500/20 group-hover/user:border-[#FF8C00]/40 group-hover/user:text-[#FF8C00] transition-colors">
                            {user.name?.charAt(0)}
                        </div>
                        <div className="flex-1 overflow-hidden">
                            <p className="text-xs font-bold truncate text-[#FFFFFF] group-hover/user:text-[#F59E0B] transition-colors">{user.name}</p>
                            <p className="text-[10px] text-[#E0E0E0] uppercase">
                                {user.role === 'merchant' 
                                    ? (user.businessType === 'school' ? 'ADMIN ÉCOLE' : t('merchant_role')) 
                                    : user.role === 'staff' ? t('agent_role') : user.role}
                            </p>
                        </div>
                    </Link>
                    <button
                        onClick={() => signOut(auth)}
                        className="w-full flex items-center gap-3 px-4 py-3 text-red-500 hover:bg-red-500/5 rounded-lg transition-all group"
                    >
                        <LogOut className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
                        <span className="font-bold text-sm">{t('logout')}</span>
                    </button>
                </div>
            </div>
        </>
    );
};

export default Sidebar;
