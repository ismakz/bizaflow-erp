import {
    addDoc,
    collection,
    doc,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
    where,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { mapQueryDocs } from '@/lib/hr-firestore-utils';
import type { HrLeaveRequest, HrLeaveRequestStatus } from '@/lib/hr-types';
import { upsertAttendanceForDay } from '@/lib/hr-attendance';

const COL = 'hr_leave_requests';

export function subscribeLeaveRequests(
    institutionId: string,
    cb: (rows: HrLeaveRequest[]) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    const q = query(collection(db, COL), where('institutionId', '==', institutionId), orderBy('createdAt', 'desc'));
    return onSnapshot(
        q,
        (snap) => cb(mapQueryDocs<HrLeaveRequest>(snap)),
        (e) => onErr?.(e)
    );
}

function datesInRangeInclusive(startDate: string, endDate: string): string[] {
    const out: string[] = [];
    const d = new Date(startDate + 'T12:00:00');
    const end = new Date(endDate + 'T12:00:00');
    if (d > end) return out;
    const cur = new Date(d);
    while (cur <= end) {
        out.push(cur.toISOString().slice(0, 10));
        cur.setDate(cur.getDate() + 1);
    }
    return out;
}

export async function createLeaveRequest(payload: {
    institutionId: string;
    employeeId: string;
    employeeName: string;
    leaveType: HrLeaveRequest['leaveType'];
    startDate: string;
    endDate: string;
    note?: string;
    requestedBy: string;
}): Promise<string> {
    const ref = await addDoc(collection(db, COL), {
        institutionId: payload.institutionId,
        employeeId: payload.employeeId,
        employeeName: payload.employeeName,
        leaveType: payload.leaveType,
        startDate: payload.startDate,
        endDate: payload.endDate,
        note: payload.note?.trim() || '',
        status: 'pending_manager' as HrLeaveRequestStatus,
        requestedBy: payload.requestedBy,
        requestedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
}

async function syncApprovedLeaveToAttendance(
    institutionId: string,
    employeeId: string,
    startDate: string,
    endDate: string,
    recordedBy: string,
    note?: string
): Promise<void> {
    const dates = datesInRangeInclusive(startDate, endDate);
    for (const date of dates) {
        await upsertAttendanceForDay({
            institutionId,
            employeeId,
            date,
            status: 'leave',
            note: note?.trim() || 'Congé approuvé',
            recordedBy,
        });
    }
}

export async function approveLeaveRequest(
    requestId: string,
    managerUid: string,
    req: Pick<HrLeaveRequest, 'institutionId' | 'employeeId' | 'startDate' | 'endDate' | 'note'>
): Promise<void> {
    await updateDoc(doc(db, COL, requestId), {
        status: 'approved' as HrLeaveRequestStatus,
        decidedBy: managerUid,
        decidedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    await syncApprovedLeaveToAttendance(
        req.institutionId,
        req.employeeId,
        req.startDate,
        req.endDate,
        managerUid,
        req.note
    );
}

export async function rejectLeaveRequest(
    requestId: string,
    managerUid: string,
    reason?: string
): Promise<void> {
    await updateDoc(doc(db, COL, requestId), {
        status: 'rejected' as HrLeaveRequestStatus,
        decidedBy: managerUid,
        decidedAt: serverTimestamp(),
        rejectionReason: reason?.trim() || '',
        updatedAt: serverTimestamp(),
    });
}
