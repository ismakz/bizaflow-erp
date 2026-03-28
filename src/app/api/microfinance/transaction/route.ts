/**
 * POST /api/microfinance/transaction
 *
 * Point d'entrée serveur UNIQUE pour tous les mouvements de caisse microfinance.
 * Exécuté avec Firebase Admin SDK — contourne les règles client Firestore.
 *
 * Garanties :
 *   1. ATOMICITÉ       — runTransaction : le solde et la trace écrivent ensemble ou pas du tout.
 *   2. DOUBLE ENTRÉE   — chaque opération génère une écriture double dans /mf_double_entries.
 *   3. KYC             — tout retrait est bloqué si kycStatus ≠ 'verified'.
 *   4. IMMUABILITÉ     — la trace est écrite par Admin SDK, jamais exposée à une update/delete client.
 *   5. AUDIT           — chaque transaction enregistre ip + uid + timestamp serveur.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore, isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import type {
    MFTransaction, MFAccount, MFMember,
    MFDoubleEntry, MFAgencyCash,
} from '@/lib/microfinance-types';
import { MF_LARGE_AMOUNT_THRESHOLD } from '@/lib/microfinance-types';
import {
    assertMfTellerFinancialOps,
    assertValidWithdrawalApprover,
} from '@/lib/microfinance-api-guards';
import { sanitizeMicrofinanceAuthErrorDetail } from '@/lib/microfinance-api-error';
import { writeMfTellerAuditLogInTransaction } from '@/lib/microfinance-audit-server';
import { consumeMfDualApprovalCodeInTransaction } from '@/lib/microfinance-dual-approval-server';
import { mfPortalDepositWithdrawalAlert, mfTellerReceiptSms } from '@/lib/microfinance-sms-templates';
import { writeMfMemberNotificationInTransaction } from '@/lib/microfinance-member-notifications-server';
import { incrementMfMemberWalletInTransaction } from '@/lib/microfinance-wallets-server';

export const runtime = 'nodejs';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TxnBody {
    accountId: string;
    type: 'deposit' | 'withdrawal';
    amount: number;
    description?: string;
    approverId?: string;   // UID superviseur (requis si amount >= LARGE_THRESHOLD pour retrait)
    /** Code 6 chiffres émis par le gérant (alternative à approverId). */
    dualApprovalCode?: string;
    /** Si fourni : met à jour les totaux de la session guichet ouverte (même caissier + institution). */
    tellerSessionId?: string;
}

interface TxnResult {
    success: true;
    transactionId: string;
    reference: string;
    newBalance: number;
    agencyCashBalance: number;
}

// ---------------------------------------------------------------------------
// Reference generator (server-side)
// ---------------------------------------------------------------------------

function buildReference(institutionId: string, seq: number): string {
    const now = new Date();
    const d = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    return `TXN-${d}-${String(seq).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------
// Auth helper — extrait et vérifie le Bearer token
// ---------------------------------------------------------------------------

async function verifyBearer(req: NextRequest): Promise<{ uid: string; name: string; email: string }> {
    const auth = req.headers.get('authorization') ?? '';
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new Error('UNAUTHENTICATED: no token');
    const decoded = await getAdminAuth().verifyIdToken(token);
    return {
        uid: decoded.uid,
        name: decoded.name ?? decoded.email ?? decoded.uid,
        email: decoded.email ?? '',
    };
}

// ---------------------------------------------------------------------------
// POST handler
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json(
            {
                error: 'server_not_configured',
                hint: 'Set FIREBASE_SERVICE_ACCOUNT_JSON on the server (Firebase service account JSON).',
            },
            { status: 503 },
        );
    }

    // 1. Authenticate caller
    let caller: { uid: string; name: string };
    try {
        caller = await verifyBearer(req);
    } catch (e: unknown) {
        return NextResponse.json(
            { error: 'unauthenticated', detail: sanitizeMicrofinanceAuthErrorDetail(e) },
            { status: 401 },
        );
    }

    // 2. Parse body
    let body: TxnBody;
    try {
        body = (await req.json()) as TxnBody;
    } catch {
        return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
    }

    const { accountId, type, amount, description, approverId, dualApprovalCode } = body;

    // 3. Basic validation
    if (!accountId || !type || !amount) {
        return NextResponse.json({ error: 'missing_fields', required: ['accountId', 'type', 'amount'] }, { status: 400 });
    }
    if (typeof amount !== 'number' || amount <= 0 || !isFinite(amount)) {
        return NextResponse.json({ error: 'invalid_amount' }, { status: 400 });
    }
    if (!['deposit', 'withdrawal'].includes(type)) {
        return NextResponse.json({ error: 'invalid_type' }, { status: 400 });
    }
    if (
        type === 'withdrawal'
        && amount >= MF_LARGE_AMOUNT_THRESHOLD
        && !approverId
        && !(dualApprovalCode && String(dualApprovalCode).trim())
    ) {
        return NextResponse.json({
            error: 'approval_required',
            message: `Un retrait ≥ $${MF_LARGE_AMOUNT_THRESHOLD} nécessite un superviseur (approverId) ou un code de validation (dualApprovalCode).`,
        }, { status: 403 });
    }

    const db = getAdminFirestore();
    const ip = req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? 'unknown';

    const preAccSnap = await db.collection('mf_accounts').doc(accountId).get();
    if (!preAccSnap.exists) {
        return NextResponse.json({ error: 'account_not_found' }, { status: 404 });
    }
    const preInstitutionId = (preAccSnap.data() as MFAccount).institutionId;
    try {
        await assertMfTellerFinancialOps(db, caller.uid, preInstitutionId);
        if (
            type === 'withdrawal'
            && amount >= MF_LARGE_AMOUNT_THRESHOLD
            && approverId
            && !(dualApprovalCode && String(dualApprovalCode).trim())
        ) {
            await assertValidWithdrawalApprover(db, approverId, preInstitutionId);
        }
    } catch (e: unknown) {
        const msg = (e as Error).message;
        const st =
            msg.startsWith('FORBIDDEN') || msg.startsWith('APPROVER') ? 403 : 400;
        return NextResponse.json({ error: msg }, { status: st });
    }

    // ---------------------------------------------------------------------------
    // 4. Atomic transaction
    // ---------------------------------------------------------------------------
    let result: TxnResult;
    try {
        result = await db.runTransaction(async (tx) => {

            // ── Read account ──
            const accountRef = db.collection('mf_accounts').doc(accountId);
            const accountSnap = await tx.get(accountRef);
            if (!accountSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');
            const account = accountSnap.data() as MFAccount;

            if (account.status !== 'active') throw new Error('ACCOUNT_FROZEN: compte inactif ou gelé');

            // ── Read member (KYC check) ──
            const memberRef = db.collection('mf_members').doc(account.memberId);
            const memberSnap = await tx.get(memberRef);
            if (!memberSnap.exists) throw new Error('MEMBER_NOT_FOUND');
            const member = memberSnap.data() as MFMember & { kycStatus?: string };

            // ── RÈGLE STRICTE : retrait bloqué si KYC non vérifié ──
            if (type === 'withdrawal' && member.kycStatus !== 'verified' && !member.kycVerified) {
                throw new Error(
                    `KYC_NOT_VERIFIED: Le membre ${member.fullName} doit compléter sa vérification KYC avant tout retrait.`
                );
            }
            if (member.status === 'suspended') {
                throw new Error('MEMBER_SUSPENDED: Compte membre suspendu.');
            }

            // ── Solde suffisant pour retrait ──
            if (type === 'withdrawal' && account.balance < amount) {
                throw new Error(`INSUFFICIENT_BALANCE: Solde $${account.balance.toFixed(2)}, demande $${amount.toFixed(2)}`);
            }

            // ── Agency cash account ──
            const agencyRef = db.collection('mf_agency_cash').doc(account.institutionId);
            const agencySnap = await tx.get(agencyRef);
            const agencyBalance: number = agencySnap.exists ? (agencySnap.data() as MFAgencyCash).balance : 0;

            if (type === 'withdrawal' && agencyBalance < amount) {
                throw new Error(`AGENCY_CASH_INSUFFICIENT: Caisse agence insuffisante ($${agencyBalance.toFixed(2)})`);
            }

            const needsDoubleSig = type === 'withdrawal' && amount >= MF_LARGE_AMOUNT_THRESHOLD;
            let effectiveApproverId = approverId;
            let approverDisplayName: string | undefined;
            if (needsDoubleSig && dualApprovalCode?.trim()) {
                const consumed = await consumeMfDualApprovalCodeInTransaction(tx, db, {
                    institutionId: account.institutionId,
                    code: dualApprovalCode,
                    purpose: 'withdrawal',
                    amount,
                    actorUid: caller.uid,
                });
                effectiveApproverId = consumed.issuerUid;
                approverDisplayName = consumed.issuerName;
            } else if (needsDoubleSig && approverId) {
                const appSnap = await tx.get(db.collection('users').doc(approverId));
                if (appSnap.exists) {
                    const ud = appSnap.data() as { name?: string; displayName?: string; businessName?: string; email?: string };
                    approverDisplayName = ud.name || ud.displayName || ud.businessName || ud.email;
                }
            }

            // ── Sequence number ──
            const counterRef = db.collection('mf_counters').doc(account.institutionId);
            const counterSnap = await tx.get(counterRef);
            const seq: number = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
            const reference = buildReference(account.institutionId, seq);

            // ── Compute new balances ──
            const newAccountBalance = type === 'deposit'
                ? account.balance + amount
                : account.balance - amount;
            const newAgencyBalance = type === 'deposit'
                ? agencyBalance + amount
                : agencyBalance - amount;

            // ── Write 1: Update counter ──
            tx.set(counterRef, { txnSeq: seq }, { merge: true });

            // ── Write 2: Update client account balance ──
            tx.update(accountRef, {
                balance: newAccountBalance,
                ...(type === 'deposit'
                    ? { totalDeposits: FieldValue.increment(amount) }
                    : { totalWithdrawals: FieldValue.increment(amount) }),
            });

            // ── Write 3: Update agency cash ──
            const agencyUpdate: Partial<MFAgencyCash> & Record<string, unknown> = {
                institutionId: account.institutionId,
                balance: newAgencyBalance,
                lastMovementAt: FieldValue.serverTimestamp(),
                lastMovementRef: reference,
            };
            if (type === 'deposit') {
                agencyUpdate.totalIn = FieldValue.increment(amount) as unknown as number;
            } else {
                agencyUpdate.totalOut = FieldValue.increment(amount) as unknown as number;
            }
            if (agencySnap.exists) {
                tx.update(agencyRef, agencyUpdate);
            } else {
                tx.set(agencyRef, {
                    institutionId: account.institutionId,
                    balance: newAgencyBalance,
                    totalIn: type === 'deposit' ? amount : 0,
                    totalOut: type === 'withdrawal' ? amount : 0,
                    lastMovementAt: FieldValue.serverTimestamp(),
                    lastMovementRef: reference,
                });
            }

            // ── Write 4: Immutable transaction record ──
            const txnPayload: Omit<MFTransaction, 'id'> = {
                institutionId: account.institutionId,
                accountId,
                memberId: account.memberId,
                memberName: account.memberName,
                accountNumber: account.accountNumber,
                type,
                amount,
                balanceBefore: account.balance,
                balanceAfter: newAccountBalance,
                reference,
                description: description ?? (type === 'deposit' ? 'Dépôt guichet' : 'Retrait guichet'),
                cashierId: caller.uid,
                cashierName: caller.name,
                ...(effectiveApproverId
                    ? { approvedBy: effectiveApproverId, approvedAt: FieldValue.serverTimestamp() }
                    : {}),
                status: 'completed',
                timestamp: FieldValue.serverTimestamp(),
                channel: 'teller',
                currency: 'USD',
                ipAddress: ip,
            };
            const txnDocRef = db.collection('mf_transactions').doc();
            tx.set(txnDocRef, txnPayload);

            incrementMfMemberWalletInTransaction(tx, db, {
                institutionId: account.institutionId,
                memberId: account.memberId,
                currencyCode: 'USD',
                delta: type === 'deposit' ? amount : -amount,
            });

            writeMfTellerAuditLogInTransaction(tx, db, {
                institutionId: account.institutionId,
                action: type,
                agentUid: caller.uid,
                agentName: caller.name,
                ip,
                reference,
                transactionId: txnDocRef.id,
                amount,
                accountId,
                memberId: account.memberId,
                memberName: account.memberName,
                accountNumber: account.accountNumber,
                doubleSignatureRequired: needsDoubleSig,
                approverUid: effectiveApproverId,
                approverName: approverDisplayName,
            });

            // ── Write 5: Double-entry journal (comptabilité en partie double) ──
            const doubleEntryPayload: Omit<MFDoubleEntry, 'id'> = {
                institutionId: account.institutionId,
                date: new Date().toISOString().split('T')[0],
                reference,
                transactionId: txnDocRef.id,
                description: txnPayload.description,
                lines: type === 'deposit'
                    ? [
                        // DÉPÔT : DR Caisse Agence / CR Compte Client
                        { accountCode: 'CAISSE_AGENCE', accountLabel: 'Caisse de l\'Agence', type: 'debit', amount },
                        { accountCode: account.accountNumber, accountLabel: `Épargne ${account.memberName}`, type: 'credit', amount },
                    ]
                    : [
                        // RETRAIT : DR Compte Client / CR Caisse Agence
                        { accountCode: account.accountNumber, accountLabel: `Épargne ${account.memberName}`, type: 'debit', amount },
                        { accountCode: 'CAISSE_AGENCE', accountLabel: 'Caisse de l\'Agence', type: 'credit', amount },
                    ],
                createdAt: FieldValue.serverTimestamp(),
                createdBy: caller.uid,
            };
            const deRef = db.collection('mf_double_entries').doc();
            tx.set(deRef, doubleEntryPayload);

            // ── Write 6: SMS queue ──
            const smsBody = mfTellerReceiptSms(member.preferredLanguage, type, {
                amount,
                accountNumber: account.accountNumber,
                newBalance: newAccountBalance,
                reference,
            });
            tx.set(db.collection('mf_sms_queue').doc(), {
                institutionId: account.institutionId,
                memberId: account.memberId,
                phone: member.phone,
                transactionRef: reference,
                message: smsBody,
                status: 'pending',
                scheduledAt: FieldValue.serverTimestamp(),
                retryCount: 0,
            });

            const portalAlert = mfPortalDepositWithdrawalAlert(member.preferredLanguage, type, {
                amount,
                accountNumber: account.accountNumber,
                newBalance: newAccountBalance,
                reference,
            });
            writeMfMemberNotificationInTransaction(tx, db, {
                institutionId: account.institutionId,
                memberId: account.memberId,
                type,
                title: portalAlert.title,
                body: portalAlert.body,
                reference,
                transactionId: txnDocRef.id,
            });

            return {
                success: true as const,
                transactionId: txnDocRef.id,
                reference,
                newBalance: newAccountBalance,
                agencyCashBalance: newAgencyBalance,
            };
        });
    } catch (e: unknown) {
        const msg = (e as Error).message ?? 'Unknown error';
        const status =
            msg.startsWith('UNAUTHENTICATED') ? 401 :
            msg.startsWith('FORBIDDEN') ? 403 :
            msg.startsWith('KYC_NOT_VERIFIED') ? 403 :
            msg.startsWith('MEMBER_SUSPENDED') ? 403 :
            msg.startsWith('ACCOUNT_FROZEN') ? 403 :
            msg.startsWith('DUAL_CODE') ? 403 :
            msg.startsWith('INSUFFICIENT_BALANCE') ? 422 :
            msg.startsWith('AGENCY_CASH_INSUFFICIENT') ? 422 :
            msg.startsWith('ACCOUNT_NOT_FOUND') || msg.startsWith('MEMBER_NOT_FOUND') ? 404 :
            500;
        return NextResponse.json({ error: msg }, { status });
    }

    return NextResponse.json(result, { status: 200 });
}
