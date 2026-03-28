'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { collection, query, where, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { FileSearch, Fingerprint, RefreshCw, ScrollText } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { db } from '@/lib/firebase';
import type { MFAuditLog, MFDoubleEntry, MFTransaction } from '@/lib/microfinance-types';
import { formatMicrofinanceAuditSentence } from '@/lib/microfinance-audit-narrative';
import {
    canViewMicrofinanceSecurityJournal,
    getMicrofinanceInstitutionId,
    isMicrofinancePlanUser,
} from '@/lib/microfinance-rbac';

const fmtTs = (ts: unknown) => {
    if (!ts) return '—';
    const d = (ts as { toDate?: () => Date }).toDate?.() ?? new Date(ts as string);
    return d.toLocaleString('fr-CD');
};

type AuditTab = 'actions' | 'journal' | 'transactions' | 'teller_audit';

export default function MicrofinanceAuditPage() {
    const { profile, loading: authLoading } = useAuth();
    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const showSecurityJournal = canViewMicrofinanceSecurityJournal(profile ?? undefined);

    const [tab, setTab] = useState<AuditTab>('journal');
    const [tabBoot, setTabBoot] = useState(false);
    const [entries, setEntries] = useState<(MFDoubleEntry & { id: string })[]>([]);
    const [txns, setTxns] = useState<(MFTransaction & { id: string })[]>([]);
    const [auditLogs, setAuditLogs] = useState<(MFAuditLog & { id: string })[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!planOk || tabBoot) return;
        setTab(showSecurityJournal ? 'actions' : 'journal');
        setTabBoot(true);
    }, [planOk, showSecurityJournal, tabBoot]);

    useEffect(() => {
        if (!institutionId || !planOk) return;
        setLoading(true);
        const qDe = query(
            collection(db, 'mf_double_entries'),
            where('institutionId', '==', institutionId),
            orderBy('date', 'desc'),
            limit(100)
        );
        const qTxn = query(
            collection(db, 'mf_transactions'),
            where('institutionId', '==', institutionId),
            orderBy('timestamp', 'desc'),
            limit(150)
        );
        const qAudit = query(
            collection(db, 'audit_logs'),
            where('institutionId', '==', institutionId),
            orderBy('occurredAt', 'desc'),
            limit(200)
        );
        const unsub1 = onSnapshot(
            qDe,
            (snap) => {
                setEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as MFDoubleEntry) })));
                setLoading(false);
            },
            () => setLoading(false)
        );
        const unsub2 = onSnapshot(
            qTxn,
            (snap) => {
                setTxns(snap.docs.map((d) => ({ id: d.id, ...(d.data() as MFTransaction) })));
            },
            () => {}
        );
        const unsub3 = onSnapshot(
            qAudit,
            (snap) => {
                setAuditLogs(
                    snap.docs.map((d) => ({ id: d.id, ...(d.data() as MFAuditLog) })).filter(
                        (row) => row.category === 'microfinance_teller',
                    ),
                );
            },
            () => {}
        );
        return () => {
            unsub1();
            unsub2();
            unsub3();
        };
    }, [institutionId, planOk]);

    const actionLines = useMemo(() => {
        return txns.map((t) => ({
            id: t.id,
            at: t.timestamp,
            text: formatMicrofinanceAuditSentence(t),
        }));
    }, [txns]);

    const tabs: { id: AuditTab; label: string; icon?: ReactNode }[] = useMemo(() => {
        const base: { id: AuditTab; label: string; icon?: ReactNode }[] = [];
        if (showSecurityJournal) {
            base.push({ id: 'actions', label: 'Journal des actions', icon: <ScrollText className="h-4 w-4" /> });
        }
        base.push({ id: 'journal', label: 'Grand livre (écritures)' });
        base.push({ id: 'transactions', label: 'Transactions brutes' });
        base.push({
            id: 'teller_audit',
            label: 'Audit guichet (IP)',
            icon: <Fingerprint className="h-4 w-4" />,
        });
        return base;
    }, [showSecurityJournal]);

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <RefreshCw className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    return (
        <div className="space-y-6 p-6">
            <div className="flex items-center gap-3">
                <FileSearch className="h-5 w-5 text-violet-400" />
                <div>
                    <h1 className="text-lg font-bold text-white">Journal & piste d&apos;audit</h1>
                    <p className="text-xs text-gray-400">
                        {showSecurityJournal
                            ? 'Vue « actions critiques » réservée à l’admin institution et à l’auditeur ; données issues des traces immuables.'
                            : 'Écritures et mouvements — lecture seule.'}
                    </p>
                </div>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-white/10 pb-2">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                            tab === t.id ? 'bg-violet-600 text-white' : 'text-gray-400 hover:bg-white/5'
                        }`}
                    >
                        {t.icon}
                        {t.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="flex justify-center py-16 text-gray-500 text-sm">Chargement…</div>
            ) : tab === 'actions' ? (
                <div className="rounded-xl border border-white/10 divide-y divide-white/5 max-w-4xl">
                    {actionLines.length === 0 ? (
                        <p className="p-8 text-center text-gray-500 text-sm">Aucune opération récente.</p>
                    ) : (
                        actionLines.map((line) => (
                            <div key={line.id} className="p-4 flex gap-4 hover:bg-white/[0.02]">
                                <span className="text-[10px] text-gray-500 whitespace-nowrap w-36 shrink-0">
                                    {fmtTs(line.at)}
                                </span>
                                <p className="text-sm text-gray-200 leading-relaxed">{line.text}</p>
                            </div>
                        ))
                    )}
                </div>
            ) : tab === 'teller_audit' ? (
                <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="w-full text-left text-sm text-gray-300">
                        <thead className="bg-white/5 text-[10px] uppercase tracking-wider text-gray-500">
                            <tr>
                                <th className="p-3">Date / heure</th>
                                <th className="p-3">Agent</th>
                                <th className="p-3 font-mono">IP</th>
                                <th className="p-3">Action</th>
                                <th className="p-3">Membre</th>
                                <th className="p-3">Montant</th>
                                <th className="p-3">Réf.</th>
                                <th className="p-3">Double signature</th>
                            </tr>
                        </thead>
                        <tbody>
                            {auditLogs.length === 0 ? (
                                <tr>
                                    <td colSpan={8} className="p-8 text-center text-gray-500">
                                        Aucune trace guichet (collection <code className="text-violet-400">audit_logs</code>
                                        , index institutionId + occurredAt).
                                    </td>
                                </tr>
                            ) : (
                                auditLogs.map((row) => (
                                    <tr key={row.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                                        <td className="p-3 whitespace-nowrap text-xs">{fmtTs(row.occurredAt)}</td>
                                        <td className="p-3 text-xs">{row.agentName ?? row.agentUid}</td>
                                        <td className="p-3 text-xs font-mono text-gray-400">{row.ip || '—'}</td>
                                        <td className="p-3">{row.action}</td>
                                        <td className="p-3 text-xs max-w-[140px] truncate" title={row.memberName ?? ''}>
                                            {row.memberName ?? '—'}
                                        </td>
                                        <td className="p-3">${row.amount?.toFixed(2)}</td>
                                        <td className="p-3 font-mono text-xs text-violet-300">{row.reference}</td>
                                        <td className="p-3 text-xs">
                                            {row.doubleSignatureRequired ? (
                                                <span className="text-amber-300">
                                                    Oui
                                                    {row.approverName ? ` · ${row.approverName}` : ''}
                                                </span>
                                            ) : (
                                                <span className="text-gray-500">Non</span>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            ) : tab === 'journal' ? (
                <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="w-full text-left text-sm text-gray-300">
                        <thead className="bg-white/5 text-[10px] uppercase tracking-wider text-gray-500">
                            <tr>
                                <th className="p-3">Date</th>
                                <th className="p-3">Réf.</th>
                                <th className="p-3">Description</th>
                                <th className="p-3">Lignes</th>
                                <th className="p-3">Créé</th>
                            </tr>
                        </thead>
                        <tbody>
                            {entries.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-gray-500">
                                        Aucune écriture (index institutionId + date).
                                    </td>
                                </tr>
                            ) : (
                                entries.map((e) => (
                                    <tr key={e.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                                        <td className="p-3 whitespace-nowrap">{e.date}</td>
                                        <td className="p-3 font-mono text-xs text-violet-300">{e.reference}</td>
                                        <td className="p-3 max-w-xs truncate">{e.description}</td>
                                        <td className="p-3 text-xs">
                                            {(e.lines ?? []).map((l, i) => (
                                                <div key={i}>
                                                    {l.type === 'debit' ? 'D' : 'C'} {l.accountCode} — $
                                                    {l.amount.toFixed(2)}
                                                </div>
                                            ))}
                                        </td>
                                        <td className="p-3 text-xs text-gray-500">{fmtTs(e.createdAt)}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="w-full text-left text-sm text-gray-300">
                        <thead className="bg-white/5 text-[10px] uppercase tracking-wider text-gray-500">
                            <tr>
                                <th className="p-3">Heure</th>
                                <th className="p-3">Réf.</th>
                                <th className="p-3">Type</th>
                                <th className="p-3">Membre</th>
                                <th className="p-3">Montant</th>
                                <th className="p-3">Caissier</th>
                            </tr>
                        </thead>
                        <tbody>
                            {txns.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="p-8 text-center text-gray-500">
                                        Aucune transaction (index institutionId + timestamp).
                                    </td>
                                </tr>
                            ) : (
                                txns.map((t) => (
                                    <tr key={t.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                                        <td className="p-3 whitespace-nowrap text-xs">{fmtTs(t.timestamp)}</td>
                                        <td className="p-3 font-mono text-xs text-violet-300">{t.reference}</td>
                                        <td className="p-3">{t.type}</td>
                                        <td className="p-3">{t.memberName}</td>
                                        <td className="p-3">${t.amount?.toFixed(2)}</td>
                                        <td className="p-3 text-xs text-gray-500">{t.cashierName ?? t.cashierId}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
