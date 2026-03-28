/**
 * POST /api/microfinance/dual-approval-code
 * Génère un code 6 chiffres à usage unique (double signature numérique).
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminAuth, getAdminFirestore, isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { assertCanCreateDualApprovalCode } from '@/lib/microfinance-api-guards';
import { createMfDualApprovalCode, type MfDualApprovalPurpose } from '@/lib/microfinance-dual-approval-server';
import { sanitizeMicrofinanceAuthErrorDetail } from '@/lib/microfinance-api-error';

export const runtime = 'nodejs';

async function verifyBearer(req: NextRequest): Promise<{ uid: string; name: string }> {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new Error('UNAUTHENTICATED');
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid, name: decoded.name ?? decoded.email ?? decoded.uid };
}

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json(
            { error: 'server_not_configured', hint: 'FIREBASE_SERVICE_ACCOUNT_JSON requis.' },
            { status: 503 },
        );
    }

    let caller: { uid: string; name: string };
    try {
        caller = await verifyBearer(req);
    } catch (e: unknown) {
        return NextResponse.json(
            { error: 'unauthenticated', detail: sanitizeMicrofinanceAuthErrorDetail(e) },
            { status: 401 },
        );
    }

    let body: {
        institutionId: string;
        purpose?: MfDualApprovalPurpose;
        minAmount?: number;
        maxAmount?: number;
    };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    if (!body.institutionId) {
        return NextResponse.json({ error: 'missing_institutionId' }, { status: 400 });
    }

    const db = getAdminFirestore();
    try {
        await assertCanCreateDualApprovalCode(db, caller.uid, body.institutionId);
    } catch (e: unknown) {
        const msg = (e as Error).message;
        return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
    }

    const purpose: MfDualApprovalPurpose = body.purpose ?? 'any';
    try {
        const out = await createMfDualApprovalCode(db, {
            institutionId: body.institutionId,
            createdByUid: caller.uid,
            createdByName: caller.name,
            purpose,
            minAmount: body.minAmount,
            maxAmount: body.maxAmount,
        });
        return NextResponse.json({
            success: true,
            code: out.code,
            expiresAt: out.expiresAtIso,
            docId: out.docId,
            purpose,
        });
    } catch (e: unknown) {
        return NextResponse.json({ error: (e as Error).message ?? 'create_failed' }, { status: 500 });
    }
}
