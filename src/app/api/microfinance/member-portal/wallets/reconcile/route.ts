/**
 * POST — Recalcule le portefeuille USD à partir des comptes + assure CDF/RWF à zéro si absents.
 */

import { NextRequest, NextResponse } from 'next/server';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { requireMfPortalRequest } from '../../_auth';
import { reconcileMemberUsdWalletFromAccounts, ensureSecondaryWalletsZero } from '@/lib/microfinance-wallets-server';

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

    await ensureSecondaryWalletsZero(db, ctx.institutionId, ctx.memberId);
    const usdSum = await reconcileMemberUsdWalletFromAccounts(db, ctx.institutionId, ctx.memberId);

    return NextResponse.json({ success: true, usdWalletBalance: usdSum });
}
