/**
 * Garde API microfinance (Firebase Admin) : institution + rôle métier.
 */
import type { Firestore } from 'firebase-admin/firestore';
import {
    MF_STAFF_ROLES,
    type MicrofinanceEffectiveRole,
    type MicrofinanceStaffRole,
} from '@/lib/microfinance-rbac';

export function assertCallerOwnsInstitution(callerUid: string, institutionId: string): void {
    if (!callerUid || callerUid !== institutionId) {
        throw new Error('FORBIDDEN: accès non autorisé à cette institution.');
    }
}

export async function resolveMfEffectiveRoleAdmin(
    db: Firestore,
    callerUid: string,
    institutionId: string
): Promise<MicrofinanceEffectiveRole> {
    if (callerUid === institutionId) return 'mf_super_admin';
    const snap = await db.collection('users').doc(callerUid).get();
    if (!snap.exists) throw new Error('FORBIDDEN');
    const u = snap.data() as { merchantId?: string; microfinanceRole?: string; microfinanceSuspended?: boolean };
    if (u.merchantId !== institutionId) {
        throw new Error('FORBIDDEN: accès non autorisé à cette institution.');
    }
    if (u.microfinanceSuspended === true) {
        throw new Error('FORBIDDEN: compte personnel microfinance suspendu.');
    }
    const raw = u.microfinanceRole;
    if (raw && (MF_STAFF_ROLES as readonly string[]).includes(raw)) {
        return raw as MicrofinanceStaffRole;
    }
    return 'mf_teller';
}

function assertLoanAction(
    role: MicrofinanceEffectiveRole,
    action: 'approve' | 'reject' | 'disburse' | 'repay' | 'approve_loan',
): void {
    /** Validation + décaissement atomique : uniquement direction institution ou gérant d’agence. */
    if (action === 'approve_loan') {
        if (role !== 'mf_super_admin' && role !== 'mf_agency_manager') {
            throw new Error(
                'FORBIDDEN: approbation et décaissement réservés au propriétaire institution ou au gérant d’agence.',
            );
        }
        return;
    }
    if (action === 'approve' || action === 'reject') {
        if (role !== 'mf_super_admin' && role !== 'mf_agency_manager') {
            throw new Error('FORBIDDEN: validation crédit réservée à la direction ou au responsable d’agence.');
        }
        return;
    }
    if (action === 'disburse') {
        if (!['mf_super_admin', 'mf_agency_manager', 'mf_credit_officer'].includes(role)) {
            throw new Error('FORBIDDEN: décaissement réservé à la direction, au gérant ou à l’agent de crédit.');
        }
        return;
    }
    if (!['mf_super_admin', 'mf_agency_manager', 'mf_credit_officer'].includes(role)) {
        throw new Error('FORBIDDEN: remboursement réservé à la direction, au gérant ou à l’agent de crédit.');
    }
}

export async function assertMfLoanAction(
    db: Firestore,
    callerUid: string,
    institutionId: string,
    action: 'approve' | 'reject' | 'disburse' | 'repay' | 'approve_loan',
): Promise<void> {
    const role = await resolveMfEffectiveRoleAdmin(db, callerUid, institutionId);
    assertLoanAction(role, action);
}

export async function assertMfTellerFinancialOps(
    db: Firestore,
    callerUid: string,
    institutionId: string
): Promise<void> {
    const role = await resolveMfEffectiveRoleAdmin(db, callerUid, institutionId);
    if (!['mf_super_admin', 'mf_agency_manager', 'mf_teller'].includes(role)) {
        throw new Error('FORBIDDEN: opération de caisse réservée au guichet ou au responsable d’agence.');
    }
}

/**
 * Retraits ≥ plafond : approverId doit être le propriétaire institution ou un responsable d’agence (même merchantId).
 */
/** Émission d’un code de double validation : propriétaire MF ou gérant d’agence uniquement. */
export async function assertCanCreateDualApprovalCode(
    db: Firestore,
    callerUid: string,
    institutionId: string,
): Promise<void> {
    const role = await resolveMfEffectiveRoleAdmin(db, callerUid, institutionId);
    if (role !== 'mf_super_admin' && role !== 'mf_agency_manager') {
        throw new Error('FORBIDDEN: seul le gérant ou le propriétaire institution peut émettre un code.');
    }
}

export async function assertValidWithdrawalApprover(
    db: Firestore,
    approverId: string,
    institutionId: string
): Promise<void> {
    if (!approverId) throw new Error('APPROVER_REQUIRED');
    if (approverId === institutionId) return;
    const snap = await db.collection('users').doc(approverId).get();
    if (!snap.exists) throw new Error('APPROVER_NOT_FOUND');
    const u = snap.data() as { merchantId?: string; microfinanceRole?: string };
    if (u.merchantId !== institutionId) throw new Error('APPROVER_FORBIDDEN');
    if (u.microfinanceRole === 'mf_agency_manager') return;
    throw new Error('APPROVER_INVALID_ROLE: le superviseur doit être le gérant d’agence ou le propriétaire.');
}
