/**
 * Phase A — Fonctionnalités RH conditionnées au plan d’abonnement Bizaflow (tenant = institution cliente).
 * Ne supprime pas l’accès au module RH de base ; affine les blocs « premium ».
 */

import type { UserProfile } from '@/lib/firebase';
import { getMerchantPlan, type SubscriptionPlanKey } from '@/lib/firebase';
import { hrCanAccessModule } from '@/lib/hr-rbac';

const PLANS_WITH_EMPLOYEE_LOANS: SubscriptionPlanKey[] = [
    'avec',
    'business',
    'industry',
    'microfinance',
    'school',
    'supermarket',
];

export type HrModuleFeatureFlags = {
    /** Module congés (demandes + validation + présence). */
    leaves: boolean;
    /** Prêts internes employés + échéancier. */
    employeeLoans: boolean;
    /** Suggestions automatiques avances / prêts sur les lignes de paie. */
    payrollDeductionSuggestions: boolean;
};

export function getHrModuleFeatureFlags(profile: UserProfile | null | undefined): HrModuleFeatureFlags {
    if (!hrCanAccessModule(profile)) {
        return { leaves: false, employeeLoans: false, payrollDeductionSuggestions: false };
    }
    const plan = profile ? getMerchantPlan(profile) : 'standard';
    const loans =
        PLANS_WITH_EMPLOYEE_LOANS.includes(plan) ||
        profile?.businessType === 'avec' ||
        profile?.businessType === 'microfinance' ||
        profile?.businessType === 'school' ||
        profile?.businessType === 'supermarket' ||
        profile?.businessType === 'industry';

    return {
        leaves: true,
        employeeLoans: loans,
        payrollDeductionSuggestions: true,
    };
}
