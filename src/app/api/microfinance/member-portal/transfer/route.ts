/**
 * POST — Transfert USD entre deux comptes du même membre (portail). PIN obligatoire.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import type { MFAccount, MFMember, MFTransaction } from '@/lib/microfinance-types';
import { mfMemberPortalInternalTransferSms } from '@/lib/microfinance-sms-templates';
import { writeMfMemberNotificationInTransaction } from '@/lib/microfinance-member-notifications-server';
import { assertMfPortalPin, requireMfPortalRequest } from '../_auth';

export const runtime = 'nodejs';

function buildRef(seq: number): string {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `INT-${d}-${String(seq).padStart(4, '0')}`;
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

    let body: { fromAccountId?: string; toAccountId?: string; amount?: number; pin?: string };
    try {
        body = (await req.json()) as typeof body;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    const fromId = String(body.fromAccountId ?? '').trim();
    const toId = String(body.toAccountId ?? '').trim();
    const amount = Number(body.amount);
    const pin = String(body.pin ?? '').trim();

    if (!fromId || !toId || fromId === toId || !amount || amount <= 0 || !Number.isFinite(amount)) {
        return NextResponse.json({ error: 'invalid_body' }, { status: 400 });
    }
    if (!pin) return NextResponse.json({ error: 'pin_required' }, { status: 400 });

    try {
        await assertMfPortalPin(db, uid, pin);
    } catch (e) {
        const m = (e as Error).message;
        if (m === 'PIN_NOT_SET') return NextResponse.json({ error: 'pin_not_set' }, { status: 403 });
        return NextResponse.json({ error: 'invalid_pin' }, { status: 403 });
    }

    const ip = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown';

    try {
        const result = await db.runTransaction(async (tx) => {
            const fromRef = db.collection('mf_accounts').doc(fromId);
            const toRef = db.collection('mf_accounts').doc(toId);
            const [fromSnap, toSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
            if (!fromSnap.exists || !toSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');

            const fromAcc = fromSnap.data() as MFAccount;
            const toAcc = toSnap.data() as MFAccount;

            if (
                fromAcc.institutionId !== ctx.institutionId
                || toAcc.institutionId !== ctx.institutionId
                || fromAcc.memberId !== ctx.memberId
                || toAcc.memberId !== ctx.memberId
            ) {
                throw new Error('FORBIDDEN_ACCOUNT');
            }
            if (fromAcc.status !== 'active' || toAcc.status !== 'active') throw new Error('ACCOUNT_FROZEN');

            const amt = Math.round(amount * 100) / 100;
            if (fromAcc.balance < amt - 1e-9) throw new Error('INSUFFICIENT_BALANCE');

            const newFrom = Math.round((fromAcc.balance - amt) * 100) / 100;
            const newTo = Math.round((toAcc.balance + amt) * 100) / 100;

            const counterRef = db.collection('mf_counters').doc(ctx.institutionId);
            const counterSnap = await tx.get(counterRef);
            const seq = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
            const reference = buildRef(seq);
            tx.set(counterRef, { txnSeq: seq }, { merge: true });

            tx.update(fromRef, { balance: newFrom });
            tx.update(toRef, { balance: newTo });

            const memberSnap = await tx.get(db.collection('mf_members').doc(ctx.memberId));
            const member = memberSnap.data() as MFMember | undefined;
            if (!member) throw new Error('MEMBER_NOT_FOUND');

            const txnOut = db.collection('mf_transactions').doc();
            const txnIn = db.collection('mf_transactions').doc();

            tx.set(txnOut, {
                institutionId: ctx.institutionId,
                accountId: fromId,
                memberId: ctx.memberId,
                memberName: fromAcc.memberName,
                accountNumber: fromAcc.accountNumber,
                type: 'internal_transfer',
                amount: amt,
                balanceBefore: fromAcc.balance,
                balanceAfter: newFrom,
                reference,
                description: `Transfert vers ${toAcc.accountNumber} (portail)`,
                cashierId: uid,
                cashierName: 'Portail membre',
                status: 'completed',
                timestamp: FieldValue.serverTimestamp(),
                channel: 'mobile',
                currency: 'USD',
                ipAddress: ip,
            } as Omit<MFTransaction, 'id'>);

            tx.set(txnIn, {
                institutionId: ctx.institutionId,
                accountId: toId,
                memberId: ctx.memberId,
                memberName: toAcc.memberName,
                accountNumber: toAcc.accountNumber,
                type: 'internal_transfer',
                amount: amt,
                balanceBefore: toAcc.balance,
                balanceAfter: newTo,
                reference,
                description: `Transfert depuis ${fromAcc.accountNumber} (portail)`,
                cashierId: uid,
                cashierName: 'Portail membre',
                status: 'completed',
                timestamp: FieldValue.serverTimestamp(),
                channel: 'mobile',
                currency: 'USD',
                ipAddress: ip,
            } as Omit<MFTransaction, 'id'>);

            const texts = mfMemberPortalInternalTransferSms(member.preferredLanguage, {
                amount: amt,
                fromAccount: fromAcc.accountNumber,
                toAccount: toAcc.accountNumber,
                reference,
            });
            writeMfMemberNotificationInTransaction(tx, db, {
                institutionId: ctx.institutionId,
                memberId: ctx.memberId,
                type: 'internal_transfer',
                title: texts.title,
                body: texts.body,
                reference,
                transactionId: txnOut.id,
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

            return { reference, newFromBalance: newFrom, newToBalance: newTo };
        });

        return NextResponse.json({ success: true, ...result });
    } catch (e) {
        const msg = (e as Error).message;
        const st =
            msg === 'FORBIDDEN_ACCOUNT' || msg === 'ACCOUNT_FROZEN' ? 403 :
            msg === 'INSUFFICIENT_BALANCE' ? 422 :
            msg.includes('NOT_FOUND') ? 404 :
            500;
        return NextResponse.json({ error: msg }, { status: st });
    }
}
