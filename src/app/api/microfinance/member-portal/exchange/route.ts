/**
 * POST — Bureau de change (USD ↔ devise locale) via portefeuilles membre. PIN obligatoire.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import type { MFAccount, MFMember, MFTransaction } from '@/lib/microfinance-types';
import { getMfInstitutionFxSettings } from '@/lib/microfinance-member-portal-server';
import { mfMemberPortalForexSms } from '@/lib/microfinance-sms-templates';
import { writeMfMemberNotificationInTransaction } from '@/lib/microfinance-member-notifications-server';
import { assertMfPortalPin, requireMfPortalRequest } from '../_auth';
import {
    incrementMfMemberWalletInTransaction,
    mfWalletRef,
    type MFWalletCurrencyCode,
} from '@/lib/microfinance-wallets-server';
import { fxReceiveFactor } from '@/lib/microfinance-fx-wallet';

export const runtime = 'nodejs';

function buildRef(seq: number): string {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `FXN-${d}-${String(seq).padStart(4, '0')}`;
}

function primaryLocalWallet(fx: { localCurrencyCode: string }): MFWalletCurrencyCode {
    return fx.localCurrencyCode.toUpperCase() === 'RWF' ? 'RWF' : 'CDF';
}

function localUnitsForWallet(fx: Awaited<ReturnType<typeof getMfInstitutionFxSettings>>, w: MFWalletCurrencyCode): number {
    if (w === 'CDF') return fx.cdfUnitsPerUsd;
    if (w === 'RWF') return fx.rwfUnitsPerUsd;
    return 0;
}

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json({ error: 'server_not_configured' }, { status: 503 });
    }

    const auth = await requireMfPortalRequest(req);
    if ('error' in auth) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { db, ctx, uid } = auth;

    let body: {
        accountId?: string;
        direction?: 'usd_to_local' | 'local_to_usd';
        amount?: number;
        pin?: string;
    };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    const accountId = String(body.accountId ?? '').trim();
    const direction = body.direction;
    const amount = Number(body.amount);
    const pin = String(body.pin ?? '').trim();

    if (!accountId || !direction || !amount || amount <= 0 || !Number.isFinite(amount)) {
        return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
    }
    if (!pin) {
        return NextResponse.json({ error: 'pin_required' }, { status: 400 });
    }

    try {
        await assertMfPortalPin(db, uid, pin);
    } catch (e) {
        const m = (e as Error).message;
        if (m === 'PIN_NOT_SET') return NextResponse.json({ error: 'pin_not_set' }, { status: 403 });
        return NextResponse.json({ error: 'invalid_pin' }, { status: 403 });
    }

    const ip = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown';
    const fx = await getMfInstitutionFxSettings(db, ctx.institutionId);
    const localW = primaryLocalWallet(fx);
    const rate = localUnitsForWallet(fx, localW);
    if (rate <= 0) {
        return NextResponse.json({ error: 'LOCAL_RATE_UNAVAILABLE' }, { status: 422 });
    }
    const spread = fx.spreadPercent;
    const f = fxReceiveFactor(spread);

    try {
        const result = await db.runTransaction(async (tx) => {
            const accRef = db.collection('mf_accounts').doc(accountId);
            const accSnap = await tx.get(accRef);
            if (!accSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');
            const account = accSnap.data() as MFAccount;
            if (account.institutionId !== ctx.institutionId || account.memberId !== ctx.memberId) {
                throw new Error('FORBIDDEN_ACCOUNT');
            }
            if (account.status !== 'active') throw new Error('ACCOUNT_FROZEN');

            const memberSnap = await tx.get(db.collection('mf_members').doc(ctx.memberId));
            const member = memberSnap.data() as MFMember | undefined;
            if (!member) throw new Error('MEMBER_NOT_FOUND');

            let usdMoved: number;
            let localMoved: number;
            let newUsdAccount: number;

            if (direction === 'usd_to_local') {
                usdMoved = Math.round(amount * 100) / 100;
                if (account.balance < usdMoved - 1e-9) throw new Error('INSUFFICIENT_USD');
                localMoved = Math.round(usdMoved * rate * f * 100) / 100;
                newUsdAccount = Math.round((account.balance - usdMoved) * 100) / 100;
                tx.update(accRef, { balance: newUsdAccount });
                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: ctx.institutionId,
                    memberId: ctx.memberId,
                    currencyCode: 'USD',
                    delta: -usdMoved,
                });
                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: ctx.institutionId,
                    memberId: ctx.memberId,
                    currencyCode: localW,
                    delta: Math.round(localMoved),
                });
            } else {
                localMoved = Math.round(amount);
                const wRef = mfWalletRef(db, ctx.memberId, localW);
                const wSnap = await tx.get(wRef);
                const localBal = wSnap.exists
                    ? Number((wSnap.data() as { balance?: number }).balance) || 0
                    : 0;
                if (localBal < localMoved) throw new Error('INSUFFICIENT_LOCAL');
                usdMoved = Math.round((localMoved / rate) * f * 10000) / 10000;
                newUsdAccount = Math.round((account.balance + usdMoved) * 100) / 100;
                tx.update(accRef, { balance: newUsdAccount });
                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: ctx.institutionId,
                    memberId: ctx.memberId,
                    currencyCode: localW,
                    delta: -localMoved,
                });
                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: ctx.institutionId,
                    memberId: ctx.memberId,
                    currencyCode: 'USD',
                    delta: usdMoved,
                });
            }

            const counterRef = db.collection('mf_counters').doc(ctx.institutionId);
            const counterSnap = await tx.get(counterRef);
            const seq = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
            const reference = buildRef(seq);
            tx.set(counterRef, { txnSeq: seq }, { merge: true });

            const localLabel = localW === 'RWF' ? 'RWF' : fx.localCurrencyCode.toUpperCase() === 'CDF' ? 'CDF' : 'local';
            const desc =
                direction === 'usd_to_local'
                    ? `Change $${usdMoved.toFixed(2)} → ${Math.round(localMoved)} ${localLabel} (portail, spread ${spread}%)`
                    : `Change ${Math.round(localMoved)} ${localLabel} → $${usdMoved.toFixed(4)} (portail, spread ${spread}%)`;

            const txnRef = db.collection('mf_transactions').doc();
            const txnPayload: Omit<MFTransaction, 'id'> = {
                institutionId: ctx.institutionId,
                accountId,
                memberId: ctx.memberId,
                memberName: account.memberName,
                accountNumber: account.accountNumber,
                type: 'currency_exchange',
                amount: direction === 'usd_to_local' ? usdMoved : usdMoved,
                balanceBefore: account.balance,
                balanceAfter: newUsdAccount,
                reference,
                description: desc,
                cashierId: uid,
                cashierName: 'Portail membre',
                status: 'completed',
                timestamp: FieldValue.serverTimestamp(),
                channel: 'mobile',
                currency: 'USD',
                counterCurrency: localW,
                counterAmount: Math.round(localMoved),
                fxRateUsed: rate,
                fxSpreadPercent: spread,
                ipAddress: ip,
            };
            tx.set(txnRef, txnPayload);

            const texts = mfMemberPortalForexSms(member.preferredLanguage, {
                direction,
                usdAmount: usdMoved,
                localAmount: localMoved,
                localCode: localLabel,
                reference,
            });
            writeMfMemberNotificationInTransaction(tx, db, {
                institutionId: ctx.institutionId,
                memberId: ctx.memberId,
                type: 'currency_exchange',
                title: texts.title,
                body: texts.body,
                reference,
                transactionId: txnRef.id,
            });

            if (member.phone) {
                tx.set(db.collection('mf_sms_queue').doc(), {
                    institutionId: ctx.institutionId,
                    memberId: ctx.memberId,
                    phone: member.phone,
                    transactionRef: reference,
                    message: texts.sms,
                    status: 'pending',
                    scheduledAt: FieldValue.serverTimestamp(),
                    retryCount: 0,
                });
            }

            return {
                reference,
                newAccountUsd: newUsdAccount,
                transactionId: txnRef.id,
                localWallet: localW,
                usdMoved,
                localMoved,
            };
        });

        return NextResponse.json({ success: true, ...result });
    } catch (e) {
        const msg = (e as Error).message;
        const st =
            msg === 'FORBIDDEN_ACCOUNT' || msg === 'ACCOUNT_FROZEN' ? 403 :
            msg === 'INSUFFICIENT_USD' ? 422 :
            msg.includes('NOT_FOUND') ? 404 :
            500;
        return NextResponse.json({ error: msg }, { status: st });
    }
}
