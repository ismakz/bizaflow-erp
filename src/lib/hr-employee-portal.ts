/**
 * Portail employé (self-service) — requêtes bornées à hrEmployeeId + hrInstitutionId.
 */

import {
    addDoc,
    collection,
    doc,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
    where,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { UserProfile } from '@/lib/firebase';
import { createLeaveRequest } from '@/lib/hr-leaves';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import { updateEmployee } from '@/lib/hr-employees';
import type {
    HrEmployeeLoan,
    HrEmployeeProfileRequest,
    HrLeaveRequest,
    HrPayrollHistoryEntry,
    HrPayrollRun,
    HrSalaryAdvance,
} from '@/lib/hr-types';

const PROFILE_REQ = 'hr_employee_profile_requests';
const LEAVES = 'hr_leave_requests';
const ADVANCES = 'hr_salary_advances';
const LOANS = 'hr_employee_loans';
const PAYROLL_RUNS = 'hr_payroll_runs';

/** Identifiant entreprise pour le portail : `companyId` prioritaire, sinon `hrInstitutionId`. */
export function getEmployeeCompanyId(profile: UserProfile | null | undefined): string {
    if (!profile) return '';
    const c = (profile as { companyId?: string }).companyId?.trim();
    const h = (profile as { hrInstitutionId?: string }).hrInstitutionId?.trim();
    return c || h || '';
}

export function getHrEmployeePortalContext(profile: UserProfile | null | undefined): {
    companyId: string;
    employeeId: string;
    /** Alias Firestore (`institutionId` sur les collections RH). */
    institutionId: string;
} | null {
    if (!profile) return null;
    if ((profile.role || '').toLowerCase() !== 'employee') return null;
    const companyId = getEmployeeCompanyId(profile);
    const employeeId = (profile as { hrEmployeeId?: string }).hrEmployeeId?.trim() || '';
    if (!companyId || !employeeId) return null;
    return { companyId, employeeId, institutionId: companyId };
}

export function employeeLoanRemainingDue(loan: HrEmployeeLoan): number {
    if (loan.remainingPrincipal != null && !Number.isNaN(loan.remainingPrincipal)) {
        return Math.max(0, loan.remainingPrincipal);
    }
    return loan.installments.filter((i) => !i.paid).reduce((s, i) => s + (i.totalDue || 0), 0);
}

export function subscribeEmployeePayrollHistory(
    employeeId: string,
    cb: (rows: HrPayrollHistoryEntry[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, 'employees', employeeId, 'payroll_history'),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrPayrollHistoryEntry>(snap)),
        (e) => onErr?.(e)
    );
}

export function subscribeEmployeeSalaryAdvances(
    institutionId: string,
    employeeId: string,
    cb: (rows: HrSalaryAdvance[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, ADVANCES),
        where('institutionId', '==', institutionId),
        where('employeeId', '==', employeeId)
    );
    return onSnapshot(
        q,
        (snap) => {
            const rows = mapQueryDocs<HrSalaryAdvance>(snap);
            rows.sort((a, b) => {
                const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                return tb - ta;
            });
            cb(rows);
        },
        (e) => onErr?.(e)
    );
}

export function subscribeEmployeeLoansScoped(
    institutionId: string,
    employeeId: string,
    cb: (rows: HrEmployeeLoan[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, LOANS),
        where('institutionId', '==', institutionId),
        where('employeeId', '==', employeeId)
    );
    return onSnapshot(
        q,
        (snap) => {
            const rows = mapQueryDocs<HrEmployeeLoan>(snap);
            rows.sort((a, b) => {
                const ta = (a.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                const tb = (b.createdAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
                return tb - ta;
            });
            cb(rows);
        },
        (e) => onErr?.(e)
    );
}

export function subscribeLeaveRequestsForEmployee(
    institutionId: string,
    employeeId: string,
    cb: (rows: HrLeaveRequest[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, LEAVES),
        where('institutionId', '==', institutionId),
        where('employeeId', '==', employeeId),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrLeaveRequest>(snap)),
        (e) => onErr?.(e)
    );
}

export function subscribeEmployeeProfileRequests(
    institutionId: string,
    employeeId: string,
    cb: (rows: HrEmployeeProfileRequest[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, PROFILE_REQ),
        where('institutionId', '==', institutionId),
        where('employeeId', '==', employeeId),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrEmployeeProfileRequest>(snap)),
        (e) => onErr?.(e)
    );
}

export function subscribePendingProfileRequestsForInstitution(
    institutionId: string,
    cb: (rows: HrEmployeeProfileRequest[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, PROFILE_REQ),
        where('institutionId', '==', institutionId),
        where('status', '==', 'pending_hr'),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrEmployeeProfileRequest>(snap)),
        (e) => onErr?.(e)
    );
}

export async function notifyInstitutionOwner(
    institutionId: string,
    payload: {
        type: string;
        title: string;
        message: string;
        senderId: string;
        senderName?: string;
    }
): Promise<void> {
    await addDoc(collection(db, 'notifications'), {
        userId: institutionId,
        type: payload.type,
        title: payload.title,
        message: payload.message,
        senderId: payload.senderId,
        senderName: payload.senderName || '',
        read: false,
        timestamp: serverTimestamp(),
    });
}

/** Notifie le dirigeant (`userId` = companyId) et chaque `staff` avec `hrInstitutionRole == hr_manager`. */
export async function notifyHrManagersForCompany(
    companyId: string,
    payload: {
        type: string;
        title: string;
        message: string;
        senderId: string;
        senderName?: string;
    }
): Promise<void> {
    const base = {
        type: payload.type,
        title: payload.title,
        message: payload.message,
        senderId: payload.senderId,
        senderName: payload.senderName || '',
        read: false,
        timestamp: serverTimestamp(),
    };
    await addDoc(collection(db, 'notifications'), { ...base, userId: companyId });
    const snap = await getDocs(query(collection(db, 'users'), where('merchantId', '==', companyId)));
    await Promise.all(
        snap.docs
            .filter((d) => {
                const x = d.data();
                return x.role === 'staff' && x.hrInstitutionRole === 'hr_manager';
            })
            .map((d) => addDoc(collection(db, 'notifications'), { ...base, userId: d.id }))
    );
}

export function subscribePaidPayrollRunsForEmployee(
    companyId: string,
    cb: (rows: HrPayrollRun[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, PAYROLL_RUNS),
        where('institutionId', '==', companyId),
        where('status', '==', 'paid'),
        orderBy('period', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrPayrollRun>(snap)),
        (e) => onErr?.(e)
    );
}

export async function createEmployeePortalLeaveRequest(payload: {
    institutionId: string;
    employeeId: string;
    employeeName: string;
    leaveType: HrLeaveRequest['leaveType'];
    startDate: string;
    endDate: string;
    note?: string;
    requestedByUid: string;
}): Promise<string> {
    const id = await createLeaveRequest({
        institutionId: payload.institutionId,
        employeeId: payload.employeeId,
        employeeName: payload.employeeName,
        leaveType: payload.leaveType,
        startDate: payload.startDate,
        endDate: payload.endDate,
        note: payload.note,
        requestedBy: payload.requestedByUid,
    });
    const period = `${payload.startDate} → ${payload.endDate}`;
    await notifyHrManagersForCompany(payload.institutionId, {
        type: 'hr_leave_request_pending',
        title: 'Demande de congé',
        message: `${payload.employeeName} a soumis une demande de congé (${period}).`,
        senderId: payload.requestedByUid,
        senderName: payload.employeeName,
    });
    return id;
}

export async function submitEmployeeProfileChangeRequest(payload: {
    institutionId: string;
    employeeId: string;
    employeeUserUid: string;
    proposedPhone?: string;
    proposedAddress?: string;
    proposedMobileMoney?: string;
    note?: string;
}): Promise<string> {
    const ref = await addDoc(collection(db, PROFILE_REQ), {
        institutionId: payload.institutionId,
        employeeId: payload.employeeId,
        employeeUserUid: payload.employeeUserUid,
        proposedPhone: payload.proposedPhone?.trim() || '',
        proposedAddress: payload.proposedAddress?.trim() || '',
        proposedMobileMoney: payload.proposedMobileMoney?.trim() || '',
        note: payload.note?.trim() || '',
        status: 'pending_hr',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    await notifyHrManagersForCompany(payload.institutionId, {
        type: 'hr_employee_profile_request',
        title: 'Mise à jour profil employé',
        message: `Un employé a soumis des modifications de coordonnées à valider.`,
        senderId: payload.employeeUserUid,
    });
    return ref.id;
}

export async function approveEmployeeProfileRequest(
    requestId: string,
    req: HrEmployeeProfileRequest,
    decidedByUid: string
): Promise<void> {
    const patch: Parameters<typeof updateEmployee>[1] = {};
    if (req.proposedPhone?.trim()) patch.phone = req.proposedPhone.trim();
    if (req.proposedAddress?.trim()) patch.address = req.proposedAddress.trim();
    if (req.proposedMobileMoney?.trim()) patch.mobileMoneyNumber = req.proposedMobileMoney.trim();
    if (Object.keys(patch).length > 0) {
        await updateEmployee(req.employeeId, patch);
    }
    await updateDoc(doc(db, PROFILE_REQ, requestId), {
        status: 'approved',
        decidedBy: decidedByUid,
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
}

export async function rejectEmployeeProfileRequest(
    requestId: string,
    decidedByUid: string,
    reason?: string
): Promise<void> {
    await updateDoc(doc(db, PROFILE_REQ, requestId), {
        status: 'rejected',
        decidedBy: decidedByUid,
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        rejectionReason: reason?.trim() || '',
    });
}
