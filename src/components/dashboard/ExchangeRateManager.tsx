"use client";

import { useState, useEffect } from "react";
import { Banknote, Loader2, X } from "lucide-react";
import { useExchangeRate, applyRegionToDraft } from "@/lib/exchange-rate-context";
import { REGION_OPTIONS } from "@/lib/exchange-rate-regions";
import type { GlobalFinanceSettings } from "@/lib/exchange-rate-types";

export default function ExchangeRateManager() {
    const { settings, localUnitsPerUsd, localCurrencyCode, countryLabel, loading, canManage, saveSettings } = useExchangeRate();
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<GlobalFinanceSettings>(settings);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState("");

    useEffect(() => {
        if (open) {
            setDraft({ ...settings });
            setErr("");
        }
    }, [open, settings]);

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        if (!canManage) return;
        const rate = Number(draft.localUnitsPerUsd);
        if (!Number.isFinite(rate) || rate <= 0) {
            setErr("Indiquez un taux valide (unités locales pour 1 $).");
            return;
        }
        setSaving(true);
        setErr("");
        try {
            await saveSettings({
                countryCode: draft.countryCode,
                countryLabel: draft.countryLabel,
                localCurrencyCode: draft.localCurrencyCode,
                localUnitsPerUsd: rate,
            });
            setOpen(false);
        } catch {
            setErr("Enregistrement impossible. Vérifiez les droits Firestore.");
        } finally {
            setSaving(false);
        }
    }

    const chip = (
        <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-widest border transition-all shrink-0 text-emerald-200 bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/15 cursor-pointer"
            title={
                canManage
                    ? "Pays, devise et taux — cliquer pour modifier"
                    : "Taux actuel — cliquer pour afficher (modification : admin / comptable / marchand)"
            }
        >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Banknote className="w-3.5 h-3.5" />}
            <span className="hidden min-[420px]:inline">
                1 $ = {localUnitsPerUsd.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}{" "}
                {localCurrencyCode}
            </span>
            <span className="min-[420px]:hidden">1$≈{localCurrencyCode}</span>
        </button>
    );

    return (
        <>
            {chip}

            {open && (
                <div
                    className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="exchange-rate-title"
                >
                    <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0f172a] shadow-2xl overflow-hidden">
                        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                            <h2 id="exchange-rate-title" className="text-sm font-black text-white uppercase tracking-tight">
                                Taux & devise (global)
                            </h2>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="p-2 rounded-xl text-slate-400 hover:bg-white/5 hover:text-white"
                                aria-label="Fermer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSave} className="p-5 space-y-4">
                            <p className="text-xs text-slate-400">
                                Utilisé pour convertir les montants saisis en devise locale vers l’USD (encaissements et
                                tableau de bord finance).
                            </p>

                            {!canManage ? (
                                <p className="text-[10px] font-bold text-amber-400/90 uppercase tracking-widest">
                                    Lecture seule — seuls admin école, comptable, marchand, directeur ou CEO peuvent
                                    modifier.
                                </p>
                            ) : null}

                            <div>
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                                    Pays
                                </label>
                                <select
                                    value={draft.countryCode}
                                    onChange={(e) => setDraft((d) => applyRegionToDraft(d, e.target.value))}
                                    disabled={!canManage}
                                    className="w-full bg-[#0A192F] border border-emerald-500/30 rounded-xl px-3 py-2.5 text-sm text-white font-bold disabled:opacity-60"
                                >
                                    {!REGION_OPTIONS.some((r) => r.code === draft.countryCode) ? (
                                        <option value={draft.countryCode}>
                                            {draft.countryLabel} — {draft.localCurrencyCode} (actuel)
                                        </option>
                                    ) : null}
                                    {REGION_OPTIONS.map((r) => (
                                        <option key={r.code} value={r.code}>
                                            {r.label} — {r.currency}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                                    Devise locale (code)
                                </label>
                                <input
                                    type="text"
                                    value={draft.localCurrencyCode}
                                    onChange={(e) =>
                                        setDraft((d) => ({ ...d, localCurrencyCode: e.target.value.toUpperCase() }))
                                    }
                                    disabled={!canManage}
                                    className="w-full bg-[#0A192F] border border-emerald-500/30 rounded-xl px-3 py-2.5 text-sm text-white font-black disabled:opacity-60"
                                    maxLength={8}
                                />
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1.5">
                                    Taux : unités {draft.localCurrencyCode} pour 1 USD
                                </label>
                                <input
                                    type="number"
                                    min={0.0001}
                                    step="0.01"
                                    value={draft.localUnitsPerUsd}
                                    onChange={(e) =>
                                        setDraft((d) => ({
                                            ...d,
                                            localUnitsPerUsd: parseFloat(e.target.value) || 0,
                                        }))
                                    }
                                    disabled={!canManage}
                                    className="w-full bg-[#0A192F] border border-emerald-500/30 rounded-xl px-3 py-2.5 text-sm text-white font-black disabled:opacity-60"
                                />
                                <p className="text-[10px] text-slate-500 mt-1">
                                    Ex. 2800 → 1 $ = 2800 {draft.localCurrencyCode}
                                </p>
                            </div>

                            {err ? (
                                <p className="text-xs text-red-400 font-bold">{err}</p>
                            ) : null}

                            <div className="flex gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setOpen(false)}
                                    className="flex-1 py-3 rounded-xl border border-white/10 text-sm font-bold text-slate-300 hover:bg-white/5"
                                >
                                    {canManage ? "Annuler" : "Fermer"}
                                </button>
                                {canManage ? (
                                    <button
                                        type="submit"
                                        disabled={saving}
                                        className="flex-1 py-3 rounded-xl bg-emerald-600 text-sm font-black text-white hover:bg-emerald-500 disabled:opacity-50 flex items-center justify-center gap-2"
                                    >
                                        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : "Enregistrer"}
                                    </button>
                                ) : null}
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
