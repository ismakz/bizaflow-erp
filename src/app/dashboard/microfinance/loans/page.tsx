'use client';

import { useEffect, useState } from 'react';
import {
    CreditCard, Plus, Search, AlertTriangle, X, Eye,
    TrendingDown, Download, Printer, Loader2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
    canWriteMicrofinanceLoans,
    getMicrofinanceInstitutionId,
    isMicrofinancePlanUser,
    mfNavKeysForRole,
    resolveEffectiveMfRole,
} from '@/lib/microfinance-rbac';
import {
    subscribeMembers, subscribeAccounts, subscribeLoans,
    generateAmortizationSchedule,
    subscribeActiveTellerSession,
} from '@/lib/microfinance-logic';
import {
    secureLoanReject, secureLoanDisburse, secureLoanRepay, secureLoanApproveAndDisburse,
    formatMfApiUserMessage,
} from '@/lib/microfinance-server';
import { downloadAmortizationPDF, type MFInstitutionPrintBranding } from '@/lib/microfinance-print';
import { useTranslation } from '@/lib/i18n-context';
import type { MFMember, MFAccount, MFLoan, MFAmortizationEntry, MFTellerSession } from '@/lib/microfinance-types';
import {
    MF_LOAN_CLASSIFICATION_LABELS, MF_LOAN_CLASSIFICATION_COLORS,
} from '@/lib/microfinance-types';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { LoanApplicationWizard } from '@/components/dashboard/microfinance/LoanApplicationWizard';
import { LoanSimulator } from '@/components/dashboard/microfinance/LoanSimulator';
import { LoanApplicationsQueue } from '@/components/dashboard/microfinance/LoanApplicationsQueue';
import { DualApprovalCodeIssuer } from '@/components/dashboard/microfinance/DualApprovalCodeIssuer';

const fmt = (n: number) => `$${n.toFixed(2)}`;
const fmtDate = (ts: unknown) => {
    if (!ts) return '—';
    const d = (ts as { toDate?: () => Date }).toDate ? (ts as { toDate: () => Date }).toDate() : new Date(ts as string);
    return d.toLocaleDateString('fr-CD');
};

// ---------------------------------------------------------------------------
// Loan Detail / Repayment Modal
// ---------------------------------------------------------------------------

function LoanDetailModal({ loan, accounts, cashierId, cashierName, printBranding, tellerSessionId, canApproveAndDisburse, requiresDualCodeForDisburse, onClose, onAction }:
    { loan: MFLoan; accounts: MFAccount[]; cashierId: string; cashierName: string; printBranding: MFInstitutionPrintBranding; tellerSessionId?: string; canApproveAndDisburse: boolean; requiresDualCodeForDisburse: boolean; onClose: () => void; onAction: () => void }
) {
    const { t } = useTranslation();
    const [repayAmount, setRepayAmount] = useState('');
    const [disbursementAccountId, setDisbursementAccountId] = useState('');
    const [repaymentAccountId, setRepaymentAccountId] = useState('');
    const [rejectionReason, setRejectionReason] = useState('');
    const [action, setAction] = useState<'repay' | 'approve_disburse' | 'reject' | 'disburse' | null>(null);
    const [processing, setProcessing] = useState(false);
    const [downloadingPDF, setDownloadingPDF] = useState(false);
    const [err, setErr] = useState('');
    const [schedule, setSchedule] = useState<MFAmortizationEntry[]>([]);
    const [dualDisburseCode, setDualDisburseCode] = useState('');

    const handleDownloadSchedule = async () => {
        if (schedule.length === 0) {
            // Build schedule on the fly if not yet loaded
            const s = generateAmortizationSchedule(loan.amount, loan.interestRate, loan.durationMonths, loan.insuranceRate, new Date());
            setDownloadingPDF(true);
            await downloadAmortizationPDF(loan, s, printBranding);
            setDownloadingPDF(false);
            return;
        }
        setDownloadingPDF(true);
        await downloadAmortizationPDF(loan, schedule, printBranding);
        setDownloadingPDF(false);
    };

    const memberAccounts = accounts.filter(a => a.memberId === loan.memberId && a.status === 'active');

    useEffect(() => {
        if (!loan.id) return;
        getDocs(collection(db, 'mf_loans', loan.id, 'schedule')).then(snap => {
            const rows = snap.docs.map(d => d.data() as MFAmortizationEntry);
            rows.sort((a, b) => a.period - b.period);
            setSchedule(rows);
        });
    }, [loan.id]);

    const handleApproveDisburse = async () => {
        setProcessing(true);
        try {
            await secureLoanApproveAndDisburse(loan.id!);
            onAction();
        } catch (e: unknown) { setErr(e instanceof Error ? e.message : 'Erreur'); }
        finally { setProcessing(false); }
    };

    const handleReject = async () => {
        if (!rejectionReason) { setErr('Motif de rejet requis.'); return; }
        setProcessing(true);
        try { await secureLoanReject(loan.id!, rejectionReason); onAction(); }
        catch (e: unknown) { setErr(formatMfApiUserMessage(e, t)); }
        finally { setProcessing(false); }
    };

    const handleDisburse = async () => {
        if (!disbursementAccountId) { setErr('Sélectionnez un compte.'); return; }
        if (requiresDualCodeForDisburse && !dualDisburseCode.trim()) {
            setErr('Code à 6 chiffres requis (émis par le gérant — Admin MF).');
            return;
        }
        setProcessing(true);
        try {
            await secureLoanDisburse(
                loan.id!,
                disbursementAccountId,
                tellerSessionId,
                requiresDualCodeForDisburse ? dualDisburseCode.trim() : undefined,
            );
            onAction();
        }
        catch (e: unknown) { setErr(formatMfApiUserMessage(e, t)); }
        finally { setProcessing(false); }
    };

    const handleRepay = async () => {
        const amt = parseFloat(repayAmount);
        if (!amt || !repaymentAccountId) { setErr('Montant et compte requis.'); return; }
        setProcessing(true);
        try { await secureLoanRepay(loan.id!, repaymentAccountId, amt, tellerSessionId); onAction(); }
        catch (e: unknown) { setErr(formatMfApiUserMessage(e, t)); }
        finally { setProcessing(false); }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#111827] border border-white/10 rounded-2xl shadow-2xl">
                <div className="sticky top-0 bg-[#111827] border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div>
                        <h2 className="text-white font-semibold">Prêt {loan.loanNumber}</h2>
                        <p className="text-xs text-gray-400">{loan.memberName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={handleDownloadSchedule}
                            disabled={downloadingPDF}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-blue-600/20 border border-blue-500/30 text-blue-400 rounded-lg hover:bg-blue-600/30 disabled:opacity-50"
                        >
                            {downloadingPDF ? <Download className="h-3.5 w-3.5 animate-bounce" /> : <Printer className="h-3.5 w-3.5" />}
                            Échéancier PDF
                        </button>
                        <button onClick={onClose}><X className="h-5 w-5 text-gray-400 hover:text-white" /></button>
                    </div>
                </div>

                <div className="p-6 space-y-5">
                    {err && <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3 whitespace-pre-line break-words">{err}</p>}

                    {/* Summary */}
                    <div className="grid grid-cols-3 gap-3 text-sm">
                        {[
                            ['Montant', fmt(loan.amount)],
                            ['Mensualité', fmt(loan.installmentAmount)],
                            ['Durée', `${loan.durationMonths} mois`],
                            ['Taux', `${loan.interestRate}% p.a.`],
                            ['Remboursé', fmt(loan.paidAmount)],
                            ['Restant', fmt(loan.remainingBalance)],
                            ['Impayés', fmt(loan.overdueAmount)],
                            ['Retard', `${loan.daysPastDue} j`],
                            ['Classification', MF_LOAN_CLASSIFICATION_LABELS[loan.classification]],
                        ].map(([k, v]) => (
                            <div key={k} className="bg-white/3 rounded-lg p-3">
                                <p className="text-xs text-gray-500">{k}</p>
                                <p className="text-white font-medium">{v}</p>
                            </div>
                        ))}
                    </div>

                    {(loan.agentTechnicalNote
                        || loan.debtToSavingsRatioPercent != null
                        || loan.debtToIncomeRatioPercent != null
                        || (loan.guarantorMemberIds && loan.guarantorMemberIds.length > 0)) && (
                        <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-4 space-y-2 text-sm">
                            {loan.agentTechnicalNote && (
                                <div>
                                    <p className="text-xs text-violet-300/80 uppercase tracking-wide">Avis agent</p>
                                    <p className="text-gray-200 whitespace-pre-wrap mt-1">{loan.agentTechnicalNote}</p>
                                </div>
                            )}
                            <div className="flex flex-wrap gap-3 text-xs text-gray-400">
                                {loan.debtToSavingsRatioPercent != null && (
                                    <span>
                                        Charge / épargne :{' '}
                                        <strong className="text-white">{loan.debtToSavingsRatioPercent.toFixed(1)}%</strong>
                                    </span>
                                )}
                                {loan.debtToIncomeRatioPercent != null && (
                                    <span>
                                        Endettement / revenu :{' '}
                                        <strong className="text-white">{loan.debtToIncomeRatioPercent.toFixed(1)}%</strong>
                                    </span>
                                )}
                                {loan.loanSavingsMultiplierRule != null && (
                                    <span>
                                        Règle plafond : <strong className="text-white">{loan.loanSavingsMultiplierRule}×</strong> épargne
                                    </span>
                                )}
                            </div>
                            {loan.guarantorMemberIds && loan.guarantorMemberIds.length > 0 && (
                                <p className="text-xs text-gray-500">
                                    Avalistes (IDs) : {loan.guarantorMemberIds.join(', ')}
                                </p>
                            )}
                        </div>
                    )}

                    {/* Actions */}
                    {['pending_approval', 'pending', 'under_review'].includes(loan.status) && canApproveAndDisburse && (
                        <div className="flex gap-3">
                            <button type="button" onClick={() => setAction('approve_disburse')} className="flex-1 py-2 bg-green-600/20 border border-green-500/30 text-green-400 rounded-lg text-sm hover:bg-green-600/30">
                                ✓ Approuver et décaisser
                            </button>
                            <button type="button" onClick={() => setAction('reject')} className="flex-1 py-2 bg-red-600/20 border border-red-500/30 text-red-400 rounded-lg text-sm hover:bg-red-600/30">
                                ✗ Rejeter
                            </button>
                        </div>
                    )}
                    {['pending_approval', 'pending', 'under_review'].includes(loan.status) && !canApproveAndDisburse && (
                        <p className="text-xs text-gray-500 text-center py-2 border border-white/5 rounded-lg">
                            En attente de validation par le gérant d&apos;agence ou l&apos;administrateur MF.
                        </p>
                    )}
                    {loan.status === 'approved' && (
                        <div>
                            <label className="block text-xs text-gray-400 mb-1">Compte de décaissement</label>
                            <div className="flex gap-2">
                                <select value={disbursementAccountId} onChange={e => setDisbursementAccountId(e.target.value)}
                                    className="flex-1 bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
                                    <option value="">Sélectionner...</option>
                                    {memberAccounts.map(a => (
                                        <option key={a.id} value={a.id}>{a.accountNumber}</option>
                                    ))}
                                </select>
                                <button onClick={handleDisburse} disabled={processing}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50">
                                    Décaisser
                                </button>
                            </div>
                        </div>
                    )}
                    {loan.status === 'active' && (
                        <div className="space-y-2">
                            <h4 className="text-sm text-gray-300">Enregistrer un remboursement</h4>
                            <div className="flex gap-2">
                                <select value={repaymentAccountId} onChange={e => setRepaymentAccountId(e.target.value)}
                                    className="flex-1 bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
                                    <option value="">Compte débiter...</option>
                                    {memberAccounts.map(a => (
                                        <option key={a.id} value={a.id}>{a.accountNumber} ({fmt(a.balance)})</option>
                                    ))}
                                </select>
                                <input type="number" step="0.01" value={repayAmount} onChange={e => setRepayAmount(e.target.value)}
                                    placeholder={fmt(loan.installmentAmount)}
                                    className="w-28 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                                <button onClick={handleRepay} disabled={processing}
                                    className="px-4 py-2 bg-violet-600 text-white rounded-lg text-sm hover:bg-violet-700 disabled:opacity-50">
                                    Valider
                                </button>
                            </div>
                        </div>
                    )}

                    {action === 'approve_disburse' && (
                        <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4">
                            <p className="text-green-400 text-sm mb-2">
                                Confirmer l&apos;approbation et le versement de <strong>{fmt(loan.amount)}</strong> sur le compte lié
                                (épargne/courant) pour {loan.loanNumber} ?
                            </p>
                            <p className="text-xs text-gray-500 mb-3">La caisse agence sera débitée du même montant.</p>
                            <div className="flex gap-2">
                                <button type="button" onClick={() => setAction(null)} className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm">Annuler</button>
                                <button type="button" onClick={handleApproveDisburse} disabled={processing} className="flex-1 py-2 rounded-lg bg-green-600 text-white text-sm disabled:opacity-50">
                                    {processing ? 'Traitement...' : 'Confirmer le décaissement'}
                                </button>
                            </div>
                        </div>
                    )}

                    {action === 'reject' && (
                        <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 space-y-2">
                            <textarea value={rejectionReason} onChange={e => setRejectionReason(e.target.value)}
                                placeholder="Motif du rejet..." rows={2}
                                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm resize-none" />
                            <div className="flex gap-2">
                                <button onClick={() => setAction(null)} className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm">Annuler</button>
                                <button onClick={handleReject} disabled={processing} className="flex-1 py-2 rounded-lg bg-red-600 text-white text-sm disabled:opacity-50">
                                    {processing ? 'Traitement...' : 'Rejeter'}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Amortization schedule */}
                    {schedule.length > 0 && (
                        <div>
                            <h4 className="text-sm font-semibold text-white mb-2">Échéancier</h4>
                            <div className="max-h-48 overflow-y-auto rounded-xl border border-white/10">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="border-b border-white/10 text-gray-400">
                                            <th className="px-3 py-2 text-left">#</th>
                                            <th className="px-3 py-2 text-left">Date</th>
                                            <th className="px-3 py-2 text-right">Capital</th>
                                            <th className="px-3 py-2 text-right">Intérêts</th>
                                            <th className="px-3 py-2 text-right">Total</th>
                                            <th className="px-3 py-2 text-left">Statut</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {schedule.map(row => (
                                            <tr key={row.period} className={`border-b border-white/5 ${row.status === 'overdue' ? 'bg-red-500/5' : ''}`}>
                                                <td className="px-3 py-1.5 text-gray-400">{row.period}</td>
                                                <td className="px-3 py-1.5 text-gray-300">{row.paymentDate}</td>
                                                <td className="px-3 py-1.5 text-right text-white">{fmt(row.principal)}</td>
                                                <td className="px-3 py-1.5 text-right text-orange-400">{fmt(row.interest)}</td>
                                                <td className="px-3 py-1.5 text-right text-blue-400 font-medium">{fmt(row.totalPayment)}</td>
                                                <td className="px-3 py-1.5">
                                                    <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                                                        row.status === 'paid' ? 'bg-green-500/20 text-green-400' :
                                                        row.status === 'overdue' ? 'bg-red-500/20 text-red-400' :
                                                        'bg-white/10 text-gray-400'
                                                    }`}>{row.status}</span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function LoansPage() {
    const { user, profile, loading: authLoading } = useAuth();
    const [members, setMembers] = useState<MFMember[]>([]);
    const [accounts, setAccounts] = useState<MFAccount[]>([]);
    const [loans, setLoans] = useState<MFLoan[]>([]);
    const [search, setSearch] = useState('');
    const [filterStatus, setFilterStatus] = useState('all');
    const [showNew, setShowNew] = useState(false);
    const [selectedLoan, setSelectedLoan] = useState<MFLoan | null>(null);
    const [activeTellerSession, setActiveTellerSession] = useState<MFTellerSession | null>(null);

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined) || '';
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const mfRole = resolveEffectiveMfRole(profile ?? undefined);
    const canUseLoanSimulator = mfRole ? mfNavKeysForRole(mfRole).has('credit_simulator') : false;
    const canManageLoanApplications = canWriteMicrofinanceLoans(profile ?? undefined);
    const canApproveAndDisburse = mfRole === 'mf_super_admin' || mfRole === 'mf_agency_manager';

    const cashierUid = user?.uid ?? '';
    const printBranding: MFInstitutionPrintBranding = {
        institutionName: profile?.businessName ?? user?.displayName ?? 'Institution',
        agencyAddress:
            (profile as { agencyAddress?: string })?.agencyAddress ??
            (profile as { businessAddress?: string })?.businessAddress ??
            '',
        institutionPhone: profile?.phone,
        institutionLogoUrl: profile?.mfInstitutionLogoUrl || profile?.businessLogo,
    };

    useEffect(() => {
        if (!institutionId || !planOk) return;
        const u1 = subscribeMembers(institutionId, setMembers);
        const u2 = subscribeAccounts(institutionId, setAccounts);
        const u3 = subscribeLoans(institutionId, setLoans);
        const u4 = subscribeActiveTellerSession(institutionId, cashierUid, setActiveTellerSession);
        return () => { u1(); u2(); u3(); u4(); };
    }, [institutionId, planOk, cashierUid]);

    const filtered = loans.filter(l => {
        const matchSearch = l.loanNumber.toLowerCase().includes(search.toLowerCase()) ||
            l.memberName.toLowerCase().includes(search.toLowerCase());
        const matchStatus = filterStatus === 'all' || l.status === filterStatus;
        return matchSearch && matchStatus;
    });

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    const statusBadge = (status: string) => {
        const map: Record<string, string> = {
            pending: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
            pending_approval: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
            under_review: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
            approved: 'bg-green-500/10 text-green-400 border-green-500/20',
            rejected: 'bg-red-500/10 text-red-400 border-red-500/20',
            disbursed: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
            active: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
            completed: 'bg-gray-500/10 text-gray-400 border-gray-500/20',
            written_off: 'bg-gray-700/10 text-gray-500 border-gray-700/20',
        };
        const label: Record<string, string> = {
            pending: 'En attente',
            pending_approval: 'Attente validation',
            under_review: 'En examen',
            approved: 'Approuvé',
            rejected: 'Rejeté', disbursed: 'Décaissé', active: 'Actif',
            completed: 'Soldé', written_off: 'Radié',
        };
        return <span className={`text-xs px-2 py-0.5 rounded-full border ${map[status] ?? 'bg-gray-500/10 text-gray-400'}`}>{label[status] ?? status}</span>;
    };

    return (
        <div className="space-y-6 p-6">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <CreditCard className="h-5 w-5 text-blue-400" />
                    <div>
                        <h1 className="text-lg font-bold text-white">Module Crédit</h1>
                        <p className="text-xs text-gray-400">{loans.length} dossiers · {loans.filter(l => l.status === 'active').length} actifs</p>
                    </div>
                </div>
                <button onClick={() => setShowNew(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">
                    <Plus className="h-4 w-4" /> Nouvelle demande (assistant)
                </button>
            </div>

            <DualApprovalCodeIssuer />

            {canUseLoanSimulator && institutionId ? (
                <LoanSimulator
                    institutionId={institutionId}
                    createdByUid={user?.uid ?? ''}
                    createdByName={profile?.name ?? user?.displayName ?? 'Agent'}
                />
            ) : null}

            {institutionId ? (
                <LoanApplicationsQueue
                    institutionId={institutionId}
                    actorUid={user?.uid ?? ''}
                    actorName={profile?.name ?? user?.displayName ?? 'Agent'}
                    canAct={canManageLoanApplications}
                />
            ) : null}

            <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input value={search} onChange={e => setSearch(e.target.value)}
                        placeholder="N° prêt, nom membre..."
                        className="w-full pl-9 pr-4 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm focus:outline-none focus:border-blue-400" />
                </div>
                <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
                    className="bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
                    <option value="all">Tous statuts</option>
                    <option value="pending">En attente</option>
                    <option value="pending_approval">Attente validation</option>
                    <option value="approved">Approuvés</option>
                    <option value="active">Actifs</option>
                    <option value="completed">Soldés</option>
                    <option value="rejected">Rejetés</option>
                </select>
            </div>

            <div className="rounded-xl border border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-white/10 text-gray-400 text-xs uppercase">
                            <th className="px-4 py-3 text-left">N° Prêt</th>
                            <th className="px-4 py-3 text-left">Membre</th>
                            <th className="px-4 py-3 text-right">Montant</th>
                            <th className="px-4 py-3 text-right">Restant</th>
                            <th className="px-4 py-3 text-left">Statut</th>
                            <th className="px-4 py-3 text-left">Classification</th>
                            <th className="px-4 py-3 text-left">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="px-4 py-12 text-center text-gray-500 text-sm">
                                    Aucun dossier. Cliquez "Nouveau dossier" pour commencer.
                                </td>
                            </tr>
                        ) : filtered.map(loan => (
                            <tr key={loan.id} className={`border-b border-white/5 hover:bg-white/3 transition ${loan.overdueAmount > 0 ? 'bg-red-500/3' : ''}`}>
                                <td className="px-4 py-3 font-mono text-xs text-blue-400">{loan.loanNumber}</td>
                                <td className="px-4 py-3 text-white">{loan.memberName}</td>
                                <td className="px-4 py-3 text-right text-white">{fmt(loan.amount)}</td>
                                <td className="px-4 py-3 text-right">
                                    <span className={loan.overdueAmount > 0 ? 'text-red-400' : 'text-gray-300'}>{fmt(loan.remainingBalance)}</span>
                                    {loan.overdueAmount > 0 && <span className="ml-1 text-xs text-red-400">({loan.daysPastDue}j)</span>}
                                </td>
                                <td className="px-4 py-3">{statusBadge(loan.status)}</td>
                                <td className="px-4 py-3">
                                    <span className={`text-xs px-2 py-0.5 rounded-full border ${MF_LOAN_CLASSIFICATION_COLORS[loan.classification]}`}>
                                        {MF_LOAN_CLASSIFICATION_LABELS[loan.classification]}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <button onClick={() => setSelectedLoan(loan)}
                                        className="p-1.5 text-gray-400 hover:text-blue-400 hover:bg-blue-400/10 rounded-lg transition">
                                        <Eye className="h-4 w-4" />
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {showNew && (
                <LoanApplicationWizard
                    members={members}
                    accounts={accounts}
                    institutionId={institutionId}
                    agentId={user?.uid ?? ''}
                    agentName={profile?.name ?? user?.displayName ?? 'Agent'}
                    onClose={() => setShowNew(false)}
                    onSaved={() => setShowNew(false)}
                />
            )}
            {selectedLoan && (
                <LoanDetailModal
                    loan={selectedLoan}
                    accounts={accounts}
                    cashierId={user?.uid ?? ''}
                    cashierName={profile?.name ?? user?.displayName ?? 'Agent'}
                    printBranding={printBranding}
                    tellerSessionId={activeTellerSession?.id}
                    canApproveAndDisburse={canApproveAndDisburse}
                    requiresDualCodeForDisburse={mfRole === 'mf_credit_officer'}
                    onClose={() => setSelectedLoan(null)}
                    onAction={() => setSelectedLoan(null)}
                />
            )}
        </div>
    );
}
