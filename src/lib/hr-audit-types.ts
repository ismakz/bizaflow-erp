/**
 * Journal d’audit RH — collection racine `hr_audit_logs`.
 * Lecture réservée au propriétaire institution ; écriture par personnel habilité (RH / owner).
 */

export type HrAuditTargetType = 'employee' | 'payroll_run' | 'other';

/** Filtres UI (journal audit Owner). */
export type HrAuditActionCategory =
    | ''
    | 'salary_change'
    | 'payroll_validation'
    | 'employee_deletion';

export interface HrAuditLogEntry {
    id?: string;
    institutionId: string;
    actorUid: string;
    /** Ex. employee.salary_updated, payroll.marked_paid */
    action: string;
    targetType: HrAuditTargetType;
    targetId: string;
    /** Résumé lisible (liste / export). */
    summary: string;
    /** Données structurées (anciens montants, motif, etc.). */
    details?: Record<string, unknown>;
    createdAt?: unknown;
}
