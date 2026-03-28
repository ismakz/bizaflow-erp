import { NextRequest } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore } from '@/lib/firebaseAdmin';
import type { MfPortalAuthContext } from '@/lib/microfinance-member-portal-server';
import { getMfPortalAuthContext } from '@/lib/microfinance-member-portal-server';
import { verifyMfPortalPin } from '@/lib/microfinance-member-portal-pin';

export async function requireMfPortalRequest(
    req: NextRequest,
): Promise<{ db: Firestore; ctx: MfPortalAuthContext; uid: string } | { error: string; status: number }> {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return { error: 'unauthenticated', status: 401 };
    let uid: string;
    try {
        const decoded = await getAdminAuth().verifyIdToken(token);
        uid = decoded.uid;
    } catch {
        return { error: 'unauthenticated', status: 401 };
    }
    const db = getAdminFirestore();
    const auth = await getAdminAuth().getUser(uid);
    const ctx = await getMfPortalAuthContext(db, uid, {
        email: auth.email ?? '',
        displayName: auth.displayName ?? '',
    });
    if (!ctx) return { error: 'forbidden_not_portal_member', status: 403 };
    return { db, ctx, uid };
}

export async function assertMfPortalPin(db: Firestore, uid: string, pin: string): Promise<void> {
    const snap = await db.collection('users').doc(uid).get();
    const d = snap.data() as
        | { mfPortalPinSalt?: string; mfPortalPinHash?: string; mfPortalPinIterations?: number }
        | undefined;
    if (!d?.mfPortalPinSalt || !d?.mfPortalPinHash) {
        throw new Error('PIN_NOT_SET');
    }
    if (!verifyMfPortalPin(pin, d.mfPortalPinSalt, d.mfPortalPinHash, d.mfPortalPinIterations)) {
        throw new Error('INVALID_PIN');
    }
}
