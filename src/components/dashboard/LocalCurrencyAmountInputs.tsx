"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useExchangeRate } from "@/lib/exchange-rate-context";

type Currency = "LOCAL" | "USD";

type Props = {
    /** Montant en USD (chaîne, comme les formulaires existants). */
    usdString: string;
    onUsdStringChange: (usd: string) => void;
    disabled?: boolean;
    className?: string;
    /** Texte optionnel sous la zone de référence. */
    usdHint?: React.ReactNode;
};

/**
 * Champ de saisie de montant avec sélecteur de devise (devise locale ↔ USD).
 * La valeur métier enregistrée reste toujours en USD.
 */
export default function LocalCurrencyAmountInputs({
    usdString,
    onUsdStringChange,
    disabled,
    className = "",
    usdHint,
}: Props) {
    const { localCurrencyCode, localUnitsPerUsd, loading } = useExchangeRate();
    const [currency, setCurrency] = useState<Currency>("LOCAL");
    const [inputStr, setInputStr] = useState("");
    const skipSync = useRef(false);

    // Synchroniser l'input quand usdString change depuis l'extérieur
    useEffect(() => {
        if (skipSync.current) {
            skipSync.current = false;
            return;
        }
        const u = parseFloat(usdString.replace(",", "."));
        if (!Number.isFinite(u) || u <= 0) {
            setInputStr("");
            return;
        }
        if (currency === "USD") {
            setInputStr(u.toFixed(2));
        } else {
            if (!localUnitsPerUsd || localUnitsPerUsd <= 0) return;
            setInputStr(String(Math.round(u * localUnitsPerUsd)));
        }
    }, [usdString, currency, localUnitsPerUsd]);

    function handleInputChange(raw: string) {
        const cleaned = raw.replace(/[^\d.,]/g, "").replace(",", ".");
        setInputStr(cleaned);
        skipSync.current = true;
        const val = parseFloat(cleaned);
        if (!Number.isFinite(val) || val <= 0) {
            onUsdStringChange("");
            return;
        }
        if (currency === "USD") {
            onUsdStringChange(val.toFixed(2));
        } else {
            if (!localUnitsPerUsd || localUnitsPerUsd <= 0) return;
            onUsdStringChange((val / localUnitsPerUsd).toFixed(2));
        }
    }

    function handleCurrencySwitch(next: Currency) {
        const u = parseFloat(usdString.replace(",", "."));
        setCurrency(next);
        if (!Number.isFinite(u) || u <= 0) {
            setInputStr("");
            return;
        }
        if (next === "USD") {
            setInputStr(u.toFixed(2));
        } else {
            if (!localUnitsPerUsd || localUnitsPerUsd <= 0) return;
            setInputStr(String(Math.round(u * localUnitsPerUsd)));
        }
    }

    // Valeur de référence (l'autre devise)
    const usdVal = parseFloat(usdString.replace(",", ".")) || 0;
    const localVal = usdVal * localUnitsPerUsd;

    const refLabel =
        currency === "LOCAL"
            ? "Équivalent USD (réf. finance)"
            : `Équivalent ${localCurrencyCode}`;

    const refValue =
        currency === "LOCAL"
            ? usdVal > 0
                ? `$ ${usdVal.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : "$ —"
            : localVal > 0
              ? `${localVal.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${localCurrencyCode}`
              : `— ${localCurrencyCode}`;

    return (
        <div className={`space-y-3 ${className}`}>
            <div>
                {/* Label + sélecteur de devise */}
                <div className="flex items-center justify-between mb-2">
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                        Montant
                        {loading && (
                            <span className="ml-2 text-[9px] font-bold text-slate-600 normal-case">
                                (chargement taux…)
                            </span>
                        )}
                    </label>

                    {/* Menu déroulant devise */}
                    <div className="relative">
                        <select
                            value={currency}
                            onChange={(e) => handleCurrencySwitch(e.target.value as Currency)}
                            disabled={disabled || loading}
                            className="appearance-none pl-3 pr-7 py-1.5 rounded-lg bg-slate-800 border border-emerald-500/30 text-[10px] font-black uppercase tracking-widest text-emerald-300 cursor-pointer disabled:opacity-50 focus:outline-none focus:border-emerald-500/60"
                        >
                            <option value="LOCAL">{localCurrencyCode}</option>
                            <option value="USD">USD ($)</option>
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-emerald-400" />
                    </div>
                </div>

                {/* Champ de saisie */}
                <div className="relative">
                    <input
                        type="text"
                        inputMode="decimal"
                        disabled={disabled || loading}
                        value={inputStr}
                        onChange={(e) => handleInputChange(e.target.value)}
                        placeholder="0"
                        className="w-full bg-[#0A192F] border border-amber-500/30 rounded-xl px-4 py-3 pr-16 text-white focus:outline-none focus:border-amber-500/50 font-black text-xl disabled:opacity-50"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 text-sm font-black pointer-events-none">
                        {currency === "LOCAL" ? localCurrencyCode : "$"}
                    </span>
                </div>
            </div>

            {/* Référence dans l'autre devise */}
            <div className="rounded-xl border border-white/[0.08] bg-[#0f172a]/60 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">
                    {refLabel}
                </p>
                <p className="text-lg font-black text-emerald-300">{refValue}</p>
                {usdHint ? <div className="mt-2 text-[10px] text-slate-500">{usdHint}</div> : null}
            </div>
        </div>
    );
}
