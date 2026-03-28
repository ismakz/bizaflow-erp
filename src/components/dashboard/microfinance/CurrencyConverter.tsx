'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { MFAccount } from '@/lib/microfinance-types';
import {
    mfPortalWalletConvert,
    mfPortalWalletFxPreview,
    type MfPortalWalletFxPreviewPlan,
} from '@/lib/microfinance-server';
import { MfApiError, formatMfApiUserMessage } from '@/lib/microfinance-api-error';
import { useTranslation } from '@/lib/i18n-context';

const CC = ['USD', 'CDF', 'RWF'] as const;
export type WalletCurrencyCode = (typeof CC)[number];

function fmtUsd(n: number) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

type Props = {
    accounts: MFAccount[];
    walletBalances: Partial<Record<WalletCurrencyCode, number>>;
    pinSet: boolean | null;
    busy: boolean;
    setBusy: (v: boolean) => void;
    onSuccess: (text: string) => void;
    onError: (text: string) => void;
};

export default function CurrencyConverter({
    accounts,
    walletBalances,
    pinSet,
    busy,
    setBusy,
    onSuccess,
    onError,
}: Props) {
    const { t } = useTranslation();
    const [accountId, setAccountId] = useState('');
    const [from, setFrom] = useState<WalletCurrencyCode>('USD');
    const [to, setTo] = useState<WalletCurrencyCode>('CDF');
    const [amount, setAmount] = useState('');
    const [pin, setPin] = useState('');
    const [spreadLabel, setSpreadLabel] = useState<number | null>(null);
    const [planPreview, setPlanPreview] = useState<MfPortalWalletFxPreviewPlan | null>(null);

    useEffect(() => {
        if (accounts.length && !accountId) {
            const first = accounts.find((a) => a.status === 'active');
            if (first?.id) setAccountId(first.id);
        }
    }, [accounts, accountId]);

    useEffect(() => {
        if (from === to) {
            const other = CC.find((c) => c !== from) ?? 'CDF';
            setTo(other);
        }
    }, [from, to]);

    const loadBaseRates = useCallback(async () => {
        try {
            const r = await mfPortalWalletFxPreview();
            setSpreadLabel(typeof r.spreadPercent === 'number' ? r.spreadPercent : null);
        } catch {
            setSpreadLabel(null);
        }
    }, []);

    useEffect(() => {
        void loadBaseRates();
    }, [loadBaseRates]);

    const previewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => {
        if (previewTimer.current) clearTimeout(previewTimer.current);
        previewTimer.current = setTimeout(() => {
            const n = parseFloat(amount);
            if (from === to || !Number.isFinite(n) || n <= 0) {
                setPlanPreview(null);
                return;
            }
            void (async () => {
                try {
                    const r = await mfPortalWalletFxPreview({
                        from,
                        to,
                        amount: from === 'USD' ? n : Math.round(n),
                    });
                    setPlanPreview(r.plan ?? null);
                } catch {
                    setPlanPreview(null);
                }
            })();
        }, 350);
        return () => {
            if (previewTimer.current) clearTimeout(previewTimer.current);
        };
    }, [from, to, amount]);

    const bal = (c: WalletCurrencyCode) => walletBalances[c] ?? 0;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const n = parseFloat(amount);
        if (!accountId || from === to || !Number.isFinite(n) || n <= 0) {
            onError('Montant ou devises invalides.');
            return;
        }
        if (!pin) {
            onError('Code PIN requis.');
            return;
        }
        setBusy(true);
        try {
            const bodyAmount = from === 'USD' ? n : Math.round(n);
            const r = await mfPortalWalletConvert({
                accountId,
                fromCurrency: from,
                toCurrency: to,
                amount: bodyAmount,
                pin,
            });
            onSuccess(
                `Conversion : ${r.from} ${r.amountFrom} → ${r.to} ${r.amountTo}. Réf. ${r.reference}`,
            );
            setPin('');
            setAmount('');
            setPlanPreview(null);
            void loadBaseRates();
        } catch (er) {
            onError(er instanceof MfApiError ? formatMfApiUserMessage(er, t) : 'Échec de la conversion.');
        } finally {
            setBusy(false);
        }
    };

    const previewLine =
        planPreview && planPreview.ok ? (
            <p className="text-xs text-emerald-300/90">
                Vous recevrez environ{' '}
                <strong>
                    {planPreview.to === 'USD'
                        ? fmtUsd(planPreview.amountTo)
                        : `${planPreview.amountTo.toLocaleString('fr-FR')} ${planPreview.to}`}
                </strong>{' '}
                (taux ref. {planPreview.rateUsed.toLocaleString('fr-FR')}, spread{' '}
                {planPreview.spreadPercent}%).
            </p>
        ) : planPreview && !planPreview.ok ? (
            <p className="text-xs text-amber-400/90">Simulation : {planPreview.error}</p>
        ) : null;

    return (
        <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-white/10 p-5 space-y-4 max-w-md"
        >
            <div className="flex items-center gap-2 text-white font-medium text-sm">
                <ArrowRightLeft className="w-4 h-4 text-sky-400" />
                Portefeuilles multi-devises
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
                Transférez des fonds entre vos portefeuilles USD, CDF et RWF. Le taux et la commission
                (spread{spreadLabel != null ? ` ${spreadLabel}%` : ''}) sont ceux de votre institution.
            </p>
            <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400">
                {CC.map((c) => (
                    <div key={c} className="rounded-lg bg-white/[0.04] px-2 py-1.5 border border-white/5">
                        <span className="text-slate-500 block">{c}</span>
                        <span className="text-white font-mono">
                            {c === 'USD' ? fmtUsd(bal(c)) : bal(c).toLocaleString('fr-FR')}
                        </span>
                    </div>
                ))}
            </div>
            <label className="block text-xs text-slate-500">Compte de rattachement (audit)</label>
            <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
            >
                {accounts.map((a) => (
                    <option key={a.id} value={a.id!}>
                        {a.accountNumber}
                    </option>
                ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className="block text-xs text-slate-500 mb-1">De</label>
                    <select
                        value={from}
                        onChange={(e) => setFrom(e.target.value as WalletCurrencyCode)}
                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                    >
                        {CC.map((c) => (
                            <option key={c} value={c}>
                                {c}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block text-xs text-slate-500 mb-1">Vers</label>
                    <select
                        value={to}
                        onChange={(e) => setTo(e.target.value as WalletCurrencyCode)}
                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
                    >
                        {CC.map((c) => (
                            <option key={c} value={c} disabled={c === from}>
                                {c}
                            </option>
                        ))}
                    </select>
                </div>
            </div>
            <label className="block text-xs text-slate-500">
                Montant à débiter ({from})
            </label>
            <input
                type="number"
                step={from === 'USD' ? '0.01' : '1'}
                min={0}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm"
            />
            {previewLine}
            <label className="block text-xs text-slate-500">Code PIN</label>
            <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-sm tracking-widest"
            />
            <button
                type="submit"
                disabled={busy || pinSet === false || from === to}
                className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold disabled:opacity-40"
            >
                Convertir entre portefeuilles
            </button>
            {pinSet === false && (
                <p className="text-xs text-amber-400">Définissez d&apos;abord un PIN (onglet Sécurité).</p>
            )}
        </form>
    );
}
