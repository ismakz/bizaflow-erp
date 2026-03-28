/**
 * GET — Paramètres FX institution + simulation conversion portefeuilles (même logique que wallet-convert).
 */

import { NextRequest, NextResponse } from 'next/server';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { getMfInstitutionFxSettings } from '@/lib/microfinance-member-portal-server';
import { planWalletConversion } from '@/lib/microfinance-fx-wallet';
import { requireMfPortalRequest } from '../_auth';
import type { MFWalletCurrencyCode } from '@/lib/microfinance-wallets-server';

export const runtime = 'nodejs';

const CODES: MFWalletCurrencyCode[] = ['USD', 'CDF', 'RWF'];

export async function GET(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
    }

    const auth = await requireMfPortalRequest(req);
    if ('error' in auth) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { db, ctx } = auth;

    const fx = await getMfInstitutionFxSettings(db, ctx.institutionId);
    const base = {
        localUnitsPerUsd: fx.localUnitsPerUsd,
        localCurrencyCode: fx.localCurrencyCode,
        spreadPercent: fx.spreadPercent,
        rwfUnitsPerUsd: fx.rwfUnitsPerUsd,
        cdfUnitsPerUsd: fx.cdfUnitsPerUsd,
    };

    const url = req.nextUrl;
    const from = url.searchParams.get('from') as MFWalletCurrencyCode | null;
    const to = url.searchParams.get('to') as MFWalletCurrencyCode | null;
    const amountRaw = url.searchParams.get('amount');
    if (from && to && amountRaw != null) {
        const amount = Number(amountRaw);
        if (!CODES.includes(from) || !CODES.includes(to)) {
            return NextResponse.json({ error: 'invalid_currency' }, { status: 400 });
        }
        if (!Number.isFinite(amount) || amount <= 0) {
            return NextResponse.json({
                ...base,
                plan: { ok: false as const, error: 'INVALID_AMOUNT' },
            });
        }
        const plan = planWalletConversion(from, to, amount, fx);
        return NextResponse.json({ ...base, plan });
    }

    return NextResponse.json(base);
}
