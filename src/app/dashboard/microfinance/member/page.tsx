'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
    collection,
    query,
    where,
    orderBy,
    limit,
    onSnapshot,
    getDocs,
    doc,
} from 'firebase/firestore';
import {
    Bell,
    RefreshCw,
    ArrowLeftRight,
    CreditCard,
    History,
    Landmark,
    Lock,
    Shield,
    Fingerprint,
    Send,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { useExchangeRate } from '@/lib/exchange-rate-context';
import { isMicrofinanceMemberPortalUser } from '@/lib/microfinance-rbac';
import type { MFAccount, MFTransaction, MFLoan, MFAmortizationEntry } from '@/lib/microfinance-types';
import type { MFMemberNotification } from '@/lib/microfinance-types';
import {
    mfPortalPinStatusGet,
    mfPortalSetPin,
    mfPortalExchange,
    mfPortalTransferBetweenAccounts,
    mfPortalMarkNotificationsRead,
    mfPortalWalletsReconcile,
    mfPortalFcmToken,
    formatMfApiUserMessage,
} from '@/lib/microfinance-server';
import { MfApiError } from '@/lib/microfinance-api-error';
import LanguageSelector from '@/components/LanguageSelector';
import CurrencyConverter from '@/components/dashboard/microfinance/CurrencyConverter';
import PromoCarousel from '@/components/dashboard/microfinance/PromoCarousel';
import ExternalTransfer from '@/components/dashboard/microfinance/ExternalTransfer';
import { registerMfPortalPushToken } from '@/lib/mf-portal-push';
import { useTranslation } from '@/lib/i18n-context';

function fmtUsd(n: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

function fmtTs(t: unknown): string {
    if (t && typeof t === 'object' && 'toDate' in t && typeof (t as { toDate: () => Date }).toDate === 'function') {
        return (t as { toDate: () => Date }).toDate().toLocaleString('fr-FR');
    }
    return '—';
}

function fmtTxnPrimary(t: MFTransaction): string {
    const c = (t.currency ?? 'USD').toUpperCase();
    const amt = t.amount;
    if (c === 'USD') return fmtUsd(amt);
    return `${amt.toLocaleString('fr-FR')} ${c}`;
}

export default function MicrofinanceMemberPortalPage() {
    const { t } = useTranslation();
    const { user, profile } = useAuth();
    const { settings, localUnitsPerUsd, localCurrencyCode } = useExchangeRate();

    const institutionId = profile?.merchantId ?? '';
    const memberId = profile?.mfPortalMemberId ?? '';

    const [memberName, setMemberName] = useState('');
    const [accounts, setAccounts] = useState<MFAccount[]>([]);
    const [txns, setTxns] = useState<MFTransaction[]>([]);
    const [loans, setLoans] = useState<MFLoan[]>([]);
    const [schedules, setSchedules] = useState<Record<string, MFAmortizationEntry[]>>({});
    const [notifications, setNotifications] = useState<(MFMemberNotification & { id: string })[]>([]);
    const [pinSet, setPinSet] = useState<boolean | null>(null);
    const [tab, setTab] = useState<
        'overview' | 'history' | 'loans' | 'fx' | 'transfer' | 'external' | 'security'
    >('overview');
    const [showNotif, setShowNotif] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [walletBalances, setWalletBalances] = useState<Partial<Record<'USD' | 'CDF' | 'RWF', number>>>(
        {},
    );
    const [historyCurrency, setHistoryCurrency] = useState<'ALL' | 'USD' | 'CDF' | 'RWF'>('ALL');
    const pushRegisterTried = useRef(false);

    const [pinNew, setPinNew] = useState('');
    const [pinCurrent, setPinCurrent] = useState('');
    const [fxAccountId, setFxAccountId] = useState('');
    const [fxDirection, setFxDirection] = useState<'usd_to_local' | 'local_to_usd'>('usd_to_local');
    const [fxAmount, setFxAmount] = useState('');
    const [fxPin, setFxPin] = useState('');

    const [tfFrom, setTfFrom] = useState('');
    const [tfTo, setTfTo] = useState('');
    const [tfAmount, setTfAmount] = useState('');
    const [tfPin, setTfPin] = useState('');

    const isPortal = isMicrofinanceMemberPortalUser(profile ?? undefined);
    const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

    const filteredTxns = useMemo(() => {
        if (historyCurrency === 'ALL') return txns;
        return txns.filter(
            (t) => (t.currency ?? 'USD').toUpperCase() === historyCurrency,
        );
    }, [txns, historyCurrency]);

    const refreshPinStatus = useCallback(async () => {
        if (!isPortal || !user) return;
        try {
            const r = await mfPortalPinStatusGet();
            setPinSet(r.pinSet);
        } catch {
            setPinSet(false);
        }
    }, [isPortal, user]);

    useEffect(() => {
        void refreshPinStatus();
    }, [refreshPinStatus]);

    useEffect(() => {
        if (!isPortal || !institutionId || !memberId || !db) return;
        void mfPortalWalletsReconcile().catch(() => {});
    }, [isPortal, institutionId, memberId, db]);

    useEffect(() => {
        if (!isPortal || !memberId || !db) return;
        const wCol = collection(doc(db, 'mf_members', memberId), 'wallets');
        const unsub = onSnapshot(wCol, (snap) => {
            const next: Partial<Record<'USD' | 'CDF' | 'RWF', number>> = {};
            snap.forEach((d) => {
                const id = d.id;
                if (id === 'USD' || id === 'CDF' || id === 'RWF') {
                    next[id] = Number((d.data() as { balance?: number }).balance) || 0;
                }
            });
            setWalletBalances(next);
        });
        return () => unsub();
    }, [isPortal, memberId, db]);

    useEffect(() => {
        if (!isPortal || !user || pushRegisterTried.current) return;
        pushRegisterTried.current = true;
        void registerMfPortalPushToken((t) => mfPortalFcmToken(t));
    }, [isPortal, user]);

    useEffect(() => {
        if (!isPortal || !institutionId || !memberId) return;
        const unsubMem = onSnapshot(doc(db, 'mf_members', memberId), (snap) => {
            if (snap.exists()) {
                const m = snap.data() as { fullName?: string };
                setMemberName(m.fullName ?? '');
            }
        });
        const qAcc = query(
            collection(db, 'mf_accounts'),
            where('institutionId', '==', institutionId),
            where('memberId', '==', memberId),
        );
        const unsubAcc = onSnapshot(qAcc, (snap) => {
            setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MFAccount));
        });
        const qTx = query(
            collection(db, 'mf_transactions'),
            where('institutionId', '==', institutionId),
            where('memberId', '==', memberId),
            orderBy('timestamp', 'desc'),
            limit(80),
        );
        const unsubTx = onSnapshot(qTx, (snap) => {
            setTxns(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MFTransaction));
        });
        const qLoans = query(
            collection(db, 'mf_loans'),
            where('institutionId', '==', institutionId),
            where('memberId', '==', memberId),
            orderBy('createdAt', 'desc'),
            limit(24),
        );
        const unsubLoans = onSnapshot(qLoans, (snap) => {
            setLoans(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MFLoan));
        });
        const qNotif = query(
            collection(db, 'mf_member_notifications'),
            where('institutionId', '==', institutionId),
            where('memberId', '==', memberId),
            orderBy('createdAt', 'desc'),
            limit(50),
        );
        const unsubNotif = onSnapshot(qNotif, (snap) => {
            setNotifications(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MFMemberNotification & { id: string }));
        });
        return () => {
            unsubMem();
            unsubAcc();
            unsubTx();
            unsubLoans();
            unsubNotif();
        };
    }, [isPortal, institutionId, memberId]);

    useEffect(() => {
        if (!isPortal || !loans.length) return;
        let cancelled = false;
        (async () => {
            const next: Record<string, MFAmortizationEntry[]> = {};
            for (const l of loans) {
                if (!l.id) continue;
                if (!['active', 'disbursed'].includes(l.status)) continue;
                const sq = collection(db, 'mf_loans', l.id, 'schedule');
                const snap = await getDocs(sq);
                if (cancelled) return;
                next[l.id] = snap.docs.map((d) => d.data() as MFAmortizationEntry);
            }
            if (!cancelled) setSchedules(next);
        })();
        return () => {
            cancelled = true;
        };
    }, [isPortal, loans]);

    useEffect(() => {
        if (accounts.length && !fxAccountId) {
            const first = accounts.find((a) => a.status === 'active');
            if (first?.id) setFxAccountId(first.id);
        }
    }, [accounts, fxAccountId]);

    const totalUsd = useMemo(
        () => accounts.filter((a) => a.status === 'active').reduce((s, a) => s + a.balance, 0),
        [accounts],
    );
    const totalLocal = useMemo(
        () => accounts.filter((a) => a.status === 'active').reduce((s, a) => s + (a.localBalance ?? 0), 0),
        [accounts],
    );

    const handleSavePin = async (e: React.FormEvent) => {
        e.preventDefault();
        setMsg(null);
        setBusy(true);
        try {
            await mfPortalSetPin({
                action: pinSet ? 'change' : 'set',
                pin: pinNew,
                ...(pinSet ? { currentPin: pinCurrent } : {}),
            });
            setMsg({ type: 'ok', text: pinSet ? 'Code PIN modifié.' : 'Code PIN enregistré.' });
            setPinNew('');
            setPinCurrent('');
            await refreshPinStatus();
        } catch (er) {
            setMsg({
                type: 'err',
                text: er instanceof MfApiError ? formatMfApiUserMessage(er, t) : 'Échec enregistrement PIN.',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleFx = async (e: React.FormEvent) => {
        e.preventDefault();
        setMsg(null);
        const amt = parseFloat(fxAmount);
        if (!fxAccountId || !amt || amt <= 0) {
            setMsg({ type: 'err', text: 'Montant ou compte invalide.' });
            return;
        }
        setBusy(true);
        try {
            await mfPortalExchange({
                accountId: fxAccountId,
                direction: fxDirection,
                amount: fxDirection === 'local_to_usd' ? Math.round(amt) : amt,
                pin: fxPin,
            });
            setMsg({ type: 'ok', text: 'Change effectué.' });
            setFxPin('');
            setFxAmount('');
        } catch (er) {
            setMsg({
                type: 'err',
                text: er instanceof MfApiError ? formatMfApiUserMessage(er, t) : 'Échec du change.',
            });
        } finally {
            setBusy(false);
        }
    };

    const handleTf = async (e: React.FormEvent) => {
        e.preventDefault();
        setMsg(null);
        const amt = parseFloat(tfAmount);
        if (!tfFrom || !tfTo || tfFrom === tfTo || !amt || amt <= 0) {
            setMsg({ type: 'err', text: 'Comptes ou montant invalides.' });
            return;
        }
        setBusy(true);
        try {
            await mfPortalTransferBetweenAccounts({
                fromAccountId: tfFrom,
                toAccountId: tfTo,
                amount: amt,
                pin: tfPin,
            });
            setMsg({ type: 'ok', text: 'Transfert effectué.' });
            setTfPin('');
            setTfAmount('');
        } catch (er) {
            setMsg({
                type: 'err',
                text: er instanceof MfApiError ? formatMfApiUserMessage(er, t) : 'Échec du transfert.',
            });
        } finally {
            setBusy(false);
        }
    };

    const markNotifRead = async (ids: string[]) => {
        if (!ids.length) return;
        try {
            await mfPortalMarkNotificationsRead(ids);
        } catch {
            /* ignore */
        }
    };

    if (!user || !profile) {
        return (
            <div className="min-h-[40vh] flex items-center justify-center text-slate-400 text-sm">
                Chargement…
            </div>
        );
    }

    if (!isPortal) {
        return (
            <div className="p-8 max-w-lg mx-auto text-center text-slate-300">
                <p className="text-lg font-semibold text-white mb-2">Accès réservé</p>
                <p className="text-sm text-slate-400 mb-6">
                    Ce compte n&apos;est pas configuré comme portail membre microfinance. Contactez votre agence.
                </p>
                <Link href="/dashboard" className="text-emerald-400 hover:underline text-sm">
                    Retour
                </Link>
            </div>
        );
    }

    return (
        <div className="min-h-full bg-gradient-to-b from-slate-950 to-slate-900 text-slate-100 pb-16">
            <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/90 backdrop-blur-md px-4 py-3 flex flex-wrap items-center gap-3 justify-between">
                <div>
                    <h1 className="text-lg font-bold text-white tracking-tight">Mon espace microfinance</h1>
                    <p className="text-xs text-slate-500">
                        {memberName || 'Membre'} · {institutionId.slice(0, 8)}…
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <LanguageSelector />
                    <button
                        type="button"
                        onClick={() => setShowNotif((v) => !v)}
                        className="relative p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10"
                        aria-label="Notifications"
                    >
                        <Bell className="w-5 h-5 text-slate-300" />
                        {unreadCount > 0 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-[10px] font-bold flex items-center justify-center">
                                {unreadCount > 9 ? '9+' : unreadCount}
                            </span>
                        )}
                    </button>
                </div>
            </header>

            {showNotif && (
                <div className="fixed inset-0 z-40 bg-black/60 flex justify-end" onClick={() => setShowNotif(false)}>
                    <div
                        className="w-full max-w-md h-full bg-slate-900 border-l border-white/10 p-4 overflow-y-auto shadow-xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="font-semibold text-white">Alertes</h2>
                            <button
                                type="button"
                                className="text-xs text-emerald-400"
                                onClick={() => {
                                    const unread = notifications.filter((n) => !n.read).map((n) => n.id);
                                    void markNotifRead(unread);
                                }}
                            >
                                Tout marquer lu
                            </button>
                        </div>
                        <ul className="space-y-2">
                            {notifications.length === 0 ? (
                                <li className="text-sm text-slate-500">Aucune alerte.</li>
                            ) : (
                                notifications.map((n) => (
                                    <li
                                        key={n.id}
                                        className={`rounded-xl border p-3 text-sm ${
                                            n.read ? 'border-white/5 bg-white/[0.02]' : 'border-emerald-500/30 bg-emerald-500/5'
                                        }`}
                                    >
                                        <p className="font-medium text-white">{n.title}</p>
                                        <p className="text-slate-400 text-xs mt-1">{n.body}</p>
                                        <p className="text-[10px] text-slate-600 mt-2">{fmtTs(n.createdAt)}</p>
                                        {!n.read && (
                                            <button
                                                type="button"
                                                className="mt-2 text-xs text-emerald-400"
                                                onClick={() => void markNotifRead([n.id])}
                                            >
                                                Marquer lu
                                            </button>
                                        )}
                                    </li>
                                ))
                            )}
                        </ul>
                    </div>
                </div>
            )}

            <div className="px-4 pt-4 flex gap-1 flex-wrap">
                {(
                    [
                        ['overview', 'Synthèse', Landmark],
                        ['history', 'Mouvements', History],
                        ['loans', 'Crédits', CreditCard],
                        ['fx', 'Change', ArrowLeftRight],
                        ['transfer', 'Transfert', RefreshCw],
                        ['external', 'Externe', Send],
                        ['security', 'Sécurité', Lock],
                    ] as const
                ).map(([k, label, Icon]) => (
                    <button
                        key={k}
                        type="button"
                        onClick={() => setTab(k)}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                            tab === k
                                ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-500/40'
                                : 'bg-white/5 text-slate-400 border border-transparent hover:bg-white/10'
                        }`}
                    >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                    </button>
                ))}
            </div>

            <div className="px-4 py-4 max-w-3xl mx-auto space-y-4">
                {msg && (
                    <div
                        className={`rounded-xl px-4 py-3 text-sm ${
                            msg.type === 'ok'
                                ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/25'
                                : 'bg-rose-500/15 text-rose-200 border border-rose-500/25'
                        }`}
                    >
                        {msg.text}
                    </div>
                )}

                {tab === 'overview' && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                                <p className="text-xs text-slate-500 uppercase tracking-wide">Solde total USD</p>
                                <p className="text-2xl font-bold text-white mt-1">{fmtUsd(totalUsd)}</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                                <p className="text-xs text-slate-500 uppercase tracking-wide">
                                    Portefeuille {localCurrencyCode}
                                </p>
                                <p className="text-2xl font-bold text-emerald-300 mt-1">
                                    {Math.round(totalLocal).toLocaleString('fr-FR')} {localCurrencyCode}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-2">
                                    Taux agence : 1 USD = {localUnitsPerUsd.toLocaleString('fr-FR')} {localCurrencyCode}
                                    {settings.countryLabel ? ` (${settings.countryLabel})` : ''}
                                </p>
                            </div>
                        </div>
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                            <p className="text-xs text-slate-500 uppercase tracking-wide">
                                Portefeuilles multi-devises (USD / CDF / RWF)
                            </p>
                            <div className="mt-3 flex flex-wrap gap-6 text-sm">
                                <span className="text-slate-400">
                                    USD{' '}
                                    <strong className="text-white font-mono">
                                        {fmtUsd(walletBalances.USD ?? 0)}
                                    </strong>
                                </span>
                                <span className="text-slate-400">
                                    CDF{' '}
                                    <strong className="text-emerald-300 font-mono">
                                        {(walletBalances.CDF ?? 0).toLocaleString('fr-FR')}
                                    </strong>
                                </span>
                                <span className="text-slate-400">
                                    RWF{' '}
                                    <strong className="text-emerald-300 font-mono">
                                        {(walletBalances.RWF ?? 0).toLocaleString('fr-FR')}
                                    </strong>
                                </span>
                            </div>
                        </div>
                        <div className="rounded-2xl border border-white/10 overflow-hidden">
                            <p className="px-4 py-3 text-sm font-medium text-slate-300 border-b border-white/5">
                                Comptes
                            </p>
                            <ul className="divide-y divide-white/5">
                                {accounts.map((a) => (
                                    <li key={a.id} className="px-4 py-3 flex justify-between gap-2 text-sm">
                                        <span className="text-slate-300">{a.accountNumber}</span>
                                        <span className="text-white font-mono">{fmtUsd(a.balance)}</span>
                                        <span className="text-emerald-400/90 font-mono text-xs">
                                            {(a.localBalance ?? 0).toLocaleString('fr-FR')} {localCurrencyCode}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                {tab === 'history' && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="text-xs text-slate-500">Filtrer par devise</label>
                            <select
                                value={historyCurrency}
                                onChange={(e) =>
                                    setHistoryCurrency(e.target.value as typeof historyCurrency)
                                }
                                className="rounded-lg bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                            >
                                <option value="ALL">Toutes</option>
                                <option value="USD">USD</option>
                                <option value="CDF">CDF</option>
                                <option value="RWF">RWF</option>
                            </select>
                            <span className="text-[11px] text-slate-600">
                                {filteredTxns.length} / {txns.length}
                            </span>
                        </div>
                        <div className="rounded-2xl border border-white/10 overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-xs text-slate-500 border-b border-white/10">
                                        <th className="p-3">Date</th>
                                        <th className="p-3">Type</th>
                                        <th className="p-3">Montant</th>
                                        <th className="p-3">Solde après (compte USD)</th>
                                        <th className="p-3">Réf.</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredTxns.map((t) => (
                                        <tr key={t.id} className="border-b border-white/5 hover:bg-white/[0.02]">
                                            <td className="p-3 text-slate-400 whitespace-nowrap">
                                                {fmtTs(t.timestamp)}
                                            </td>
                                            <td className="p-3 text-slate-300">{t.type}</td>
                                            <td className="p-3">
                                                <div className="font-mono text-white">{fmtTxnPrimary(t)}</div>
                                                {t.counterCurrency != null &&
                                                    t.counterAmount != null && (
                                                        <div className="text-[11px] text-slate-500 mt-0.5">
                                                            ↔{' '}
                                                            {t.counterAmount.toLocaleString('fr-FR')}{' '}
                                                            {t.counterCurrency}
                                                        </div>
                                                    )}
                                            </td>
                                            <td className="p-3 font-mono text-slate-400">
                                                {fmtUsd(t.balanceAfter)}
                                            </td>
                                            <td className="p-3 text-xs text-slate-500 font-mono">
                                                {t.reference}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {tab === 'loans' && (
                    <div className="space-y-6">
                        {loans.length === 0 ? (
                            <p className="text-slate-500 text-sm">Aucun dossier crédit.</p>
                        ) : (
                            loans.map((loan) => (
                                <div key={loan.id} className="rounded-2xl border border-white/10 p-4 space-y-3">
                                    <div className="flex flex-wrap justify-between gap-2">
                                        <div>
                                            <p className="font-semibold text-white">{loan.loanNumber}</p>
                                            <p className="text-xs text-slate-500">{loan.status}</p>
                                        </div>
                                        <div className="text-right text-sm">
                                            <p className="text-white font-mono">{fmtUsd(loan.amount)}</p>
                                            <p className="text-slate-500">
                                                Reste {fmtUsd(loan.remainingBalance)}
                                            </p>
                                        </div>
                                    </div>
                                    {loan.id && schedules[loan.id]?.length ? (
                                        <div className="overflow-x-auto max-h-64 overflow-y-auto rounded-lg border border-white/5">
                                            <table className="w-full text-xs">
                                                <thead className="sticky top-0 bg-slate-900">
                                                    <tr className="text-slate-500 text-left">
                                                        <th className="p-2">#</th>
                                                        <th className="p-2">Date</th>
                                                        <th className="p-2">Capital</th>
                                                        <th className="p-2">Intérêt</th>
                                                        <th className="p-2">Total</th>
                                                        <th className="p-2">Statut</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {schedules[loan.id!].map((row) => (
                                                        <tr key={row.period} className="border-t border-white/5">
                                                            <td className="p-2">{row.period}</td>
                                                            <td className="p-2">{row.paymentDate}</td>
                                                            <td className="p-2 font-mono">{fmtUsd(row.principal)}</td>
                                                            <td className="p-2 font-mono">{fmtUsd(row.interest)}</td>
                                                            <td className="p-2 font-mono">{fmtUsd(row.totalPayment)}</td>
                                                            <td className="p-2">{row.status}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <p className="text-xs text-slate-600">Échéancier disponible après décaissement.</p>
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                )}

                {tab === 'fx' && (
                    <div className="space-y-6">
                    <form onSubmit={handleFx} className="rounded-2xl border border-white/10 p-5 space-y-4 max-w-md">
                        <p className="text-sm text-slate-400">
                            Convertissez entre USD et {localCurrencyCode} au taux de l&apos;agence (
                            {localUnitsPerUsd} {localCurrencyCode} / USD).
                        </p>
                        <label className="block text-xs text-slate-500">Compte</label>
                        <select
                            value={fxAccountId}
                            onChange={(e) => setFxAccountId(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                        >
                            {accounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.accountNumber} — {fmtUsd(a.balance)} +{' '}
                                    {(a.localBalance ?? 0).toLocaleString('fr-FR')} {localCurrencyCode}
                                </option>
                            ))}
                        </select>
                        <label className="block text-xs text-slate-500">Sens</label>
                        <select
                            value={fxDirection}
                            onChange={(e) =>
                                setFxDirection(e.target.value as 'usd_to_local' | 'local_to_usd')
                            }
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                        >
                            <option value="usd_to_local">USD → {localCurrencyCode}</option>
                            <option value="local_to_usd">{localCurrencyCode} → USD</option>
                        </select>
                        <label className="block text-xs text-slate-500">
                            Montant ({fxDirection === 'usd_to_local' ? 'USD' : localCurrencyCode})
                        </label>
                        <input
                            type="number"
                            step={fxDirection === 'usd_to_local' ? '0.01' : '1'}
                            min={0}
                            value={fxAmount}
                            onChange={(e) => setFxAmount(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                        />
                        <label className="block text-xs text-slate-500">Code PIN</label>
                        <input
                            type="password"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            value={fxPin}
                            onChange={(e) => setFxPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm tracking-widest"
                            placeholder="••••"
                        />
                        <button
                            type="submit"
                            disabled={busy || pinSet === false}
                            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-40"
                        >
                            Confirmer le change
                        </button>
                        {pinSet === false && (
                            <p className="text-xs text-amber-400">Définissez d&apos;abord un PIN (onglet Sécurité).</p>
                        )}
                    </form>
                    <CurrencyConverter
                        accounts={accounts}
                        walletBalances={walletBalances}
                        pinSet={pinSet}
                        busy={busy}
                        setBusy={setBusy}
                        onSuccess={(text) => setMsg({ type: 'ok', text })}
                        onError={(text) => setMsg({ type: 'err', text })}
                    />
                    </div>
                )}

                {tab === 'external' && (
                    <ExternalTransfer
                        pinSet={pinSet}
                        busy={busy}
                        setBusy={setBusy}
                        onSuccess={(text) => setMsg({ type: 'ok', text })}
                        onError={(text) => setMsg({ type: 'err', text })}
                    />
                )}

                {tab === 'transfer' && (
                    <form onSubmit={handleTf} className="rounded-2xl border border-white/10 p-5 space-y-4 max-w-md">
                        <p className="text-sm text-slate-400">
                            Transfert USD entre vos comptes. Code PIN obligatoire.
                        </p>
                        <label className="block text-xs text-slate-500">Compte débit</label>
                        <select
                            value={tfFrom}
                            onChange={(e) => setTfFrom(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                        >
                            <option value="">—</option>
                            {accounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.accountNumber} ({fmtUsd(a.balance)})
                                </option>
                            ))}
                        </select>
                        <label className="block text-xs text-slate-500">Compte crédit</label>
                        <select
                            value={tfTo}
                            onChange={(e) => setTfTo(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                        >
                            <option value="">—</option>
                            {accounts.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.accountNumber} ({fmtUsd(a.balance)})
                                </option>
                            ))}
                        </select>
                        <label className="block text-xs text-slate-500">Montant USD</label>
                        <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={tfAmount}
                            onChange={(e) => setTfAmount(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                        />
                        <label className="block text-xs text-slate-500">Code PIN</label>
                        <input
                            type="password"
                            inputMode="numeric"
                            value={tfPin}
                            onChange={(e) => setTfPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm tracking-widest"
                        />
                        <button
                            type="submit"
                            disabled={busy || pinSet === false}
                            className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold disabled:opacity-40"
                        >
                            Confirmer le transfert
                        </button>
                    </form>
                )}

                {tab === 'security' && (
                    <div className="space-y-6 max-w-md">
                        <form onSubmit={handleSavePin} className="rounded-2xl border border-white/10 p-5 space-y-4">
                            <div className="flex items-center gap-2 text-white font-medium">
                                <Shield className="w-5 h-5 text-emerald-400" />
                                Code PIN (change & transferts)
                            </div>
                            {pinSet && (
                                <>
                                    <label className="block text-xs text-slate-500">PIN actuel</label>
                                    <input
                                        type="password"
                                        inputMode="numeric"
                                        value={pinCurrent}
                                        onChange={(e) =>
                                            setPinCurrent(e.target.value.replace(/\D/g, '').slice(0, 8))
                                        }
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                                    />
                                </>
                            )}
                            <label className="block text-xs text-slate-500">
                                {pinSet ? 'Nouveau PIN (4–8 chiffres)' : 'PIN (4–8 chiffres)'}
                            </label>
                            <input
                                type="password"
                                inputMode="numeric"
                                value={pinNew}
                                onChange={(e) => setPinNew(e.target.value.replace(/\D/g, '').slice(0, 8))}
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                            />
                            <button
                                type="submit"
                                disabled={busy}
                                className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold disabled:opacity-40"
                            >
                                {pinSet ? 'Modifier le PIN' : 'Enregistrer le PIN'}
                            </button>
                        </form>
                        <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 flex gap-3">
                            <Fingerprint className="w-8 h-8 text-slate-500 shrink-0" />
                            <div className="text-xs text-slate-500 leading-relaxed">
                                <p className="text-slate-400 font-medium mb-1">Biométrie</p>
                                Face ID / empreinte pourra être proposé via WebAuthn dans une prochaine version.
                                Pour l’instant, seul le code PIN sécurise vos opérations sensibles.
                            </div>
                        </div>
                        <p className="text-[11px] text-slate-600">
                            Langue des SMS : celle indiquée sur votre dossier membre (modifiable par l&apos;agence).
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
