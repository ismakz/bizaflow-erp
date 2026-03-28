/**
 * Contexte portail membre (Admin) — vérification compte Firebase + profil Firestore.
 */

import type { Firestore } from 'firebase-admin/firestore';
import type { UserProfile } from '@/lib/firebase';
import { MF_MEMBER_PORTAL_ROLE } from '@/lib/microfinance-rbac';
import { DEFAULT_GLOBAL_FINANCE } from '@/lib/exchange-rate-types';

export type MfPortalAuthContext = {
    uid: string;
    email: string;
    displayName: string;
    institutionId: string;
    memberId: string;
};

export async function getMfPortalAuthContext(
    db: Firestore,
    uid: string,
    userRecord: { email?: string; displayName?: string },
): Promise<MfPortalAuthContext | null> {
    const snap = await db.collection('users').doc(uid).get();
    if (!snap.exists) return null;
    const p = snap.data() as UserProfile;
    if ((p.role || '').toLowerCase() !== 'staff') return null;
    if (p.microfinanceSuspended === true) return null;
    if (p.microfinanceRole !== MF_MEMBER_PORTAL_ROLE) return null;
    const institutionId = p.merchantId || '';
    const memberId = p.mfPortalMemberId || '';
    if (!institutionId || !memberId) return null;
    return {
        uid,
        email: userRecord.email ?? '',
        displayName: p.name || userRecord.displayName || p.email || uid,
        institutionId,
        memberId,
    };
}

export type MfInstitutionFxSettings = {
    localUnitsPerUsd: number;
    localCurrencyCode: string;
    /** Commission change (%) déduite du montant reçu — ex. 0.75 = 0,75 %. */
    spreadPercent: number;
    /** RWF pour 1 USD (si devise principale n’est pas RWF). */
    rwfUnitsPerUsd: number;
    /** CDF pour 1 USD (si devise principale n’est pas CDF — portefeuille CDF quand même utilisé). */
    cdfUnitsPerUsd: number;
};

export async function getMfInstitutionFxSettings(
    db: Firestore,
    institutionId: string,
): Promise<MfInstitutionFxSettings> {
    const snap = await db.collection('users').doc(institutionId).get();
    const d = snap.exists ? (snap.data() as Record<string, unknown>) : {};
    const rate = Number(d?.localUnitsPerUsd);
    const sp = Number(d?.mfFxSpreadPercent);
    const rwfAlt = Number(d?.mfRwfUnitsPerUsd);
    const cdfAlt = Number(d?.mfCdfUnitsPerUsd);
    const loc = String(d?.localCurrencyCode ?? DEFAULT_GLOBAL_FINANCE.localCurrencyCode).toUpperCase();
    const coreRate =
        Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_GLOBAL_FINANCE.localUnitsPerUsd;
    return {
        localUnitsPerUsd: coreRate,
        localCurrencyCode: String(d?.localCurrencyCode ?? DEFAULT_GLOBAL_FINANCE.localCurrencyCode),
        spreadPercent:
            Number.isFinite(sp) && sp >= 0 && sp < 50 ? Math.round(sp * 1000) / 1000 : 0.75,
        rwfUnitsPerUsd: loc === 'RWF' ? coreRate : Number.isFinite(rwfAlt) && rwfAlt > 0 ? rwfAlt : 0,
        cdfUnitsPerUsd: loc === 'CDF' ? coreRate : Number.isFinite(cdfAlt) && cdfAlt > 0 ? cdfAlt : 0,
    };
}
