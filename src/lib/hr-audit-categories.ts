/**
 * Catégories d’actions pour le filtre UI du journal d’audit RH.
 */

import type { HrAuditActionCategory } from '@/lib/hr-audit-types';

export const HR_AUDIT_ACTION = {
    SALARY_UPDATED: 'employee.salary_updated',
    PAYROLL_MARKED_PAID: 'payroll.marked_paid',
    EMPLOYEE_DELETED: 'employee.deleted',
} as const;

export function auditActionMatchesCategory(action: string, category: HrAuditActionCategory): boolean {
    if (!category) return true;
    switch (category) {
        case 'salary_change':
            return action === HR_AUDIT_ACTION.SALARY_UPDATED;
        case 'payroll_validation':
            return action === HR_AUDIT_ACTION.PAYROLL_MARKED_PAID;
        case 'employee_deletion':
            return action === HR_AUDIT_ACTION.EMPLOYEE_DELETED;
        default:
            return true;
    }
}
