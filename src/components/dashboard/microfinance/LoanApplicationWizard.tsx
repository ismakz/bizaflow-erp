'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    CreditCard, X, ChevronRight, ChevronLeft, Search, Upload, FileText, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '@/lib/firebase';
import {
    submitLoanApplication,
    calcMonthlyInstallment,
} from '@/lib/microfinance-logic';
import {
    MF_LOAN_PURPOSE_CATEGORIES,
    MF_REPAYMENT_FREQUENCIES,
    generateLoanSimulationSchedule,
    calcPeriodicInstallment,
    repaymentPeriodCount,
    computeMaxLoanFromSavings,
    computeDebtToSavingsRatioPercent,
    computeFileFeeAmount,
    type MFLoanPurposeCategory,
    type MFRepaymentFrequency,
} from '@/lib/microfinance-loan-application';
import type { MFMember, MFAccount, MFAmortizationEntry } from '@/lib/microfinance-types';
import {
    MF_DEFAULT_LOAN_RATE,
    MF_DEFAULT_PENALTY_RATE,
    MF_DEFAULT_INSURANCE_RATE,
    MF_DEFAULT_LOAN_FILE_FEE_PERCENT,
    MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER,
    MF_ACCOUNT_TYPE_LABELS,
} from '@/lib/microfinance-types';
import { processImageForUpload } from '@/lib/processImageForUpload';
import {
    MF_INSTITUTION_SECTOR_LABELS,
    mfSectorFileFeeFactor,
    mfSectorMaxLoanMultiplierFactor,
    type MFInstitutionSector,
} from '@/lib/microfinance-sector';

const fmt = (n: number) => `$${n.toFixed(2)}`;

function totalSavingsBalance(accounts: MFAccount[], memberId: string): number {
    return accounts
        .filter(
            (a) =>
                a.memberId === memberId
                && a.status === 'active'
                && (a.type === 'savings' || a.type === 'term_deposit'),
        )
        .reduce((s, a) => s + a.balance, 0);
}

async function uploadLoanDocument(
    institutionId: string,
    agentUid: string,
    file: File,
): Promise<string> {
    if (!storage) throw new Error('Firebase Storage n’est pas configuré.');
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const path = `microfinance/${institutionId}/loan_docs/${agentUid}/${Date.now()}_${safe}`;
    const r = ref(storage, path);
    const body = file.type.startsWith('image/')
        ? await processImageForUpload(file, { maxWidthOrHeight: 1600, initialQuality: 0.82 })
        : file;
    const contentType = body.type || file.type || 'application/octet-stream';
    await uploadBytes(r, body, { contentType });
    return getDownloadURL(r);
}

const STEPS = [
    { id: 1, title: 'Membre' },
    { id: 2, title: 'Prêt & simulation' },
    { id: 3, title: 'Garanties' },
    { id: 4, title: 'Avis agent' },
] as const;

export function LoanApplicationWizard({
    members,
    accounts,
    institutionId,
    agentId,
    agentName,
    onClose,
    onSaved,
}: {
    members: MFMember[];
    accounts: MFAccount[];
    institutionId: string;
    agentId: string;
    agentName: string;
    onClose: () => void;
    onSaved: () => void;
}) {
    const [step, setStep] = useState(1);
    const [memberQuery, setMemberQuery] = useState('');
    const [selectedMemberId, setSelectedMemberId] = useState('');
    const [accountId, setAccountId] = useState('');
    const [amountStr, setAmountStr] = useState('');
    const [purposeCategory, setPurposeCategory] = useState<MFLoanPurposeCategory>('commerce');
    const [purposeDetail, setPurposeDetail] = useState('');
    const [durationMonthsStr, setDurationMonthsStr] = useState('12');
    const [frequency, setFrequency] = useState<MFRepaymentFrequency>('monthly');
    const [interestRateStr, setInterestRateStr] = useState(String(MF_DEFAULT_LOAN_RATE));
    const [insuranceRateStr, setInsuranceRateStr] = useState(String(MF_DEFAULT_INSURANCE_RATE));
    const [penaltyRateStr, setPenaltyRateStr] = useState(String(MF_DEFAULT_PENALTY_RATE));
    const [declaredIncomeStr, setDeclaredIncomeStr] = useState('');
    const [guaranteeNature, setGuaranteeNature] = useState('');
    const [guarantor1, setGuarantor1] = useState('');
    const [guarantor2, setGuarantor2] = useState('');
    const [uploads, setUploads] = useState<{ name: string; url: string }[]>([]);
    const [uploading, setUploading] = useState(false);
    const [agentNote, setAgentNote] = useState('');
    const [simulated, setSimulated] = useState<MFAmortizationEntry[] | null>(null);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState('');
    const [settings, setSettings] = useState<{
        baseMaxMult: number;
        baseFileFeePct: number;
        sector: MFInstitutionSector | null;
    }>({
        baseMaxMult: MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER,
        baseFileFeePct: MF_DEFAULT_LOAN_FILE_FEE_PERCENT,
        sector: null,
    });

    const loadMerchantSettings = useCallback(async () => {
        if (!institutionId) return;
        try {
            const snap = await getDoc(doc(db, 'users', institutionId));
            const d = snap.data() as
                | {
                      mfMaxLoanVsSavingsMultiplier?: number;
                      mfLoanFileFeePercent?: number;
                      mfInstitutionSector?: MFInstitutionSector;
                  }
                | undefined;
            const sec = d?.mfInstitutionSector;
            const sector: MFInstitutionSector | null =
                sec === 'agricultural_coop' || sec === 'school_bank' || sec === 'market_mfi' ? sec : null;
            setSettings({
                baseMaxMult:
                    typeof d?.mfMaxLoanVsSavingsMultiplier === 'number' && d.mfMaxLoanVsSavingsMultiplier > 0
                        ? d.mfMaxLoanVsSavingsMultiplier
                        : MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER,
                baseFileFeePct:
                    typeof d?.mfLoanFileFeePercent === 'number' && d.mfLoanFileFeePercent >= 0
                        ? d.mfLoanFileFeePercent
                        : MF_DEFAULT_LOAN_FILE_FEE_PERCENT,
                sector,
            });
        } catch {
            /* defaults */
        }
    }, [institutionId]);

    useEffect(() => {
        void loadMerchantSettings();
    }, [loadMerchantSettings]);

    const effectiveMaxMult = useMemo(
        () => settings.baseMaxMult * mfSectorMaxLoanMultiplierFactor(settings.sector),
        [settings.baseMaxMult, settings.sector],
    );
    const effectiveFileFeePct = useMemo(
        () => settings.baseFileFeePct * mfSectorFileFeeFactor(settings.sector),
        [settings.baseFileFeePct, settings.sector],
    );

    const selectedMember = members.find((m) => m.id === selectedMemberId);
    const savingsBalance = selectedMemberId ? totalSavingsBalance(accounts, selectedMemberId) : 0;
    const maxLoanAllowed = computeMaxLoanFromSavings(savingsBalance, effectiveMaxMult);

    const memberAccounts = selectedMemberId
        ? accounts.filter((a) => a.memberId === selectedMemberId && a.status === 'active')
        : [];

    const filteredMembers = useMemo(() => {
        const q = memberQuery.trim().toLowerCase();
        return members
            .filter((m) => m.status === 'active')
            .filter((m) => {
                if (!q) return true;
                return (
                    m.fullName.toLowerCase().includes(q)
                    || m.memberNumber.toLowerCase().includes(q)
                    || m.phone.includes(q)
                );
            })
            .slice(0, 80);
    }, [members, memberQuery]);

    const principal = parseFloat(amountStr) || 0;
    const durationMonths = Math.max(1, parseInt(durationMonthsStr, 10) || 12);
    const annualRate = parseFloat(interestRateStr) || MF_DEFAULT_LOAN_RATE;
    const insuranceRate = parseFloat(insuranceRateStr) || MF_DEFAULT_INSURANCE_RATE;
    const penaltyRate = parseFloat(penaltyRateStr) || MF_DEFAULT_PENALTY_RATE;
    const fileFeeAmount = computeFileFeeAmount(principal, effectiveFileFeePct);
    const monthlyRef = principal > 0 ? calcMonthlyInstallment(principal, annualRate, durationMonths) : 0;
    const declaredIncome = parseFloat(declaredIncomeStr) || 0;
    const debtSavingsPct = computeDebtToSavingsRatioPercent(monthlyRef, savingsBalance);
    const debtIncomePct =
        declaredIncome > 0 ? Math.round((monthlyRef / declaredIncome) * 10000) / 100 : null;

    const exceedsSavingsRule = principal > maxLoanAllowed + 0.01;

    const runSimulation = () => {
        setErr('');
        if (principal <= 0) {
            setErr('Saisissez un montant valide.');
            setSimulated(null);
            return;
        }
        const sched = generateLoanSimulationSchedule(
            principal,
            annualRate,
            durationMonths,
            insuranceRate,
            new Date(),
            frequency,
            fileFeeAmount,
        );
        setSimulated(sched);
    };

    const handleFiles = async (files: FileList | null) => {
        if (!files?.length) return;
        setUploading(true);
        setErr('');
        try {
            const next: { name: string; url: string }[] = [];
            for (let i = 0; i < files.length; i++) {
                const f = files[i];
                if (f.size > 12 * 1024 * 1024) {
                    setErr(`Fichier trop volumineux : ${f.name} (max 12 Mo)`);
                    continue;
                }
                const url = await uploadLoanDocument(institutionId, agentId, f);
                next.push({ name: f.name, url });
            }
            setUploads((u) => [...u, ...next]);
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : 'Échec upload');
        } finally {
            setUploading(false);
        }
    };

    const canGoStep2 = !!selectedMemberId && !!accountId;
    const canGoStep3 =
        canGoStep2
        && principal > 0
        && durationMonths >= 1
        && !exceedsSavingsRule
        && !!(simulated && simulated.length > 0);
    const canGoStep4 = canGoStep3;

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErr('');
        if (!canGoStep4 || !selectedMember) return;
        if (!agentNote.trim()) {
            setErr('L’avis technique de l’agent est obligatoire.');
            return;
        }
        if (exceedsSavingsRule) {
            setErr(`Montant supérieur au plafond autorisé (${fmt(maxLoanAllowed)} — ${effectiveMaxMult}× l’épargne).`);
            return;
        }
        const account = accounts.find((a) => a.id === accountId);
        if (!account) {
            setErr('Compte introuvable.');
            return;
        }
        const catLabel = MF_LOAN_PURPOSE_CATEGORIES.find((c) => c.value === purposeCategory)?.label ?? purposeCategory;
        const purposeFull = purposeDetail.trim() ? `${catLabel} — ${purposeDetail.trim()}` : catLabel;
        const nPeriods = repaymentPeriodCount(durationMonths, frequency);
        const simInstall = calcPeriodicInstallment(principal, annualRate, nPeriods, frequency);

        const guarantors = [guarantor1, guarantor2].filter((id) => id && id !== selectedMemberId);

        setSaving(true);
        try {
            await submitLoanApplication(
                institutionId,
                selectedMemberId,
                selectedMember.fullName,
                account.accountNumber,
                principal,
                annualRate,
                durationMonths,
                insuranceRate,
                penaltyRate,
                purposeFull,
                agentId,
                agentName,
                {
                    initialStatus: 'pending_approval',
                    purposeCategory,
                    repaymentFrequency: frequency,
                    simulatedPeriodicInstallment: Math.round(simInstall * 100) / 100,
                    fileFeeAmount,
                    loanSavingsMultiplierRule: effectiveMaxMult,
                    debtToSavingsRatioPercent: debtSavingsPct,
                    debtToIncomeRatioPercent: debtIncomePct ?? undefined,
                    declaredMonthlyIncome: declaredIncome > 0 ? declaredIncome : undefined,
                    guaranteeType: guaranteeNature.trim() || undefined,
                    guarantorMemberIds: guarantors.length ? guarantors : undefined,
                    guaranteeDocumentUrls: uploads.length ? uploads.map((u) => u.url) : undefined,
                    agentTechnicalNote: agentNote.trim(),
                    linkedAccountId: account.id,
                },
            );
            onSaved();
        } catch (er: unknown) {
            setErr(er instanceof Error ? er.message : 'Erreur à l’enregistrement');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col bg-[#0f172a] border border-blue-500/20 rounded-2xl shadow-2xl">
                <div className="shrink-0 border-b border-white/10 px-5 py-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <CreditCard className="h-6 w-6 text-blue-400 shrink-0" />
                        <div className="min-w-0">
                            <h2 className="text-white font-semibold truncate">Demande de crédit (assistant)</h2>
                            <p className="text-[11px] text-slate-400">
                                Plafond (profil) : {effectiveMaxMult}× épargne (base {settings.baseMaxMult}×)
                                {' · '}
                                Frais dossier : {effectiveFileFeePct.toFixed(2)}% (base {settings.baseFileFeePct}%)
                                {settings.sector && (
                                    <>
                                        {' · '}
                                        {MF_INSTITUTION_SECTOR_LABELS[settings.sector]}
                                    </>
                                )}
                            </p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-white/5">
                        <X className="h-5 w-5 text-slate-400" />
                    </button>
                </div>

                <div className="shrink-0 flex border-b border-white/5 px-4 py-3 gap-2 overflow-x-auto">
                    {STEPS.map((s) => (
                        <button
                            key={s.id}
                            type="button"
                            onClick={() => setStep(s.id)}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
                                step === s.id
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-white/5 text-slate-400 hover:bg-white/10'
                            }`}
                        >
                            <span className="opacity-70">{s.id}</span>
                            {s.title}
                        </button>
                    ))}
                </div>

                <form onSubmit={step === 4 ? submit : (e) => e.preventDefault()} className="flex-1 overflow-y-auto p-5 space-y-5">
                    {err && (
                        <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                            {err}
                        </div>
                    )}

                    {step === 1 && (
                        <div className="space-y-4">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                                <input
                                    value={memberQuery}
                                    onChange={(e) => setMemberQuery(e.target.value)}
                                    placeholder="Rechercher par nom, code membre ou téléphone…"
                                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950 border border-white/10 text-white text-sm"
                                />
                            </div>
                            <div className="max-h-48 overflow-y-auto rounded-xl border border-white/10 divide-y divide-white/5">
                                {filteredMembers.length === 0 ? (
                                    <p className="p-4 text-sm text-slate-500">Aucun membre.</p>
                                ) : (
                                    filteredMembers.map((m) => (
                                        <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedMemberId(m.id!);
                                                setAccountId('');
                                            }}
                                            className={`w-full text-left px-4 py-3 text-sm hover:bg-white/5 flex justify-between gap-2 ${
                                                selectedMemberId === m.id ? 'bg-blue-500/15' : ''
                                            }`}
                                        >
                                            <span className="text-white font-medium">{m.fullName}</span>
                                            <span className="text-slate-400 font-mono text-xs">{m.memberNumber}</span>
                                        </button>
                                    ))
                                )}
                            </div>
                            {selectedMember && (
                                <div className="grid gap-4 md:grid-cols-2">
                                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                                        <p className="text-xs text-slate-400 uppercase tracking-wide">Solde épargne (réf.)</p>
                                        <p className="text-2xl font-bold text-emerald-400">{fmt(savingsBalance)}</p>
                                        <p className="text-[11px] text-slate-500 mt-1">
                                            Comptes épargne + DAT actifs · Max demande : {fmt(maxLoanAllowed)}
                                        </p>
                                    </div>
                                    <div>
                                        <label className="block text-xs text-slate-400 mb-1">Compte de décaissement *</label>
                                        <select
                                            value={accountId}
                                            onChange={(e) => setAccountId(e.target.value)}
                                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                            required
                                        >
                                            <option value="">Choisir un compte…</option>
                                            {memberAccounts.map((a) => (
                                                <option key={a.id} value={a.id}>
                                                    {MF_ACCOUNT_TYPE_LABELS[a.type]} — {a.accountNumber} ({fmt(a.balance)})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Montant sollicité (USD) *</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={amountStr}
                                        onChange={(e) => setAmountStr(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    />
                                    {exceedsSavingsRule && principal > 0 && (
                                        <p className="text-xs text-amber-400 mt-1 flex items-center gap-1">
                                            <AlertTriangle className="h-3 w-3" />
                                            Dépasse {effectiveMaxMult}× l&apos;épargne — soumission bloquée.
                                        </p>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Objet du crédit *</label>
                                    <select
                                        value={purposeCategory}
                                        onChange={(e) => setPurposeCategory(e.target.value as MFLoanPurposeCategory)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    >
                                        {MF_LOAN_PURPOSE_CATEGORIES.map((c) => (
                                            <option key={c.value} value={c.value}>
                                                {c.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="block text-xs text-slate-400 mb-1">Précision (optionnel)</label>
                                    <input
                                        value={purposeDetail}
                                        onChange={(e) => setPurposeDetail(e.target.value)}
                                        placeholder="Détail du projet…"
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Durée (mois) *</label>
                                    <input
                                        type="number"
                                        min="1"
                                        max="120"
                                        value={durationMonthsStr}
                                        onChange={(e) => setDurationMonthsStr(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Fréquence de remboursement</label>
                                    <select
                                        value={frequency}
                                        onChange={(e) => setFrequency(e.target.value as MFRepaymentFrequency)}
                                        className="w-full rounded-xl bg-slate-950 border border-violet-500/30 px-3 py-2.5 text-white text-sm"
                                    >
                                        {MF_REPAYMENT_FREQUENCIES.map((f) => (
                                            <option key={f.value} value={f.value}>
                                                {f.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Taux annuel (%)</label>
                                    <input
                                        type="number"
                                        step="0.1"
                                        value={interestRateStr}
                                        onChange={(e) => setInterestRateStr(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Assurance (% capital / an)</label>
                                    <input
                                        type="number"
                                        step="0.05"
                                        value={insuranceRateStr}
                                        onChange={(e) => setInsuranceRateStr(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Revenu mensuel déclaré (optionnel)</label>
                                    <input
                                        type="number"
                                        step="1"
                                        value={declaredIncomeStr}
                                        onChange={(e) => setDeclaredIncomeStr(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    />
                                </div>
                            </div>

                            <div className="rounded-xl border border-white/10 bg-slate-950/50 p-4 space-y-2 text-sm">
                                <p className="text-slate-300">
                                    <span className="text-slate-500">Mensualité de référence :</span>{' '}
                                    <strong className="text-white">{fmt(monthlyRef)}</strong>
                                </p>
                                <p className="text-slate-300">
                                    <span className="text-slate-500">Frais de dossier ({effectiveFileFeePct.toFixed(2)}%) :</span>{' '}
                                    <strong className="text-amber-300">{fmt(fileFeeAmount)}</strong>
                                </p>
                                <p className="text-slate-300">
                                    <span className="text-slate-500">Charge / épargne :</span>{' '}
                                    <strong className={debtSavingsPct > 40 ? 'text-amber-400' : 'text-emerald-400'}>
                                        {debtSavingsPct.toFixed(1)}%
                                    </strong>
                                </p>
                                {debtIncomePct != null && (
                                    <p className="text-slate-300">
                                        <span className="text-slate-500">Taux d&apos;endettement (mensualité / revenu) :</span>{' '}
                                        <strong className={debtIncomePct > 35 ? 'text-amber-400' : 'text-emerald-400'}>
                                            {debtIncomePct.toFixed(1)}%
                                        </strong>
                                    </p>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={runSimulation}
                                className="w-full py-3 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500"
                            >
                                Simuler l&apos;échéancier
                            </button>

                            {simulated && simulated.length > 0 && (
                                <div className="rounded-xl border border-white/10 overflow-hidden">
                                    <div className="px-4 py-2 bg-white/5 text-xs text-slate-400 uppercase tracking-wide">
                                        Aperçu — Capital + Intérêts + Assurance + Frais dossier (1re ligne)
                                    </div>
                                    <div className="max-h-52 overflow-y-auto">
                                        <table className="w-full text-xs">
                                            <thead>
                                                <tr className="border-b border-white/10 text-slate-500">
                                                    <th className="px-3 py-2 text-left">#</th>
                                                    <th className="px-3 py-2 text-left">Date</th>
                                                    <th className="px-3 py-2 text-right">Capital</th>
                                                    <th className="px-3 py-2 text-right">Intérêts</th>
                                                    <th className="px-3 py-2 text-right">Ass.</th>
                                                    <th className="px-3 py-2 text-right">Frais</th>
                                                    <th className="px-3 py-2 text-right">Total</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {simulated.slice(0, 24).map((row) => (
                                                    <tr key={row.period} className="border-b border-white/5">
                                                        <td className="px-3 py-1.5 text-slate-400">{row.period}</td>
                                                        <td className="px-3 py-1.5 text-slate-300">{row.paymentDate}</td>
                                                        <td className="px-3 py-1.5 text-right text-white">{fmt(row.principal)}</td>
                                                        <td className="px-3 py-1.5 text-right text-orange-400">{fmt(row.interest)}</td>
                                                        <td className="px-3 py-1.5 text-right text-slate-400">{fmt(row.insurance)}</td>
                                                        <td className="px-3 py-1.5 text-right text-amber-400">
                                                            {row.dossierFee ? fmt(row.dossierFee) : '—'}
                                                        </td>
                                                        <td className="px-3 py-1.5 text-right text-blue-400 font-medium">
                                                            {fmt(row.totalPayment)}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        {simulated.length > 24 && (
                                            <p className="text-center text-[11px] text-slate-500 py-2">
                                                … {simulated.length - 24} lignes supplémentaires
                                            </p>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {step === 3 && (
                        <div className="space-y-4">
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">Nature de la garantie</label>
                                <input
                                    value={guaranteeNature}
                                    onChange={(e) => setGuaranteeNature(e.target.value)}
                                    placeholder="Titre foncier, véhicule, caution solidaire…"
                                    className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Avaliste 1 (membre)</label>
                                    <select
                                        value={guarantor1}
                                        onChange={(e) => setGuarantor1(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    >
                                        <option value="">—</option>
                                        {members
                                            .filter((m) => m.status === 'active' && m.id !== selectedMemberId)
                                            .map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.fullName} ({m.memberNumber})
                                                </option>
                                            ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Avaliste 2 (membre)</label>
                                    <select
                                        value={guarantor2}
                                        onChange={(e) => setGuarantor2(e.target.value)}
                                        className="w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2.5 text-white text-sm"
                                    >
                                        <option value="">—</option>
                                        {members
                                            .filter(
                                                (m) =>
                                                    m.status === 'active'
                                                    && m.id !== selectedMemberId
                                                    && m.id !== guarantor1,
                                            )
                                            .map((m) => (
                                                <option key={m.id} value={m.id}>
                                                    {m.fullName} ({m.memberNumber})
                                                </option>
                                            ))}
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs text-slate-400 mb-2 flex items-center gap-2">
                                    <Upload className="h-3.5 w-3.5" />
                                    Documents (garanties, contrats)
                                </label>
                                <label
                                    className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/15 bg-slate-950/50 py-10 cursor-pointer hover:border-violet-500/40 transition"
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                    }}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        void handleFiles(e.dataTransfer.files);
                                    }}
                                >
                                    <input
                                        type="file"
                                        multiple
                                        accept="image/*,application/pdf"
                                        className="hidden"
                                        onChange={(e) => void handleFiles(e.target.files)}
                                        disabled={uploading}
                                    />
                                    <FileText className="h-8 w-8 text-slate-500" />
                                    <span className="text-sm text-slate-400">
                                        {uploading ? 'Téléversement…' : 'Glisser-déposer ou cliquer (images, PDF — max 12 Mo/fichier)'}
                                    </span>
                                </label>
                                {uploads.length > 0 && (
                                    <ul className="mt-2 space-y-1 text-xs text-emerald-400">
                                        {uploads.map((u) => (
                                            <li key={u.url} className="flex items-center gap-2">
                                                <CheckCircle2 className="h-3 w-3" />
                                                {u.name}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 4 && (
                        <div>
                            <label className="block text-xs text-slate-400 mb-1">Avis de l&apos;agent (analyse risque / projet) *</label>
                            <textarea
                                value={agentNote}
                                onChange={(e) => setAgentNote(e.target.value)}
                                rows={8}
                                required
                                placeholder="Description du projet, capacité de remboursement, antécédents…"
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm resize-none"
                            />
                            <p className="text-[11px] text-slate-500 mt-2">
                                Statut enregistré : <strong className="text-amber-400">En attente validation (pending_approval)</strong>
                            </p>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-3 pt-2 border-t border-white/10">
                        {step > 1 && (
                            <button
                                type="button"
                                onClick={() => setStep((s) => Math.max(1, s - 1))}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/10 text-slate-300 text-sm hover:bg-white/5"
                            >
                                <ChevronLeft className="h-4 w-4" /> Retour
                            </button>
                        )}
                        <div className="flex-1" />
                        {step < 4 && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (step === 1 && canGoStep2) setStep(2);
                                    else if (step === 2 && canGoStep3) setStep(3);
                                    else if (step === 3 && canGoStep4) setStep(4);
                                    else if (step === 2 && !canGoStep3) {
                                        setErr(
                                            exceedsSavingsRule
                                                ? 'Corrigez le montant ou l’épargne du membre.'
                                                : 'Complétez l’étape et lancez la simulation.',
                                        );
                                    } else if (step === 3 && !canGoStep4) {
                                        setErr('Retournez à l’étape 2 et simulez l’échéancier.');
                                    }
                                }}
                                disabled={
                                    (step === 1 && !canGoStep2)
                                    || (step === 2 && !canGoStep3)
                                    || (step === 3 && !canGoStep4)
                                }
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 disabled:opacity-40"
                            >
                                Suivant <ChevronRight className="h-4 w-4" />
                            </button>
                        )}
                        {step === 4 && (
                            <button
                                type="submit"
                                disabled={saving || exceedsSavingsRule}
                                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 disabled:opacity-40"
                            >
                                {saving ? 'Envoi…' : 'Soumettre la demande'}
                            </button>
                        )}
                    </div>
                </form>
            </div>
        </div>
    );
}
