import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import type { PayrollPaidWebhookPayload } from '@/lib/payroll-interop-types';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';

async function verifyHrInstitutionAccess(uid: string, institutionId: string): Promise<boolean> {
    const { getAdminFirestore } = await import('@/lib/firebaseAdmin');
    const snap = await getAdminFirestore().collection('users').doc(uid).get();
    const d = snap.data() as Record<string, unknown> | undefined;
    if (!d) return false;
    const role = String(d.role || '').toLowerCase();
    if ((role === 'merchant' || role === 'admin_mf') && uid === institutionId) return true;
    if (role === 'staff' && d.merchantId === institutionId) {
        const hr = d.hrInstitutionRole;
        return hr === 'hr_manager' || hr === 'accountant';
    }
    return false;
}

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ skipped: true, reason: 'admin_not_configured' });
    }

    const authz = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!authz) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }

    let uid: string;
    try {
        const { getAdminAuth } = await import('@/lib/firebaseAdmin');
        const decoded = await getAdminAuth().verifyIdToken(authz);
        uid = decoded.uid;
    } catch {
        return NextResponse.json({ error: 'invalid_token' }, { status: 401 });
    }

    let body: PayrollPaidWebhookPayload;
    try {
        body = (await req.json()) as PayrollPaidWebhookPayload;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    if (!body || body.event !== 'payroll.paid' || !body.institutionId || !body.runId) {
        return NextResponse.json({ error: 'invalid_payload' }, { status: 400 });
    }

    if (!(await verifyHrInstitutionAccess(uid, body.institutionId))) {
        return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }

    const { getAdminFirestore } = await import('@/lib/firebaseAdmin');
    const integSnap = await getAdminFirestore()
        .collection('hr_payroll_integration')
        .doc(body.institutionId)
        .get();
    const cfg = integSnap.data() as { outboundWebhookUrl?: string; outboundWebhookSecret?: string } | undefined;
    const url = cfg?.outboundWebhookUrl?.trim();
    if (!url) {
        return NextResponse.json({ skipped: true, reason: 'no_webhook_url' });
    }

    const jsonBody = JSON.stringify(body);
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'Bizaflow-Payroll-Webhook/1.0',
        'X-Bizaflow-Event': body.event,
    };
    const secret = cfg?.outboundWebhookSecret?.trim();
    if (secret) {
        const sig = createHmac('sha256', secret).update(jsonBody).digest('hex');
        headers['X-Bizaflow-Signature'] = `sha256=${sig}`;
    }

    const ac = new AbortController();
    const to = setTimeout(() => ac.abort(), 15000);
    try {
        const resp = await fetch(url, {
            method: 'POST',
            headers,
            body: jsonBody,
            signal: ac.signal,
        });
        return NextResponse.json({ delivered: resp.ok, status: resp.status });
    } catch (e: unknown) {
        return NextResponse.json(
            { error: 'forward_failed', message: e instanceof Error ? e.message : String(e) },
            { status: 502 }
        );
    } finally {
        clearTimeout(to);
    }
}
