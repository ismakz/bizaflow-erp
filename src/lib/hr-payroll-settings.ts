/**
 * Paramètres fiscaux / sociaux paie — un document par institution : `hr_payroll_settings/{institutionId}`.
 */

import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { HrPayrollFiscalSnapshot, HrPayrollParams, HrPayrollSettings } from '@/lib/hr-types';

const COL = 'hr_payroll_settings';

/** Valeurs sûres si aucun document ou champs absents (0 %, pas de plafond). */
export const DEFAULT_HR_PAYROLL_FISCAL: HrPayrollFiscalSnapshot = {
    taxRateIpr: 0,
    socialRateEmployee: 0,
    socialRateEmployer: 0,
    cnssMaxContributableMonthly: null,
};

function clampRate(n: unknown): number {
    const x = typeof n === 'number' && !Number.isNaN(n) ? n : 0;
    return Math.max(0, Math.min(100, x));
}

function normalizeMaxContributable(v: unknown): number | null {
    if (v === null || v === undefined) return null;
    const n = typeof v === 'number' ? v : parseFloat(String(v));
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
}

/** Fusion document Firestore → snapshot figé (historique / brouillon). */
export function parsePayrollSettingsDoc(data: Record<string, unknown> | undefined): HrPayrollFiscalSnapshot {
    if (!data) return { ...DEFAULT_HR_PAYROLL_FISCAL };
    return {
        taxRateIpr: clampRate(data.taxRateIpr ?? data.iprPercentOnTaxable),
        socialRateEmployee: clampRate(data.socialRateEmployee ?? data.cnssEmployeePercent),
        socialRateEmployer: clampRate(data.socialRateEmployer ?? data.cnssEmployerPercent),
        cnssMaxContributableMonthly: normalizeMaxContributable(
            data.cnssMaxContributableMonthly ?? data.maxCnssContributableBase
        ),
    };
}

export function fiscalSnapshotToPayrollParams(s: HrPayrollFiscalSnapshot): HrPayrollParams {
    return {
        cnssEmployeePercent: s.socialRateEmployee,
        iprPercentOnTaxable: s.taxRateIpr,
        cnssEmployerPercent: s.socialRateEmployer,
        cnssMaxContributableMonthly: s.cnssMaxContributableMonthly,
    };
}

export async function fetchPayrollFiscalSnapshot(institutionId: string): Promise<HrPayrollFiscalSnapshot> {
    if (!institutionId) return { ...DEFAULT_HR_PAYROLL_FISCAL };
    const snap = await getDoc(doc(db, COL, institutionId));
    return parsePayrollSettingsDoc(snap.exists() ? (snap.data() as Record<string, unknown>) : undefined);
}

export function subscribePayrollSettings(
    institutionId: string,
    cb: (row: HrPayrollSettings | null) => void,
    onErr?: (e: Error) => void
): Unsubscribe {
    return onSnapshot(
        doc(db, COL, institutionId),
        (snap) => {
            if (!snap.exists()) {
                cb(null);
                return;
            }
            const data = snap.data() as Record<string, unknown>;
            const fiscal = parsePayrollSettingsDoc(data);
            cb({
                institutionId,
                ...fiscal,
                updatedAt: data.updatedAt,
                updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
            });
        },
        (e) => onErr?.(e)
    );
}

export async function savePayrollSettings(
    institutionId: string,
    payload: HrPayrollFiscalSnapshot,
    updatedBy: string
): Promise<void> {
    const fiscal: HrPayrollFiscalSnapshot = {
        taxRateIpr: clampRate(payload.taxRateIpr),
        socialRateEmployee: clampRate(payload.socialRateEmployee),
        socialRateEmployer: clampRate(payload.socialRateEmployer),
        cnssMaxContributableMonthly: normalizeMaxContributable(payload.cnssMaxContributableMonthly),
    };
    await setDoc(
        doc(db, COL, institutionId),
        {
            institutionId,
            taxRateIpr: fiscal.taxRateIpr,
            socialRateEmployee: fiscal.socialRateEmployee,
            socialRateEmployer: fiscal.socialRateEmployer,
            cnssMaxContributableMonthly: fiscal.cnssMaxContributableMonthly,
            updatedAt: serverTimestamp(),
            updatedBy,
        },
        { merge: true }
    );
}
