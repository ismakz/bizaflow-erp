import type { UserProfile } from '@/lib/firebase';
import type { TranslationKey } from '@/lib/translations';
import {
    isMicrofinanceInstitutionOwner,
    isMicrofinanceStaffRole,
    resolveEffectiveMfRole,
    type MicrofinanceStaffRole,
} from '@/lib/microfinance-rbac';

/** Aligné sur `useTranslation().t` (clés JSON). */
export type DashboardTranslateFn = (
    key: TranslationKey,
    params?: Record<string, unknown>
) => string;

export const MF_STAFF_ROLE_I18N_KEYS: Record<MicrofinanceStaffRole, TranslationKey> = {
    mf_agency_manager: 'mf_role_mf_agency_manager',
    mf_credit_officer: 'mf_role_mf_credit_officer',
    mf_teller: 'mf_role_mf_teller',
    mf_auditor: 'mf_role_mf_auditor',
    mf_accountant: 'mf_role_mf_accountant',
};

export function translateMicrofinanceStaffRole(
    t: DashboardTranslateFn,
    role: MicrofinanceStaffRole
): string {
    return t(MF_STAFF_ROLE_I18N_KEYS[role]);
}

/** Sous-titre rôle sous le nom (sidebar profil). */
export function getDashboardSidebarAccountRoleLabel(
    user: UserProfile,
    t: DashboardTranslateFn
): string {
    const roleLC = (user.role || '').toLowerCase();
    if (user.role === 'merchant') {
        if (user.businessType === 'school') return t('dashboard_badge_school_merchant');
        if (isMicrofinanceInstitutionOwner(user)) return t('mf_institution_owner_role');
        return t('merchant_role');
    }
    if (user.role === 'staff') {
        const eff = resolveEffectiveMfRole(user);
        if (eff && eff !== 'mf_super_admin' && isMicrofinanceStaffRole(eff)) {
            return translateMicrofinanceStaffRole(t, eff);
        }
        return t('agent_role');
    }
    if (roleLC === 'admin_ecole') return t('dashboard_badge_admin_ecole_role');
    return user.role || '';
}

/** Ligne rôle orange (header dashboard). */
export function getDashboardHeaderRoleLabel(
    profile: UserProfile | null | undefined,
    t: DashboardTranslateFn
): string {
    if (!profile?.role) return t('user_role');
    const rl = profile.role.toLowerCase();
    if (rl === 'merchant') {
        if (profile.businessType === 'school') return t('dashboard_badge_school_merchant');
        if (isMicrofinanceInstitutionOwner(profile)) return t('mf_institution_owner_role');
        return t('merchant_role');
    }
    if (rl === 'staff') {
        const eff = resolveEffectiveMfRole(profile);
        if (eff && eff !== 'mf_super_admin' && isMicrofinanceStaffRole(eff)) {
            return translateMicrofinanceStaffRole(t, eff);
        }
        return t('agent_role');
    }
    if (rl === 'ceo') return t('ceo_role');
    if (rl === 'director') return t('director_role');
    return profile.role.toUpperCase() || t('user_role');
}

/** Titre espace quand `employerName` / `businessName` absents (header). */
export function getDashboardWorkspaceFallbackLabel(
    profile: UserProfile | null | undefined,
    t: DashboardTranslateFn
): string {
    if (!profile) return t('sales_space');
    if (profile.businessType === 'school') return t('school_workspace_fallback');
    if (isMicrofinanceInstitutionOwner(profile)) return t('mf_institution_workspace');
    return t('sales_space');
}
