/**
 * POST /api/microfinance/loan
 *
 * Actions : approve | reject | disburse | repay
 *
 * Garanties :
 *   - Décaissement : DR Portefeuille Crédit / CR Caisse Agence (double entrée)
 *   - Remboursement : DR Compte Client / CR Portefeuille Crédit + Produits Financiers
 *   - KYC obligatoire pour tout décaissement
 *   - runTransaction : atomicité totale
 *   - Trace immuable dans /mf_transactions + /mf_double_entries
 */

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminFirestore, isFirebaseAdminConfigured } from '@/lib/firebaseAdmin';
import { generateAmortizationSchedule } from '@/lib/microfinance-logic';
import type { MFLoan, MFAccount, MFMember, MFDoubleEntry } from '@/lib/microfinance-types';
import { assertMfLoanAction, resolveMfEffectiveRoleAdmin } from '@/lib/microfinance-api-guards';
import { consumeMfDualApprovalCodeInTransaction } from '@/lib/microfinance-dual-approval-server';
import { writeMfTellerAuditLogInTransaction } from '@/lib/microfinance-audit-server';
import { mfLoanDisbursePortalAlert, mfLoanDisburseSms, mfLoanRepaymentSms } from '@/lib/microfinance-sms-templates';
import { writeMfMemberNotificationInTransaction } from '@/lib/microfinance-member-notifications-server';
import {
    buildLoanActivatedSmsBody,
    notifyLoanActivatedChannels,
} from '@/lib/microfinance-loan-notifications-server';
import { sanitizeMicrofinanceAuthErrorDetail } from '@/lib/microfinance-api-error';
import { incrementMfMemberWalletInTransaction } from '@/lib/microfinance-wallets-server';

export const runtime = 'nodejs';

// ---------------------------------------------------------------------------
// Auth helper
// ---------------------------------------------------------------------------

async function verifyBearer(req: NextRequest): Promise<{ uid: string; name: string }> {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new Error('UNAUTHENTICATED');
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid, name: decoded.name ?? decoded.email ?? decoded.uid };
}

function buildReference(institutionId: string, seq: number, prefix = 'TXN'): string {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `${prefix}-${d}-${String(seq).padStart(4, '0')}`;
}

/** Compte épargne ou courant actif pour le versement du crédit. */
async function resolveDisbursementAccountIdForLoan(db: Firestore, loan: MFLoan): Promise<string | null> {
    if (loan.linkedAccountId) {
        const ref = db.collection('mf_accounts').doc(loan.linkedAccountId);
        const snap = await ref.get();
        if (!snap.exists) return null;
        const d = snap.data() as MFAccount;
        if (d.institutionId !== loan.institutionId || d.memberId !== loan.memberId) return null;
        if (d.status !== 'active') return null;
        if (d.type !== 'savings' && d.type !== 'current') return null;
        return snap.id;
    }
    const q = await db
        .collection('mf_accounts')
        .where('institutionId', '==', loan.institutionId)
        .where('memberId', '==', loan.memberId)
        .where('accountNumber', '==', loan.accountNumber)
        .limit(15)
        .get();
    let fallback: string | null = null;
    for (const docSnap of q.docs) {
        const d = docSnap.data() as MFAccount;
        if (d.status !== 'active') continue;
        if (d.type === 'savings' || d.type === 'current') return docSnap.id;
        if (!fallback) fallback = docSnap.id;
    }
    return fallback;
}

// ---------------------------------------------------------------------------
// POST
// ---------------------------------------------------------------------------

type ActionBody =
    | { action: 'approve'; loanId: string }
    | { action: 'reject'; loanId: string; reason: string }
    | { action: 'approve_loan'; loanId: string }
    | { action: 'disburse'; loanId: string; disbursementAccountId: string; tellerSessionId?: string; dualApprovalCode?: string }
    | { action: 'repay'; loanId: string; repaymentAccountId: string; amount: number; tellerSessionId?: string };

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

    let caller: { uid: string; name: string };
    try { caller = await verifyBearer(req); }
    catch (e: unknown) {
        return NextResponse.json(
            { error: 'unauthenticated', detail: sanitizeMicrofinanceAuthErrorDetail(e) },
            { status: 401 },
        );
    }

    let body: ActionBody;
    try { body = (await req.json()) as ActionBody; }
    catch { return NextResponse.json({ error: 'invalid_json' }, { status: 400 }); }

    const db = getAdminFirestore();
    const ip = req.headers.get('x-forwarded-for') ?? 'unknown';

    // ── APPROVE ──────────────────────────────────────────────────────────────
    if (body.action === 'approve') {
        const loanRef = db.collection('mf_loans').doc(body.loanId);
        const snap = await loanRef.get();
        if (!snap.exists) return NextResponse.json({ error: 'loan_not_found' }, { status: 404 });
        const loan = snap.data() as MFLoan;
        try {
            await assertMfLoanAction(db, caller.uid, loan.institutionId, 'approve');
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
        }
        if (loan.status !== 'pending' && loan.status !== 'under_review' && loan.status !== 'pending_approval') {
            return NextResponse.json({ error: 'invalid_status', current: loan.status }, { status: 409 });
        }
        await loanRef.update({
            status: 'approved',
            approvedBy: caller.uid,
            approvedAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ success: true, loanId: body.loanId, status: 'approved' });
    }

    // ── REJECT ───────────────────────────────────────────────────────────────
    if (body.action === 'reject') {
        if (!body.reason) return NextResponse.json({ error: 'reason_required' }, { status: 400 });
        const loanRef = db.collection('mf_loans').doc(body.loanId);
        const snap = await loanRef.get();
        if (!snap.exists) return NextResponse.json({ error: 'loan_not_found' }, { status: 404 });
        const loanReject = snap.data() as MFLoan;
        try {
            await assertMfLoanAction(db, caller.uid, loanReject.institutionId, 'reject');
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
        }
        if (!['pending', 'under_review', 'pending_approval'].includes(loanReject.status)) {
            return NextResponse.json({ error: 'invalid_status', current: loanReject.status }, { status: 409 });
        }
        await loanRef.update({
            status: 'rejected',
            rejectionReason: body.reason,
            reviewedBy: caller.uid,
            reviewedAt: FieldValue.serverTimestamp(),
        });
        return NextResponse.json({ success: true, loanId: body.loanId, status: 'rejected' });
    }

    // ── APPROVE_LOAN (validation + décaissement atomiques — Admin MF / Gérant uniquement) ──
    if (body.action === 'approve_loan') {
        const { loanId } = body;
        if (!loanId) {
            return NextResponse.json({ error: 'missing_fields' }, { status: 400 });
        }

        const loanRefPre = db.collection('mf_loans').doc(loanId);
        const loanPreSnap = await loanRefPre.get();
        if (!loanPreSnap.exists) {
            return NextResponse.json({ error: 'loan_not_found' }, { status: 404 });
        }
        const loanPre = loanPreSnap.data() as MFLoan;
        try {
            await assertMfLoanAction(db, caller.uid, loanPre.institutionId, 'approve_loan');
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
        }

        const allowedPre = ['pending_approval', 'pending', 'under_review'];
        if (!allowedPre.includes(loanPre.status)) {
            return NextResponse.json(
                { error: 'invalid_status_for_approve_loan', current: loanPre.status },
                { status: 409 },
            );
        }

        const approvedPrincipal = Number(loanPre.amount);
        if (!Number.isFinite(approvedPrincipal) || approvedPrincipal <= 0) {
            return NextResponse.json({ error: 'invalid_loan_amount' }, { status: 400 });
        }

        const disbursementAccountId = await resolveDisbursementAccountIdForLoan(db, loanPre);
        if (!disbursementAccountId) {
            return NextResponse.json(
                { error: 'disbursement_account_not_found', detail: 'Liez un compte épargne/courant (linkedAccountId ou numéro de compte).' },
                { status: 400 },
            );
        }

        try {
            const result = await db.runTransaction(async (tx) => {
                const loanRef = db.collection('mf_loans').doc(loanId);
                const accountRef = db.collection('mf_accounts').doc(disbursementAccountId);
                const loanSnap = await tx.get(loanRef);
                const accountSnap = await tx.get(accountRef);

                if (!loanSnap.exists) throw new Error('LOAN_NOT_FOUND');
                if (!accountSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');

                const loan = loanSnap.data() as MFLoan;
                const account = accountSnap.data() as MFAccount;
                if (account.institutionId !== loan.institutionId) throw new Error('ACCOUNT_INSTITUTION_MISMATCH');
                if (account.memberId !== loan.memberId) throw new Error('ACCOUNT_MEMBER_MISMATCH');

                if (!allowedPre.includes(loan.status)) throw new Error('LOAN_STATUS_CHANGED');

                const principal = Number(loan.amount);
                if (!Number.isFinite(principal) || principal <= 0) throw new Error('INVALID_LOAN_AMOUNT');
                if (principal !== approvedPrincipal) throw new Error('AMOUNT_MISMATCH: montant prêt modifié depuis approbation');

                if (account.type !== 'savings' && account.type !== 'current') {
                    throw new Error('ACCOUNT_TYPE_NOT_ALLOWED: utiliser un compte épargne ou courant');
                }

                const memberSnap = await tx.get(db.collection('mf_members').doc(loan.memberId));
                if (!memberSnap.exists) throw new Error('MEMBER_NOT_FOUND');
                const member = memberSnap.data() as MFMember & { kycStatus?: string };
                if (!member.kycVerified && member.kycStatus !== 'verified') {
                    throw new Error('KYC_NOT_VERIFIED: membre non vérifié pour décaissement');
                }

                const agencyRef = db.collection('mf_agency_cash').doc(loan.institutionId);
                const agencySnap = await tx.get(agencyRef);
                const agencyBalance = agencySnap.exists ? (agencySnap.data() as { balance: number }).balance : 0;
                if (agencyBalance < principal) {
                    throw new Error(`AGENCY_CASH_INSUFFICIENT: caisse $${agencyBalance}, besoin $${principal}`);
                }

                const counterRef = db.collection('mf_counters').doc(loan.institutionId);
                const counterSnap = await tx.get(counterRef);
                const seq = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
                const reference = buildReference(loan.institutionId, seq, 'DSB');
                tx.set(counterRef, { txnSeq: seq }, { merge: true });

                const newAccountBalance = account.balance + principal;
                const newAgencyBalance = agencyBalance - principal;
                const startDate = new Date();
                const nextPayment = new Date(startDate);
                nextPayment.setMonth(nextPayment.getMonth() + 1);

                tx.update(loanRef, {
                    status: 'disbursed',
                    approvedBy: caller.uid,
                    approvedAt: FieldValue.serverTimestamp(),
                    disbursedBy: caller.uid,
                    disbursementDate: FieldValue.serverTimestamp(),
                    disbursedAmount: principal,
                    disbursementAccountId,
                    nextPaymentDate: nextPayment,
                });

                tx.update(accountRef, {
                    balance: newAccountBalance,
                    totalDeposits: FieldValue.increment(principal),
                });

                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    currencyCode: 'USD',
                    delta: principal,
                });

                if (agencySnap.exists) {
                    tx.update(agencyRef, {
                        balance: newAgencyBalance,
                        totalOut: FieldValue.increment(principal),
                        lastMovementAt: FieldValue.serverTimestamp(),
                        lastMovementRef: reference,
                    });
                }

                const txnRef = db.collection('mf_transactions').doc();
                tx.set(txnRef, {
                    institutionId: loan.institutionId,
                    accountId: disbursementAccountId,
                    memberId: loan.memberId,
                    memberName: loan.memberName,
                    accountNumber: account.accountNumber,
                    type: 'loan_disbursement',
                    amount: principal,
                    balanceBefore: account.balance,
                    balanceAfter: newAccountBalance,
                    reference,
                    description: `Décaissement crédit ${loan.loanNumber} (validation unique)`,
                    cashierId: caller.uid,
                    cashierName: caller.name,
                    status: 'completed',
                    timestamp: FieldValue.serverTimestamp(),
                    channel: 'system',
                    loanId,
                    currency: 'USD',
                    ipAddress: ip,
                });

                const dePayload: Omit<MFDoubleEntry, 'id'> = {
                    institutionId: loan.institutionId,
                    date: startDate.toISOString().split('T')[0],
                    reference,
                    transactionId: txnRef.id,
                    description: `Décaissement prêt ${loan.loanNumber} — ${loan.memberName}`,
                    lines: [
                        { accountCode: 'PORTEFEUILLE_CREDIT', accountLabel: 'Portefeuille de Crédit', type: 'debit', amount: principal },
                        { accountCode: 'CAISSE_AGENCE', accountLabel: "Caisse de l'Agence", type: 'credit', amount: principal },
                    ],
                    createdAt: FieldValue.serverTimestamp(),
                    createdBy: caller.uid,
                };
                tx.set(db.collection('mf_double_entries').doc(), dePayload);

                const disbAlert = mfLoanDisbursePortalAlert(member.preferredLanguage, {
                    amount: principal,
                    loanNumber: loan.loanNumber,
                    accountNumber: account.accountNumber,
                    firstDue: nextPayment,
                });
                writeMfMemberNotificationInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    type: 'loan_disbursement',
                    title: disbAlert.title,
                    body: disbAlert.body,
                    reference,
                    transactionId: txnRef.id,
                });

                const smsBody = buildLoanActivatedSmsBody({
                    memberName: loan.memberName,
                    amount: principal,
                    currencyLabel: 'USD',
                    firstInstallmentDateLabel: nextPayment.toLocaleDateString('fr-CD', {
                        day: '2-digit',
                        month: 'long',
                        year: 'numeric',
                    }),
                });

                if (!process.env.TWILIO_ACCOUNT_SID) {
                    tx.set(db.collection('mf_sms_queue').doc(), {
                        institutionId: loan.institutionId,
                        memberId: loan.memberId,
                        phone: member.phone ?? '',
                        transactionRef: reference,
                        message: smsBody,
                        status: 'pending',
                        scheduledAt: FieldValue.serverTimestamp(),
                        retryCount: 0,
                    });
                }

                return {
                    transactionId: txnRef.id,
                    reference,
                    newAccountBalance,
                    newAgencyBalance,
                    nextPayment,
                    loan,
                    member,
                    principal,
                    smsBody,
                };
            });

            const loanSnap = await db.collection('mf_loans').doc(loanId).get();
            const loanAfter = loanSnap.data() as MFLoan;
            const schedule = generateAmortizationSchedule(
                loanAfter.amount,
                loanAfter.interestRate,
                loanAfter.durationMonths,
                loanAfter.insuranceRate,
                new Date(),
            );
            const batch = db.batch();
            schedule.forEach((entry) => {
                batch.set(db.collection('mf_loans').doc(loanId).collection('schedule').doc(), entry);
            });
            await batch.commit();
            await db.collection('mf_loans').doc(loanId).update({ status: 'active' });

            const instSnap = await db.collection('users').doc(loanPre.institutionId).get();
            const inst = instSnap.data() as { businessName?: string; email?: string } | undefined;

            void notifyLoanActivatedChannels({
                memberPhone: result.member.phone,
                memberEmail: result.member.email,
                memberName: result.loan.memberName,
                amount: result.principal,
                currencyLabel: 'USD',
                firstInstallmentDate: result.nextPayment,
                institutionName: inst?.businessName ?? 'Institution MF',
                adminEmail: inst?.email,
                loanNumber: result.loan.loanNumber,
                reference: result.reference,
                approvedByLabel: caller.name,
            }).catch((e) => console.error('[MF] notifyLoanActivatedChannels', e));

            return NextResponse.json({
                success: true,
                loanId,
                status: 'active',
                transactionId: result.transactionId,
                reference: result.reference,
            });
        } catch (e: unknown) {
            const msg = (e as Error).message;
            const status =
                msg.startsWith('FORBIDDEN') ? 403 :
                msg.startsWith('KYC') ? 403 :
                msg.startsWith('AGENCY_CASH') ? 422 :
                msg.includes('NOT_FOUND') || msg.includes('MISMATCH') ? 404 :
                500;
            return NextResponse.json({ error: msg }, { status });
        }
    }

    // ── DISBURSE ─────────────────────────────────────────────────────────────
    if (body.action === 'disburse') {
        const { loanId, disbursementAccountId, tellerSessionId, dualApprovalCode } = body;
        if (!loanId || !disbursementAccountId) {
            return NextResponse.json({ error: 'missing_fields' }, { status: 400 });
        }

        const loanPreRef = db.collection('mf_loans').doc(loanId);
        const loanPreSnap = await loanPreRef.get();
        if (!loanPreSnap.exists) {
            return NextResponse.json({ error: 'loan_not_found' }, { status: 404 });
        }
        const loanPre = loanPreSnap.data() as MFLoan;
        try {
            await assertMfLoanAction(db, caller.uid, loanPre.institutionId, 'disburse');
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
        }

        let disburserRole: Awaited<ReturnType<typeof resolveMfEffectiveRoleAdmin>>;
        try {
            disburserRole = await resolveMfEffectiveRoleAdmin(db, caller.uid, loanPre.institutionId);
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json({ error: msg }, { status: 403 });
        }
        if (disburserRole === 'mf_credit_officer' && !dualApprovalCode?.trim()) {
            return NextResponse.json(
                {
                    error: 'dual_approval_code_required',
                    message:
                        'Décaissement par agent de crédit : saisir le code à 6 chiffres émis par le gérant (menu Admin MF).',
                },
                { status: 403 },
            );
        }

        try {
            const result = await db.runTransaction(async (tx) => {
                const loanRef = db.collection('mf_loans').doc(loanId);
                const accountRef = db.collection('mf_accounts').doc(disbursementAccountId);
                const loanSnap = await tx.get(loanRef);
                const accountSnap = await tx.get(accountRef);

                if (!loanSnap.exists) throw new Error('LOAN_NOT_FOUND');
                if (!accountSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');

                const loan = loanSnap.data() as MFLoan;
                const account = accountSnap.data() as MFAccount;
                if (account.institutionId !== loan.institutionId) throw new Error('ACCOUNT_INSTITUTION_MISMATCH');

                if (loan.status !== 'approved') throw new Error('LOAN_NOT_APPROVED');

                // KYC check
                const memberSnap = await tx.get(db.collection('mf_members').doc(loan.memberId));
                const member = memberSnap.data() as MFMember & { kycStatus?: string };
                if (!member.kycVerified && member.kycStatus !== 'verified') {
                    throw new Error('KYC_NOT_VERIFIED: membre non vérifié pour décaissement');
                }

                let dualIssuer: { issuerUid: string; issuerName: string } | null = null;
                if (disburserRole === 'mf_credit_officer') {
                    dualIssuer = await consumeMfDualApprovalCodeInTransaction(tx, db, {
                        institutionId: loan.institutionId,
                        code: dualApprovalCode!,
                        purpose: 'loan_disburse',
                        amount: loan.amount,
                        actorUid: caller.uid,
                    });
                }

                // Agency cash check
                const agencyRef = db.collection('mf_agency_cash').doc(loan.institutionId);
                const agencySnap = await tx.get(agencyRef);
                const agencyBalance = agencySnap.exists ? (agencySnap.data() as { balance: number }).balance : 0;
                if (agencyBalance < loan.amount) {
                    throw new Error(`AGENCY_CASH_INSUFFICIENT: caisse $${agencyBalance}, besoin $${loan.amount}`);
                }

                // Counter
                const counterRef = db.collection('mf_counters').doc(loan.institutionId);
                const counterSnap = await tx.get(counterRef);
                const seq = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
                const reference = buildReference(loan.institutionId, seq, 'DSB');
                tx.set(counterRef, { txnSeq: seq }, { merge: true });

                const newAccountBalance = account.balance + loan.amount;
                const newAgencyBalance = agencyBalance - loan.amount;
                const startDate = new Date();
                const nextPayment = new Date(startDate);
                nextPayment.setMonth(nextPayment.getMonth() + 1);

                // Update loan
                tx.update(loanRef, {
                    status: 'disbursed',
                    disbursedBy: caller.uid,
                    disbursementDate: FieldValue.serverTimestamp(),
                    disbursedAmount: loan.amount,
                    disbursementAccountId,
                    nextPaymentDate: nextPayment,
                });

                // Update account
                tx.update(accountRef, {
                    balance: newAccountBalance,
                    totalDeposits: FieldValue.increment(loan.amount),
                });

                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    currencyCode: 'USD',
                    delta: loan.amount,
                });

                // Update agency cash
                if (agencySnap.exists) {
                    tx.update(agencyRef, {
                        balance: newAgencyBalance,
                        totalOut: FieldValue.increment(loan.amount),
                        lastMovementAt: FieldValue.serverTimestamp(),
                        lastMovementRef: reference,
                    });
                }

                // Immutable transaction record
                const txnRef = db.collection('mf_transactions').doc();
                tx.set(txnRef, {
                    institutionId: loan.institutionId,
                    accountId: disbursementAccountId,
                    memberId: loan.memberId,
                    memberName: loan.memberName,
                    accountNumber: account.accountNumber,
                    type: 'loan_disbursement',
                    amount: loan.amount,
                    balanceBefore: account.balance,
                    balanceAfter: newAccountBalance,
                    reference,
                    description: `Décaissement crédit ${loan.loanNumber}`,
                    cashierId: caller.uid,
                    cashierName: caller.name,
                    status: 'completed',
                    timestamp: FieldValue.serverTimestamp(),
                    channel: 'teller',
                    loanId,
                    currency: 'USD',
                    ipAddress: ip,
                });

                // Double-entry: DR Portefeuille Crédit / CR Caisse Agence
                const dePayload: Omit<MFDoubleEntry, 'id'> = {
                    institutionId: loan.institutionId,
                    date: startDate.toISOString().split('T')[0],
                    reference,
                    transactionId: txnRef.id,
                    description: `Décaissement prêt ${loan.loanNumber} — ${loan.memberName}`,
                    lines: [
                        { accountCode: 'PORTEFEUILLE_CREDIT', accountLabel: 'Portefeuille de Crédit', type: 'debit', amount: loan.amount },
                        { accountCode: 'CAISSE_AGENCE', accountLabel: 'Caisse de l\'Agence', type: 'credit', amount: loan.amount },
                    ],
                    createdAt: FieldValue.serverTimestamp(),
                    createdBy: caller.uid,
                };
                tx.set(db.collection('mf_double_entries').doc(), dePayload);

                writeMfTellerAuditLogInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    action: 'loan_disbursement',
                    agentUid: caller.uid,
                    agentName: caller.name,
                    ip,
                    reference,
                    transactionId: txnRef.id,
                    amount: loan.amount,
                    accountId: disbursementAccountId,
                    memberId: loan.memberId,
                    memberName: loan.memberName,
                    accountNumber: account.accountNumber,
                    doubleSignatureRequired: disburserRole === 'mf_credit_officer',
                    approverUid: dualIssuer?.issuerUid,
                    approverName: dualIssuer?.issuerName,
                    extra: { loanId, loanNumber: loan.loanNumber },
                });

                if (tellerSessionId) {
                    const sessRef = db.collection('mf_teller_sessions').doc(tellerSessionId);
                    const sessSnap = await tx.get(sessRef);
                    if (sessSnap.exists) {
                        const s = sessSnap.data() as { institutionId?: string; cashierId?: string; status?: string };
                        if (
                            s.institutionId === loan.institutionId &&
                            s.cashierId === caller.uid &&
                            s.status === 'open'
                        ) {
                            tx.update(sessRef, { totalTransactions: FieldValue.increment(1) });
                        }
                    }
                }

                const disburseSms = mfLoanDisburseSms(member.preferredLanguage, {
                    amount: loan.amount,
                    loanNumber: loan.loanNumber,
                    accountNumber: account.accountNumber,
                    firstDue: nextPayment,
                });
                const disbAlert2 = mfLoanDisbursePortalAlert(member.preferredLanguage, {
                    amount: loan.amount,
                    loanNumber: loan.loanNumber,
                    accountNumber: account.accountNumber,
                    firstDue: nextPayment,
                });
                writeMfMemberNotificationInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    type: 'loan_disbursement',
                    title: disbAlert2.title,
                    body: disbAlert2.body,
                    reference,
                    transactionId: txnRef.id,
                });
                tx.set(db.collection('mf_sms_queue').doc(), {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    phone: member.phone ?? '',
                    transactionRef: reference,
                    message: disburseSms,
                    status: 'pending',
                    scheduledAt: FieldValue.serverTimestamp(),
                    retryCount: 0,
                });

                return { transactionId: txnRef.id, reference, newAccountBalance, newAgencyBalance };
            });

            // Generate amortization schedule (outside transaction — batch write)
            const loanSnap = await db.collection('mf_loans').doc(loanId).get();
            const loan = loanSnap.data() as MFLoan;
            const schedule = generateAmortizationSchedule(
                loan.amount, loan.interestRate, loan.durationMonths, loan.insuranceRate, new Date()
            );
            const batch = db.batch();
            schedule.forEach(entry => {
                batch.set(db.collection('mf_loans').doc(loanId).collection('schedule').doc(), entry);
            });
            await batch.commit();
            await db.collection('mf_loans').doc(loanId).update({ status: 'active' });

            return NextResponse.json({ success: true, ...result });
        } catch (e: unknown) {
            const msg = (e as Error).message;
            const status =
                msg.startsWith('FORBIDDEN') ? 403 :
                msg.startsWith('KYC') ? 403 :
                msg.startsWith('DUAL_CODE') ? 403 :
                msg.startsWith('AGENCY_CASH') ? 422 :
                msg.includes('NOT_FOUND') || msg.includes('MISMATCH') ? 404 :
                500;
            return NextResponse.json({ error: msg }, { status });
        }
    }

    // ── REPAY ────────────────────────────────────────────────────────────────
    if (body.action === 'repay') {
        const { loanId, repaymentAccountId, amount, tellerSessionId } = body;
        if (!loanId || !repaymentAccountId || !amount) {
            return NextResponse.json({ error: 'missing_fields' }, { status: 400 });
        }
        if (typeof amount !== 'number' || amount <= 0) {
            return NextResponse.json({ error: 'invalid_amount' }, { status: 400 });
        }

        const repayLoanRef = db.collection('mf_loans').doc(loanId);
        const repayLoanSnap = await repayLoanRef.get();
        if (!repayLoanSnap.exists) {
            return NextResponse.json({ error: 'loan_not_found' }, { status: 404 });
        }
        const repayLoanPre = repayLoanSnap.data() as MFLoan;
        try {
            await assertMfLoanAction(db, caller.uid, repayLoanPre.institutionId, 'repay');
        } catch (e: unknown) {
            const msg = (e as Error).message;
            return NextResponse.json({ error: msg }, { status: msg.startsWith('FORBIDDEN') ? 403 : 400 });
        }

        try {
            const result = await db.runTransaction(async (tx) => {
                const loanRef = db.collection('mf_loans').doc(loanId);
                const accountRef = db.collection('mf_accounts').doc(repaymentAccountId);
                const loanSnap = await tx.get(loanRef);
                const accountSnap = await tx.get(accountRef);

                if (!loanSnap.exists) throw new Error('LOAN_NOT_FOUND');
                if (!accountSnap.exists) throw new Error('ACCOUNT_NOT_FOUND');

                const loan = loanSnap.data() as MFLoan;
                const account = accountSnap.data() as MFAccount;
                if (account.institutionId !== loan.institutionId) throw new Error('ACCOUNT_INSTITUTION_MISMATCH');

                if (loan.status !== 'active' && loan.status !== 'disbursed') throw new Error('LOAN_NOT_ACTIVE');
                if (account.balance < amount) throw new Error(`INSUFFICIENT_BALANCE: $${account.balance.toFixed(2)}`);

                // Estimate interest vs principal split for this repayment
                const monthlyRate = loan.interestRate / 100 / 12;
                const interestPart = Math.min(amount, Math.round(loan.remainingBalance * monthlyRate * 100) / 100);
                const principalPart = Math.max(0, amount - interestPart);

                const agencyRef = db.collection('mf_agency_cash').doc(loan.institutionId);
                const agencySnap = await tx.get(agencyRef);
                const agencyBalance = agencySnap.exists ? (agencySnap.data() as { balance: number }).balance : 0;

                const counterRef = db.collection('mf_counters').doc(loan.institutionId);
                const counterSnap = await tx.get(counterRef);
                const seq = (counterSnap.exists ? (counterSnap.data()?.txnSeq ?? 0) : 0) + 1;
                const reference = buildReference(loan.institutionId, seq, 'RPY');
                tx.set(counterRef, { txnSeq: seq }, { merge: true });

                const newAccountBalance = account.balance - amount;
                const newRemaining = Math.max(0, loan.remainingBalance - principalPart);
                const newPaid = loan.paidAmount + amount;
                const isCompleted = newRemaining < 0.01;

                // Update loan
                tx.update(loanRef, {
                    paidAmount: newPaid,
                    remainingBalance: newRemaining,
                    lastPaymentDate: FieldValue.serverTimestamp(),
                    ...(isCompleted ? { status: 'completed', completedAt: FieldValue.serverTimestamp() } : {}),
                });

                // Update client account
                tx.update(accountRef, {
                    balance: newAccountBalance,
                    totalWithdrawals: FieldValue.increment(amount),
                });

                incrementMfMemberWalletInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    currencyCode: 'USD',
                    delta: -amount,
                });

                // Update agency cash (cash enters agency)
                const agencyUpdate: Record<string, unknown> = {
                    balance: agencyBalance + amount,
                    totalIn: FieldValue.increment(amount),
                    lastMovementAt: FieldValue.serverTimestamp(),
                    lastMovementRef: reference,
                };
                if (agencySnap.exists) {
                    tx.update(agencyRef, agencyUpdate);
                } else {
                    tx.set(agencyRef, { institutionId: loan.institutionId, balance: amount, totalIn: amount, totalOut: 0, ...agencyUpdate });
                }

                // Immutable transaction
                const txnRef = db.collection('mf_transactions').doc();
                tx.set(txnRef, {
                    institutionId: loan.institutionId,
                    accountId: repaymentAccountId,
                    memberId: loan.memberId,
                    memberName: loan.memberName,
                    accountNumber: account.accountNumber,
                    type: 'loan_repayment',
                    amount,
                    balanceBefore: account.balance,
                    balanceAfter: newAccountBalance,
                    reference,
                    description: `Remboursement prêt ${loan.loanNumber}`,
                    cashierId: caller.uid,
                    cashierName: caller.name,
                    status: 'completed',
                    timestamp: FieldValue.serverTimestamp(),
                    channel: 'teller',
                    loanId,
                    currency: 'USD',
                    ipAddress: ip,
                });

                // Double-entry:
                // DR Compte Client (sort argent) / CR Portefeuille Crédit (principal) + Produits financiers (intérêts)
                const deLines: MFDoubleEntry['lines'] = [
                    { accountCode: account.accountNumber, accountLabel: `Compte ${loan.memberName}`, type: 'debit', amount },
                ];
                if (principalPart > 0) {
                    deLines.push({ accountCode: 'PORTEFEUILLE_CREDIT', accountLabel: 'Portefeuille de Crédit', type: 'credit', amount: principalPart });
                }
                if (interestPart > 0) {
                    deLines.push({ accountCode: 'PRODUITS_FINANCIERS', accountLabel: 'Produits Financiers (Intérêts)', type: 'credit', amount: interestPart });
                }
                tx.set(db.collection('mf_double_entries').doc(), {
                    institutionId: loan.institutionId,
                    date: new Date().toISOString().split('T')[0],
                    reference,
                    transactionId: txnRef.id,
                    description: `Remboursement prêt ${loan.loanNumber} — capital $${principalPart.toFixed(2)} + intérêts $${interestPart.toFixed(2)}`,
                    lines: deLines,
                    createdAt: FieldValue.serverTimestamp(),
                    createdBy: caller.uid,
                } as Omit<MFDoubleEntry, 'id'>);

                if (tellerSessionId) {
                    const sessRef = db.collection('mf_teller_sessions').doc(tellerSessionId);
                    const sessSnap = await tx.get(sessRef);
                    if (sessSnap.exists) {
                        const s = sessSnap.data() as { institutionId?: string; cashierId?: string; status?: string };
                        if (
                            s.institutionId === loan.institutionId &&
                            s.cashierId === caller.uid &&
                            s.status === 'open'
                        ) {
                            tx.update(sessRef, { totalTransactions: FieldValue.increment(1) });
                        }
                    }
                }

                // SMS + alerte portail membre
                const memberSnap = await tx.get(db.collection('mf_members').doc(loan.memberId));
                const member = memberSnap.data() as MFMember;
                const repayTexts = mfLoanRepaymentSms(member?.preferredLanguage, {
                    amount,
                    loanNumber: loan.loanNumber,
                    remainingBalance: newRemaining,
                    isCompleted,
                    reference,
                });
                tx.set(db.collection('mf_sms_queue').doc(), {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    phone: member?.phone ?? '',
                    transactionRef: reference,
                    message: repayTexts.sms,
                    status: 'pending',
                    scheduledAt: FieldValue.serverTimestamp(),
                    retryCount: 0,
                });
                writeMfMemberNotificationInTransaction(tx, db, {
                    institutionId: loan.institutionId,
                    memberId: loan.memberId,
                    type: 'loan_repayment',
                    title: repayTexts.title,
                    body: repayTexts.body,
                    reference,
                    transactionId: txnRef.id,
                });

                return { transactionId: txnRef.id, reference, newAccountBalance, newRemaining, isCompleted };
            });

            return NextResponse.json({ success: true, ...result });
        } catch (e: unknown) {
            const msg = (e as Error).message;
            const status =
                msg.startsWith('FORBIDDEN') ? 403 :
                msg.startsWith('INSUFFICIENT') ? 422 :
                msg.includes('NOT_FOUND') ? 404 :
                msg.includes('MISMATCH') ? 409 :
                msg.includes('NOT_ACTIVE') ? 409 :
                500;
            return NextResponse.json({ error: msg }, { status });
        }
    }

    return NextResponse.json({ error: 'unknown_action' }, { status: 400 });
}
