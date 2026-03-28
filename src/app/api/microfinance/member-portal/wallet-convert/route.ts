/**
 * POST — Conversion entre portefeuilles USD / CDF / RWF (taux + spread). PIN obligatoire.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import type { MFAccount, MFMember, MFTransaction } from '@/lib/microfinance-types';
import { getMfInstitutionFxSettings } from '@/lib/microfinance-member-portal-server';
import { writeMfMemberNotificationInTransaction } from '@/lib/microfinance-member-notifications-server';
import { assertMfPortalPin, requireMfPortalRequest } from '../_auth';
import {
    incrementMfMemberWalletInTransaction,
    mfWalletRef,
    type MFWalletCurrencyCode,
} from '@/lib/microfinance-wallets-server';
import { planWalletConversion } from '@/lib/microfinance-fx-wallet';

export const runtime = 'nodejs';

function buildRef(seq: number): string {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `WCV-${d}-${String(seq).padStart(4, '0')}`;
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
        fromCurrency?: MFWalletCurrencyCode;
        toCurrency?: MFWalletCurrencyCode;
        amount?: number;
        pin?: string;
    };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    const accountId = String(body.accountId ?? '').trim();
    const fromC = body.fromCurrency;
    const toC = body.toCurrency;
    const amount = Number(body.amount);
    const pin = String(body.pin ?? '').trim();

    if (!accountId || !fromC || !toC || !amount || amount <= 0 || !Number.isFinite(amount)) {
        return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
    }
    if (!pin) return NextResponse.json({ error: 'pin_required' }, { status: 400 });

    const currencies: MFWalletCurrencyCode[] = ['USD', 'CDF', 'RWF'];
    if (!currencies.includes(fromC) || !currencies.includes(toC)) {
        return NextResponse.json({ error: 'invalid_currency' }, { status: 400 });
    }

    try {
        await assertMfPortalPin(db, uid, pin);
    } catch (e) {
        const m = (e as Error).message;
        if (m === 'PIN_NOT_SET') return NextResponse.json({ error: 'pin_not_set' }, { status: 403 });
        return NextResponse.json({ error: 'invalid_pin' }, { status: 403 });
    }

    const fx = await getMfInstitutionFxSettings(db, ctx.institutionId);
    const plan = planWalletConversion(fromC, toC, amount, fx);
    if (!plan.ok) {
        return NextResponse.json({ error: plan.error }, { status: 422 });
    }

    const ip = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown';

    try {
        const result = await db.runTransaction(async (tx) => {
            const accRef = db.collection('mf_accounts').doc(accountId);
            const accSnap = await tx.get(accRef);
            if (!accSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');
            const account = accSnap.data() as MFAccount;
            if (account.institutionId !== ctx.institutionId || account.memberId !== ctx.memberId) {
                throw new Error('FORBIDDEN_ACCOUNT');
            }

            const fromRef = mfWalletRef(db, ctx.memberId, plan.from);
            const fromSnap = await tx.get(fromRef);
            const fromBal = fromSnap.exists
                ? Number((fromSnap.data() as { balance?: number }).balance) || 0
                : 0;
            if (fromBal + 1e-9 < plan.amountFrom) throw new Error('INSUFFICIENT_WALLET_BALANCE');

            const memberSnap = await tx.get(db.collection('mf_members').doc(ctx.memberId));
            const member = memberSnap.data() as MFMember | undefined;
            if (!member) throw new Error('MEMBER_NOT_FOUND');

            incrementMfMemberWalletInTransaction(tx, db, {
                institutionId: ctx.institutionId,
                memberId: ctx.memberId,
                currencyCode: plan.from,
                delta: -plan.amountFrom,
            });
            incrementMfMemberWalletInTransaction(tx, db, {
                institutionId: ctx.institutionId,
                memberId: ctx.memberId,
                currencyCode: plan.to,
                delta: plan.amountTo,
            });

            const counterRef = db.collection('mf_counters').doc(ctx.institutionId);
            const counterSnap = await tx.get(counterRef);
            const seq = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
            const reference = buildRef(seq);
            tx.set(counterRef, { txnSeq: seq }, { merge: true });

            const txnRef = db.collection('mf_transactions').doc();
            const desc = `Portefeuille ${plan.from} → ${plan.to} : ${plan.amountFrom} → ${plan.amountTo} (spread ${plan.spreadPercent}%)`;
            tx.set(txnRef, {
                institutionId: ctx.institutionId,
                accountId,
                memberId: ctx.memberId,
                memberName: account.memberName,
                accountNumber: account.accountNumber,
                type: 'currency_exchange',
                amount: plan.amountFrom,
                balanceBefore: account.balance,
                balanceAfter: account.balance,
                reference,
                description: desc,
                cashierId: uid,
                cashierName: 'Portail membre',
                status: 'completed',
                timestamp: FieldValue.serverTimestamp(),
                channel: 'mobile',
                currency: plan.from,
                counterCurrency: plan.to,
                counterAmount: plan.amountTo,
                fxRateUsed: plan.rateUsed,
                fxSpreadPercent: plan.spreadPercent,
                ipAddress: ip,
            } as Omit<MFTransaction, 'id'>);

            const title =
                member.preferredLanguage?.toLowerCase().startsWith('en')
                    ? 'Currency conversion'
                    : 'Conversion de devises';
            const bodyText = `BIZAFLOW: ${plan.from} ${plan.amountFrom} → ${plan.to} ${plan.amountTo}. Réf: ${reference}`;
            writeMfMemberNotificationInTransaction(tx, db, {
                institutionId: ctx.institutionId,
                memberId: ctx.memberId,
                type: 'currency_exchange',
                title,
                body: bodyText,
                reference,
                transactionId: txnRef.id,
            });

            if (member.phone) {
                tx.set(db.collection('mf_sms_queue').doc(), {
                    institutionId: ctx.institutionId,
                    memberId: ctx.memberId,
                    phone: member.phone,
                    transactionRef: reference,
                    message: bodyText,
                    status: 'pending',
                    scheduledAt: FieldValue.serverTimestamp(),
                    retryCount: 0,
                });
            }

            const { ok: _ok, ...conv } = plan;
            return {
                reference,
                transactionId: txnRef.id,
                ...conv,
            };
        });

        return NextResponse.json({ success: true, ...result });
    } catch (e) {
        const msg = (e as Error).message;
        const st =
            msg === 'FORBIDDEN_ACCOUNT' ? 403 :
            msg === 'INSUFFICIENT_WALLET_BALANCE' ? 422 :
            msg.includes('NOT_FOUND') ? 404 :
            500;
        return NextResponse.json({ error: msg }, { status: st });
    }
}
