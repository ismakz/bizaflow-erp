'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    Wallet, ArrowDownLeft, ArrowUpRight, Search, AlertTriangle,
    CheckCircle2, X, ShieldAlert, Printer, ArrowLeftRight,
    FileText, Calendar,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
    getMicrofinanceInstitutionId,
    isMicrofinancePlanUser,
    resolveEffectiveMfRole,
} from '@/lib/microfinance-rbac';
import {
    subscribeMembers, subscribeAccounts, subscribeTransactions,
    subscribeActiveTellerSession,
} from '@/lib/microfinance-logic';
import { parseMemberQrPayload } from '@/lib/microfinance-member-qr';
import { secureDeposit, secureWithdrawal, secureInternalTransfer, formatMfApiUserMessage } from '@/lib/microfinance-server';
import { useTranslation, useLocaleFormat } from '@/lib/i18n-context';
import type { MFMember, MFAccount, MFTransaction, MFTellerSession } from '@/lib/microfinance-types';
import { MF_ACCOUNT_TYPE_LABELS, MF_LARGE_AMOUNT_THRESHOLD } from '@/lib/microfinance-types';
import {
    printTransactionReceipt,
    downloadAccountStatementPDF,
    buildMfInstitutionBranding,
    brandingProfileForMicrofinanceStaff,
    type MFInstitutionPrintBranding,
} from '@/lib/microfinance-print';

const fmt = (n: number) => `$${n.toFixed(2)}`;

// ---------------------------------------------------------------------------
// Transaction Modal
// ---------------------------------------------------------------------------

interface TxnModalProps {
    type: 'deposit' | 'withdrawal';
    account: MFAccount;
    member: MFMember;
    cashierId: string;
    cashierName: string;
    printBranding: MFInstitutionPrintBranding;
    tellerSessionId?: string;
    onClose: () => void;
    onDone: () => void;
}

function TxnModal({ type, account, member, cashierId, cashierName, printBranding, tellerSessionId, onClose, onDone }: TxnModalProps) {
    const { t } = useTranslation();
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [approverId, setApproverId] = useState('');
    const [dualApprovalCode, setDualApprovalCode] = useState('');
    const [saving, setSaving] = useState(false);
    const [printing, setPrinting] = useState(false);
    const [err, setErr] = useState('');
    const [completedTxn, setCompletedTxn] = useState<MFTransaction | null>(null);

    const amountNum = parseFloat(amount) || 0;
    const needsApproval = type === 'withdrawal' && amountNum >= MF_LARGE_AMOUNT_THRESHOLD;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErr('');
        if (amountNum <= 0) { setErr('Montant invalide.'); return; }
        if (needsApproval && !approverId.trim() && !dualApprovalCode.trim()) {
            setErr(
                `Double validation requise pour les retraits ≥ $${MF_LARGE_AMOUNT_THRESHOLD}. UID superviseur ou code 6 chiffres (gérant).`,
            );
            return;
        }
        setSaving(true);
        try {
            // ── Appel sécurisé via API Route (Firebase Admin) ──
            const res = type === 'deposit'
                ? await secureDeposit(account.id!, amountNum, description || undefined, tellerSessionId)
                : await secureWithdrawal(
                      account.id!,
                      amountNum,
                      description || undefined,
                      approverId.trim() || undefined,
                      tellerSessionId,
                      dualApprovalCode.trim() || undefined,
                  );

            // Build a synthetic transaction object for printing (real one is in Firestore)
            const synthetic: MFTransaction = {
                id: res.transactionId,
                institutionId: account.institutionId,
                accountId: account.id!,
                memberId: member.id!,
                memberName: member.fullName,
                accountNumber: account.accountNumber,
                type,
                amount: amountNum,
                balanceBefore: account.balance,
                balanceAfter: res.newBalance,
                reference: res.reference,
                description: description || (type === 'deposit' ? 'Dépôt guichet' : 'Retrait guichet'),
                cashierId,
                cashierName,
                approvedBy: approverId || undefined,
                status: 'completed',
                timestamp: new Date(),
                channel: 'teller',
            };
            setCompletedTxn(synthetic);
        } catch (e: unknown) {
            setErr(formatMfApiUserMessage(e, t));
        } finally {
            setSaving(false);
        }
    };

    const handlePrint = async () => {
        if (!completedTxn) return;
        setPrinting(true);
        try {
            await printTransactionReceipt(completedTxn, printBranding, account.type);
        } finally {
            setPrinting(false);
        }
    };

    const isDeposit = type === 'deposit';
    const accentColor = isDeposit ? 'emerald' : 'orange';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-md bg-[#111827] border border-white/10 rounded-2xl shadow-2xl">
                <div className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        {isDeposit
                            ? <ArrowDownLeft className="h-5 w-5 text-emerald-400" />
                            : <ArrowUpRight className="h-5 w-5 text-orange-400" />}
                        <h2 className="text-white font-semibold">
                            {isDeposit ? 'Dépôt' : 'Retrait'} — {member.fullName}
                        </h2>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="h-5 w-5" /></button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {/* Account info */}
                    <div className="bg-white/3 border border-white/5 rounded-xl p-4 space-y-1 text-sm">
                        <div className="flex justify-between">
                            <span className="text-gray-400">Compte</span>
                            <span className="text-white font-mono">{account.accountNumber}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-400">Type</span>
                            <span className="text-white">{MF_ACCOUNT_TYPE_LABELS[account.type]}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-gray-400">Solde actuel</span>
                            <span className="text-emerald-400 font-bold">{fmt(account.balance)}</span>
                        </div>
                    </div>

                    {err && (
                        <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-lg p-3 whitespace-pre-line break-words">
                            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                            {err}
                        </div>
                    )}
                    {completedTxn && (
                        <div className="bg-green-500/10 border border-green-500/20 text-green-400 text-sm rounded-lg p-4 space-y-3">
                            <div className="flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                                <span>{isDeposit ? 'Dépôt' : 'Retrait'} de {fmt(amountNum)} effectué avec succès.</span>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={handlePrint}
                                    disabled={printing}
                                    className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50"
                                >
                                    <Printer className="h-4 w-4" />
                                    {printing ? 'Génération...' : 'Imprimer le Reçu'}
                                </button>
                                <button
                                    onClick={onDone}
                                    className="flex-1 px-4 py-2 rounded-lg border border-green-500/30 text-green-400 text-sm hover:bg-green-500/10"
                                >
                                    Fermer
                                </button>
                            </div>
                        </div>
                    )}

                    {!completedTxn && (
                        <>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Montant (USD) *</label>
                                <input
                                    type="number" step="0.01" min="0.01"
                                    value={amount} onChange={e => setAmount(e.target.value)}
                                    className={`w-full bg-white/5 border rounded-lg px-3 py-2.5 text-white text-lg font-bold text-center focus:outline-none ${
                                        needsApproval ? 'border-orange-400/60 bg-orange-400/5' : 'border-white/10 focus:border-violet-400'
                                    }`}
                                    placeholder="0.00" required
                                />
                                {needsApproval && (
                                    <p className="text-xs text-orange-400 mt-1 flex items-center gap-1">
                                        <ShieldAlert className="h-3 w-3" />
                                        Montant élevé — double validation obligatoire
                                    </p>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Motif</label>
                                <input
                                    value={description} onChange={e => setDescription(e.target.value)}
                                    placeholder={isDeposit ? 'Dépôt guichet' : 'Retrait guichet'}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-400"
                                />
                            </div>

                            {needsApproval && (
                                <div className="space-y-2">
                                    <div>
                                        <label className="block text-xs text-orange-400 mb-1">UID superviseur (optionnel)</label>
                                        <input
                                            value={approverId} onChange={e => setApproverId(e.target.value)}
                                            placeholder="UID Firebase du gérant…"
                                            className="w-full bg-orange-500/5 border border-orange-400/30 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-400"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs text-orange-400 mb-1">Code 6 chiffres (émis par le gérant)</label>
                                        <input
                                            value={dualApprovalCode}
                                            onChange={(e) => setDualApprovalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                            placeholder="000000"
                                            inputMode="numeric"
                                            className="w-full bg-orange-500/5 border border-orange-400/30 rounded-lg px-3 py-2 text-white text-sm tracking-widest font-mono focus:outline-none focus:border-orange-400"
                                        />
                                    </div>
                                </div>
                            )}

                            {!isDeposit && amountNum > 0 && amountNum <= account.balance && (
                                <div className="bg-white/3 rounded-lg p-3 text-sm">
                                    <div className="flex justify-between text-gray-400">
                                        <span>Solde après retrait</span>
                                        <span className="text-white font-medium">{fmt(account.balance - amountNum)}</span>
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-3 pt-1">
                                <button type="button" onClick={onClose} disabled={saving}
                                    className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm hover:bg-white/5">
                                    Annuler
                                </button>
                                <button type="submit" disabled={saving}
                                    className={`flex-1 py-2 rounded-lg text-white text-sm font-medium disabled:opacity-50 ${
                                        isDeposit ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-orange-600 hover:bg-orange-700'
                                    }`}
                                >
                                    {saving ? 'Traitement...' : isDeposit ? 'Valider le dépôt' : 'Valider le retrait'}
                                </button>
                            </div>
                        </>
                    )}
                </form>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Internal Transfer Modal
// ---------------------------------------------------------------------------

function InternalTransferModal({ member, accounts, cashierId, cashierName, tellerSessionId, onClose, onDone }:
    { member: MFMember; accounts: MFAccount[]; cashierId: string; cashierName: string; tellerSessionId?: string; onClose: () => void; onDone: () => void }
) {
    const { t } = useTranslation();
    const [fromId, setFromId] = useState('');
    const [toId, setToId]     = useState('');
    const [amount, setAmount] = useState('');
    const [desc, setDesc]     = useState('');
    const [saving, setSaving] = useState(false);
    const [err, setErr]       = useState('');
    const [done, setDone]     = useState(false);

    const fromAcc = accounts.find(a => a.id === fromId);
    const amtNum  = parseFloat(amount) || 0;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErr('');
        if (!fromId || !toId) { setErr('Sélectionnez les deux comptes.'); return; }
        if (fromId === toId)  { setErr('Les comptes doivent être différents.'); return; }
        if (amtNum <= 0)      { setErr('Montant invalide.'); return; }
        setSaving(true);
        try {
            await secureInternalTransfer(fromId, toId, amtNum, desc || undefined, tellerSessionId);
            setDone(true);
        } catch (e: unknown) {
            setErr(formatMfApiUserMessage(e, t));
        } finally {
            setSaving(false);
        }
    };

    const toAccounts = accounts.filter(a => a.id !== fromId);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-md bg-[#111827] border border-white/10 rounded-2xl shadow-2xl">
                <div className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <ArrowLeftRight className="h-5 w-5 text-blue-400" />
                        <h2 className="text-white font-semibold">Virement Interne — {member.fullName}</h2>
                    </div>
                    <button onClick={onClose}><X className="h-5 w-5 text-gray-400 hover:text-white" /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    {err && (
                        <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3 break-words leading-relaxed whitespace-pre-line">{err}</p>
                    )}
                    {done && (
                        <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4 space-y-3">
                            <div className="flex items-center gap-2 text-green-400 text-sm">
                                <CheckCircle2 className="h-4 w-4" /> Virement effectué avec succès.
                            </div>
                            <button onClick={onDone} className="w-full py-2 rounded-lg border border-green-500/30 text-green-400 text-sm hover:bg-green-500/10">Fermer</button>
                        </div>
                    )}
                    {!done && (
                        <>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Compte source *</label>
                                <select value={fromId} onChange={e => { setFromId(e.target.value); setToId(''); }}
                                    className="w-full bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm" required>
                                    <option value="">Sélectionner...</option>
                                    {accounts.map(a => (
                                        <option key={a.id} value={a.id}>{MF_ACCOUNT_TYPE_LABELS[a.type]} — {a.accountNumber} (${a.balance.toFixed(2)})</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Compte destination *</label>
                                <select value={toId} onChange={e => setToId(e.target.value)}
                                    className="w-full bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm" required>
                                    <option value="">Sélectionner...</option>
                                    {toAccounts.map(a => (
                                        <option key={a.id} value={a.id}>{MF_ACCOUNT_TYPE_LABELS[a.type]} — {a.accountNumber}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Montant (USD) *</label>
                                <input type="number" step="0.01" min="0.01" value={amount} onChange={e => setAmount(e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white text-lg font-bold text-center focus:outline-none focus:border-blue-400"
                                    placeholder="0.00" required />
                                {fromAcc && amtNum > 0 && amtNum <= fromAcc.balance && (
                                    <p className="text-xs text-gray-400 mt-1">
                                        Solde restant sur source : <span className="text-white font-medium">${(fromAcc.balance - amtNum).toFixed(2)}</span>
                                    </p>
                                )}
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Motif (optionnel)</label>
                                <input value={desc} onChange={e => setDesc(e.target.value)}
                                    placeholder="Ex: Alimentation DAT..."
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-400" />
                            </div>
                            <div className="flex gap-3">
                                <button type="button" onClick={onClose} className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm hover:bg-white/5">Annuler</button>
                                <button type="submit" disabled={saving} className="flex-1 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                                    {saving ? 'Traitement...' : 'Valider le virement'}
                                </button>
                            </div>
                        </>
                    )}
                </form>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Main Teller Page
// ---------------------------------------------------------------------------

export default function TellerPage() {
    const { user, profile, loading: authLoading } = useAuth();
    const { formatDateTime } = useLocaleFormat();
    const fmtTxnDate = (ts: unknown) => {
        if (!ts) return '—';
        const d = (ts as { toDate?: () => Date }).toDate
            ? (ts as { toDate: () => Date }).toDate()
            : new Date(ts as string);
        return formatDateTime(d, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };
    const [members, setMembers] = useState<MFMember[]>([]);
    const [accounts, setAccounts] = useState<MFAccount[]>([]);
    const [transactions, setTransactions] = useState<MFTransaction[]>([]);
    const [memberSearch, setMemberSearch] = useState('');
    const [selectedMember, setSelectedMember] = useState<MFMember | null>(null);
    const [selectedAccount, setSelectedAccount] = useState<MFAccount | null>(null);
    const [txnType, setTxnType] = useState<'deposit' | 'withdrawal' | null>(null);
    const [showTransfer, setShowTransfer] = useState(false);
    const [tab, setTab] = useState<'operation' | 'history'>('operation');
    // Statement date range
    const today = new Date().toISOString().split('T')[0];
    const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0];
    const [stmtFrom, setStmtFrom] = useState(firstOfMonth);
    const [stmtTo, setStmtTo] = useState(today);
    const [generatingStmtFor, setGeneratingStmtFor] = useState<string | null>(null);
    const [activeTellerSession, setActiveTellerSession] = useState<MFTellerSession | null>(null);
    const [institutionMerchant, setInstitutionMerchant] = useState<Record<string, unknown> | null>(null);

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const cashierName = profile?.name ?? user?.displayName ?? profile?.businessName ?? 'Guichetier';
    const txnCashierFilter =
        resolveEffectiveMfRole(profile ?? undefined) === 'mf_teller' ? user?.uid : undefined;

    const cashierUid = user?.uid ?? '';
    const brandSource =
        brandingProfileForMicrofinanceStaff(
            profile ?? undefined,
            institutionMerchant as Parameters<typeof brandingProfileForMicrofinanceStaff>[1],
        ) ?? profile;
    const printBranding = buildMfInstitutionBranding(
        brandSource ?? undefined,
        user,
        (brandSource as { agencyAddress?: string })?.agencyAddress ?? '',
    );

    useEffect(() => {
        if (!institutionId || !planOk) return;
        const u1 = subscribeMembers(institutionId, setMembers);
        const u2 = subscribeAccounts(institutionId, setAccounts);
        const u3 = subscribeTransactions(institutionId, setTransactions, undefined, txnCashierFilter);
        const u4 = subscribeActiveTellerSession(institutionId, cashierUid, setActiveTellerSession);
        return () => { u1(); u2(); u3(); u4(); };
    }, [institutionId, planOk, txnCashierFilter, cashierUid]);

    const handleSelectMember = useCallback((m: MFMember) => {
        setSelectedMember(m);
        setSelectedAccount(null);
        setTxnType(null);
    }, []);

    useEffect(() => {
        const t = memberSearch.trim();
        if (!institutionId || !t.startsWith('BIZAFLOW_MF|')) return;
        const parsed = parseMemberQrPayload(t);
        if (!parsed || parsed.institutionId !== institutionId) return;
        const m = members.find((x) => x.id === parsed.memberId);
        if (m) {
            handleSelectMember(m);
            setMemberSearch('');
        }
    }, [memberSearch, members, institutionId, handleSelectMember]);

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Wallet className="h-8 w-8 text-violet-400 animate-pulse" />
            </div>
        );
    }

    const filteredMembers = members.filter(m =>
        m.status === 'active' && (
            m.fullName.toLowerCase().includes(memberSearch.toLowerCase()) ||
            m.memberNumber.toLowerCase().includes(memberSearch.toLowerCase()) ||
            m.phone.includes(memberSearch)
        )
    );

    const memberAccounts = selectedMember
        ? accounts.filter(a => a.memberId === selectedMember.id && a.status === 'active')
        : [];

    if (!planOk) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    return (
        <div className="space-y-6 p-6">
            <div className="flex items-center gap-3">
                <Wallet className="h-5 w-5 text-violet-400" />
                <div>
                    <h1 className="text-lg font-bold text-white">Guichet — Dépôts & Retraits</h1>
                    <p className="text-xs text-gray-400">Interface sécurisée — double validation ≥ ${MF_LARGE_AMOUNT_THRESHOLD}</p>
                </div>
            </div>

            {/* Tabs */}
            <div className="flex border-b border-white/10">
                {(['operation', 'history'] as const).map(t => (
                    <button key={t} onClick={() => setTab(t)}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition ${
                            tab === t ? 'border-violet-400 text-violet-400' : 'border-transparent text-gray-400 hover:text-white'
                        }`}>
                        {t === 'operation' ? 'Nouvelle opération' : 'Historique'}
                    </button>
                ))}
            </div>

            {tab === 'operation' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Left: member search */}
                    <div className="space-y-4">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                            <input
                                value={memberSearch}
                                onChange={e => setMemberSearch(e.target.value)}
                                placeholder="Nom, n° membre, téléphone ou coller le QR (BIZAFLOW_MF|…)"
                                className="w-full pl-9 pr-4 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm focus:outline-none focus:border-violet-400"
                            />
                        </div>
                        <div className="space-y-2 max-h-80 overflow-y-auto">
                            {filteredMembers.slice(0, 20).map(m => (
                                <button
                                    key={m.id}
                                    onClick={() => handleSelectMember(m)}
                                    className={`w-full text-left p-3 rounded-xl border transition ${
                                        selectedMember?.id === m.id
                                            ? 'border-violet-400/50 bg-violet-400/5'
                                            : 'border-white/5 bg-white/3 hover:bg-white/5'
                                    }`}
                                >
                                    <p className="text-white text-sm font-medium">{m.fullName}</p>
                                    <p className="text-xs text-gray-400">{m.memberNumber} · {m.phone}</p>
                                </button>
                            ))}
                            {filteredMembers.length === 0 && memberSearch && (
                                <p className="text-center text-gray-500 text-sm py-4">Aucun résultat.</p>
                            )}
                        </div>
                    </div>

                    {/* Right: accounts + actions */}
                    <div>
                        {!selectedMember ? (
                            <div className="flex flex-col items-center justify-center h-48 text-gray-500 text-sm">
                                <Wallet className="h-10 w-10 mb-2 opacity-30" />
                                Sélectionnez un membre
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <p className="text-sm text-gray-400">
                                        Comptes de <span className="text-white font-medium">{selectedMember.fullName}</span>
                                    </p>
                                    {memberAccounts.length >= 2 && (
                                        <button
                                            onClick={() => setShowTransfer(true)}
                                            className="flex items-center gap-1 px-3 py-1.5 bg-blue-600/20 border border-blue-500/30 text-blue-400 text-xs rounded-lg hover:bg-blue-600/30 transition"
                                        >
                                            <ArrowLeftRight className="h-3 w-3" /> Virement interne
                                        </button>
                                    )}
                                </div>

                                {memberAccounts.length === 0 ? (
                                    <p className="text-gray-500 text-sm">Aucun compte actif.</p>
                                ) : memberAccounts.map(acc => (
                                    <div
                                        key={acc.id}
                                        className={`p-4 rounded-xl border transition cursor-pointer ${
                                            selectedAccount?.id === acc.id
                                                ? 'border-violet-400/50 bg-violet-400/5'
                                                : 'border-white/5 bg-white/3 hover:bg-white/5'
                                        }`}
                                        onClick={() => { setSelectedAccount(acc); setTxnType(null); }}
                                    >
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <p className="text-white text-sm font-medium">{MF_ACCOUNT_TYPE_LABELS[acc.type]}</p>
                                                <p className="text-xs text-gray-400 font-mono">{acc.accountNumber}</p>
                                            </div>
                                            <p className="text-emerald-400 font-bold text-lg">{fmt(acc.balance)}</p>
                                        </div>
                                        {selectedAccount?.id === acc.id && (
                                            <div className="mt-3 grid grid-cols-2 gap-2">
                                                <button
                                                    onClick={e => { e.stopPropagation(); setTxnType('deposit'); }}
                                                    className="flex items-center justify-center gap-1 py-2 bg-emerald-600/20 border border-emerald-500/30 text-emerald-400 text-xs rounded-lg hover:bg-emerald-600/30"
                                                >
                                                    <ArrowDownLeft className="h-3 w-3" /> Dépôt
                                                </button>
                                                <button
                                                    onClick={e => { e.stopPropagation(); setTxnType('withdrawal'); }}
                                                    className="flex items-center justify-center gap-1 py-2 bg-orange-600/20 border border-orange-500/30 text-orange-400 text-xs rounded-lg hover:bg-orange-600/30"
                                                >
                                                    <ArrowUpRight className="h-3 w-3" /> Retrait
                                                </button>
                                                {/* Relevé de compte */}
                                                <div className="col-span-2 flex items-center gap-2 pt-1 border-t border-white/5">
                                                    <Calendar className="h-3 w-3 text-gray-400 shrink-0" />
                                                    <input type="date" value={stmtFrom} onChange={e => setStmtFrom(e.target.value)}
                                                        className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-white text-[10px]" />
                                                    <span className="text-gray-500 text-[10px]">→</span>
                                                    <input type="date" value={stmtTo} onChange={e => setStmtTo(e.target.value)}
                                                        className="flex-1 bg-white/5 border border-white/10 rounded px-2 py-1 text-white text-[10px]" />
                                                    <button
                                                        onClick={async e => {
                                                            e.stopPropagation();
                                                            setGeneratingStmtFor(acc.id ?? null);
                                                            try {
                                                                const accTxns = transactions.filter(t => t.accountId === acc.id);
                                                                const memberObj = members.find(m => m.id === acc.memberId);
                                                                if (!memberObj) return;
                                                                await downloadAccountStatementPDF(
                                                                    acc, memberObj, accTxns,
                                                                    new Date(stmtFrom), new Date(stmtTo + 'T23:59:59'),
                                                                    printBranding,
                                                                );
                                                            } finally { setGeneratingStmtFor(null); }
                                                        }}
                                                        disabled={generatingStmtFor === acc.id}
                                                        className="flex items-center gap-1 px-2 py-1 bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 rounded text-[10px] hover:bg-indigo-600/30 disabled:opacity-50 shrink-0"
                                                    >
                                                        <FileText className="h-2.5 w-2.5" />
                                                        {generatingStmtFor === acc.id ? '...' : 'Relevé'}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            ) : (
                /* History tab */
                <div className="rounded-xl border border-white/10 overflow-hidden">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-white/10 text-gray-400 text-xs uppercase">
                                <th className="px-4 py-3 text-left">Référence</th>
                                <th className="px-4 py-3 text-left">Membre</th>
                                <th className="px-4 py-3 text-left">Type</th>
                                <th className="px-4 py-3 text-right">Montant</th>
                                <th className="px-4 py-3 text-right">Solde après</th>
                                <th className="px-4 py-3 text-left">Date</th>
                                <th className="px-4 py-3 text-left">Caissier</th>
                                <th className="px-4 py-3 text-center">Reçu</th>
                            </tr>
                        </thead>
                        <tbody>
                            {transactions.slice(0, 50).map(t => (
                                <tr key={t.id} className="border-b border-white/5 hover:bg-white/3 transition">
                                    <td className="px-4 py-3 font-mono text-xs text-violet-400">{t.reference}</td>
                                    <td className="px-4 py-3 text-gray-300">{t.memberName}</td>
                                    <td className="px-4 py-3">
                                        <span className={`text-xs px-2 py-0.5 rounded-full border ${
                                            t.type === 'deposit' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                                            t.type === 'withdrawal' ? 'bg-orange-500/10 text-orange-400 border-orange-500/20' :
                                            t.type === 'loan_disbursement' ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' :
                                            t.type === 'loan_repayment' ? 'bg-violet-500/10 text-violet-400 border-violet-500/20' :
                                            'bg-gray-500/10 text-gray-400 border-gray-500/20'
                                        }`}>
                                            {t.type === 'deposit' ? 'Dépôt' :
                                             t.type === 'withdrawal' ? 'Retrait' :
                                             t.type === 'loan_disbursement' ? 'Décaissement' :
                                             t.type === 'loan_repayment' ? 'Remboursement' :
                                             t.type === 'interest_credit' ? 'Intérêts' : t.type}
                                        </span>
                                    </td>
                                    <td className={`px-4 py-3 text-right font-medium ${
                                        t.type === 'deposit' || t.type === 'loan_disbursement' ? 'text-emerald-400' : 'text-orange-400'
                                    }`}>
                                        {t.type === 'deposit' || t.type === 'loan_disbursement' || t.type === 'interest_credit' ? '+' : '-'}
                                        {fmt(t.amount)}
                                    </td>
                                    <td className="px-4 py-3 text-right text-gray-300">{fmt(t.balanceAfter)}</td>
                                    <td className="px-4 py-3 text-gray-400 text-xs">{fmtTxnDate(t.timestamp)}</td>
                                    <td className="px-4 py-3 text-gray-400 text-xs">{t.cashierName}</td>
                                    <td className="px-4 py-3 text-center">
                                        <button
                                            onClick={async () => {
                                                const accObj = accounts.find(a => a.id === t.accountId);
                                                if (!accObj) return;
                                                await printTransactionReceipt(t, printBranding, accObj.type);
                                            }}
                                            className="p-1.5 text-gray-400 hover:text-indigo-400 hover:bg-indigo-400/10 rounded-lg transition"
                                            title="Imprimer le reçu"
                                        >
                                            <Printer className="h-3.5 w-3.5" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {transactions.length === 0 && (
                                <tr>
                                    <td colSpan={8} className="px-4 py-12 text-center text-gray-500 text-sm">
                                        Aucune transaction enregistrée.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {txnType && selectedAccount && selectedMember && (
                <TxnModal
                    type={txnType}
                    account={selectedAccount}
                    member={selectedMember}
                    cashierId={user?.uid ?? ''}
                    cashierName={cashierName}
                    printBranding={printBranding}
                    tellerSessionId={activeTellerSession?.id}
                    onClose={() => setTxnType(null)}
                    onDone={() => setTxnType(null)}
                />
            )}
            {showTransfer && selectedMember && (
                <InternalTransferModal
                    member={selectedMember}
                    accounts={memberAccounts}
                    cashierId={user?.uid ?? ''}
                    cashierName={cashierName}
                    tellerSessionId={activeTellerSession?.id}
                    onClose={() => setShowTransfer(false)}
                    onDone={() => setShowTransfer(false)}
                />
            )}
        </div>
    );
}
