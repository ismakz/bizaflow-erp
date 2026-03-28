/**
 * POST /api/microfinance/transfer
 *
 * Transfert interne atomique entre deux comptes du même membre.
 * Exécuté côté serveur avec Firebase Admin SDK.
 *
 * Garanties :
 *   1. ATOMICITÉ    — runTransaction : les deux soldes et les deux traces écrivent ensemble.
 *   2. MÊME MEMBRE  — refus si from.memberId !== to.memberId (cross-member interdit).
 *   3. SOLDE        — refus si solde source insuffisant.
 *   4. AUDIT        — chaque appel enregistre uid + ip + timestamp serveur.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore, isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { assertMfTellerFinancialOps } from '@/lib/microfinance-api-guards';
import type { MFAccount, MFTransaction, MFDoubleEntry } from '@/lib/microfinance-types';
import { writeMfTellerAuditLogInTransaction } from '@/lib/microfinance-audit-server';

export const runtime = 'nodejs';

interface TransferBody {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    description?: string;
    tellerSessionId?: string;
}

function buildRef(seq: number): string {
    const now = new Date();
    const d = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    return `TRF-${d}-${String(seq).padStart(4, '0')}`;
}

async function verifyBearer(req: NextRequest): Promise<{ uid: string; name: string }> {
    const header = req.headers.get('authorization') ?? '';
    if (!header.startsWith('Bearer ')) throw new Error('Token manquant.');
    const token = header.slice(7);
    const adminAuth = getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(token);
    return { uid: decoded.uid, name: decoded.name ?? decoded.email ?? decoded.uid };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json(
            {
                error: 'server_not_configured',
                hint: 'Set FIREBASE_SERVICE_ACCOUNT_JSON on the server (Firebase service account JSON).',
            },
            { status: 503 },
        );
    }
    try {
        const { uid, name } = await verifyBearer(req);
        const body: TransferBody = await req.json();
        const { fromAccountId, toAccountId, amount, description, tellerSessionId } = body;

        if (!fromAccountId || !toAccountId) throw new Error('Comptes requis.');
        if (fromAccountId === toAccountId) throw new Error('Les comptes source et destination doivent être différents.');
        if (!amount || amount <= 0) throw new Error('Montant invalide.');

        const db = getAdminFirestore();
        const fromRef = db.collection('mf_accounts').doc(fromAccountId);
        const toRef   = db.collection('mf_accounts').doc(toAccountId);

        const preFrom = await fromRef.get();
        if (!preFrom.exists) {
            return NextResponse.json({ error: 'Compte source introuvable.' }, { status: 404 });
        }
        const preInst = (preFrom.data() as MFAccount).institutionId;
        try {
            await assertMfTellerFinancialOps(db, uid, preInst);
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json(
                { error: msg },
                { status: msg.startsWith('FORBIDDEN') ? 403 : 400 }
            );
        }

        let fromBalance = 0;
        let toBalance   = 0;
        let ref1 = '';
        let ref2 = '';
        const clientIp = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown';

        await db.runTransaction(async tx => {
            const [fSnap, tSnap] = await Promise.all([tx.get(fromRef), tx.get(toRef)]);
            if (!fSnap.exists) throw new Error('Compte source introuvable.');
            if (!tSnap.exists) throw new Error('Compte destination introuvable.');

            const from = fSnap.data() as MFAccount;
            const to   = tSnap.data() as MFAccount;

            if (from.memberId !== to.memberId)
                throw new Error('Transfert uniquement entre comptes du même membre.');
            if (from.balance < amount) throw new Error('Solde insuffisant.');
            if (from.status !== 'active' || to.status !== 'active')
                throw new Error('Les deux comptes doivent être actifs.');

            const institutionId = from.institutionId;

            const cntRef = db.collection('mf_counters').doc(institutionId);
            const cntSnap = await tx.get(cntRef);
            const seq = (cntSnap.exists ? ((cntSnap.data()?.txnSeq ?? 0) as number) : 0) + 1;
            ref1 = buildRef(seq);
            ref2 = buildRef(seq + 1);
            tx.set(cntRef, { txnSeq: seq + 1 }, { merge: true });

            fromBalance = from.balance - amount;
            toBalance   = to.balance + amount;

            tx.update(fromRef, {
                balance:          fromBalance,
                totalWithdrawals: FieldValue.increment(amount),
            });
            tx.update(toRef, {
                balance:       toBalance,
                totalDeposits: FieldValue.increment(amount),
            });

            const ip = clientIp;

            const txnDebit: Omit<MFTransaction, 'id'> = {
                institutionId,
                accountId:     fromAccountId,
                accountNumber: from.accountNumber,
                memberId:      from.memberId,
                memberName:    from.memberName,
                type:          'internal_transfer',
                amount,
                balanceBefore: from.balance,
                balanceAfter:  fromBalance,
                reference:     ref1,
                description:   description ?? `Virement interne → ${to.accountNumber}`,
                cashierId:     uid,
                cashierName:   name,
                status:        'completed',
                timestamp:     FieldValue.serverTimestamp(),
                channel:       'teller',
                ipAddress:     ip,
            };
            const txnCredit: Omit<MFTransaction, 'id'> = {
                institutionId,
                accountId:     toAccountId,
                accountNumber: to.accountNumber,
                memberId:      to.memberId,
                memberName:    to.memberName,
                type:          'internal_transfer',
                amount,
                balanceBefore: to.balance,
                balanceAfter:  toBalance,
                reference:     ref2,
                description:   `Virement interne ← ${from.accountNumber}`,
                cashierId:     uid,
                cashierName:   name,
                status:        'completed',
                timestamp:     FieldValue.serverTimestamp(),
                channel:       'teller',
                ipAddress:     ip,
            };

            const debitRef = db.collection('mf_transactions').doc();
            const creditRef = db.collection('mf_transactions').doc();
            tx.set(debitRef, txnDebit);
            tx.set(creditRef, txnCredit);

            writeMfTellerAuditLogInTransaction(tx, db, {
                institutionId,
                action: 'internal_transfer',
                agentUid: uid,
                agentName: name,
                ip,
                reference: ref1,
                transactionId: debitRef.id,
                amount,
                accountId: fromAccountId,
                memberId: from.memberId,
                memberName: from.memberName,
                accountNumber: from.accountNumber,
                doubleSignatureRequired: false,
                extra: {
                    toAccountId,
                    toAccountNumber: to.accountNumber,
                    secondTransactionId: creditRef.id,
                    secondReference: ref2,
                },
            });

            const dePayload: Omit<MFDoubleEntry, 'id'> = {
                institutionId,
                date: new Date().toISOString().split('T')[0],
                reference: ref1,
                transactionId: debitRef.id,
                description: description ?? `Virement interne ${from.accountNumber} → ${to.accountNumber}`,
                lines: [
                    { accountCode: to.accountNumber, accountLabel: `Compte ${to.memberName}`, type: 'debit', amount },
                    { accountCode: from.accountNumber, accountLabel: `Compte ${from.memberName}`, type: 'credit', amount },
                ],
                createdAt: FieldValue.serverTimestamp(),
                createdBy: uid,
            };
            tx.set(db.collection('mf_double_entries').doc(), dePayload);

            if (tellerSessionId) {
                const sessRef = db.collection('mf_teller_sessions').doc(tellerSessionId);
                const sessSnap = await tx.get(sessRef);
                if (sessSnap.exists) {
                    const s = sessSnap.data() as { institutionId?: string; cashierId?: string; status?: string };
                    if (s.institutionId === institutionId && s.cashierId === uid && s.status === 'open') {
                        tx.update(sessRef, {
                            totalTransfers: FieldValue.increment(1),
                            totalTransactions: FieldValue.increment(2),
                        });
                    }
                }
            }
        });

        return NextResponse.json({ success: true, fromBalance, toBalance, references: [ref1, ref2] });

    } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erreur interne.';
        const status =
            msg.startsWith('FORBIDDEN') ? 403 :
            msg.includes('Token') || msg.includes('auth') ? 401 :
            400;
        return NextResponse.json({ error: msg }, { status });
    }
}
