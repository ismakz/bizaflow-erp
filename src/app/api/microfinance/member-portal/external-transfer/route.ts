/**
 * POST — Transfert externe simulé (Mobile Money / Banque / Membre BIZAFLOW).
 * Aucune écriture comptable : démonstration des passerelles uniquement.
 */

import { NextRequest, NextResponse } from 'next/server';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { assertMfPortalPin, requireMfPortalRequest } from '../_auth';

export const runtime = 'nodejs';

type Channel = 'mobile_money' | 'bank' | 'bizaflow_member';

function sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
}

async function simulateGateway(
    channel: Channel,
    payload: Record<string, unknown>,
): Promise<{ gatewayRef: string; status: string; latencyMs: number }> {
    const t0 = Date.now();
    await sleep(350 + Math.floor(Math.random() * 450));
    const latencyMs = Date.now() - t0;
    const prefix =
        channel === 'mobile_money' ? 'MOMO' : channel === 'bank' ? 'SWIFT' : 'BIZA';
    return {
        gatewayRef: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        status: channel === 'bizaflow_member' ? 'QUEUED_COMPLIANCE' : 'ACCEPTED',
        latencyMs,
    };
}

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
    }

    const auth = await requireMfPortalRequest(req);
    if ('error' in auth) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { db, uid } = auth;

    let body: {
        channel?: Channel;
        amount?: number;
        currency?: string;
        pin?: string;
        phone?: string;
        bankName?: string;
        bankAccount?: string;
        beneficiaryMemberNumber?: string;
        note?: string;
    };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    const channel = body.channel;
    const amount = Number(body.amount);
    const pin = String(body.pin ?? '').trim();
    const currency = String(body.currency ?? 'USD').toUpperCase();

    if (!channel || !['mobile_money', 'bank', 'bizaflow_member'].includes(channel)) {
        return NextResponse.json({ error: 'invalid_channel' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: 'invalid_amount' }, { status: 400 });
    }
    if (!pin) return NextResponse.json({ error: 'pin_required' }, { status: 400 });

    try {
        await assertMfPortalPin(db, uid, pin);
    } catch (e) {
        const m = (e as Error).message;
        if (m === 'PIN_NOT_SET') return NextResponse.json({ error: 'pin_not_set' }, { status: 403 });
        return NextResponse.json({ error: 'invalid_pin' }, { status: 403 });
    }

    const reference = `EXT-SIM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const gw = await simulateGateway(channel, {
        amount,
        currency,
        phone: body.phone,
        bankName: body.bankName,
        bankAccount: body.bankAccount,
        beneficiaryMemberNumber: body.beneficiaryMemberNumber,
        note: body.note,
    });

    const gatewaySummary = `${channel} · ${gw.status} · ${gw.gatewayRef} (${gw.latencyMs} ms)`;

    return NextResponse.json({
        success: true,
        simulation: true,
        reference,
        gatewaySummary,
        gateway: gw,
    });
}
