import type { UserProfile } from "@/lib/firebase";

/**
 * Rôles qui partagent le layout / navigation « module École ».
 * Centralisé pour éviter les divergences avec `dashboard/page.tsx` et la sidebar.
 */
export const SCHOOL_LAYOUT_ROLE_SLUGS: readonly string[] = [
    "enseignant",
    "titulaire",
    "surveillant",
    "comptable",
    "secrétaire",
    "secretaire",
    "directeur",
    "proviseur adjoint",
    "préfet des études",
    "coordinateur",
    "gardien de sécurité",
    "bibliothécaire",
    "laborantin",
    "agent de maintenance",
    "admin_ecole",
    "admin ecole",
];

function normalizeRole(role: string | undefined): string {
    return (role ?? "").toLowerCase().trim();
}

export function isSchoolLayoutRole(role: string | undefined): boolean {
    const r = normalizeRole(role);
    return SCHOOL_LAYOUT_ROLE_SLUGS.includes(r);
}

function schoolSubscriptionIsExpired(subscriptionExpiresAt: unknown): boolean {
    if (subscriptionExpiresAt == null) return true;
    try {
        const sub = subscriptionExpiresAt as { toDate?: () => Date };
        const d =
            typeof sub.toDate === "function"
                ? sub.toDate()
                : new Date(subscriptionExpiresAt as string | number);
        return Number.isNaN(d.getTime()) || d.getTime() <= Date.now();
    } catch {
        return true;
    }
}

/**
 * Contexte « école » pour le dashboard principal : évite de mélanger logique Business / École.
 */
export function getDashboardSchoolContext(user: UserProfile) {
    const roleLC = normalizeRole(user.role);
    const isSchoolRoleLayout = isSchoolLayoutRole(user.role);
    const isSchool = user.businessType === "school" || isSchoolRoleLayout;
    const isSchoolExpired = isSchool && schoolSubscriptionIsExpired(user.subscriptionExpiresAt);

    return {
        roleLC,
        isSchoolRoleLayout,
        isSchool,
        isSchoolExpired,
    };
}

export type DashboardHomeBranch = "member" | "school_expired" | "avec" | "default";

export function getDashboardHomeBranch(user: UserProfile): DashboardHomeBranch {
    if (user.role === "member") return "member";
    const { isSchoolExpired, isSchool } = getDashboardSchoolContext(user);
    if (isSchool && isSchoolExpired) return "school_expired";
    if (user.businessType === "avec") return "avec";
    return "default";
}

/** Merchant / staff sur compte coopératif : navigation restreinte (pas de commerce détail). */
export function isAvecCommerceUser(profile: UserProfile | null | undefined): boolean {
    if (!profile) return false;
    const r = normalizeRole(profile.role);
    return profile.businessType === "avec" && (r === "merchant" || r === "staff");
}

/** Sous-routes autorisées pour un utilisateur AVEC (hors école / CEO / agent pur). */
export function isDashboardPathAllowedForAvecCommerceUser(pathname: string): boolean {
    if (pathname === "/dashboard" || pathname === "/dashboard/") return true;
    const prefixes = [
        "/dashboard/avec",
        "/dashboard/communications",
        "/dashboard/subscription",
        "/dashboard/profile",
        "/dashboard/wallet",
    ];
    return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
