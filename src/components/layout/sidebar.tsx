"use client";

import { isAvecCommerceUser, isSchoolLayoutRole } from "@/lib/dashboard-modules";
import { getDashboardSidebarAccountRoleLabel } from "@/lib/dashboard-role-labels";
import {
    isMerchantInstitutionOwnerRole,
    isMicrofinancePlanUser,
    mfNavKeysForRole,
    resolveEffectiveMfRole,
    isMicrofinanceInstitutionOwner,
} from "@/lib/microfinance-rbac";
import { isSchoolSecretaryRole } from "@/lib/school-logic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    LayoutDashboard,
    Users,
    MapPin,
    Settings,
    LogOut,
    Briefcase,
    Globe,
    ShieldCheck,
    Wallet,
    Package,
    IterationCcw,
    Image,
    X,
    TrendingUp,
    MessageSquare,
    PiggyBank,
    ScanLine,
    GraduationCap,
    FileText,
    Calculator,
    PieChart,
    Receipt,
    Banknote,
    AlertCircle,
    BookOpen,
    Layers,
    Scale,
    Library,
    BarChart3,
    ChevronDown,
    Tag,
    School,
    CreditCard,
    ClipboardCheck,
    Target,
    Clock,
    Gavel,
    UserCheck,
    ShoppingCart,
    Monitor,
    Landmark,
    FileSearch,
    UserCog,
    ClipboardList,
    Palette,
    Megaphone,
} from "lucide-react";
import { auth, UserProfile, db, getMerchantPlan } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import { signOut } from "firebase/auth";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { useEffect, useState, type ComponentType } from "react";
import { useTranslation } from "@/lib/i18n-context";
import { TranslationKey } from "@/lib/translations";
import { useTheme } from "@/lib/theme-context";

interface SidebarProps {
    isOpen?: boolean;
    onClose?: () => void;
}

/** Finance scolaire (hors sous-pages OHADA). */
function isSchoolFinancePath(p: string) {
    if (p.startsWith("/dashboard/school/comptabilite")) return true;
    if (p.startsWith("/dashboard/school/budget")) return true;
    if (p.startsWith("/dashboard/school/finance/")) return true;
    if (!p.startsWith("/dashboard/school/accounting")) return false;
    return !/\/accounting\/(journal|grand-livre|balance|plan-comptes)(\/|$)/.test(p);
}

function isSchoolOhadaPath(p: string) {
    return /\/school\/accounting\/(journal|grand-livre|balance|plan-comptes)/.test(p);
}

function isSchoolDirectionPath(p: string) {
    return p.startsWith("/dashboard/school/reports") || p === "/dashboard/staff";
}

/** Correspondance rôle utilisateur ↔ entrées menu (alias `admin_mf` ≈ propriétaire `merchant` + accès staff). */
function sidebarItemRoleMatches(userRole: string | undefined, itemRoles: string[]): boolean {
    const ur = (userRole || "").toUpperCase();
    if (itemRoles.some((r) => r.toUpperCase() === ur)) return true;
    if (ur === "ADMIN_MF") {
        return itemRoles.some((r) => ["MERCHANT", "STAFF"].includes(r.toUpperCase()));
    }
    return false;
}

function isSchoolVieScolairePath(p: string) {
    return (
        p.startsWith("/dashboard/school/students") ||
        p.startsWith("/dashboard/school/scanner") ||
        p.startsWith("/dashboard/school/bulletins") ||
        p.startsWith("/dashboard/school/presence") ||
        p.startsWith("/dashboard/school/horaires") ||
        p.startsWith("/dashboard/school/deliberation")
    );
}

function SidebarCollapsible({
    title,
    icon: Icon,
    open,
    onToggle,
    children,
    groupActive,
}: {
    title: string;
    icon: ComponentType<{ className?: string }>;
    open: boolean;
    onToggle: () => void;
    children: React.ReactNode;
    groupActive?: boolean;
}) {
    return (
        <div className="mb-1">
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                className={`group/cat w-full flex items-center gap-3 px-3 py-2.5 rounded-[20px] transition-all duration-300 border text-left ${
                    groupActive
                        ? "border-amber-500/25 bg-amber-500/10 text-amber-100 shadow-[0_0_24px_rgba(249,115,22,0.14)]"
                        : "border-transparent text-slate-400 hover:text-slate-100 hover:border-amber-500/25 hover:shadow-[0_0_22px_rgba(249,115,22,0.16)] hover:bg-white/[0.06]"
                }`}
            >
                <Icon
                    className={`w-4 h-4 shrink-0 ${groupActive ? "text-amber-400" : "group-hover/cat:text-slate-200"}`}
                />
                <span className="font-black text-[10px] uppercase tracking-[0.14em] flex-1">{title}</span>
                <ChevronDown
                    className={`w-4 h-4 shrink-0 text-slate-500 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
                />
            </button>
            {open ? (
                <div className="mt-1.5 ml-2 pl-3 border-l border-white/[0.08] space-y-0.5 rounded-r-2xl bg-slate-900/20 backdrop-blur-md py-2 pr-1 mb-2">
                    {children}
                </div>
            ) : null}
        </div>
    );
}

function SchoolSubNavLink({
    href,
    icon: Icon,
    label,
    isActive,
}: {
    href: string;
    icon: ComponentType<{ className?: string }>;
    label: string;
    isActive: boolean;
}) {
    return (
        <Link
            href={href}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-semibold transition-all duration-200 border ${
                isActive
                    ? "bg-amber-500/15 text-amber-100 border-amber-500/25 shadow-[0_0_16px_rgba(249,115,22,0.1)]"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-slate-200"
            }`}
        >
            <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-amber-400" : ""}`} />
            <span>{label}</span>
        </Link>
    );
}

const menuItems: { name: TranslationKey; icon: any; href: string; roles: string[] }[] = [
    { name: "sidebar.overview", icon: LayoutDashboard, href: "/dashboard", roles: ["merchant", "staff", "agent", "director", "ceo", "admin"] },
    { name: "sidebar.employee_portal", icon: UserCheck, href: "/dashboard/my-space", roles: ["employee"] },
    // CEO & Director Visibility
    { name: "manage_cities", icon: Globe, href: "/dashboard/villes", roles: ["ceo", "admin"] },
    { name: "activation_requests", icon: ShieldCheck, href: "/dashboard/activations", roles: ["ceo", "admin"] },
    { name: "manage_agents", icon: Users, href: "/dashboard/agents", roles: ["director", "ceo", "admin"] },
    { name: "merchants", icon: Briefcase, href: "/dashboard/merchants", roles: ["agent", "director", "ceo", "admin"] },
    { name: "my_stock", icon: Package, href: "/dashboard/inventaire", roles: ["merchant", "staff", "agent"] },
    { name: "pos_sessions", icon: Monitor, href: "/dashboard/pos", roles: ["merchant", "staff"] },
    { name: "my_staff", icon: Users, href: "/dashboard/staff", roles: ["merchant"] },
    { name: "hr_management", icon: ClipboardList, href: "/dashboard/hr", roles: ["merchant", "staff"] },
    { name: "branches", icon: MapPin, href: "/dashboard/branches", roles: ["merchant"] },
    { name: "logistics", icon: TrendingUp, href: "/dashboard/logistics", roles: ["merchant", "staff"] },
    { name: "gestion_eleves", icon: GraduationCap, href: "/dashboard/school/students", roles: ["merchant", "staff", "admin"] },
    { name: "school_fees", icon: Wallet, href: "/dashboard/school/frais-scolaires", roles: ["merchant", "staff", "admin"] },
    { name: "qr_scanner", icon: ScanLine, href: "/dashboard/school/scanner", roles: ["merchant", "staff", "admin"] },
    { name: "dossiers_bulletins", icon: FileText, href: "/dashboard/school/bulletins", roles: ["merchant", "staff", "admin"] },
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
    /** Visible uniquement pour le menu réduit AVEC (voir filtre sidebar). */
    { name: "subscription_title", icon: CreditCard, href: "/dashboard/subscription", roles: ["merchant", "staff"] },
    { name: "settings_branding", icon: Palette, href: "/dashboard/settings/branding", roles: ["merchant"] },
];

const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
    const { profile: user, employerName } = useAuth();
    const { t } = useTranslation();
    const { appearance } = useTheme();
    const pathname = usePathname();
    const [hasStockAlert, setHasStockAlert] = useState(false);
    const [alertCount, setAlertCount] = useState(0);
    const [unreadMessages, setUnreadMessages] = useState(0);

    const [openSchoolFinance, setOpenSchoolFinance] = useState(() => isSchoolFinancePath(pathname));
    const [openSchoolOhada, setOpenSchoolOhada] = useState(() => isSchoolOhadaPath(pathname));
    const [openSchoolDirection, setOpenSchoolDirection] = useState(() => isSchoolDirectionPath(pathname));
    const [openSchoolVieScolaire, setOpenSchoolVieScolaire] = useState(() => isSchoolVieScolairePath(pathname));
    const [openProductionNav, setOpenProductionNav] = useState(
        () =>
            pathname.startsWith("/dashboard/production/") || pathname === "/dashboard/accounting/production"
    );

    useEffect(() => {
        if (isSchoolFinancePath(pathname)) setOpenSchoolFinance(true);
        if (isSchoolOhadaPath(pathname)) setOpenSchoolOhada(true);
        if (isSchoolDirectionPath(pathname)) setOpenSchoolDirection(true);
        if (isSchoolVieScolairePath(pathname)) setOpenSchoolVieScolaire(true);
    }, [pathname]);

    useEffect(() => {
        if (pathname.startsWith("/dashboard/production/") || pathname === "/dashboard/accounting/production") {
            setOpenProductionNav(true);
        }
    }, [pathname]);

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

    const roleLC = (user.role || "").toLowerCase();
    const isSchoolRoleLayout = isSchoolLayoutRole(user.role);
    const isSchool = user.businessType === "school" || isSchoolRoleLayout;
    const avecRestrictedNav = isAvecCommerceUser(user);
    const merchantPlan = getMerchantPlan(user);
    const microfinanceRestrictedNav =
        !avecRestrictedNav &&
        (roleLC === "merchant" || roleLC === "staff" || roleLC === "admin_mf") &&
        (merchantPlan === "microfinance" ||
            user.businessType === "microfinance" ||
            roleLC === "admin_mf");

    const schoolFinanceCoreRoles = ["admin_ecole", "comptable", "secrétaire", "secretaire", "secretary"].includes(
        roleLC
    );
    const schoolFinanceCheckRoles =
        !user.role ||
        [
            "merchant",
            "directeur",
            "proviseur adjoint",
            "comptable",
            "admin_ecole",
            "secrétaire",
            "secretaire",
            "secretary",
        ].includes(roleLC);
    const showSchoolFinanceMenu = schoolFinanceCoreRoles || schoolFinanceCheckRoles;

    /** Budget + Dépenses : uniquement admin école et comptable (pas secrétaire ni direction ici). */
    const showSchoolFinanceAccountingLinks =
        !isSchoolSecretaryRole(user.role) &&
        (roleLC === "admin_ecole" || roleLC === "comptable");

    const showSchoolBudgetLink = showSchoolFinanceAccountingLinks;

    const showSchoolOhadaMenu = roleLC === "admin_ecole" || roleLC === "comptable";

    const showSchoolDirectionReports =
        roleLC === "admin_ecole" ||
        roleLC === "directeur" ||
        roleLC === "proviseur adjoint" ||
        roleLC === "préfet des études" ||
        (user.role === "merchant" && user.businessType === "school");
    const showSchoolDirectionStaff =
        user.role === "merchant" || roleLC === "admin_ecole" || roleLC === "préfet des études" || isSchoolSecretaryRole(user.role);
    const showSchoolDirectionMenu = showSchoolDirectionReports || showSchoolDirectionStaff;

    const canSchoolStudentsLink =
        roleLC !== "enseignant" &&
        roleLC !== "titulaire" &&
        (user.role === "merchant" ||
            ["merchant", "staff", "admin", "directeur", "proviseur adjoint", "secrétaire", "secretaire", "admin_ecole", "comptable"].includes(roleLC));

    const showVieScanner =
        ["surveillant", "gardien de sécurité"].includes(roleLC) ||
        (!user.role ||
            [
                "merchant",
                "directeur",
                "proviseur adjoint",
                "préfet des études",
                "coordinateur",
                "admin_ecole",
                "secrétaire",
                "secretaire",
                "comptable",
            ].includes(roleLC));

    const showVieBulletins =
        !user.role ||
        [
            "merchant",
            "directeur",
            "proviseur adjoint",
            "préfet des études",
            "coordinateur",
            "enseignant",
            "secrétaire",
            "secretaire",
            "admin_ecole",
            "comptable",
            "surveillant",
        ].includes(roleLC);

    const showViePresence =
        !user.role ||
        [
            "merchant",
            "directeur",
            "proviseur adjoint",
            "préfet des études",
            "coordinateur",
            "enseignant",
            "admin_ecole",
            "surveillant",
        ].includes(roleLC);

    const showVieTeacherPresence =
        ["merchant", "directeur", "proviseur adjoint", "préfet des études", "coordinateur",
         "enseignant", "titulaire", "admin_ecole", "secrétaire", "secretaire", "surveillant"].includes(roleLC);

    const showVieCards = roleLC === "admin_ecole" || roleLC === "comptable";

    /** Vue synthèse frais / recouvrement (page dédiée, pas les secrétaires). */
    const showSchoolComptabiliteDashboard = roleLC === "admin_ecole" || roleLC === "comptable";

    const showSchoolVieMenu =
        canSchoolStudentsLink || showVieScanner || showVieBulletins || showViePresence || showVieCards;

    return (
        <>
            {/* Mobile Backdrop */}
            {isOpen && (
                <div
                    className="fixed inset-0 bg-black/50 backdrop-blur-md z-40 md:hidden animate-in fade-in duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
                    onClick={onClose}
                />
            )}

            <div className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900/35 backdrop-blur-2xl border-r border-white/[0.05] flex flex-col text-[var(--text-main)] h-full transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] md:relative md:translate-x-0 shadow-[0_10px_40px_-12px_rgba(0,0,0,0.55)] ${isOpen ? 'translate-x-0' : '-translate-x-full'
                }`}>
                {/* Logo Section - NexAdmin glass */}
                <div className="p-5 border-b border-white/[0.05] flex items-center justify-between bg-white/[0.03] backdrop-blur-xl">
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
                        className="md:hidden p-2 text-gray-400 hover:text-white rounded-xl transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.03] hover:bg-white/5"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Navigation */}
                <nav className="flex-1 px-4 mt-2 space-y-1 overflow-y-auto">
                    {menuItems
                        .filter(item => {
                            if (roleLC === "employee") {
                                return item.href === "/dashboard/my-space";
                            }
                            let hasRole = true;
                            if (item.roles) {
                                hasRole = sidebarItemRoleMatches(user.role, item.roles);
                                
                                // Map school staff roles to baseline permissions
                                if (isSchool) {
                                    const schoolRoles = ['Directeur', 'Proviseur adjoint', 'Comptable', 'Secrétaire', 'Préfet des études', 'Coordinateur', 'Enseignant', 'Surveillant', 'Gardien de sécurité', 'Bibliothécaire', 'Laborantin', 'Agent de maintenance', 'Admin_Ecole'].map(r => r.toLowerCase());
                                    const userRoleLC = (user.role as string || '').toLowerCase();
                                    
                                    if (schoolRoles.includes(userRoleLC)) {
                                        if (item.roles.includes('staff')) hasRole = true;
                                        if (['directeur', 'proviseur adjoint'].includes(userRoleLC) && item.roles.includes('merchant')) hasRole = true;
                                        if (userRoleLC === 'admin_ecole' && (item.roles.includes('admin') || item.roles.includes('merchant') || item.roles.includes('staff'))) hasRole = true;
                                    }
                                }
                            }
                            if (!hasRole && user.role !== 'CEO') return false;

                            if (
                                item.name === 'hr_management' &&
                                roleLC === 'staff' &&
                                !(user as { hrInstitutionRole?: string }).hrInstitutionRole
                            ) {
                                return false;
                            }

                            if (item.href === "/dashboard/subscription" && !avecRestrictedNav) return false;

                            if (avecRestrictedNav) {
                                const allowedAvec = new Set<string>([
                                    "sidebar.overview",
                                    "messages",
                                    "caisse_avec",
                                    "subscription_title",
                                ]);
                                return allowedAvec.has(item.name as string);
                            }

                            if (microfinanceRestrictedNav) {
                                const allowedMicrofinance = new Set<string>([
                                    "sidebar.overview",
                                    "messages",
                                    "subscription_title",
                                    "hr_management",
                                ]);
                                if (!allowedMicrofinance.has(item.name as string)) return false;
                                const hrStaff = (user as { hrInstitutionRole?: string }).hrInstitutionRole;
                                if (
                                    item.name === 'hr_management' &&
                                    roleLC === 'staff' &&
                                    hrStaff !== 'hr_manager' &&
                                    hrStaff !== 'accountant'
                                ) {
                                    return false;
                                }
                                return true;
                            }

                            // Masquer les liens « école » pour les commerçants (même rôle merchant sans profil école)
                            const schoolNavItems = ['gestion_eleves', 'school_fees', 'qr_scanner', 'dossiers_bulletins'];
                            if (schoolNavItems.includes(item.name as string) && !isSchool) return false;

                            // Éléves / scanner / bulletins : regroupés sous « Vie scolaire » (menu scolaire)
                            const schoolGroupedInSidebar = ['gestion_eleves', 'qr_scanner', 'dossiers_bulletins'];
                            if (isSchool && schoolGroupedInSidebar.includes(item.name as string)) return false;

                            // Remove duplicate "Frais scolaires" from the top nav; it is handled in the dedicated school menu block.
                            if (isSchool && item.name === "school_fees") return false;

                            // Remove duplicate "Gestion du Personnel" from the top nav; it is handled in the dedicated school menu block.
                            if (isSchool && item.name === "my_staff") return false;

                            // Specific Business Plan logic for Analytic Accounting
                            const plan = getMerchantPlan(user);
                            if (item.name === "analytic_accounting") {
                                return plan === 'business';
                            }
                            
                            // Caisse AVEC : commerces classiques + comptes coopératifs (businessType avec)
                            if (item.name === "caisse_avec") {
                                const businessType = user.businessType || "standard";
                                if (businessType === "avec") return true;
                                return businessType === "standard" || businessType === "retail" || businessType === "business";
                            }

                            // pos_sessions visible SEULEMENT pour Supermarket
                            if (item.name === 'pos_sessions') {
                                return getMerchantPlan(user) === 'supermarket' || user.businessType === 'supermarket';
                            }

                            // Specific logic for Supermarket — only POS-focused modules
                            if (getMerchantPlan(user) === 'supermarket' || user.businessType === 'supermarket') {
                                const allowedSupermarket = new Set([
                                    'sidebar.overview', 'my_stock', 'inventaire', 'my_purchases',
                                    'pos_sessions', 'treasury', 'subscription_title', 'messages', 'hr_management',
                                ]);
                                return allowedSupermarket.has(item.name as string);
                            }

                            // Specific logic for Industry
                            if (user.businessType === 'industry') {
                                const hiddenForIndustry = ['sales', 'my_stock', 'caisse_avec'];
                                if (hiddenForIndustry.includes(item.name as string)) {
                                    return false;
                                }
                            }

                            // Specific logic for School (keep gestion_eleves, school_fees, dossiers_bulletins visible)
                            if (isSchool) {
                                const hiddenForSchool = ['sales', 'my_stock', 'branches', 'logistics', 'caisse_avec', 'inventaire'];
                                if (hiddenForSchool.includes(item.name as string)) {
                                    return false;
                                }
                                // Allow gestion_eleves for admin/directeur/merchant/secrétaire
                                if (item.name === 'gestion_eleves' && !['merchant', 'staff', 'admin', 'directeur', 'proviseur adjoint', 'secrétaire', 'secretaire', 'admin_ecole'].includes(roleLC) && user.role !== 'merchant') {
                                    if (
                                        roleLC !== 'directeur' &&
                                        roleLC !== 'proviseur adjoint' &&
                                        roleLC !== 'secrétaire' &&
                                        roleLC !== 'secretaire'
                                    ) return false;
                                }

                                // Role-based restrictions inside School
                                if (roleLC === 'enseignant' || roleLC === 'titulaire') {
                                    const allowedForTeacher = ['sidebar.overview', 'dossiers_bulletins', 'messages'];
                                    if (!allowedForTeacher.includes(item.name as string)) return false;
                                }

                                if (['surveillant', 'gardien de sécurité'].includes(roleLC)) {
                                    // Accès restreint: dashboard + scanner de présence QR.
                                    if (item.name !== 'qr_scanner' && item.name !== 'sidebar.overview') return false;
                                }
                                
                                if (roleLC === 'comptable') {
                                    // Comptable (Donant) : Frais Scolaires (frais-scolaires) + Trésorerie + overview.
                                    const allowedForAccountant = ['school_fees', 'treasury', 'sidebar.overview', 'messages'];
                                    if (!allowedForAccountant.includes(item.name as string)) return false;
                                }

                                if (roleLC === 'secrétaire' || roleLC === 'secretaire') {
                                    const hiddenForSecretary = ['school_fees', 'treasury', 'accounting', 'manage_content', 'my_staff', 'marketing_tools'];
                                    if (hiddenForSecretary.includes(item.name as string)) return false;
                                }

                                if (['préfet des études', 'coordinateur'].includes(roleLC)) {
                                    const hiddenForPedagogy = ['school_fees', 'treasury', 'accounting', 'marketing_tools'];
                                    if (hiddenForPedagogy.includes(item.name as string)) return false;
                                }

                                // Admin_Ecole : menu strict = Mon Établissement, Mon Personnel, Trésorerie, Messages (le reste en section ADMINISTRATION SCOLAIRE)
                                if (roleLC === 'admin_ecole') {
                                    const allowedAdminEcoleNav = ['sidebar.overview', 'my_staff', 'treasury', 'messages'];
                                    if (!allowedAdminEcoleNav.includes(item.name as string)) return false;
                                }
                            }

                            return true;
                        })
                        .map((item) => {
                            const isActive = pathname === item.href;
                            const label = (item.name === "sidebar.overview" && (isMerchantInstitutionOwnerRole(user.role) || roleLC === "admin_ecole") && isSchool)
                                ? 'Mon Établissement'
                                : (item.name === "sidebar.overview" && isMerchantInstitutionOwnerRole(user.role) && isMicrofinancePlanUser(user))
                                ? t('sidebar_my_institution_mf')
                                : (item.name === "sidebar.overview" && isMerchantInstitutionOwnerRole(user.role) && user.businessType === "avec")
                                ? "Mon espace AVEC"
                                : (item.name === "sidebar.overview" && isMerchantInstitutionOwnerRole(user.role))
                                ? t('my_business')
                                : (item.name === "my_staff" && roleLC === "admin_ecole")
                                ? "Mon Personnel"
                                : (item.name === "merchants" && roleLC === "ceo" ? "Mes Abonnés" : t(item.name));
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={`flex items-center gap-3 px-3 py-2.5 rounded-[20px] transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] group ${isActive
                                        ? "bg-amber-500/15 text-amber-400 border border-amber-500/20 shadow-[0_0_20px_rgba(249,115,22,0.12)]"
                                        : "text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:scale-[1.02]"
                                        }`}
                                >
                                    <item.icon className={`w-4 h-4 shrink-0 transition-colors ${isActive ? "text-amber-400" : "group-hover:text-slate-200"}`} />
                                    <span className={`font-medium text-[13px] ${isActive ? "text-white" : ""}`}>{label}</span>
                                    {item.name === "my_stock" && hasStockAlert && (
                                        <div className="ml-auto flex items-center gap-1.5">
                                            <span className="bg-red-500/90 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md animate-pulse shadow-[0_0_12px_rgba(239,68,68,0.4)]">
                                                {alertCount}
                                            </span>
                                            {!isActive && <div className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]"></div>}
                                        </div>
                                    )}
                                    {(item.name === "messages" || item.name === "communications") && unreadMessages > 0 && (
                                        <div className="ml-auto flex items-center gap-1.5">
                                            <span className="bg-amber-500/90 text-slate-900 text-[9px] font-bold px-1.5 py-0.5 rounded-md shadow-[0_0_12px_rgba(245,158,11,0.4)]">
                                                {unreadMessages}
                                            </span>
                                        </div>
                                    )}
                                    {isActive && !hasStockAlert && unreadMessages === 0 && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.6)]"></div>}
                                </Link>
                            );
                        })}
                </nav>

                {/* Production (industrie) — menu repliable */}
                {user.role === "merchant" &&
                    user.businessType !== "avec" &&
                    (getMerchantPlan(user) === "industry" ||
                        user.businessType === "industry" ||
                        user.businessType === "production") && (
                        <div className="px-4 mt-4 mb-2">
                            <SidebarCollapsible
                                title={String(t("production_management"))}
                                icon={Package}
                                open={openProductionNav}
                                onToggle={() => setOpenProductionNav((o) => !o)}
                                groupActive={
                                    pathname.startsWith("/dashboard/production/") ||
                                    pathname === "/dashboard/accounting/production"
                                }
                            >
                                <SchoolSubNavLink
                                    href="/dashboard/production/matieres"
                                    icon={Package}
                                    label={String(t("raw_materials"))}
                                    isActive={pathname === "/dashboard/production/matieres"}
                                />
                                <SchoolSubNavLink
                                    href="/dashboard/production/transformation"
                                    icon={IterationCcw}
                                    label={String(t("transformation"))}
                                    isActive={pathname === "/dashboard/production/transformation"}
                                />
                                <SchoolSubNavLink
                                    href="/dashboard/accounting/production"
                                    icon={TrendingUp}
                                    label={String(t("analytic_accounting"))}
                                    isActive={pathname === "/dashboard/accounting/production"}
                                />
                            </SidebarCollapsible>
                        </div>
                    )}

                {/* Supermarket — section Multi-POS */}
                {user.role === "merchant" &&
                    (getMerchantPlan(user) === "supermarket" || user.businessType === "supermarket") && (
                    <div className="px-4 mt-4 mb-2">
                        <p className="px-3 pt-2 pb-1 text-[10px] font-black text-emerald-500/70 uppercase tracking-[0.2em]">
                            Supermarket
                        </p>
                        <Link
                            href="/dashboard/pos"
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-[20px] transition-all duration-300 group ${pathname.startsWith("/dashboard/pos") ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/20" : "text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent"}`}
                        >
                            <Monitor className="w-4 h-4 shrink-0" />
                            <span className="font-medium text-[13px]">Multi-Caisses POS</span>
                            {pathname.startsWith("/dashboard/pos") && (
                                <div className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]" />
                            )}
                        </Link>
                        <Link
                            href="/dashboard/inventaire"
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-[20px] transition-all duration-300 group ${pathname === "/dashboard/inventaire" ? "bg-amber-500/15 text-amber-400 border border-amber-500/20" : "text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent"}`}
                        >
                            <Package className="w-4 h-4 shrink-0" />
                            <span className="font-medium text-[13px]">Stock & Rayons</span>
                        </Link>
                    </div>
                )}

                {/* Microfinance — section bancaire (rôles : voir microfinance-rbac) */}
                {isMicrofinancePlanUser(user) && (
                    <div className="px-4 mt-4 mb-2">
                        <p className="px-3 pt-2 pb-1 text-[10px] font-black text-violet-500/70 uppercase tracking-[0.2em]">
                            Microfinance
                        </p>
                        {([
                            { href: "/dashboard/microfinance", key: "home" as const, icon: Landmark, label: "Tableau de bord MF" },
                            { href: "/dashboard/microfinance/admin", key: "admin" as const, icon: BarChart3, label: "Direction (Super-Admin)" },
                            { href: "/dashboard/microfinance/team", key: "team" as const, icon: UserCog, label: "Équipe & rôles" },
                            { href: "/dashboard/microfinance/members", key: "members" as const, icon: UserCheck, label: "Membres & KYC" },
                            { href: "/dashboard/microfinance/session", key: "session" as const, icon: ClipboardCheck, label: "Session de Guichet" },
                            { href: "/dashboard/microfinance/teller", key: "teller" as const, icon: Wallet, label: "Guichet Opérations" },
                            { href: "/dashboard/microfinance/loans", key: "loans" as const, icon: CreditCard, label: "Module Crédit" },
                            { href: "/dashboard/microfinance/credit-simulator", key: "credit_simulator" as const, icon: Calculator, label: "Simulateur crédit" },
                            { href: "/dashboard/microfinance/reports", key: "reports" as const, icon: BarChart3, label: "Rapports & EOD" },
                            { href: "/dashboard/microfinance/audit", key: "audit" as const, icon: FileSearch, label: "Journal & audit" },
                        ] as const)
                            .filter((item) => {
                                const role = resolveEffectiveMfRole(user);
                                if (!role) return false;
                                return mfNavKeysForRole(role).has(item.key);
                            })
                            .map(item => (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-[20px] transition-all duration-300 group ${
                                    pathname.startsWith(item.href) && (item.href !== "/dashboard/microfinance" || pathname === "/dashboard/microfinance")
                                        ? "bg-violet-500/15 text-violet-400 border border-violet-500/20"
                                        : "text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent"
                                }`}
                            >
                                <item.icon className="w-4 h-4 shrink-0" />
                                <span className="font-medium text-[13px]">{item.label}</span>
                                {pathname.startsWith(item.href) && (item.href !== "/dashboard/microfinance" || pathname === "/dashboard/microfinance") && (
                                    <div className="ml-auto w-1.5 h-1.5 rounded-full bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.6)]" />
                                )}
                            </Link>
                        ))}
                        {resolveEffectiveMfRole(user) === 'mf_super_admin' ? (
                            <Link
                                href="/dashboard/marketing/promotions"
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-[20px] transition-all duration-300 group ${
                                    pathname.startsWith('/dashboard/marketing/promotions')
                                        ? 'bg-violet-500/15 text-violet-400 border border-violet-500/20'
                                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent'
                                }`}
                            >
                                <Megaphone className="w-4 h-4 shrink-0" />
                                <span className="font-medium text-[13px]">Promotions portail</span>
                            </Link>
                        ) : null}
                    </div>
                )}

                {/* École — pôles repliables */}
                {isSchool && (
                    <div className="px-4 mt-2 mb-4 space-y-1">
                        <p className="px-3 pt-4 pb-1 text-[10px] font-black text-slate-500 uppercase tracking-[0.2em]">
                            Établissement
                        </p>

                        {showSchoolFinanceMenu ? (
                            <SidebarCollapsible
                                title="Finance"
                                icon={Wallet}
                                open={openSchoolFinance}
                                onToggle={() => setOpenSchoolFinance((o) => !o)}
                                groupActive={isSchoolFinancePath(pathname)}
                            >
                                {showSchoolBudgetLink ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/budget"
                                        icon={Target}
                                        label="Budget école"
                                        isActive={pathname.startsWith("/dashboard/school/budget")}
                                    />
                                ) : null}
                                {schoolFinanceCoreRoles ? (
                                    <>
                                        {showSchoolComptabiliteDashboard ? (
                                            <SchoolSubNavLink
                                                href="/dashboard/school/comptabilite"
                                                icon={Calculator}
                                                label="Tableau de bord comptable"
                                                isActive={pathname.startsWith("/dashboard/school/comptabilite")}
                                            />
                                        ) : null}
                                        <SchoolSubNavLink
                                            href="/dashboard/school/accounting"
                                            icon={PieChart}
                                            label="Tableau de bord"
                                            isActive={pathname === "/dashboard/school/accounting"}
                                        />
                                        <SchoolSubNavLink
                                            href="/dashboard/school/accounting/encaisser"
                                            icon={Receipt}
                                            label="Encaissements"
                                            isActive={pathname.startsWith("/dashboard/school/accounting/encaisser")}
                                        />
                                        <SchoolSubNavLink
                                            href="/dashboard/school/accounting/fee-types"
                                            icon={Tag}
                                            label="Motifs de frais"
                                            isActive={pathname.startsWith("/dashboard/school/accounting/fee-types")}
                                        />
                                        <SchoolSubNavLink
                                            href="/dashboard/school/accounting/dettes"
                                            icon={AlertCircle}
                                            label="Dettes"
                                            isActive={pathname.startsWith("/dashboard/school/accounting/dettes")}
                                        />
                                        {showSchoolFinanceAccountingLinks ? (
                                            <SchoolSubNavLink
                                                href="/dashboard/school/accounting/depenses"
                                                icon={Banknote}
                                                label="Dépenses"
                                                isActive={pathname.startsWith("/dashboard/school/accounting/depenses")}
                                            />
                                        ) : null}
                                    </>
                                ) : null}
                                {schoolFinanceCheckRoles ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/finance/check"
                                        icon={ScanLine}
                                        label="Contrôle financier"
                                        isActive={pathname.startsWith("/dashboard/school/finance/check")}
                                    />
                                ) : null}
                            </SidebarCollapsible>
                        ) : null}

                        {showSchoolOhadaMenu ? (
                            <SidebarCollapsible
                                title="Comptabilité OHADA"
                                icon={Calculator}
                                open={openSchoolOhada}
                                onToggle={() => setOpenSchoolOhada((o) => !o)}
                                groupActive={isSchoolOhadaPath(pathname)}
                            >
                                <SchoolSubNavLink
                                    href="/dashboard/school/accounting/journal"
                                    icon={BookOpen}
                                    label="Journal"
                                    isActive={pathname.startsWith("/dashboard/school/accounting/journal")}
                                />
                                <SchoolSubNavLink
                                    href="/dashboard/school/accounting/grand-livre"
                                    icon={Layers}
                                    label="Grand livre"
                                    isActive={pathname.startsWith("/dashboard/school/accounting/grand-livre")}
                                />
                                <SchoolSubNavLink
                                    href="/dashboard/school/accounting/balance"
                                    icon={Scale}
                                    label="Balance"
                                    isActive={pathname.startsWith("/dashboard/school/accounting/balance")}
                                />
                                <SchoolSubNavLink
                                    href="/dashboard/school/accounting/plan-comptes"
                                    icon={Library}
                                    label="Plan comptes"
                                    isActive={pathname.startsWith("/dashboard/school/accounting/plan-comptes")}
                                />
                            </SidebarCollapsible>
                        ) : null}

                        {showSchoolDirectionMenu ? (
                            <SidebarCollapsible
                                title="Direction"
                                icon={BarChart3}
                                open={openSchoolDirection}
                                onToggle={() => setOpenSchoolDirection((o) => !o)}
                                groupActive={isSchoolDirectionPath(pathname)}
                            >
                                {showSchoolDirectionReports ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/reports"
                                        icon={BarChart3}
                                        label="Rapports"
                                        isActive={pathname.startsWith("/dashboard/school/reports")}
                                    />
                                ) : null}
                                {showSchoolDirectionStaff ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/staff"
                                        icon={Users}
                                        label="Personnel"
                                        isActive={pathname === "/dashboard/staff"}
                                    />
                                ) : null}
                            </SidebarCollapsible>
                        ) : null}

                        {showSchoolVieMenu ? (
                            <SidebarCollapsible
                                title="Vie scolaire"
                                icon={School}
                                open={openSchoolVieScolaire}
                                onToggle={() => setOpenSchoolVieScolaire((o) => !o)}
                                groupActive={isSchoolVieScolairePath(pathname)}
                            >
                                {canSchoolStudentsLink ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/students"
                                        icon={Users}
                                        label="Élèves"
                                        isActive={
                                            pathname.startsWith("/dashboard/school/students") &&
                                            !pathname.includes("/students/cards")
                                        }
                                    />
                                ) : null}
                                {showVieCards ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/students/cards"
                                        icon={CreditCard}
                                        label="Cartes QR"
                                        isActive={pathname.includes("/students/cards")}
                                    />
                                ) : null}
                                {showVieScanner ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/scanner"
                                        icon={ScanLine}
                                        label="Scanner QR"
                                        isActive={pathname.startsWith("/dashboard/school/scanner")}
                                    />
                                ) : null}
                                {showVieBulletins ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/bulletins"
                                        icon={FileText}
                                        label="Bulletins"
                                        isActive={pathname.startsWith("/dashboard/school/bulletins")}
                                    />
                                ) : null}
                                {showVieBulletins ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/horaires"
                                        icon={Clock}
                                        label="Emploi du temps"
                                        isActive={pathname.startsWith("/dashboard/school/horaires")}
                                    />
                                ) : null}
                                {showVieBulletins ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/deliberation"
                                        icon={Gavel}
                                        label="Délibération"
                                        isActive={pathname.startsWith("/dashboard/school/deliberation")}
                                    />
                                ) : null}
                                {showViePresence ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/presence"
                                        icon={ClipboardCheck}
                                        label="Présence élèves"
                                        isActive={pathname.startsWith("/dashboard/school/presence") && !pathname.includes("teacher")}
                                    />
                                ) : null}
                                {showVieTeacherPresence ? (
                                    <SchoolSubNavLink
                                        href="/dashboard/school/teacher-presence"
                                        icon={UserCheck}
                                        label="Présence enseignants"
                                        isActive={pathname.startsWith("/dashboard/school/teacher-presence")}
                                    />
                                ) : null}
                            </SidebarCollapsible>
                        ) : null}
                    </div>
                )}

                {/* User Account / Logout */}
                <div className="p-4 border-t border-blue-900/30">
                    <Link href="/dashboard/profile" className="p-3 bg-[var(--card-bg)] rounded-[20px] mb-4 flex items-center gap-3 border border-white/[0.08] hover:bg-white/[0.06] backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] hover:scale-[1.02] group/user">
                        <div className="w-8 h-8 rounded-[12px] bg-orange-500/15 flex items-center justify-center text-orange-400 font-bold border border-white/[0.08] group-hover/user:border-orange-400/40 group-hover/user:text-orange-300 transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]">
                            {user.name?.charAt(0)}
                        </div>
                        <div className="flex-1 overflow-hidden">
                            <p className="text-xs font-bold truncate text-[#FFFFFF] group-hover/user:text-[#F59E0B] transition-colors">{user.name}</p>
                            <p className="text-[10px] text-[#E0E0E0] uppercase">
                                {getDashboardSidebarAccountRoleLabel(user, t)}
                            </p>
                        </div>
                    </Link>
                    <button
                        onClick={() => signOut(auth)}
                        className="w-full flex items-center gap-3 px-4 py-3 text-red-500 hover:bg-red-500/5 rounded-[20px] transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] group hover:scale-[1.01]"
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
