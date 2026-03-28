'use client';

import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useTranslation } from '@/lib/i18n-context';
import type { HrEmployee, HrPayrollRun } from '@/lib/hr-types';
import type { BankExportFormatId, HrPayrollIntegrationSettings, MobileMoneyOperatorId } from '@/lib/payroll-interop-types';
import {
    buildMobileMoneyPayrollCsv,
    downloadTextFile,
    type MmExportRowInput,
} from '@/lib/payroll-export-mobile-money';
import { buildBankSalaryTransferCsv, type BankExportRowInput } from '@/lib/payroll-export-bank';
import {
    aggregateCotisationsFromPaidRuns,
    cotisationsReportToCsv,
} from '@/lib/payroll-cotisations-report';
import { Download, Link2, Loader2 } from 'lucide-react';

type Props = {
    institutionId: string;
    runs: HrPayrollRun[];
    employees: HrEmployee[];
    owner: boolean;
    userUid: string;
    debtorName?: string;
};

export function PayrollPaymentExport({ institutionId, runs, employees, owner, userUid, debtorName }: Props) {
    const { t } = useTranslation();
    const paidRuns = useMemo(() => runs.filter((r) => r.status === 'paid' && r.id), [runs]);
    const [selectedRunId, setSelectedRunId] = useState('');
    const [mmOp, setMmOp] = useState<MobileMoneyOperatorId>('generic_mm');
    const [bankFmt, setBankFmt] = useState<BankExportFormatId>('csv_sepa_style');
    const [integration, setIntegration] = useState<Partial<HrPayrollIntegrationSettings>>({});
    const [webhookUrl, setWebhookUrl] = useState('');
    const [webhookSecret, setWebhookSecret] = useState('');
    const [phoneCc, setPhoneCc] = useState('');
    const [savingInt, setSavingInt] = useState(false);

    useEffect(() => {
        if (!institutionId) return;
        return onSnapshot(doc(db, 'hr_payroll_integration', institutionId), (snap) => {
            if (!snap.exists()) {
                setIntegration({});
                setWebhookUrl('');
                setWebhookSecret('');
                setPhoneCc('');
                return;
            }
            const d = snap.data() as HrPayrollIntegrationSettings;
            setIntegration(d);
            setWebhookUrl(d.outboundWebhookUrl || '');
            setWebhookSecret(d.outboundWebhookSecret || '');
            setPhoneCc(d.defaultPhoneCountryCode || '');
        });
    }, [institutionId]);

    useEffect(() => {
        if (paidRuns.length && !selectedRunId) {
            setSelectedRunId(paidRuns[0].id!);
        }
    }, [paidRuns, selectedRunId]);

    const selectedRun = paidRuns.find((r) => r.id === selectedRunId);
    const empById = useMemo(() => {
        const m = new Map<string, HrEmployee>();
        employees.forEach((e) => {
            if (e.id) m.set(e.id, e);
        });
        return m;
    }, [employees]);

    const mmRows: MmExportRowInput[] = useMemo(() => {
        if (!selectedRun) return [];
        return selectedRun.lines
            .filter((l) => l.employeeId)
            .map((line) => ({ line, employee: empById.get(line.employeeId) ?? null }));
    }, [selectedRun, empById]);

    const bankRows: BankExportRowInput[] = mmRows;

    const cotisationRows = useMemo(() => aggregateCotisationsFromPaidRuns(runs), [runs]);

    const exportMm = () => {
        if (!selectedRun?.id) return;
        const { filename, content, mimeType } = buildMobileMoneyPayrollCsv(mmOp, mmRows, {
            institutionId,
            runPeriod: selectedRun.period,
            runId: selectedRun.id,
            defaultCountryCode: phoneCc || integration.defaultPhoneCountryCode,
        });
        downloadTextFile(filename, content, mimeType);
    };

    const exportBank = () => {
        if (!selectedRun?.id) return;
        const { filename, content, mimeType } = buildBankSalaryTransferCsv(bankFmt, bankRows, {
            institutionId,
            runPeriod: selectedRun.period,
            runId: selectedRun.id,
            debtorName,
        });
        downloadTextFile(filename, content, mimeType);
    };

    const exportCotisations = () => {
        const csv = cotisationsReportToCsv(cotisationRows);
        downloadTextFile(`etat_cotisations_${institutionId.slice(0, 8)}.csv`, csv, 'text/csv;charset=utf-8');
    };

    const saveIntegration = async () => {
        if (!owner) return;
        setSavingInt(true);
        try {
            await setDoc(
                doc(db, 'hr_payroll_integration', institutionId),
                {
                    institutionId,
                    outboundWebhookUrl: webhookUrl.trim() || null,
                    outboundWebhookSecret: webhookSecret.trim() || null,
                    defaultPhoneCountryCode: phoneCc.trim().replace(/\D/g, '') || null,
                    updatedAt: serverTimestamp(),
                    updatedBy: userUid,
                } as Record<string, unknown>,
                { merge: true }
            );
        } finally {
            setSavingInt(false);
        }
    };

    return (
        <section className="space-y-8">
            <div>
                <h2 className="text-lg font-bold text-white mb-1">{t('hr_export_title')}</h2>
                <p className="text-xs text-gray-500 max-w-2xl">{t('hr_export_intro')}</p>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-white/10 p-5 space-y-4 bg-[#0f172a]/50">
                    <h3 className="text-sm font-black uppercase tracking-wide text-amber-400">
                        {t('hr_export_mm_title')}
                    </h3>
                    <label className="block text-xs text-gray-500">
                        {t('hr_export_select_run')}
                        <select
                            value={selectedRunId}
                            onChange={(e) => setSelectedRunId(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            {paidRuns.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.period} — {r.id?.slice(0, 8)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="block text-xs text-gray-500">
                        {t('hr_export_mm_operator')}
                        <select
                            value={mmOp}
                            onChange={(e) => setMmOp(e.target.value as MobileMoneyOperatorId)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="mpesa_bulk">M-Pesa (Safaricom — modèle bulk CSV)</option>
                            <option value="orange_money">Orange Money</option>
                            <option value="airtel_money">Airtel Money</option>
                            <option value="generic_mm">{t('hr_export_mm_generic')}</option>
                        </select>
                    </label>
                    <p className="text-[11px] text-gray-600">{t('hr_export_mm_hint')}</p>
                    <button
                        type="button"
                        disabled={!selectedRun || mmRows.length === 0}
                        onClick={exportMm}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-900 text-xs font-black uppercase disabled:opacity-40"
                    >
                        <Download className="h-4 w-4" />
                        {t('hr_export_download_csv')}
                    </button>
                </div>

                <div className="rounded-2xl border border-white/10 p-5 space-y-4 bg-[#0f172a]/50">
                    <h3 className="text-sm font-black uppercase tracking-wide text-cyan-400">
                        {t('hr_export_bank_title')}
                    </h3>
                    <label className="block text-xs text-gray-500">
                        {t('hr_export_bank_format')}
                        <select
                            value={bankFmt}
                            onChange={(e) => setBankFmt(e.target.value as BankExportFormatId)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="csv_sepa_style">{t('hr_export_bank_sepa_csv')}</option>
                            <option value="csv_swift_reference">{t('hr_export_bank_swift_csv')}</option>
                        </select>
                    </label>
                    <p className="text-[11px] text-gray-600">{t('hr_export_bank_hint')}</p>
                    <button
                        type="button"
                        disabled={!selectedRun || bankRows.length === 0}
                        onClick={exportBank}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-cyan-500/40 text-cyan-200 text-xs font-black uppercase disabled:opacity-40"
                    >
                        <Download className="h-4 w-4" />
                        {t('hr_export_download_csv')}
                    </button>
                </div>
            </div>

            <div className="rounded-2xl border border-white/10 p-5 space-y-4 bg-[#0f172a]/50">
                <h3 className="text-sm font-black uppercase tracking-wide text-emerald-400">
                    {t('hr_export_cotisations_title')}
                </h3>
                <p className="text-xs text-gray-500">{t('hr_export_cotisations_hint')}</p>
                <div className="overflow-x-auto max-h-56 overflow-y-auto rounded-xl border border-white/10">
                    <table className="w-full text-xs text-left">
                        <thead className="sticky top-0 bg-slate-900/95 text-gray-400">
                            <tr>
                                <th className="p-2">{t('hr_export_col_period')}</th>
                                <th className="p-2 text-right">IPR</th>
                                <th className="p-2 text-right">CNSS sal.</th>
                                <th className="p-2 text-right">CNSS pat.</th>
                            </tr>
                        </thead>
                        <tbody>
                            {cotisationRows.map((row) => (
                                <tr key={row.period} className="border-t border-white/5 text-gray-300">
                                    <td className="p-2 font-mono">{row.period}</td>
                                    <td className="p-2 text-right tabular-nums">{row.totalIpr.toFixed(2)}</td>
                                    <td className="p-2 text-right tabular-nums">{row.totalCnssEmployee.toFixed(2)}</td>
                                    <td className="p-2 text-right tabular-nums">{row.totalCnssEmployer.toFixed(2)}</td>
                                </tr>
                            ))}
                            {cotisationRows.length === 0 && (
                                <tr>
                                    <td colSpan={4} className="p-4 text-center text-gray-500">
                                        {t('hr_export_no_paid')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <button
                    type="button"
                    disabled={cotisationRows.length === 0}
                    onClick={exportCotisations}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase disabled:opacity-40"
                >
                    <Download className="h-4 w-4" />
                    {t('hr_export_cotisations_csv')}
                </button>
            </div>

            {owner && (
                <div className="rounded-2xl border border-violet-500/20 p-5 space-y-4 bg-violet-500/5">
                    <h3 className="text-sm font-black uppercase tracking-wide text-violet-300 flex items-center gap-2">
                        <Link2 className="h-4 w-4" />
                        {t('hr_export_webhook_title')}
                    </h3>
                    <p className="text-xs text-gray-500">{t('hr_export_webhook_hint')}</p>
                    <label className="block text-xs text-gray-500">
                        URL HTTPS
                        <input
                            value={webhookUrl}
                            onChange={(e) => setWebhookUrl(e.target.value)}
                            placeholder="https://banque.example.com/hooks/bizaflow/payroll"
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-500">
                        {t('hr_export_webhook_secret')}
                        <input
                            type="password"
                            value={webhookSecret}
                            onChange={(e) => setWebhookSecret(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <label className="block text-xs text-gray-500">
                        {t('hr_export_phone_cc')}
                        <input
                            value={phoneCc}
                            onChange={(e) => setPhoneCc(e.target.value)}
                            placeholder="243"
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-white text-sm"
                        />
                    </label>
                    <button
                        type="button"
                        disabled={savingInt}
                        onClick={() => void saveIntegration()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-black uppercase disabled:opacity-50"
                    >
                        {savingInt ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        {t('hr_export_save_integration')}
                    </button>
                </div>
            )}
        </section>
    );
}
