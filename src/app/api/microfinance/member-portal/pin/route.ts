/**
 * POST — Définir ou modifier le code PIN portail membre (hash stocké sur users/{uid}).
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore, isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { getMfPortalAuthContext } from '@/lib/microfinance-member-portal-server';
import {
    hashMfPortalPin,
    isValidMfPortalPinFormat,
    verifyMfPortalPin,
} from '@/lib/microfinance-member-portal-pin';

export const runtime = 'nodejs';

/** Indique si un PIN portail est déjà configuré (sans le révéler). */
export async function GET(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
    }
    let uid: string;
    try {
        const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
        if (!token) throw new Error('UNAUTHENTICATED');
        const decoded = await getAdminAuth().verifyIdToken(token);
        uid = decoded.uid;
    } catch {
        return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
    }
    const db = getAdminFirestore();
    const auth = await getAdminAuth().getUser(uid);
    const ctx = await getMfPortalAuthContext(db, uid, {
        email: auth.email ?? '',
        displayName: auth.displayName ?? '',
    });
    if (!ctx) {
        return NextResponse.json({ error: 'forbidden_not_portal_member' }, { status: 403 });
    }
    const snap = await db.collection('users').doc(uid).get();
    const d = snap.data() as { mfPortalPinHash?: string; mfPortalPinSalt?: string } | undefined;
    const pinSet = !!(d?.mfPortalPinHash && d?.mfPortalPinSalt);
    return NextResponse.json({ pinSet });
}

async function verifyBearer(req: NextRequest): Promise<{ uid: string }> {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new Error('UNAUTHENTICATED');
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid };
}

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
    }

    let uid: string;
    try {
        ({ uid } = await verifyBearer(req));
    } catch {
        return NextResponse.json({ error: 'unauthenticated' }, { status: 401 });
    }

    let body: { action?: string; pin?: string; currentPin?: string };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    const pin = String(body.pin ?? '').trim();
    const currentPin = String(body.currentPin ?? '').trim();
    const action = body.action === 'change' ? 'change' : 'set';

    if (!isValidMfPortalPinFormat(pin)) {
        return NextResponse.json({ error: 'invalid_pin_format', hint: '4 à 8 chiffres' }, { status: 400 });
    }

    const db = getAdminFirestore();
    const auth = await getAdminAuth().getUser(uid);
    const ctx = await getMfPortalAuthContext(db, uid, {
        email: auth.email ?? '',
        displayName: auth.displayName ?? '',
    });
    if (!ctx) {
        return NextResponse.json({ error: 'forbidden_not_portal_member' }, { status: 403 });
    }

    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();
    const d = snap.data() as
        | { mfPortalPinSalt?: string; mfPortalPinHash?: string; mfPortalPinIterations?: number }
        | undefined;
    const hasPin = !!(d?.mfPortalPinSalt && d?.mfPortalPinHash);

    if (action === 'set') {
        if (hasPin) {
            return NextResponse.json({ error: 'pin_already_set', hint: 'Utilisez action change' }, { status: 409 });
        }
        const { salt, hash, iterations } = hashMfPortalPin(pin);
        await userRef.update({
            mfPortalPinSalt: salt,
            mfPortalPinHash: hash,
            mfPortalPinIterations: iterations,
            mfPortalPinUpdatedAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ success: true });
    }

    if (!hasPin) {
        return NextResponse.json({ error: 'pin_not_set' }, { status: 400 });
    }
    if (!isValidMfPortalPinFormat(currentPin)) {
        return NextResponse.json({ error: 'invalid_current_pin' }, { status: 400 });
    }
    if (!verifyMfPortalPin(currentPin, d!.mfPortalPinSalt!, d!.mfPortalPinHash!, d!.mfPortalPinIterations)) {
        return NextResponse.json({ error: 'invalid_current_pin' }, { status: 403 });
    }
    const { salt, hash, iterations } = hashMfPortalPin(pin);
    await userRef.update({
        mfPortalPinSalt: salt,
        mfPortalPinHash: hash,
        mfPortalPinIterations: iterations,
        mfPortalPinUpdatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true });
}
