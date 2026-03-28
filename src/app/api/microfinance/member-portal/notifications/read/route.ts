/**
 * POST — Marquer des notifications portail comme lues.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { requireMfPortalRequest } from '../../_auth';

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

    let body: { ids?: string[] };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }
    const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === 'string' && x) : [];
    if (!ids.length) return NextResponse.json({ error: 'no_ids' }, { status: 400 });

    const batch = db.batch();
    for (const id of ids.slice(0, 50)) {
        const ref = db.collection('mf_member_notifications').doc(id);
        const snap = await ref.get();
        if (!snap.exists) continue;
        const d = snap.data() as { memberId?: string; institutionId?: string };
        if (d.memberId !== ctx.memberId || d.institutionId !== ctx.institutionId) continue;
        batch.update(ref, { read: true, readAt: FieldValue.serverTimestamp() });
    }
    await batch.commit();
    return NextResponse.json({ success: true });
}
