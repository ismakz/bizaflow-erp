import type { UserProfile } from '@/lib/firebase';
import { getMerchantPlan } from '@/lib/firebase';
import { isMerchantInstitutionOwnerRole } from '@/lib/microfinance-rbac';

export type HrInstitutionRole = 'hr_manager' | 'accountant';

/** Rôle RH côté institution (personnel `staff` ou propriétaire). */
export function getHrInstitutionRole(profile: UserProfile | null | undefined): HrInstitutionRole | null {
    if (!profile) return null;
    const raw = (profile as { hrInstitutionRole?: string }).hrInstitutionRole;
    if (raw === 'hr_manager' || raw === 'accountant') return raw;
    return null;
}

export function isHrInstitutionOwner(profile: UserProfile | null | undefined): boolean {
    return !!profile && isMerchantInstitutionOwnerRole(profile.role);
}

/** Propriétaire = tous les pouvoirs RH + comptable paie. */
export function hrIsFullAccess(profile: UserProfile | null | undefined): boolean {
    return isHrInstitutionOwner(profile);
}

export function hrCanManageEmployees(profile: UserProfile | null | undefined): boolean {
    if (hrIsFullAccess(profile)) return true;
    return getHrInstitutionRole(profile) === 'hr_manager';
}

export function hrCanManageDepartments(profile: UserProfile | null | undefined): boolean {
    return hrCanManageEmployees(profile);
}

export function hrCanEditPayrollDraft(profile: UserProfile | null | undefined): boolean {
    if (hrIsFullAccess(profile)) return true;
    return getHrInstitutionRole(profile) === 'hr_manager';
}

export function hrCanSubmitPayrollToAccountant(profile: UserProfile | null | undefined): boolean {
    if (hrIsFullAccess(profile)) return true;
    return getHrInstitutionRole(profile) === 'hr_manager';
}

export function hrCanAuditAndApprovePayroll(profile: UserProfile | null | undefined): boolean {
    if (hrIsFullAccess(profile)) return true;
    return getHrInstitutionRole(profile) === 'accountant';
}

export function hrCanMarkPayrollPaid(profile: UserProfile | null | undefined): boolean {
    return hrCanAuditAndApprovePayroll(profile);
}

export function hrCanCreateSalaryAdvanceRequest(profile: UserProfile | null | undefined): boolean {
    return hrCanManageEmployees(profile);
}

export function hrCanValidateSalaryAdvance(profile: UserProfile | null | undefined): boolean {
    return hrCanAuditAndApprovePayroll(profile);
}

export function hrCanAccessModule(profile: UserProfile | null | undefined): boolean {
    if (!profile) return false;
    if (isHrInstitutionOwner(profile)) return true;
    if (profile.role !== 'staff' || !profile.merchantId) return false;
    return !!getHrInstitutionRole(profile);
}

/** Utilisateur portail self-service RH (lecture fiche / bulletins / demandes). */
export function isHrEmployeePortalUser(profile: UserProfile | null | undefined): boolean {
    if (!profile) return false;
    const r = (profile.role || '').toLowerCase();
    if (r !== 'employee') return false;
    const eid = (profile as { hrEmployeeId?: string }).hrEmployeeId?.trim();
    const cid =
        (profile as { companyId?: string }).companyId?.trim() ||
        (profile as { hrInstitutionId?: string }).hrInstitutionId?.trim();
    return !!eid && !!cid;
}

/** Libellé menu / effectif selon le secteur. */
export function getHrWorkforceLabelKey(profile: UserProfile | null | undefined): string {
    const plan = profile ? getMerchantPlan(profile) : 'standard';
    const bt = profile?.businessType;
    if (bt === 'school' || plan === 'school') return 'hr_label_workforce_school';
    if (bt === 'microfinance' || plan === 'microfinance') return 'hr_label_workforce_mf';
    if (bt === 'industry' || plan === 'industry') return 'hr_label_workforce_industry';
    if (bt === 'business' || plan === 'business') return 'hr_label_workforce_business';
    return 'hr_label_workforce_default';
}
