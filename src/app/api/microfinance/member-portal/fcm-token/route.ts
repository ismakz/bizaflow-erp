/**
 * POST — Enregistre un jeton FCM pour le membre (notifications push).
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { requireMfPortalRequest } from '../_auth';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
    }

    const auth = await requireMfPortalRequest(req);
    if ('error' in auth) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { db, ctx } = auth;

    let body: { token?: string };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }
    const token = String(body.token ?? '').trim();
    if (!token || token.length < 20) {
        return NextResponse.json({ error: 'invalid_token' }, { status: 400 });
    }

    await db
        .collection('mf_members')
        .doc(ctx.memberId)
        .update({
            fcmTokens: FieldValue.arrayUnion(token),
            updatedAt: FieldValue.serverTimestamp(),
        });

    return NextResponse.json({ success: true });
}
