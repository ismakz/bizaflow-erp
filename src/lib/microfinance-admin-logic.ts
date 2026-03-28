/**
 * BIZAFLOW — Microfinance Admin Dashboard Logic
 * Agrégation des KPIs, graphiques et alertes pour l'admin institutionnel.
 */

import {
    collection, query, where, orderBy, limit,
    getDocs, onSnapshot, Unsubscribe,
    Timestamp, doc, getDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
    MFAccount, MFLoan, MFTransaction, MFMember,
    MFAgencyCash, MFDoubleEntry,
} from './microfinance-types';
import { calcPAR } from './microfinance-logic';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MFMonthlyFlow {
    month: string;          // 'Jan', 'Fév', …
    deposits: number;
    withdrawals: number;
    repayments: number;
    disbursements: number;
    net: number;
}

export interface MFPortfolioSector {
    sector: string;
    amount: number;
    count: number;
}

export interface MFMemberGrowth {
    month: string;
    members: number;
    cumulative: number;
}

export interface MFDelinquent {
    loanId: string;
    loanNumber: string;
    memberId: string;
    memberName: string;
    phone: string;
    overdueAmount: number;
    remainingBalance: number;
    daysPastDue: number;
    classification: string;
}

export interface MFSuspiciousTxn {
    id: string;
    reference: string;
    memberName: string;
    accountNumber: string;
    type: string;
    amount: number;
    cashierName: string;
    timestamp: unknown;
    institutionId: string;
}

export interface MFAdminKPIs {
    totalSavings: number;
    totalCreditPortfolio: number;
    /** Principal remboursé / principal décaissé sur le portefeuille « en vie » (%). */
    portfolioRepaymentRatePercent: number;
    par30: number;
    par30Amount: number;
    liquidityCash: number;
    totalMembers: number;
    activeLoans: number;
    pendingApplications: number;
    todayDeposits: number;
    todayWithdrawals: number;
    todayRepayments: number;
    todayDisbursements: number;
    monthlyRevenue: number;         // intérêts encaissés ce mois
    liquidityRatio: number;
}

// ---------------------------------------------------------------------------
// Thresholds
// ---------------------------------------------------------------------------

export const SUSPICIOUS_TXN_THRESHOLD = 5000; // USD

// ---------------------------------------------------------------------------
// Subscribe KPIs (real-time)
// ---------------------------------------------------------------------------

export function subscribeAdminKPIs(
    institutionId: string,
    cb: (kpis: MFAdminKPIs, agency: MFAgencyCash | null) => void,
): Unsubscribe {
    const accountsQ = query(collection(db, 'mf_accounts'), where('institutionId', '==', institutionId), where('status', '==', 'active'));
    const loansQ    = query(collection(db, 'mf_loans'),    where('institutionId', '==', institutionId));
    const membersQ  = query(collection(db, 'mf_members'),  where('institutionId', '==', institutionId), where('status', '==', 'active'));
    const agencyQ   = query(collection(db, 'mf_agency_cash'), where('institutionId', '==', institutionId));

    let accounts: MFAccount[] = [];
    let loans: MFLoan[] = [];
    let members: MFMember[] = [];
    let agency: MFAgencyCash | null = null;
    let monthTxns: MFTransaction[] = [];

    const toJsDate = (ts: unknown): Date => {
        const t = ts as { toDate?: () => Date };
        return t.toDate ? t.toDate() : new Date(ts as string);
    };

    const compute = () => {
        const now = new Date();
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const totalSavings = accounts.reduce((s, a) => s + a.balance, 0);
        const activeLoans = loans.filter(l => ['active', 'disbursed'].includes(l.status));
        const totalPortfolio = activeLoans.reduce((s, l) => s + l.remainingBalance, 0);

        const portfolioForRepayment = loans.filter((l) =>
            ['disbursed', 'active', 'completed', 'written_off'].includes(l.status),
        );
        const disbursedPrincipal = portfolioForRepayment.reduce((s, l) => s + (Number(l.amount) || 0), 0);
        const remainingOnSame = portfolioForRepayment.reduce((s, l) => s + (Number(l.remainingBalance) || 0), 0);
        const principalRepaid = Math.max(0, disbursedPrincipal - remainingOnSame);
        const portfolioRepaymentRatePercent =
            disbursedPrincipal > 0 ? round2((principalRepaid / disbursedPrincipal) * 100) : 0;
        const overdueLoans = activeLoans.filter(l => l.daysPastDue > 30);
        const par30Amount = overdueLoans.reduce((s, l) => s + l.remainingBalance, 0);
        const par30 = calcPAR(par30Amount, totalPortfolio);
        const liquidityRatio = totalPortfolio > 0 ? Math.round((totalSavings / totalPortfolio) * 100) : 100;

        const todayList = monthTxns.filter(t => toJsDate(t.timestamp) >= startOfDay);
        const todayDeposits = todayList.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0);
        const todayWithdrawals = todayList.filter(t => t.type === 'withdrawal').reduce((s, t) => s + t.amount, 0);
        const todayRepayments = todayList.filter(t => t.type === 'loan_repayment').reduce((s, t) => s + t.amount, 0);
        const todayDisbursements = todayList.filter(t => t.type === 'loan_disbursement').reduce((s, t) => s + t.amount, 0);
        const monthlyRevenue = monthTxns
            .filter(t => toJsDate(t.timestamp) >= startOfMonth && t.type === 'interest_credit')
            .reduce((s, t) => s + t.amount, 0);

        cb({
            totalSavings: round2(totalSavings),
            totalCreditPortfolio: round2(totalPortfolio),
            portfolioRepaymentRatePercent,
            par30: round2(par30),
            par30Amount: round2(par30Amount),
            liquidityCash: round2(agency?.balance ?? 0),
            totalMembers: members.length,
            activeLoans: activeLoans.length,
            pendingApplications: loans.filter(l =>
                ['pending', 'pending_approval', 'under_review'].includes(l.status),
            ).length,
            todayDeposits: round2(todayDeposits),
            todayWithdrawals: round2(todayWithdrawals),
            todayRepayments: round2(todayRepayments),
            todayDisbursements: round2(todayDisbursements),
            monthlyRevenue: round2(monthlyRevenue),
            liquidityRatio,
        }, agency);
    };

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthTxQ = query(
        collection(db, 'mf_transactions'),
        where('institutionId', '==', institutionId),
        where('status', '==', 'completed'),
        where('timestamp', '>=', Timestamp.fromDate(monthStart)),
    );

    const u1 = onSnapshot(accountsQ, s => { accounts = s.docs.map(d => ({ id: d.id, ...d.data() }) as MFAccount); compute(); });
    const u2 = onSnapshot(loansQ, s => { loans = s.docs.map(d => ({ id: d.id, ...d.data() }) as MFLoan); compute(); });
    const u3 = onSnapshot(membersQ, s => { members = s.docs.map(d => ({ id: d.id, ...d.data() }) as MFMember); compute(); });
    const u4 = onSnapshot(agencyQ, s => {
        agency = s.empty ? null : ({ institutionId, ...s.docs[0].data() }) as MFAgencyCash;
        compute();
    });
    const u5 = onSnapshot(monthTxQ, s => {
        monthTxns = s.docs.map(d => ({ id: d.id, ...d.data() }) as MFTransaction);
        compute();
    });

    return () => { u1(); u2(); u3(); u4(); u5(); };
}

function round2(n: number) { return Math.round(n * 100) / 100; }

// ---------------------------------------------------------------------------
// Monthly cash flow (last 12 months from mf_transactions)
// ---------------------------------------------------------------------------

export async function fetchMonthlyFlows(institutionId: string): Promise<MFMonthlyFlow[]> {
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
    twelveMonthsAgo.setDate(1);
    twelveMonthsAgo.setHours(0, 0, 0, 0);

    const q = query(
        collection(db, 'mf_transactions'),
        where('institutionId', '==', institutionId),
        where('timestamp', '>=', twelveMonthsAgo),
        where('status', '==', 'completed'),
        orderBy('timestamp', 'asc'),
    );
    const snap = await getDocs(q);
    const txns = snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFTransaction);

    const monthMap = new Map<string, MFMonthlyFlow>();

    for (let i = 11; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
        monthMap.set(key, { month: label, deposits: 0, withdrawals: 0, repayments: 0, disbursements: 0, net: 0 });
    }

    txns.forEach(t => {
        const ts = (t.timestamp as { toDate?: () => Date }).toDate ? (t.timestamp as { toDate: () => Date }).toDate() : new Date(t.timestamp as string);
        const key = `${ts.getFullYear()}-${String(ts.getMonth() + 1).padStart(2, '0')}`;
        const entry = monthMap.get(key);
        if (!entry) return;
        if (t.type === 'deposit')          entry.deposits      += t.amount;
        if (t.type === 'withdrawal')       entry.withdrawals   += t.amount;
        if (t.type === 'loan_repayment')   entry.repayments    += t.amount;
        if (t.type === 'loan_disbursement')entry.disbursements += t.amount;
    });

    return Array.from(monthMap.values()).map(e => ({
        ...e,
        deposits: round2(e.deposits),
        withdrawals: round2(e.withdrawals),
        repayments: round2(e.repayments),
        disbursements: round2(e.disbursements),
        net: round2(e.deposits + e.repayments - e.withdrawals - e.disbursements),
    }));
}

// ---------------------------------------------------------------------------
// Portfolio by sector
// ---------------------------------------------------------------------------

export async function fetchPortfolioSectors(institutionId: string): Promise<MFPortfolioSector[]> {
    const q = query(
        collection(db, 'mf_loans'),
        where('institutionId', '==', institutionId),
        where('status', 'in', ['active', 'disbursed']),
    );
    const snap = await getDocs(q);
    const map = new Map<string, { amount: number; count: number }>();

    snap.docs.forEach(d => {
        const loan = d.data() as MFLoan;
        const sector = normalizeSector(loan.purpose ?? 'Autre');
        const cur = map.get(sector) ?? { amount: 0, count: 0 };
        cur.amount += loan.remainingBalance;
        cur.count++;
        map.set(sector, cur);
    });

    return Array.from(map.entries())
        .map(([sector, v]) => ({ sector, amount: round2(v.amount), count: v.count }))
        .sort((a, b) => b.amount - a.amount);
}

function normalizeSector(purpose: string): string {
    const p = purpose.toLowerCase();
    if (p.includes('commerce') || p.includes('négoce') || p.includes('boutique') || p.includes('vente')) return 'Commerce';
    if (p.includes('agri') || p.includes('cultiv') || p.includes('élevage') || p.includes('ferme')) return 'Agriculture';
    if (p.includes('transport') || p.includes('taxi') || p.includes('moto') || p.includes('véhicule')) return 'Transport';
    if (p.includes('construct') || p.includes('bâtiment') || p.includes('logement') || p.includes('immob')) return 'Immobilier';
    if (p.includes('sante') || p.includes('santé') || p.includes('médic') || p.includes('hôpital')) return 'Santé';
    if (p.includes('éducation') || p.includes('école') || p.includes('formation') || p.includes('scolarité')) return 'Éducation';
    if (p.includes('fonds de roulement') || p.includes('trésorerie') || p.includes('stock')) return 'Fonds de roulement';
    return 'Autre';
}

// ---------------------------------------------------------------------------
// Member growth (last 12 months)
// ---------------------------------------------------------------------------

export async function fetchMemberGrowth(institutionId: string): Promise<MFMemberGrowth[]> {
    const q = query(
        collection(db, 'mf_members'),
        where('institutionId', '==', institutionId),
        orderBy('createdAt', 'asc'),
    );
    const snap = await getDocs(q);

    const monthMap = new Map<string, number>();
    for (let i = 11; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        monthMap.set(key, 0);
    }

    snap.docs.forEach(d => {
        const ts = (d.data().createdAt as { toDate?: () => Date })?.toDate?.() ?? new Date();
        const key = `${ts.getFullYear()}-${String(ts.getMonth() + 1).padStart(2, '0')}`;
        if (monthMap.has(key)) monthMap.set(key, (monthMap.get(key) ?? 0) + 1);
    });

    let cumulative = 0;
    return Array.from(monthMap.entries()).map(([key, count]) => {
        cumulative += count;
        const d = new Date(key + '-01');
        return {
            month: d.toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }),
            members: count,
            cumulative,
        };
    });
}

// ---------------------------------------------------------------------------
// Top delinquents
// ---------------------------------------------------------------------------

export async function fetchTopDelinquents(institutionId: string, topN = 10): Promise<MFDelinquent[]> {
    const q = query(
        collection(db, 'mf_loans'),
        where('institutionId', '==', institutionId),
        where('status', 'in', ['active', 'disbursed']),
        orderBy('daysPastDue', 'desc'),
        limit(topN),
    );
    const snap = await getDocs(q);

    const results: MFDelinquent[] = [];
    for (const d of snap.docs) {
        const loan = d.data() as MFLoan;
        if (loan.daysPastDue <= 0) continue;
        const memberSnap = await getDoc(doc(db, 'mf_members', loan.memberId));
        const phone = memberSnap.exists() ? (memberSnap.data() as MFMember).phone ?? '—' : '—';
        results.push({
            loanId: d.id,
            loanNumber: loan.loanNumber,
            memberId: loan.memberId,
            memberName: loan.memberName,
            phone,
            overdueAmount: loan.overdueAmount,
            remainingBalance: loan.remainingBalance,
            daysPastDue: loan.daysPastDue,
            classification: loan.classification,
        });
    }
    return results;
}

// ---------------------------------------------------------------------------
// Suspicious transactions (AML — anti money laundering)
// ---------------------------------------------------------------------------

export function subscribeSuspiciousTxns(
    institutionId: string,
    cb: (txns: MFSuspiciousTxn[]) => void,
    thresholdUsd = SUSPICIOUS_TXN_THRESHOLD,
): Unsubscribe {
    const q = query(
        collection(db, 'mf_transactions'),
        where('institutionId', '==', institutionId),
        where('amount', '>=', thresholdUsd),
        orderBy('amount', 'desc'),
        limit(50),
    );
    return onSnapshot(q, snap =>
        cb(snap.docs.map(d => ({ id: d.id, ...d.data() }) as MFSuspiciousTxn))
    );
}

// ---------------------------------------------------------------------------
// Today's transaction summary
// ---------------------------------------------------------------------------

export async function fetchTodaySummary(institutionId: string): Promise<{
    deposits: number; withdrawals: number; repayments: number;
    disbursements: number; interestCredited: number; txnCount: number;
}> {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const q = query(
        collection(db, 'mf_transactions'),
        where('institutionId', '==', institutionId),
        where('status', '==', 'completed'),
        where('timestamp', '>=', startOfDay),
    );
    const snap = await getDocs(q);
    const txns = snap.docs.map(d => d.data() as MFTransaction);

    return {
        deposits:        round2(txns.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0)),
        withdrawals:     round2(txns.filter(t => t.type === 'withdrawal').reduce((s, t) => s + t.amount, 0)),
        repayments:      round2(txns.filter(t => t.type === 'loan_repayment').reduce((s, t) => s + t.amount, 0)),
        disbursements:   round2(txns.filter(t => t.type === 'loan_disbursement').reduce((s, t) => s + t.amount, 0)),
        interestCredited:round2(txns.filter(t => t.type === 'interest_credit').reduce((s, t) => s + t.amount, 0)),
        txnCount: txns.length,
    };
}

// ---------------------------------------------------------------------------
// EOD PDF Report
// ---------------------------------------------------------------------------

export async function generateEODReport(
    institutionId: string,
    institutionName: string,
    agencyAddress: string,
    kpis: MFAdminKPIs,
    closedBy: string,
): Promise<void> {
    const today = new Date();
    const dateStr = today.toLocaleDateString('fr-CD', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const summary = await fetchTodaySummary(institutionId);

    const { default: jsPDF } = await import('jspdf');
    const autoTableMod = await import('jspdf-autotable');
    const autoTable = (autoTableMod.default ?? autoTableMod) as unknown as (doc: InstanceType<typeof jsPDF>, options: unknown) => void;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210;
    const M = 15;

    // ── HEADER ──
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, W, 30, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('RAPPORT DE CLÔTURE JOURNALIÈRE', W / 2, 12, { align: 'center' });
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`${institutionName.toUpperCase()} — ${agencyAddress}`, W / 2, 20, { align: 'center' });
    doc.text(`Journée du ${dateStr} — Généré à ${today.toLocaleTimeString('fr-CD')}`, W / 2, 27, { align: 'center' });
    doc.setTextColor(0, 0, 0);

    let y = 38;

    const sectionHeader = (title: string) => {
        doc.setFillColor(239, 246, 255);
        doc.rect(M, y, W - 2 * M, 7, 'F');
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(title, M + 2, y + 5);
        doc.setTextColor(0, 0, 0);
        y += 10;
    };

    // ── MOUVEMENTS DU JOUR ──
    sectionHeader('1. MOUVEMENTS DE LA JOURNÉE');
    autoTable(doc, {
        startY: y,
        columns: [{ header: 'Type', dataKey: 'type' }, { header: 'Nombre', dataKey: 'count' }, { header: 'Montant (USD)', dataKey: 'amount' }],
        body: [
            { type: 'Dépôts', count: '—', amount: `$${summary.deposits.toFixed(2)}` },
            { type: 'Retraits', count: '—', amount: `$${summary.withdrawals.toFixed(2)}` },
            { type: 'Remboursements crédit', count: '—', amount: `$${summary.repayments.toFixed(2)}` },
            { type: 'Décaissements crédit', count: '—', amount: `$${summary.disbursements.toFixed(2)}` },
            { type: 'Intérêts crédités', count: '—', amount: `$${summary.interestCredited.toFixed(2)}` },
            {
                type: 'Flux net (entrées − sorties)',
                count: String(summary.txnCount),
                amount: `$${(summary.deposits + summary.repayments - summary.withdrawals - summary.disbursements).toFixed(2)}`,
            },
        ],
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', fontSize: 9 },
        bodyStyles: { fontSize: 9 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        margin: { left: M, right: M },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

    // ── BILAN INSTANTANÉ ──
    sectionHeader('2. BILAN INSTANTANÉ');
    autoTable(doc, {
        startY: y,
        columns: [{ header: 'Indicateur', dataKey: 'key' }, { header: 'Valeur', dataKey: 'value' }, { header: 'Statut', dataKey: 'status' }],
        body: [
            { key: 'Total Épargne collectée', value: `$${kpis.totalSavings.toFixed(2)}`, status: '✓' },
            { key: 'Portefeuille de crédit', value: `$${kpis.totalCreditPortfolio.toFixed(2)}`, status: '✓' },
            {
                key: 'Taux de remboursement (portfolio)',
                value: `${kpis.portfolioRepaymentRatePercent.toFixed(1)}%`,
                status: kpis.portfolioRepaymentRatePercent >= 80 ? '✓' : '⚠',
            },
            { key: 'Caisse disponible', value: `$${kpis.liquidityCash.toFixed(2)}`, status: kpis.liquidityCash > 0 ? '✓' : '⚠' },
            { key: 'PAR > 30 jours', value: `${kpis.par30.toFixed(2)}%`, status: kpis.par30 <= 5 ? '✓' : '⚠' },
            { key: 'Ratio de liquidité', value: `${kpis.liquidityRatio}%`, status: kpis.liquidityRatio >= 100 ? '✓' : '⚠' },
            { key: 'Membres actifs', value: String(kpis.totalMembers), status: '✓' },
            { key: 'Crédits actifs', value: String(kpis.activeLoans), status: '✓' },
            { key: 'Dossiers en attente', value: String(kpis.pendingApplications), status: kpis.pendingApplications === 0 ? '✓' : '⚠' },
        ],
        theme: 'grid',
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', fontSize: 9 },
        bodyStyles: { fontSize: 9 },
        margin: { left: M, right: M },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

    // ── SIGNATURE ──
    if (y > 240) { doc.addPage(); y = 20; }
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Journée clôturée par : ${closedBy}`, M, y);
    doc.text(`Heure de clôture : ${today.toLocaleTimeString('fr-CD')}`, M, y + 6);
    y += 16;
    doc.line(M, y, M + 70, y);
    doc.setFontSize(9);
    doc.text('Signature Responsable', M, y + 5);
    doc.line(W / 2 + 5, y, W / 2 + 75, y);
    doc.text('Visa Direction', W / 2 + 5, y + 5);
    y += 16;

    // ── FOOTER ──
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text(`EOD ${dateStr} — ${institutionName} — Document confidentiel — Page ${i}/${pages}`, W / 2, 290, { align: 'center' });
        doc.setTextColor(0, 0, 0);
    }

    doc.save(`EOD-${today.toISOString().slice(0, 10)}-${institutionName.replace(/\s+/g, '_')}.pdf`);
}
