import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDoc,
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
import type { UserProfile } from '@/lib/firebase';
import { isMerchantInstitutionOwnerRole } from '@/lib/microfinance-rbac';
import { hrCanAccessModule, hrCanManageEmployees } from '@/lib/hr-rbac';
import type { HrEmployee, HrPayrollLine, HrPayrollParams } from '@/lib/hr-types';
import { computePayrollLineDetail } from '@/lib/hr-payroll-compute';
import { appendHrAuditLog } from '@/lib/hr-audit-log';

const COLLECTION = 'employees';

export function getHrInstitutionId(profile: UserProfile | null | undefined): string {
    if (!profile) return '';
    if (isMerchantInstitutionOwnerRole(profile.role)) return profile.uid;
    return profile.merchantId ?? '';
}

export function canAccessHrModule(profile: UserProfile | null | undefined): boolean {
    return hrCanAccessModule(profile);
}

export { hrCanManageEmployees };

/** @deprecated préférer computePayrollLineDetail (hr-payroll-compute) */
export function computePayrollLine(
    emp: Pick<HrEmployee, 'id' | 'fullName' | 'jobRole' | 'baseSalaryMonthly'>,
    params: HrPayrollParams
): HrPayrollLine {
    const d = computePayrollLineDetail(
        emp,
        {
            ...params,
            cnssEmployerPercent: params.cnssEmployerPercent ?? 0,
            cnssMaxContributableMonthly: params.cnssMaxContributableMonthly ?? null,
        },
        {}
    );
    return {
        employeeId: d.employeeId,
        fullName: d.fullName,
        jobRole: d.jobRole,
        baseGross: d.grossTaxable,
        cnssEmployee: d.cnssEmployee,
        ipr: d.ipr,
        netPay: d.netPay,
    };
}

export function subscribeEmployees(
    institutionId: string,
    onData: (rows: HrEmployee[]) => void,
    onError?: (e: Error) => void
): Unsubscribe {
    const q = query(
        collection(db, COLLECTION),
        where('institutionId', '==', institutionId),
        orderBy('createdAt', 'desc')
    );
    return onSnapshot(
        q,
        (snap) => {
            onData(mapQueryDocs<HrEmployee>(snap));
        },
        (err) => onError?.(err)
    );
}

export async function addEmployee(
    institutionId: string,
    data: Omit<HrEmployee, 'id' | 'createdAt' | 'updatedAt' | 'institutionId'>
): Promise<string> {
    const kyc = data.kycStatus ?? 'pending';
    const status = data.employmentStatus ?? (kyc === 'verified' ? 'active' : 'pending_kyc');
    const ref = await addDoc(collection(db, COLLECTION), {
        institutionId,
        fullName: data.fullName.trim(),
        email: data.email?.trim() || '',
        phone: data.phone?.trim() || '',
        gender: data.gender || '',
        jobRole: data.jobRole.trim(),
        employmentStatus: status,
        kycStatus: kyc,
        baseSalaryMonthly: Number(data.baseSalaryMonthly) || 0,
        employeeNumber: data.employeeNumber?.trim() || '',
        department: data.department?.trim() || '',
        departmentId: data.departmentId || '',
        hireDate: data.hireDate || '',
        contractEndDate: data.contractEndDate || '',
        address: data.address?.trim() || '',
        mobileMoneyNumber: data.mobileMoneyNumber?.trim() || '',
        iban: data.iban?.trim().replace(/\s/g, '') || '',
        swiftBic: data.swiftBic?.trim().replace(/\s/g, '') || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
}

export type UpdateEmployeeAuditOpts = {
    actorUid: string;
    /** Motif affiché dans l’audit (recommandé si forte variation de salaire). */
    salaryChangeNote?: string;
};

export async function updateEmployee(
    employeeId: string,
    patch: Partial<HrEmployee>,
    audit?: UpdateEmployeeAuditOpts
): Promise<void> {
    const ref = doc(db, COLLECTION, employeeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error('Employé introuvable');
    const before = snap.data() as HrEmployee;

    const rest: Partial<HrEmployee> = { ...patch };
    delete rest.id;
    delete rest.institutionId;
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (rest.fullName !== undefined) clean.fullName = String(rest.fullName).trim();
    if (rest.email !== undefined) clean.email = String(rest.email).trim();
    if (rest.phone !== undefined) clean.phone = String(rest.phone).trim();
    if (rest.gender !== undefined) clean.gender = rest.gender;
    if (rest.jobRole !== undefined) clean.jobRole = String(rest.jobRole).trim();
    if (rest.employmentStatus !== undefined) clean.employmentStatus = rest.employmentStatus;
    if (rest.kycStatus !== undefined) clean.kycStatus = rest.kycStatus;
    if (rest.kycVerifiedAt !== undefined) clean.kycVerifiedAt = rest.kycVerifiedAt;
    if (rest.kycVerifiedBy !== undefined) clean.kycVerifiedBy = rest.kycVerifiedBy;
    if (rest.baseSalaryMonthly !== undefined) clean.baseSalaryMonthly = Number(rest.baseSalaryMonthly) || 0;
    if (rest.employeeNumber !== undefined) clean.employeeNumber = String(rest.employeeNumber).trim();
    if (rest.department !== undefined) clean.department = String(rest.department).trim();
    if (rest.departmentId !== undefined) clean.departmentId = rest.departmentId;
    if (rest.hireDate !== undefined) clean.hireDate = rest.hireDate;
    if (rest.contractEndDate !== undefined) clean.contractEndDate = rest.contractEndDate;
    if (rest.address !== undefined) clean.address = String(rest.address).trim();
    if (rest.mobileMoneyNumber !== undefined) clean.mobileMoneyNumber = String(rest.mobileMoneyNumber).trim();
    if (rest.iban !== undefined) clean.iban = String(rest.iban).replace(/\s/g, '');
    if (rest.swiftBic !== undefined) clean.swiftBic = String(rest.swiftBic).replace(/\s/g, '');

    if (audit?.actorUid && patch.baseSalaryMonthly !== undefined) {
        const oldSal = Number(before.baseSalaryMonthly) || 0;
        const newSal = Number(patch.baseSalaryMonthly) || 0;
        if (oldSal !== newSal) {
            try {
                await appendHrAuditLog({
                    institutionId: before.institutionId,
                    actorUid: audit.actorUid,
                    action: 'employee.salary_updated',
                    targetType: 'employee',
                    targetId: employeeId,
                    summary: `${before.fullName}: ${oldSal} → ${newSal}`,
                    details: {
                        employeeName: before.fullName,
                        oldSalaryMonthly: oldSal,
                        newSalaryMonthly: newSal,
                        changeNote: (audit.salaryChangeNote || '').trim(),
                    },
                });
            } catch (e) {
                console.warn('[hr-employees] appendHrAuditLog salary', e);
            }
        }
    }

    await updateDoc(ref, clean);
}

export async function verifyEmployeeKyc(employeeId: string, verifierUid: string): Promise<void> {
    await updateDoc(doc(db, COLLECTION, employeeId), {
        kycStatus: 'verified',
        kycVerifiedAt: serverTimestamp(),
        kycVerifiedBy: verifierUid,
        employmentStatus: 'active',
        updatedAt: serverTimestamp(),
    });
}

export type DeleteEmployeeOpts = {
    actorUid?: string;
};

export async function deleteEmployee(employeeId: string, opts?: DeleteEmployeeOpts): Promise<void> {
    if (opts?.actorUid) {
        const snap = await getDoc(doc(db, COLLECTION, employeeId));
        if (snap.exists()) {
            const d = snap.data() as HrEmployee;
            try {
                await appendHrAuditLog({
                    institutionId: d.institutionId,
                    actorUid: opts.actorUid,
                    action: 'employee.deleted',
                    targetType: 'employee',
                    targetId: employeeId,
                    summary: `Suppression fiche employé : ${d.fullName}`,
                    details: { employeeName: d.fullName },
                });
            } catch (e) {
                console.warn('[hr-employees] appendHrAuditLog delete', e);
            }
        }
    }
    await deleteDoc(doc(db, COLLECTION, employeeId));
}
