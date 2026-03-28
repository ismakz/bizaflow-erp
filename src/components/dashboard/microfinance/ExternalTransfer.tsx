'use client';

import { useState } from 'react';
import { Smartphone, Building2, Users, Loader2, Send } from 'lucide-react';
import { mfPortalExternalTransfer, formatMfApiUserMessage } from '@/lib/microfinance-server';
import { MfApiError } from '@/lib/microfinance-api-error';
import { useTranslation } from '@/lib/i18n-context';

type Channel = 'mobile_money' | 'bank' | 'bizaflow_member';

type Props = {
    pinSet: boolean | null;
    busy: boolean;
    setBusy: (v: boolean) => void;
    onSuccess: (text: string) => void;
    onError: (text: string) => void;
};

export default function ExternalTransfer({ pinSet, busy, setBusy, onSuccess, onError }: Props) {
    const { t } = useTranslation();
    const [channel, setChannel] = useState<Channel>('mobile_money');
    const [amount, setAmount] = useState('');
    const [currency, setCurrency] = useState('USD');
    const [pin, setPin] = useState('');
    const [phone, setPhone] = useState('');
    const [bankName, setBankName] = useState('');
    const [bankAccount, setBankAccount] = useState('');
    const [beneficiaryMemberNumber, setBeneficiaryMemberNumber] = useState('');
    const [note, setNote] = useState('');

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const amt = parseFloat(amount);
        if (!Number.isFinite(amt) || amt <= 0) {
            onError('Montant invalide.');
            return;
        }
        if (!pin) {
            onError('Code PIN requis.');
            return;
        }
        if (channel === 'mobile_money' && !phone.trim()) {
            onError('Numéro Mobile Money requis.');
            return;
        }
        if (channel === 'bank' && (!bankName.trim() || !bankAccount.trim())) {
            onError('Banque et compte requis.');
            return;
        }
        if (channel === 'bizaflow_member' && !beneficiaryMemberNumber.trim()) {
            onError('Numéro membre BIZAFLOW requis.');
            return;
        }
        setBusy(true);
        try {
            const r = await mfPortalExternalTransfer({
                channel,
                amount: amt,
                currency,
                pin,
                phone: phone.trim() || undefined,
                bankName: bankName.trim() || undefined,
                bankAccount: bankAccount.trim() || undefined,
                beneficiaryMemberNumber: beneficiaryMemberNumber.trim() || undefined,
                note: note.trim() || undefined,
            });
            onSuccess(
                `Simulation acceptée — Réf. ${r.reference}. Passerelle : ${r.gatewaySummary}. (Aucun débit réel en mode démo.)`,
            );
            setPin('');
            setAmount('');
        } catch (er) {
            onError(er instanceof MfApiError ? formatMfApiUserMessage(er, t) : 'Échec de la demande.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <form
            onSubmit={(e) => void submit(e)}
            className="rounded-2xl border border-white/10 p-5 space-y-4 max-w-md"
        >
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Send className="w-4 h-4 text-amber-400" />
                Transfert externe (simulation)
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
                Choisissez une passerelle. Les appels sont simulés (latence et réponse type production) — aucun fonds
                n&apos;est mouvementé.
            </p>

            <div className="grid grid-cols-1 gap-2">
                {(
                    [
                        ['mobile_money', 'Mobile Money', Smartphone] as const,
                        ['bank', 'Autre banque', Building2] as const,
                        ['bizaflow_member', 'Membre BIZAFLOW', Users] as const,
                    ] as const
                ).map(([key, label, Icon]) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => setChannel(key)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left text-sm transition-colors ${
                            channel === key
                                ? 'border-amber-500/50 bg-amber-500/10 text-amber-100'
                                : 'border-white/10 bg-white/[0.02] text-slate-400 hover:border-white/20'
                        }`}
                    >
                        <Icon className="w-4 h-4 shrink-0" />
                        {label}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                    <label className="text-xs text-slate-500">Montant</label>
                    <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                    />
                </div>
                <div>
                    <label className="text-xs text-slate-500">Devise</label>
                    <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                    >
                        <option value="USD">USD</option>
                        <option value="CDF">CDF</option>
                        <option value="RWF">RWF</option>
                    </select>
                </div>
            </div>

            {channel === 'mobile_money' && (
                <div>
                    <label className="text-xs text-slate-500">Téléphone / wallet</label>
                    <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        placeholder="+243 …"
                    />
                </div>
            )}
            {channel === 'bank' && (
                <>
                    <div>
                        <label className="text-xs text-slate-500">Banque</label>
                        <input
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-500">N° compte / IBAN</label>
                        <input
                            value={bankAccount}
                            onChange={(e) => setBankAccount(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        />
                    </div>
                </>
            )}
            {channel === 'bizaflow_member' && (
                <div>
                    <label className="text-xs text-slate-500">N° membre bénéficiaire</label>
                    <input
                        value={beneficiaryMemberNumber}
                        onChange={(e) => setBeneficiaryMemberNumber(e.target.value)}
                        className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        placeholder="MBR-…"
                    />
                </div>
            )}

            <div>
                <label className="text-xs text-slate-500">Note (optionnel)</label>
                <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                />
            </div>

            <div>
                <label className="text-xs text-slate-500">Code PIN</label>
                <input
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm tracking-widest"
                />
            </div>

            <button
                type="submit"
                disabled={busy || pinSet === false}
                className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold disabled:opacity-40 flex items-center justify-center gap-2"
            >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Lancer la simulation
            </button>
            {pinSet === false && (
                <p className="text-xs text-amber-400">Définissez d&apos;abord un PIN (onglet Sécurité).</p>
            )}
        </form>
    );
}
