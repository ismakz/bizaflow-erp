/**
 * BIZAFLOW — Microfinance Business Logic
 * Calculs financiers conformes normes COBAC/BCC
 */

import {
    collection, doc, addDoc, updateDoc, runTransaction,
    query, where, orderBy, limit, getDocs, serverTimestamp, increment,
    onSnapshot, Unsubscribe, writeBatch, getDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
    MFMember, MFAccount, MFTransaction, MFLoan,
    MFAmortizationEntry, MFEODReport, MFSMSQueue,
    MFLoanClassification, MFDashboardKPIs,
    MFTransactionType, MFCreditGrade, MFTellerSession,
    MFLoanApplication,
} from './microfinance-types';
import {
    MF_PROVISION_RATES, MF_LARGE_AMOUNT_THRESHOLD,
    MF_DEFAULT_PENALTY_RATE,
    MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER,
} from './microfinance-types';
import { computeMaxLoanFromSavings } from './microfinance-loan-application';

// ---------------------------------------------------------------------------
// Utils
// ---------------------------------------------------------------------------

function zeroPad(n: number, width: number) {
    return String(n).padStart(width, '0');
}

export function generateMemberNumber(institutionId: string, seq: number): string {
    const year = new Date().getFullYear();
    return `MBR-${year}-${zeroPad(seq, 4)}`;
}

export function generateAccountNumber(memberNumber: string, seq: number): string {
    return `${memberNumber}-${zeroPad(seq, 3)}`;
}

export function generateLoanNumber(institutionId: string, seq: number): string {
    const year = new Date().getFullYear();
    return `LN-${year}-${zeroPad(seq, 4)}`;
}

export function generateTxnReference(seq: number): string {
    const now = new Date();
    const datePart = `${now.getFullYear()}${zeroPad(now.getMonth() + 1, 2)}${zeroPad(now.getDate(), 2)}`;
    return `TXN-${datePart}-${zeroPad(seq, 4)}`;
}

// ---------------------------------------------------------------------------
// Loan Amortization — declining balance (French method)
// ---------------------------------------------------------------------------

/**
 * Calcule la mensualité constante pour un prêt à amortissement dégressif.
 * Formula: M = P * r / (1 - (1+r)^-n)
 */
export function calcMonthlyInstallment(
    principal: number,
    annualRate: number,
    durationMonths: number,
): number {
    const r = annualRate / 100 / 12;
    if (r === 0) return principal / durationMonths;
    return principal * r / (1 - Math.pow(1 + r, -durationMonths));
}

/**
 * Génère le tableau d'amortissement complet.
 */
export function generateAmortizationSchedule(
    principal: number,
    annualRate: number,
    durationMonths: number,
    insuranceRate: number,
    startDate: Date,
): MFAmortizationEntry[] {
    const r = annualRate / 100 / 12;
    const monthlyInstallment = calcMonthlyInstallment(principal, annualRate, durationMonths);
    const schedule: MFAmortizationEntry[] = [];
    let remaining = principal;

    for (let i = 1; i <= durationMonths; i++) {
        const interestCharge = remaining * r;
        const principalCharge = Math.min(monthlyInstallment - interestCharge, remaining);
        const insuranceCharge = principal * (insuranceRate / 100 / 12);
        const total = principalCharge + interestCharge + insuranceCharge;
        remaining = Math.max(0, remaining - principalCharge);

        const paymentDate = new Date(startDate);
        paymentDate.setMonth(paymentDate.getMonth() + i);

        schedule.push({
            period: i,
            paymentDate: paymentDate.toISOString().split('T')[0],
            principal: round2(principalCharge),
            interest: round2(interestCharge),
            insurance: round2(insuranceCharge),
            penalty: 0,
            totalPayment: round2(total),
            remainingBalance: round2(remaining),
            status: 'pending',
        });
    }
    return schedule;
}

function round2(n: number) { return Math.round(n * 100) / 100; }

// ---------------------------------------------------------------------------
// Loan classification (COBAC criteria)
// ---------------------------------------------------------------------------

export function classifyLoan(daysPastDue: number): MFLoanClassification {
    if (daysPastDue <= 30)  return 'performing';
    if (daysPastDue <= 90)  return 'watch';
    if (daysPastDue <= 180) return 'substandard';
    if (daysPastDue <= 365) return 'doubtful';
    return 'loss';
}

export function calcProvision(outstandingBalance: number, classification: MFLoanClassification): number {
    return round2(outstandingBalance * MF_PROVISION_RATES[classification]);
}

export function calcPenalty(overdueAmount: number, daysPastDue: number): number {
    if (daysPastDue <= 0) return 0;
    const months = daysPastDue / 30;
    return round2(overdueAmount * (MF_DEFAULT_PENALTY_RATE / 100) * months);
}

// ---------------------------------------------------------------------------
// Interest calculation for savings
// ---------------------------------------------------------------------------

/**
 * Calcule les intérêts journaliers cumulés depuis la dernière capitalisation.
 */
export function calcDailyInterest(balance: number, annualRate: number): number {
    return round2(balance * (annualRate / 100) / 365);
}

export function calcMonthlyInterest(balance: number, annualRate: number): number {
    return round2(balance * (annualRate / 100) / 12);
}

// ---------------------------------------------------------------------------
// Liquidity ratio
// ---------------------------------------------------------------------------

/**
 * Ratio de liquidité = (Liquidités immédiatement disponibles / Dettes à court terme) * 100
 * Norme COBAC : ≥ 100%
 */
export function calcLiquidityRatio(liquid: number, shortTermLiabilities: number): number {
    if (shortTermLiabilities === 0) return 100;
    return round2((liquid / shortTermLiabilities) * 100);
}

/**
 * PAR (Portfolio At Risk) > 30 jours
 * = (Encours des prêts avec retard > 30j / Encours total) * 100
 */
export function calcPAR(overdueBalance: number, totalPortfolio: number): number {
    if (totalPortfolio === 0) return 0;
    return round2((overdueBalance / totalPortfolio) * 100);
}

// ---------------------------------------------------------------------------
// Firestore — Member operations
// ---------------------------------------------------------------------------

export async function createMember(
    institutionId: string,
    data: Omit<MFMember, 'id' | 'memberNumber' | 'createdAt' | 'institutionId'>,
    cashierName: string,
): Promise<{ id: string; memberNumber: string }> {
    const counterRef = doc(db, 'mf_counters', institutionId);
    let memberNumber = '';
    await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const seq = (snap.exists() ? (snap.data().memberSeq ?? 0) : 0) + 1;
        memberNumber = generateMemberNumber(institutionId, seq);
        tx.set(counterRef, { memberSeq: seq }, { merge: true });
    });
    const ref = await addDoc(collection(db, 'mf_members'), {
        ...data,
        institutionId,
        memberNumber,
        registeredByName: cashierName,
        createdAt: serverTimestamp(),
    });
    await queueSMS(institutionId, data.phone, ref.id, memberNumber,
        `Bienvenue ! Votre N° de membre : ${memberNumber}`);
    return { id: ref.id, memberNumber };
}

/**
 * Valide le KYC, active le membre, attribue un N° membre si absent (prospect).
 */
export async function validateAndActivateMember(
    institutionId: string,
    memberId: string,
    verifierUid: string,
): Promise<{ memberNumber: string }> {
    const mRef = doc(db, 'mf_members', memberId);
    const snap = await getDoc(mRef);
    if (!snap.exists()) throw new Error('Membre introuvable.');
    const m = snap.data() as MFMember;
    if (m.institutionId !== institutionId) throw new Error('Ce membre n’appartient pas à votre institution.');

    const hasVerifiedKyc = m.kycStatus === 'verified' || m.kycVerified === true;
    const numRaw = (m.memberNumber || '').trim();
    const needsMemberNumber = !numRaw || numRaw === '—' || numRaw.toUpperCase().startsWith('PROV');

    if (hasVerifiedKyc && m.status === 'active' && !needsMemberNumber) {
        return { memberNumber: m.memberNumber };
    }

    let memberNumber = numRaw;

    if (needsMemberNumber) {
        await runTransaction(db, async (tx) => {
            const counterRef = doc(db, 'mf_counters', institutionId);
            const cs = await tx.get(counterRef);
            const seq = (cs.exists() ? (cs.data().memberSeq ?? 0) : 0) + 1;
            memberNumber = generateMemberNumber(institutionId, seq);
            tx.set(counterRef, { memberSeq: seq }, { merge: true });
            tx.update(mRef, {
                memberNumber,
                status: 'active',
                kycVerified: true,
                kycStatus: 'verified',
                kycVerifiedBy: verifierUid,
                kycVerifiedAt: serverTimestamp(),
            });
        });
        await queueSMS(
            institutionId,
            m.phone,
            memberId,
            memberNumber,
            `Votre dossier est validé. N° membre officiel : ${memberNumber}`,
        );
    } else {
        await updateDoc(mRef, {
            status: 'active',
            kycVerified: true,
            kycStatus: 'verified',
            kycVerifiedBy: verifierUid,
            kycVerifiedAt: serverTimestamp(),
        });
    }

    return { memberNumber: needsMemberNumber ? memberNumber : m.memberNumber };
}

export function subscribeMembers(
    institutionId: string,
    cb: (members: MFMember[]) => void,
): Unsubscribe {
    const q = query(
        collection(db, 'mf_members'),
        where('institutionId', '==', institutionId),
        orderBy('createdAt', 'desc'),
    );
    return onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFMember)));
}

// ---------------------------------------------------------------------------
// Firestore — Account operations
// ---------------------------------------------------------------------------

export async function openAccount(
    institutionId: string,
    memberId: string,
    memberName: string,
    memberNumber: string,
    type: MFAccount['type'],
    interestRate: number,
    openedBy: string,
    options?: { termMonths?: number; minimumBalance?: number; maintenanceFee?: number },
): Promise<string> {
    const counterRef = doc(db, 'mf_counters', institutionId);
    let accountNumber = '';
    await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const seq = (snap.exists() ? (snap.data().accountSeq ?? 0) : 0) + 1;
        accountNumber = generateAccountNumber(memberNumber, seq);
        tx.set(counterRef, { accountSeq: seq }, { merge: true });
    });
    const payload: Omit<MFAccount, 'id'> = {
        institutionId, memberId, memberName, accountNumber, type, interestRate,
        balance: 0, status: 'active',
        openedAt: serverTimestamp(), openedBy,
        totalDeposits: 0, totalWithdrawals: 0, totalInterestEarned: 0,
        ...(options?.termMonths ? { termMonths: options.termMonths } : {}),
        ...(options?.minimumBalance ? { minimumBalance: options.minimumBalance } : {}),
        ...(options?.maintenanceFee ? { maintenanceFee: options.maintenanceFee } : {}),
    };
    const ref = await addDoc(collection(db, 'mf_accounts'), payload);
    return ref.id;
}

export function subscribeAccounts(
    institutionId: string,
    cb: (accounts: MFAccount[]) => void,
    memberId?: string,
): Unsubscribe {
    const constraints: Parameters<typeof query>[1][] = [
        where('institutionId', '==', institutionId),
    ];
    if (memberId) constraints.push(where('memberId', '==', memberId));
    constraints.push(orderBy('openedAt', 'desc'));
    const q = query(collection(db, 'mf_accounts'), ...constraints);
    return onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFAccount)));
}

// ---------------------------------------------------------------------------
// Firestore — Teller / Transaction operations
// ---------------------------------------------------------------------------

/**
 * Réalise un dépôt ou retrait de façon atomique.
 * Les gros montants (> MF_LARGE_AMOUNT_THRESHOLD) doivent avoir approverId.
 */
export async function processTellerTransaction(
    institutionId: string,
    accountId: string,
    type: 'deposit' | 'withdrawal',
    amount: number,
    cashierId: string,
    cashierName: string,
    description: string,
    approverId?: string,
): Promise<string> {
    if (amount <= 0) throw new Error('Le montant doit être positif.');
    if (amount >= MF_LARGE_AMOUNT_THRESHOLD && type === 'withdrawal' && !approverId) {
        throw new Error(`Validation requise pour les retraits >= $${MF_LARGE_AMOUNT_THRESHOLD}`);
    }

    const accountRef = doc(db, 'mf_accounts', accountId);
    const counterRef = doc(db, 'mf_counters', institutionId);
    let txnRef = '';

    await runTransaction(db, async (tx) => {
        const accountSnap = await tx.get(accountRef);
        if (!accountSnap.exists()) throw new Error('Compte introuvable.');
        const account = accountSnap.data() as MFAccount;

        const memberRef = doc(db, 'mf_members', account.memberId);
        const memberSnap = await tx.get(memberRef);
        if (!memberSnap.exists()) throw new Error('Membre introuvable.');
        const memberRow = memberSnap.data() as MFMember & { kycStatus?: string };
        if (type === 'withdrawal' && memberRow.kycStatus !== 'verified' && !memberRow.kycVerified) {
            throw new Error('KYC non vérifié : retrait impossible pour ce membre.');
        }
        if (memberRow.status === 'suspended') throw new Error('Membre suspendu.');

        if (account.status !== 'active') throw new Error('Compte inactif ou gelé.');
        if (type === 'withdrawal' && account.balance < amount) throw new Error('Solde insuffisant.');

        const newBalance = type === 'deposit' ? account.balance + amount : account.balance - amount;

        const counterSnap = await tx.get(counterRef);
        const seq = (counterSnap.exists() ? (counterSnap.data().txnSeq ?? 0) : 0) + 1;
        const reference = generateTxnReference(seq);
        tx.set(counterRef, { txnSeq: seq }, { merge: true });

        const txnPayload: Omit<MFTransaction, 'id'> = {
            institutionId,
            accountId,
            memberId: account.memberId,
            memberName: account.memberName,
            accountNumber: account.accountNumber,
            type,
            amount,
            balanceBefore: account.balance,
            balanceAfter: newBalance,
            reference,
            description,
            cashierId,
            cashierName,
            status: 'completed',
            timestamp: serverTimestamp(),
            channel: 'teller',
            ...(approverId ? { approvedBy: approverId, approvedAt: serverTimestamp() } : {}),
        };

        const newTxnRef = doc(collection(db, 'mf_transactions'));
        txnRef = newTxnRef.id;
        tx.set(newTxnRef, txnPayload);

        tx.update(accountRef, {
            balance: newBalance,
            ...(type === 'deposit' ? { totalDeposits: increment(amount) } : { totalWithdrawals: increment(amount) }),
        });
    });

    const accountSnap = await getDoc(accountRef);
    const account = accountSnap.data() as MFAccount;
    const memberSnap = await getDoc(doc(db, 'mf_members', account.memberId));
    const phone = memberSnap.exists() ? (memberSnap.data() as MFMember).phone : '';
    await queueSMS(
        institutionId,
        phone,
        account.memberId,
        txnRef,
        `${type === 'deposit' ? 'Dépôt' : 'Retrait'} de $${amount.toFixed(2)} sur compte ${account.accountNumber}. Nouveau solde: $${account.balance.toFixed(2)}.`,
    );

    return txnRef;
}

export function subscribeTransactions(
    institutionId: string,
    cb: (txns: MFTransaction[]) => void,
    accountId?: string,
    /** Guichetier : ne souscrit qu’aux opérations dont il est le caissier (aligné firestore.rules). */
    cashierIdOnly?: string,
): Unsubscribe {
    const constraints: Parameters<typeof query>[1][] = [
        where('institutionId', '==', institutionId),
    ];
    if (accountId) constraints.push(where('accountId', '==', accountId));
    if (cashierIdOnly) constraints.push(where('cashierId', '==', cashierIdOnly));
    constraints.push(orderBy('timestamp', 'desc'));
    const q = query(collection(db, 'mf_transactions'), ...constraints);
    return onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFTransaction)));
}

// ---------------------------------------------------------------------------
// Firestore — Loan operations
// ---------------------------------------------------------------------------

export type SubmitLoanApplicationOptions = {
    guaranteeType?: string;
    guaranteeDescription?: string;
    guaranteeValue?: number;
    purposeCategory?: string;
    repaymentFrequency?: 'weekly' | 'biweekly' | 'monthly';
    simulatedPeriodicInstallment?: number;
    fileFeeAmount?: number;
    loanSavingsMultiplierRule?: number;
    debtToSavingsRatioPercent?: number;
    debtToIncomeRatioPercent?: number;
    guarantorMemberIds?: string[];
    guaranteeDocumentUrls?: string[];
    agentTechnicalNote?: string;
    declaredMonthlyIncome?: number;
    linkedAccountId?: string;
    /** Par défaut : demande en attente validation gérant (`pending_approval`) */
    initialStatus?: 'pending' | 'pending_approval' | 'under_review';
};

export async function submitLoanApplication(
    institutionId: string,
    memberId: string,
    memberName: string,
    accountNumber: string,
    amount: number,
    annualRate: number,
    durationMonths: number,
    insuranceRate: number,
    penaltyRate: number,
    purpose: string,
    agentId: string,
    agentName: string,
    options?: SubmitLoanApplicationOptions,
): Promise<string> {
    const counterRef = doc(db, 'mf_counters', institutionId);
    let loanNumber = '';
    await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const seq = (snap.exists() ? (snap.data().loanSeq ?? 0) : 0) + 1;
        loanNumber = generateLoanNumber(institutionId, seq);
        tx.set(counterRef, { loanSeq: seq }, { merge: true });
    });
    const installmentAmount = calcMonthlyInstallment(amount, annualRate, durationMonths);
    const initialStatus = options?.initialStatus ?? 'pending';
    const payload: Omit<MFLoan, 'id'> = {
        institutionId, memberId, memberName, accountNumber, loanNumber,
        amount, interestRate: annualRate, penaltyRate, insuranceRate,
        durationMonths, installmentAmount: round2(installmentAmount),
        purpose, status: initialStatus, classification: 'performing',
        agentId, agentName,
        paidAmount: 0, remainingBalance: amount, overdueAmount: 0,
        overdueInstallments: 0, daysPastDue: 0,
        createdAt: serverTimestamp(),
        ...(options?.guaranteeType !== undefined ? { guaranteeType: options.guaranteeType } : {}),
        ...(options?.guaranteeDescription !== undefined ? { guaranteeDescription: options.guaranteeDescription } : {}),
        ...(options?.guaranteeValue !== undefined ? { guaranteeValue: options.guaranteeValue } : {}),
        ...(options?.purposeCategory !== undefined ? { purposeCategory: options.purposeCategory } : {}),
        ...(options?.repaymentFrequency !== undefined ? { repaymentFrequency: options.repaymentFrequency } : {}),
        ...(options?.simulatedPeriodicInstallment !== undefined
            ? { simulatedPeriodicInstallment: options.simulatedPeriodicInstallment }
            : {}),
        ...(options?.fileFeeAmount !== undefined ? { fileFeeAmount: options.fileFeeAmount } : {}),
        ...(options?.loanSavingsMultiplierRule !== undefined
            ? { loanSavingsMultiplierRule: options.loanSavingsMultiplierRule }
            : {}),
        ...(options?.debtToSavingsRatioPercent !== undefined
            ? { debtToSavingsRatioPercent: options.debtToSavingsRatioPercent }
            : {}),
        ...(options?.debtToIncomeRatioPercent !== undefined
            ? { debtToIncomeRatioPercent: options.debtToIncomeRatioPercent }
            : {}),
        ...(options?.guarantorMemberIds !== undefined ? { guarantorMemberIds: options.guarantorMemberIds } : {}),
        ...(options?.guaranteeDocumentUrls !== undefined ? { guaranteeDocumentUrls: options.guaranteeDocumentUrls } : {}),
        ...(options?.agentTechnicalNote !== undefined ? { agentTechnicalNote: options.agentTechnicalNote } : {}),
        ...(options?.declaredMonthlyIncome !== undefined ? { declaredMonthlyIncome: options.declaredMonthlyIncome } : {}),
        ...(options?.linkedAccountId !== undefined ? { linkedAccountId: options.linkedAccountId } : {}),
    };
    const ref = await addDoc(collection(db, 'mf_loans'), payload);
    return ref.id;
}

export async function disburseLoan(
    loanId: string,
    disbursementAccountId: string,
    disbursedBy: string,
    cashierName: string,
    institutionId: string,
): Promise<void> {
    const loanRef = doc(db, 'mf_loans', loanId);
    const accountRef = doc(db, 'mf_accounts', disbursementAccountId);
    const counterRef = doc(db, 'mf_counters', institutionId);
    await runTransaction(db, async (tx) => {
        const loanSnap = await tx.get(loanRef);
        const accountSnap = await tx.get(accountRef);
        if (!loanSnap.exists()) throw new Error('Prêt introuvable.');
        if (!accountSnap.exists()) throw new Error('Compte introuvable.');

        const loan = loanSnap.data() as MFLoan;
        const account = accountSnap.data() as MFAccount;
        if (loan.status !== 'approved') throw new Error('Le prêt doit être approuvé avant décaissement.');

        const counterSnap = await tx.get(counterRef);
        const seq = (counterSnap.exists() ? (counterSnap.data().txnSeq ?? 0) : 0) + 1;
        const reference = generateTxnReference(seq);
        tx.set(counterRef, { txnSeq: seq }, { merge: true });

        const startDate = new Date();
        const nextPaymentDate = new Date(startDate);
        nextPaymentDate.setMonth(nextPaymentDate.getMonth() + 1);

        tx.update(loanRef, {
            status: 'disbursed',
            disbursedBy,
            disbursementDate: serverTimestamp(),
            disbursedAmount: loan.amount,
            disbursementAccountId,
            nextPaymentDate,
        });
        tx.update(accountRef, {
            balance: increment(loan.amount),
            totalDeposits: increment(loan.amount),
        });

        const txnPayload: Omit<MFTransaction, 'id'> = {
            institutionId,
            accountId: disbursementAccountId,
            memberId: loan.memberId,
            memberName: loan.memberName,
            accountNumber: account.accountNumber,
            type: 'loan_disbursement',
            amount: loan.amount,
            balanceBefore: account.balance,
            balanceAfter: account.balance + loan.amount,
            reference,
            description: `Décaissement prêt ${loan.loanNumber}`,
            cashierId: disbursedBy,
            cashierName,
            status: 'completed',
            timestamp: serverTimestamp(),
            channel: 'teller',
            loanId,
        };
        tx.set(doc(collection(db, 'mf_transactions')), txnPayload);
    });

    // Generate and store amortization schedule
    const loanSnap = await getDoc(loanRef);
    const loan = loanSnap.data() as MFLoan;
    const schedule = generateAmortizationSchedule(
        loan.amount, loan.interestRate, loan.durationMonths,
        loan.insuranceRate, new Date(),
    );
    const batch = writeBatch(db);
    schedule.forEach(entry => {
        batch.set(doc(collection(db, 'mf_loans', loanId, 'schedule')), entry);
    });
    await batch.commit();

    await updateDoc(loanRef, { status: 'active' });
}

export async function recordLoanRepayment(
    institutionId: string,
    loanId: string,
    repaymentAccountId: string,
    amount: number,
    cashierId: string,
    cashierName: string,
): Promise<void> {
    const loanRef = doc(db, 'mf_loans', loanId);
    const accountRef = doc(db, 'mf_accounts', repaymentAccountId);
    const counterRef = doc(db, 'mf_counters', institutionId);
    await runTransaction(db, async (tx) => {
        const loanSnap = await tx.get(loanRef);
        const accountSnap = await tx.get(accountRef);
        if (!loanSnap.exists()) throw new Error('Prêt introuvable.');
        if (!accountSnap.exists()) throw new Error('Compte introuvable.');

        const loan = loanSnap.data() as MFLoan;
        const account = accountSnap.data() as MFAccount;
        if (account.balance < amount) throw new Error('Solde insuffisant.');

        const monthlyRate = loan.interestRate / 100 / 12;
        const interestPart = Math.min(amount, round2(loan.remainingBalance * monthlyRate));
        const principalPart = Math.max(0, amount - interestPart);

        const newPaid = loan.paidAmount + amount;
        const newRemaining = Math.max(0, loan.remainingBalance - principalPart);
        const counterSnap = await tx.get(counterRef);
        const seq = (counterSnap.exists() ? (counterSnap.data().txnSeq ?? 0) : 0) + 1;
        const reference = generateTxnReference(seq);
        tx.set(counterRef, { txnSeq: seq }, { merge: true });

        tx.update(loanRef, {
            paidAmount: newPaid,
            remainingBalance: newRemaining,
            lastPaymentDate: serverTimestamp(),
            ...(newRemaining === 0 ? { status: 'completed', completedAt: serverTimestamp() } : {}),
        });
        tx.update(accountRef, {
            balance: increment(-amount),
            totalWithdrawals: increment(amount),
        });

        const txnPayload: Omit<MFTransaction, 'id'> = {
            institutionId,
            accountId: repaymentAccountId,
            memberId: loan.memberId,
            memberName: loan.memberName,
            accountNumber: account.accountNumber,
            type: 'loan_repayment',
            amount,
            balanceBefore: account.balance,
            balanceAfter: account.balance - amount,
            reference,
            description: `Remboursement prêt ${loan.loanNumber} (capital $${principalPart.toFixed(2)} + intérêts $${interestPart.toFixed(2)})`,
            cashierId,
            cashierName,
            status: 'completed',
            timestamp: serverTimestamp(),
            channel: 'teller',
            loanId,
        };
        tx.set(doc(collection(db, 'mf_transactions')), txnPayload);
    });
}

export function subscribeLoans(
    institutionId: string,
    cb: (loans: MFLoan[]) => void,
): Unsubscribe {
    const q = query(
        collection(db, 'mf_loans'),
        where('institutionId', '==', institutionId),
        orderBy('createdAt', 'desc'),
    );
    return onSnapshot(q, snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFLoan)));
}

/** Demandes enregistrées depuis le simulateur (`loan_applications`). */
export function subscribeLoanApplications(
    institutionId: string,
    cb: (apps: MFLoanApplication[]) => void,
): Unsubscribe {
    const q = query(
        collection(db, 'loan_applications'),
        where('institutionId', '==', institutionId),
        orderBy('createdAt', 'desc'),
        limit(100),
    );
    return onSnapshot(q, snap =>
        cb(snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFLoanApplication)));
}

export async function approveLoan(loanId: string, approvedBy: string): Promise<void> {
    await updateDoc(doc(db, 'mf_loans', loanId), {
        status: 'approved',
        approvedBy,
        approvedAt: serverTimestamp(),
    });
}

export async function rejectLoan(loanId: string, rejectedBy: string, reason: string): Promise<void> {
    await updateDoc(doc(db, 'mf_loans', loanId), {
        status: 'rejected',
        rejectionReason: reason,
        reviewedBy: rejectedBy,
        reviewedAt: serverTimestamp(),
    });
}

// ---------------------------------------------------------------------------
// End of Day
// ---------------------------------------------------------------------------

export async function closeEOD(
    institutionId: string,
    date: string,
    closingBalance: number,
    closedBy: string,
    notes?: string,
): Promise<void> {
    const q = query(
        collection(db, 'mf_eod_reports'),
        where('institutionId', '==', institutionId),
        where('date', '==', date),
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
        await updateDoc(snap.docs[0].ref, {
            closingBalance, closedBy, notes,
            status: 'closed', closedAt: serverTimestamp(),
        });
    } else {
        await addDoc(collection(db, 'mf_eod_reports'), {
            institutionId, date,
            openingBalance: 0, closingBalance,
            totalDeposits: 0, totalWithdrawals: 0,
            totalLoanDisbursements: 0, totalLoanRepayments: 0,
            totalInterestCredited: 0, totalFees: 0,
            transactionCount: 0, cashVariance: 0,
            status: 'closed', closedBy, notes,
            closedAt: serverTimestamp(), createdAt: serverTimestamp(),
        } as Omit<MFEODReport, 'id'>);
    }
}

// ---------------------------------------------------------------------------
// SMS Queue
// ---------------------------------------------------------------------------

export async function queueSMS(
    institutionId: string,
    phone: string,
    memberId: string,
    transactionRef: string,
    message: string,
): Promise<void> {
    if (!phone) return;
    await addDoc(collection(db, 'mf_sms_queue'), {
        institutionId, memberId, phone, message, transactionRef,
        status: 'pending',
        scheduledAt: serverTimestamp(),
        retryCount: 0,
    } as Omit<MFSMSQueue, 'id'>);
}

// ---------------------------------------------------------------------------
// Dashboard KPIs
// ---------------------------------------------------------------------------

export async function fetchMFDashboardKPIs(
    institutionId: string,
    opts?: { tellerCashierId?: string },
): Promise<MFDashboardKPIs> {
    const tellerCashierId = opts?.tellerCashierId;

    const [membersSnap, accountsSnap, loansSnap] = await Promise.all([
        getDocs(query(collection(db, 'mf_members'), where('institutionId', '==', institutionId), where('status', '==', 'active'))),
        getDocs(query(collection(db, 'mf_accounts'), where('institutionId', '==', institutionId), where('status', '==', 'active'))),
        tellerCashierId
            ? Promise.resolve({ docs: [] } as unknown as Awaited<ReturnType<typeof getDocs>>)
            : getDocs(query(collection(db, 'mf_loans'), where('institutionId', '==', institutionId))),
    ]);

    const accounts = accountsSnap.docs.map(d => d.data() as MFAccount);
    const loans = loansSnap.docs.map(d => d.data() as MFLoan);

    const totalSavings = accounts.reduce((s, a) => s + a.balance, 0);
    const activeLoans = loans.filter(l => ['active', 'disbursed'].includes(l.status));
    const totalOutstanding = activeLoans.reduce((s, l) => s + l.remainingBalance, 0);
    const totalCreditDisbursed = loans
        .filter(l => (l.disbursedAmount ?? 0) > 0)
        .reduce((s, l) => s + (l.disbursedAmount ?? 0), 0);
    const overdueLoans = activeLoans.filter(l => l.daysPastDue > 30);
    const totalOverdue = overdueLoans.reduce((s, l) => s + l.overdueAmount, 0);
    const parBalance30 = overdueLoans.reduce((s, l) => s + l.remainingBalance, 0);
    const par = totalOutstanding > 0 ? calcPAR(parBalance30, totalOutstanding) : 0;
    const parBalance1 = activeLoans.filter(l => l.daysPastDue >= 1).reduce((s, l) => s + l.remainingBalance, 0);
    const parBalance90 = activeLoans.filter(l => l.daysPastDue > 90).reduce((s, l) => s + l.remainingBalance, 0);
    const portfolioAtRisk1d = totalOutstanding > 0 ? calcPAR(parBalance1, totalOutstanding) : 0;
    const portfolioAtRisk90d = totalOutstanding > 0 ? calcPAR(parBalance90, totalOutstanding) : 0;
    /** Coussin liquidité : épargne / encours crédit (aligné tableau de bord admin). */
    const liquidityRatio = totalOutstanding > 0 ? round2((totalSavings / totalOutstanding) * 100) : 100;

    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayTxnsSnap = tellerCashierId
        ? await getDocs(
              query(
                  collection(db, 'mf_transactions'),
                  where('institutionId', '==', institutionId),
                  where('cashierId', '==', tellerCashierId),
                  where('timestamp', '>=', startOfDay),
              ),
          )
        : await getDocs(
              query(
                  collection(db, 'mf_transactions'),
                  where('institutionId', '==', institutionId),
                  where('timestamp', '>=', startOfDay),
              ),
          );
    const todayTxns = todayTxnsSnap.docs.map(d => d.data() as MFTransaction);

    return {
        totalMembers: membersSnap.size,
        activeAccounts: accountsSnap.size,
        totalSavings: round2(totalSavings),
        totalCreditDisbursed: round2(totalCreditDisbursed),
        totalOutstanding: round2(totalOutstanding),
        totalOverdue: round2(totalOverdue),
        portfolioAtRisk: par,
        portfolioAtRisk1d,
        portfolioAtRisk30d: par,
        portfolioAtRisk90d,
        liquidityRatio,
        todayDeposits: round2(todayTxns.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0)),
        todayWithdrawals: round2(todayTxns.filter(t => t.type === 'withdrawal').reduce((s, t) => s + t.amount, 0)),
        todayLoanRepayments: round2(todayTxns.filter(t => t.type === 'loan_repayment').reduce((s, t) => s + t.amount, 0)),
        pendingLoanApplications: loans.filter(l =>
            l.status === 'pending' || l.status === 'pending_approval' || l.status === 'under_review',
        ).length,
    };
}

// ---------------------------------------------------------------------------
// Auto-classify and update overdue loans (called on page load)
// ---------------------------------------------------------------------------

export async function refreshLoanClassifications(institutionId: string): Promise<void> {
    const snap = await getDocs(query(
        collection(db, 'mf_loans'),
        where('institutionId', '==', institutionId),
        where('status', '==', 'active'),
    ));
    const batch = writeBatch(db);
    const now = new Date();
    snap.docs.forEach(d => {
        const loan = d.data() as MFLoan;
        if (!loan.nextPaymentDate) return;
        const nextPayment = loan.nextPaymentDate.toDate ? loan.nextPaymentDate.toDate() : new Date(loan.nextPaymentDate);
        const daysPastDue = Math.max(0, Math.floor((now.getTime() - nextPayment.getTime()) / 86400000));
        const classification = classifyLoan(daysPastDue);
        batch.update(d.ref, { daysPastDue, classification });
    });
    await batch.commit();
}

// ---------------------------------------------------------------------------
// Alertes Intelligentes — Échéances à venir & impayés
// ---------------------------------------------------------------------------

export interface LoanAlert {
    loan: MFLoan;
    daysUntilDue: number;   // négatif si en retard
}

export async function fetchUpcomingAndOverdueLoans(institutionId: string): Promise<{
    upcoming: LoanAlert[];
    overdue: LoanAlert[];
}> {
    const snap = await getDocs(query(
        collection(db, 'mf_loans'),
        where('institutionId', '==', institutionId),
        where('status', '==', 'active'),
    ));
    const now = new Date();
    const sevenDaysAhead = new Date(now.getTime() + 7 * 86_400_000);
    const upcoming: LoanAlert[] = [];
    const overdue: LoanAlert[] = [];

    snap.docs.forEach(d => {
        const loan = { id: d.id, ...d.data() } as MFLoan;
        if (!loan.nextPaymentDate) return;
        const next = loan.nextPaymentDate.toDate
            ? loan.nextPaymentDate.toDate()
            : new Date(loan.nextPaymentDate as string);
        const diffMs = next.getTime() - now.getTime();
        const diffDays = Math.ceil(diffMs / 86_400_000);
        if (diffDays < 0)          overdue.push({ loan, daysUntilDue: diffDays });
        else if (diffDays <= 7)    upcoming.push({ loan, daysUntilDue: diffDays });
    });

    upcoming.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
    overdue.sort((a, b) => a.daysUntilDue - b.daysUntilDue); // most overdue first
    return { upcoming, overdue };
}

// ---------------------------------------------------------------------------
// Score de Crédit Interne — A / B / C / D
// ---------------------------------------------------------------------------

export function calcInternalCreditScore(
    member: MFMember,
    loans: MFLoan[],
    accounts: MFAccount[],
): MFCreditGrade {
    const mid = member.id ?? '';
    const mLoans = mid ? loans.filter(l => l.memberId === mid) : [];
    const mAccounts = mid ? accounts.filter(a => a.memberId === mid) : [];

    let score = 60; // base neutre
    const details: string[] = [];

    // + Ancienneté du compte (max +15)
    if (mAccounts.length > 0) {
        const oldest = mAccounts.reduce((o, a) => {
            const t = (d: unknown) => (d as { toDate?: () => Date }).toDate
                ? (d as { toDate: () => Date }).toDate().getTime()
                : new Date(d as string).getTime();
            return t(a.openedAt) < t(o.openedAt) ? a : o;
        });
        const months = Math.floor((Date.now() - (
            (oldest.openedAt as { toDate?: () => Date }).toDate
                ? (oldest.openedAt as { toDate: () => Date }).toDate().getTime()
                : new Date(oldest.openedAt as string).getTime()
        )) / (30 * 86_400_000));
        if (months >= 24) { score += 15; details.push('+15 : Ancienneté ≥ 2 ans'); }
        else if (months >= 12) { score += 8; details.push('+8 : Ancienneté ≥ 1 an'); }
        else if (months >= 6) { score += 4; details.push('+4 : Ancienneté ≥ 6 mois'); }
    }

    // + Prêts soldés (+10 chacun, max +20)
    const completed = mLoans.filter(l => l.status === 'completed').length;
    if (completed >= 2) { score += 20; details.push(`+20 : ${completed} prêt(s) soldé(s)`); }
    else if (completed === 1) { score += 10; details.push('+10 : 1 prêt soldé'); }

    // + Dépôts cumulés (+10)
    const totalDep = mAccounts.reduce((s, a) => s + a.totalDeposits, 0);
    if (totalDep >= 5000) { score += 10; details.push('+10 : Dépôts > $5 000'); }
    else if (totalDep >= 1000) { score += 5; details.push('+5 : Dépôts > $1 000'); }

    // + KYC vérifié (+5)
    if (member.kycStatus === 'verified' || member.kycVerified) {
        score += 5; details.push('+5 : KYC vérifié');
    }

    // − Prêts en retard (−20 chacun)
    const overdue = mLoans.filter(l => l.daysPastDue > 30);
    if (overdue.length > 0) {
        const p = overdue.length * 20;
        score -= p;
        details.push(`−${p} : ${overdue.length} prêt(s) en retard > 30j`);
    }

    // − Prêts radiés (−30 chacun)
    const writtenOff = mLoans.filter(l => l.status === 'written_off').length;
    if (writtenOff > 0) {
        score -= writtenOff * 30;
        details.push(`−${writtenOff * 30} : prêt(s) radié(s)`);
    }

    score = Math.max(0, Math.min(100, score));

    let grade: MFCreditGrade['grade'];
    let label: string;
    let color: string;
    let bgColor: string;

    if (score >= 80) {
        grade = 'A'; label = 'Excellent';
        color = 'text-emerald-400'; bgColor = 'bg-emerald-500/20 border border-emerald-500/40';
    } else if (score >= 60) {
        grade = 'B'; label = 'Bon';
        color = 'text-blue-400'; bgColor = 'bg-blue-500/20 border border-blue-500/40';
    } else if (score >= 40) {
        grade = 'C'; label = 'Moyen';
        color = 'text-yellow-400'; bgColor = 'bg-yellow-500/20 border border-yellow-500/40';
    } else {
        grade = 'D'; label = 'Risqué';
        color = 'text-red-400'; bgColor = 'bg-red-500/20 border border-red-500/40';
    }

    const savingsForMax = mAccounts
        .filter((a) => a.type === 'savings' || a.type === 'term_deposit')
        .reduce((s, a) => s + a.balance, 0);
    const baseMax = computeMaxLoanFromSavings(savingsForMax, MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER);
    const gradeMult = grade === 'A' ? 1 : grade === 'B' ? 0.85 : grade === 'C' ? 0.6 : 0.25;
    const suggestedMaxLoanUsd = round2(baseMax * gradeMult);
    details.push(`Plafond indicatif crédit : ~$${suggestedMaxLoanUsd.toFixed(0)} (épargne × règle institution × note).`);

    return { grade, score, label, color, bgColor, details, suggestedMaxLoanUsd };
}

// ---------------------------------------------------------------------------
// Transfert Interne entre comptes du même membre
// ---------------------------------------------------------------------------

export async function processInternalTransfer(
    institutionId: string,
    fromAccountId: string,
    toAccountId: string,
    amount: number,
    cashierId: string,
    cashierName: string,
    description?: string,
): Promise<void> {
    if (amount <= 0) throw new Error('Le montant doit être positif.');
    const fromRef = doc(db, 'mf_accounts', fromAccountId);
    const toRef   = doc(db, 'mf_accounts', toAccountId);
    const cntRef  = doc(db, 'mf_counters', institutionId);

    await runTransaction(db, async (tx) => {
        const [fSnap, tSnap, cSnap] = await Promise.all([
            tx.get(fromRef), tx.get(toRef), tx.get(cntRef),
        ]);
        if (!fSnap.exists()) throw new Error('Compte source introuvable.');
        if (!tSnap.exists()) throw new Error('Compte destination introuvable.');

        const from = fSnap.data() as MFAccount;
        const to   = tSnap.data() as MFAccount;

        if (from.memberId !== to.memberId)
            throw new Error('Transfert uniquement entre comptes du même membre.');
        if (fromAccountId === toAccountId)
            throw new Error('Les comptes source et destination doivent être différents.');
        if (from.balance < amount) throw new Error('Solde insuffisant.');
        if (from.status !== 'active' || to.status !== 'active')
            throw new Error('Les deux comptes doivent être actifs.');

        const baseSeq = (cSnap.exists() ? (cSnap.data().txnSeq ?? 0) : 0) + 1;
        const ref1 = generateTxnReference(baseSeq);
        const ref2 = generateTxnReference(baseSeq + 1);
        tx.set(cntRef, { txnSeq: baseSeq + 1 }, { merge: true });

        tx.update(fromRef, { balance: increment(-amount), totalWithdrawals: increment(amount) });
        tx.update(toRef,   { balance: increment(amount),  totalDeposits:    increment(amount) });

        const base = {
            institutionId, memberId: from.memberId, memberName: from.memberName,
            type: 'internal_transfer' as MFTransactionType,
            amount, cashierId, cashierName,
            status: 'completed' as const, timestamp: serverTimestamp(), channel: 'teller' as const,
        };

        tx.set(doc(collection(db, 'mf_transactions')), {
            ...base, accountId: fromAccountId, accountNumber: from.accountNumber,
            balanceBefore: from.balance, balanceAfter: from.balance - amount,
            reference: ref1,
            description: description ?? `Virement interne → ${to.accountNumber}`,
        });
        tx.set(doc(collection(db, 'mf_transactions')), {
            ...base, accountId: toAccountId, accountNumber: to.accountNumber,
            balanceBefore: to.balance, balanceAfter: to.balance + amount,
            reference: ref2,
            description: `Virement interne ← ${from.accountNumber}`,
        });
    });
}

// ---------------------------------------------------------------------------
// Session de Guichet (Teller Session)
// ---------------------------------------------------------------------------

export async function openTellerSession(
    institutionId: string,
    cashierId: string,
    cashierName: string,
    openingCash: number,
    denominations: Record<string, number>,
): Promise<string> {
    const ref = await addDoc(collection(db, 'mf_teller_sessions'), {
        institutionId, cashierId, cashierName,
        status: 'open',
        openedAt: serverTimestamp(),
        openingCash, openingDenominations: denominations,
        totalDeposits: 0, totalWithdrawals: 0, totalTransfers: 0, totalTransactions: 0,
    } as Omit<MFTellerSession, 'id'>);
    return ref.id;
}

export async function closeTellerSession(
    sessionId: string,
    closingCash: number,
    denominations: Record<string, number>,
    systemBalance: number,
    notes?: string,
): Promise<void> {
    await updateDoc(doc(db, 'mf_teller_sessions', sessionId), {
        status: 'closed',
        closedAt: serverTimestamp(),
        closingCash,
        closingDenominations: denominations,
        systemClosingBalance: systemBalance,
        variance: round2(closingCash - systemBalance),
        ...(notes ? { notes } : {}),
    });
}

export function subscribeActiveTellerSession(
    institutionId: string,
    cashierId: string,
    cb: (session: MFTellerSession | null) => void,
): Unsubscribe {
    const q = query(
        collection(db, 'mf_teller_sessions'),
        where('institutionId', '==', institutionId),
        where('cashierId', '==', cashierId),
        where('status', '==', 'open'),
        orderBy('openedAt', 'desc'),
    );
    return onSnapshot(q, snap =>
        cb(snap.empty ? null : ({ id: snap.docs[0].id, ...snap.docs[0].data() } as MFTellerSession)),
    );
}

export async function fetchTellerSessions(
    institutionId: string,
    limit_n = 20,
): Promise<MFTellerSession[]> {
    const snap = await getDocs(query(
        collection(db, 'mf_teller_sessions'),
        where('institutionId', '==', institutionId),
        orderBy('openedAt', 'desc'),
    ));
    return snap.docs.slice(0, limit_n).map(d => ({ id: d.id, ...d.data() }) as MFTellerSession);
}

// ---------------------------------------------------------------------------
// Interest crediting (EOD system task)
// ---------------------------------------------------------------------------

export async function creditSavingsInterest(institutionId: string, cashierId: string): Promise<number> {
    const snap = await getDocs(query(
        collection(db, 'mf_accounts'),
        where('institutionId', '==', institutionId),
        where('status', '==', 'active'),
        where('type', 'in', ['savings', 'term_deposit']),
    ));
    const batch = writeBatch(db);
    const counterRef = doc(db, 'mf_counters', institutionId);
    const counterSnap = await getDoc(counterRef);
    let seq = counterSnap.exists() ? (counterSnap.data().txnSeq ?? 0) : 0;
    let total = 0;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    snap.docs.forEach(d => {
        const account = d.data() as MFAccount;
        if (account.balance <= 0 || !account.interestRate) return;
        if (account.lastInterestDate) {
            const last = (account.lastInterestDate as { toDate?: () => Date }).toDate
                ? (account.lastInterestDate as { toDate: () => Date }).toDate()
                : new Date(account.lastInterestDate as string);
            if (last >= todayStart) return;
        }
        const interest = calcDailyInterest(account.balance, account.interestRate);
        if (interest <= 0) return;
        total += interest;
        seq++;
        batch.update(d.ref, {
            balance: increment(interest),
            totalInterestEarned: increment(interest),
            lastInterestDate: serverTimestamp(),
        });
        const txnRef = doc(collection(db, 'mf_transactions'));
        const txn: Omit<MFTransaction, 'id'> = {
            institutionId,
            accountId: d.id,
            memberId: account.memberId,
            memberName: account.memberName,
            accountNumber: account.accountNumber,
            type: 'interest_credit' as MFTransactionType,
            amount: interest,
            balanceBefore: account.balance,
            balanceAfter: account.balance + interest,
            reference: generateTxnReference(seq),
            description: 'Intérêts créditeurs journaliers',
            cashierId,
            cashierName: 'SYSTÈME',
            status: 'completed',
            timestamp: serverTimestamp(),
            channel: 'system',
        };
        batch.set(txnRef, txn);
    });
    batch.set(counterRef, { txnSeq: seq }, { merge: true });
    await batch.commit();
    return round2(total);
}
