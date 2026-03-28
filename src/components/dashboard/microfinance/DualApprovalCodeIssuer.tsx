'use client';

import { useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { getMicrofinanceInstitutionId, resolveEffectiveMfRole } from '@/lib/microfinance-rbac';
import { requestMfDualApprovalCode, formatMfApiUserMessage } from '@/lib/microfinance-server';
import { useTranslation } from '@/lib/i18n-context';

export function DualApprovalCodeIssuer() {
    const { t } = useTranslation();
    const { profile } = useAuth();
    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const role = resolveEffectiveMfRole(profile ?? undefined);
    const canIssue = role === 'mf_super_admin' || role === 'mf_agency_manager';

    const [purpose, setPurpose] = useState<'any' | 'withdrawal' | 'loan_disburse'>('any');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState('');
    const [issued, setIssued] = useState<{ code: string; expiresAt: string } | null>(null);

    const generate = async () => {
        if (!institutionId) return;
        setErr('');
        setBusy(true);
        setIssued(null);
        try {
            const res = await requestMfDualApprovalCode({ institutionId, purpose });
            setIssued({ code: res.code, expiresAt: res.expiresAt });
        } catch (e: unknown) {
            setErr(formatMfApiUserMessage(e, t));
        } finally {
            setBusy(false);
        }
    };

    if (!canIssue || !institutionId) return null;

    return (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-3">
            <div className="flex items-center gap-2 text-amber-200/90">
                <KeyRound className="h-4 w-4" />
                <h3 className="text-sm font-semibold">Code double validation (10 min)</h3>
            </div>
            <p className="text-xs text-slate-500">
                Communiquez ce code au guichetier ou à l&apos;agent de crédit : il remplace la saisie d&apos;UID pour les
                retraits importants ou le décaissement par agent crédit.
            </p>
            <div className="flex flex-wrap gap-2 items-center">
                <select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value as typeof purpose)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-white text-xs"
                >
                    <option value="any">Toute opération</option>
                    <option value="withdrawal">Retrait guichet</option>
                    <option value="loan_disburse">Décaissement prêt</option>
                </select>
                <button
                    type="button"
                    onClick={() => void generate()}
                    disabled={busy}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-500 disabled:opacity-50 inline-flex items-center gap-1"
                >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    Générer
                </button>
            </div>
            {err && <p className="text-xs text-rose-400">{err}</p>}
            {issued && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 font-mono text-lg tracking-[0.35em] text-emerald-300 text-center">
                    {issued.code}
                </div>
            )}
            {issued && (
                <p className="text-[10px] text-slate-500">Expire : {new Date(issued.expiresAt).toLocaleString('fr-CD')}</p>
            )}
        </div>
    );
}
