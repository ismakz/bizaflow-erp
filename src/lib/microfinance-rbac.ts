import type { UserProfile } from '@/lib/firebase';
import { getMerchantPlan } from '@/lib/firebase';

/**
 * RBAC Microfinance.
 * - **ADMIN MF** = propriétaire d’institution (`role: merchant` ou alias `admin_mf` / `ADMIN_MF`, plan MF) → `mf_super_admin` effectif.
 * - Personnel : `mf_agency_manager`, `mf_credit_officer`, `mf_teller`, `mf_auditor`, `mf_accountant`.
 */

/** Propriétaire d’établissement ERP : `merchant` ou alias console / Firestore `admin_mf`. */
export function isMerchantInstitutionOwnerRole(role: string | undefined | null): boolean {
    const r = (role || '').toLowerCase();
    return r === 'merchant' || r === 'admin_mf';
}

/** Rôles métier microfinance (champ `users.microfinanceRole` pour le personnel). */
export const MF_STAFF_ROLES = [
    'mf_agency_manager',
    'mf_credit_officer',
    'mf_teller',
    'mf_auditor',
    'mf_accountant',
] as const;

/** Accès self-service membre (données propres uniquement). */
export const MF_MEMBER_PORTAL_ROLE = 'mf_member_portal' as const;

export type MicrofinanceStaffRole = (typeof MF_STAFF_ROLES)[number];

export type MicrofinanceEffectiveRole = 'mf_super_admin' | MicrofinanceStaffRole;

export type MfNavKey =
    | 'home'
    | 'admin'
    | 'members'
    | 'session'
    | 'teller'
    | 'loans'
    | 'credit_simulator'
    | 'reports'
    | 'audit'
    | 'team';

export function isMicrofinanceStaffRole(s: string | undefined | null): s is MicrofinanceStaffRole {
    return !!s && (MF_STAFF_ROLES as readonly string[]).includes(s);
}

/** Compte personnel MF suspendu (champ `users.microfinanceSuspended`). */
export function isMicrofinanceStaffSuspended(user: UserProfile | null | undefined): boolean {
    return user?.microfinanceSuspended === true;
}

/** Admin institution (propriétaire plan MF) — gestion équipe, paramètres, clôture. */
export function canManageMicrofinanceTeam(user: UserProfile | null | undefined): boolean {
    if (!user || !isMerchantInstitutionOwnerRole(user.role)) return false;
    return getMerchantPlan(user) === 'microfinance' || user.businessType === 'microfinance';
}

/** Journal d’audit « narratif » (actions critiques) : admin institution + auditeur. */
export function canViewMicrofinanceSecurityJournal(user: UserProfile | null | undefined): boolean {
    const role = resolveEffectiveMfRole(user);
    if (!role) return false;
    return role === 'mf_super_admin' || role === 'mf_auditor';
}

/** Institution MF : UID du marchand propriétaire (pour le personnel = merchantId). */
export function getMicrofinanceInstitutionId(user: UserProfile | null | undefined): string {
    if (!user) return '';
    if (isMerchantInstitutionOwnerRole(user.role)) return user.uid;
    return user.merchantId ?? '';
}

export function isMicrofinanceMemberPortalUser(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    if ((user.role || '').toLowerCase() !== 'staff') return false;
    if (isMicrofinanceStaffSuspended(user)) return false;
    return (
        user.microfinanceRole === MF_MEMBER_PORTAL_ROLE
        && !!user.merchantId
        && !!user.mfPortalMemberId
    );
}

export function isMicrofinancePlanUser(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    if (isMicrofinanceMemberPortalUser(user)) return false;
    if (user.role === 'staff' && isMicrofinanceStaffSuspended(user)) return false;
    /** Alias institution MF (Firestore / console) : accès module même si plan_type / businessType absents ou désalignés. */
    if ((user.role || '').toLowerCase() === 'admin_mf') return true;
    if (getMerchantPlan(user) === 'microfinance' || user.businessType === 'microfinance') {
        return isMerchantInstitutionOwnerRole(user.role) || user.role === 'staff';
    }
    return user.role === 'staff' && !!user.microfinanceRole;
}

/**
 * Propriétaire d’abonnement **microfinance** (institution MF).
 * Même `role: merchant` qu’un commerce classique, mais plan / businessType MF — à ne pas confondre avec un commerçant détail.
 */
export function isMicrofinanceInstitutionOwner(user: UserProfile | null | undefined): boolean {
    return !!user && isMerchantInstitutionOwnerRole(user.role) && isMicrofinancePlanUser(user);
}

export function resolveEffectiveMfRole(user: UserProfile | null | undefined): MicrofinanceEffectiveRole | null {
    if (!user || !isMicrofinancePlanUser(user)) return null;
    if (isMerchantInstitutionOwnerRole(user.role)) return 'mf_super_admin';
    const mr = user.microfinanceRole;
    if (mr && isMicrofinanceStaffRole(mr)) return mr;
    return 'mf_teller';
}

export function mfNavKeysForRole(role: MicrofinanceEffectiveRole): Set<MfNavKey> {
    switch (role) {
        case 'mf_super_admin':
            return new Set([
                'home',
                'admin',
                'team',
                'members',
                'session',
                'teller',
                'loans',
                'credit_simulator',
                'reports',
                'audit',
            ]);
        case 'mf_agency_manager':
            return new Set(['home', 'members', 'session', 'teller', 'loans', 'credit_simulator', 'reports']);
        case 'mf_credit_officer':
            return new Set(['home', 'members', 'loans', 'credit_simulator', 'reports']);
        case 'mf_teller':
            return new Set(['home', 'session', 'teller']);
        case 'mf_auditor':
            return new Set(['home', 'reports', 'audit']);
        case 'mf_accountant':
            return new Set(['home', 'reports']);
        default:
            return new Set();
    }
}

export function microfinancePathToNavKey(pathname: string): MfNavKey | null {
    if (!pathname.startsWith('/dashboard/microfinance')) return null;
    if (pathname === '/dashboard/microfinance' || pathname === '/dashboard/microfinance/') return 'home';
    if (pathname.startsWith('/dashboard/microfinance/admin')) return 'admin';
    if (pathname.startsWith('/dashboard/microfinance/members')) return 'members';
    if (pathname.startsWith('/dashboard/microfinance/session')) return 'session';
    if (pathname.startsWith('/dashboard/microfinance/teller')) return 'teller';
    if (pathname.startsWith('/dashboard/microfinance/loans')) return 'loans';
    if (pathname.startsWith('/dashboard/microfinance/credit-simulator')) return 'credit_simulator';
    if (pathname.startsWith('/dashboard/microfinance/reports')) return 'reports';
    if (pathname.startsWith('/dashboard/microfinance/audit')) return 'audit';
    if (pathname.startsWith('/dashboard/microfinance/team')) return 'team';
    return null;
}

export function isMicrofinanceDashboardPathAllowed(
    user: UserProfile | null | undefined,
    pathname: string
): boolean {
    if (!pathname.startsWith('/dashboard/microfinance')) return true;
    if (isMicrofinanceMemberPortalUser(user)) {
        return pathname.startsWith('/dashboard/microfinance/member');
    }
    if (!isMicrofinancePlanUser(user)) return false;
    const role = resolveEffectiveMfRole(user);
    if (!role) return false;
    const key = microfinancePathToNavKey(pathname);
    if (!key) return true;
    return mfNavKeysForRole(role).has(key);
}

/** Crédit / dossiers prêt + `loan_applications` (aligné sur `mfWritesLoans` côté règles). */
export function canWriteMicrofinanceLoans(user: UserProfile | null | undefined): boolean {
    const role = resolveEffectiveMfRole(user);
    if (!role) return false;
    return role === 'mf_super_admin' || role === 'mf_agency_manager' || role === 'mf_credit_officer';
}

/** Libellés FR statiques (sélecteurs, exports). Préférer `translateMicrofinanceStaffRole` côté UI avec i18n. */
export const MF_ROLE_LABELS: Record<MicrofinanceStaffRole, string> = {
    mf_agency_manager: "Gérant d'agence",
    mf_credit_officer: 'Agent de crédit',
    mf_teller: 'Guichetier (caisse)',
    mf_auditor: 'Auditeur',
    mf_accountant: 'Comptable',
};
