"use client";

import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { doc, onSnapshot, setDoc, serverTimestamp, type DocumentReference } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";
import type { UserProfile } from "@/lib/firebase";
import {
    APP_SETTINGS_COLLECTION,
    DEFAULT_GLOBAL_FINANCE,
    GLOBAL_FINANCE_DOC_ID,
    type GlobalFinanceSettings,
} from "@/lib/exchange-rate-types";
import { findRegionByCode } from "@/lib/exchange-rate-regions";

export type ExchangeRateContextValue = {
    loading: boolean;
    settings: GlobalFinanceSettings;
    /** Unités locales pour 1 USD (> 0). */
    localUnitsPerUsd: number;
    localCurrencyCode: string;
    countryLabel: string;
    canManage: boolean;
    /** USD = local / rate */
    localToUsd: (localAmount: number) => number;
    /** local = USD * rate */
    usdToLocal: (usd: number) => number;
    /** Enregistre le taux dans le document de l'établissement courant. */
    saveSettings: (next: Omit<GlobalFinanceSettings, "updatedAt" | "updatedByUid">) => Promise<void>;
};

/**
 * Détermine le document Firestore qui contient le taux de change pour l'utilisateur courant.
 * - Succursale (branchId) → branches/{branchId}
 * - Merchant / admin_ecole (propriétaire) → users/{uid}
 * - Staff d'un merchant (merchantId) → users/{merchantId}
 * - Staff d'une école (schoolId) → users/{schoolId}
 * - Fallback CEO / director → app_settings/global_finance
 */
function getEstablishmentDocRef(profile: UserProfile | null): DocumentReference | null {
    if (!profile) return null;
    const role = (profile.role ?? "").toLowerCase().trim();

    if (profile.branchId) {
        return doc(db, "branches", profile.branchId);
    }
    if (role === "merchant" || role === "admin_ecole") {
        return doc(db, "users", profile.uid);
    }
    if (profile.merchantId) {
        return doc(db, "users", profile.merchantId);
    }
    if (profile.schoolId) {
        return doc(db, "users", profile.schoolId);
    }
    return doc(db, APP_SETTINGS_COLLECTION, GLOBAL_FINANCE_DOC_ID);
}

function canManageEstablishmentRate(profile: UserProfile | null): boolean {
    if (!profile) return false;
    const r = (profile.role ?? "").toLowerCase().trim();
    return (
        r === "merchant" ||
        r === "admin_ecole" ||
        r === "comptable" ||
        r === "ceo" ||
        r === "director"
    );
}

function extractSettings(data: Record<string, unknown> | undefined): GlobalFinanceSettings {
    if (!data) return { ...DEFAULT_GLOBAL_FINANCE };
    const rate = Number(data.localUnitsPerUsd);
    return {
        countryCode: String(data.countryCode ?? DEFAULT_GLOBAL_FINANCE.countryCode),
        countryLabel: String(data.countryLabel ?? DEFAULT_GLOBAL_FINANCE.countryLabel),
        localCurrencyCode: String(data.localCurrencyCode ?? DEFAULT_GLOBAL_FINANCE.localCurrencyCode),
        localUnitsPerUsd: Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_GLOBAL_FINANCE.localUnitsPerUsd,
        updatedAt: data.exchangeRateUpdatedAt ?? data.updatedAt,
        updatedByUid:
            data.exchangeRateUpdatedByUid != null
                ? String(data.exchangeRateUpdatedByUid)
                : data.updatedByUid != null
                  ? String(data.updatedByUid)
                  : undefined,
    };
}

const Ctx = createContext<ExchangeRateContextValue | null>(null);

export function ExchangeRateProvider({ children }: { children: React.ReactNode }) {
    const { profile, user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [settings, setSettings] = useState<GlobalFinanceSettings>({ ...DEFAULT_GLOBAL_FINANCE });

    useEffect(() => {
        const ref = getEstablishmentDocRef(profile);
        if (!ref) {
            setSettings({ ...DEFAULT_GLOBAL_FINANCE });
            setLoading(false);
            return;
        }
        setLoading(true);
        const unsub = onSnapshot(
            ref,
            (snap) => {
                setSettings(extractSettings(snap.exists() ? (snap.data() as Record<string, unknown>) : undefined));
                setLoading(false);
            },
            () => setLoading(false)
        );
        return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile?.uid, profile?.branchId, profile?.merchantId, profile?.schoolId, profile?.role]);

    const localUnitsPerUsd = settings.localUnitsPerUsd > 0 ? settings.localUnitsPerUsd : DEFAULT_GLOBAL_FINANCE.localUnitsPerUsd;
    const canManage = canManageEstablishmentRate(profile);

    const saveSettings = useCallback(
        async (next: Omit<GlobalFinanceSettings, "updatedAt" | "updatedByUid">) => {
            if (!canManage) throw new Error("Droits insuffisants pour modifier le taux.");
            const ref = getEstablishmentDocRef(profile);
            if (!ref) throw new Error("Impossible de déterminer le document de l'établissement.");
            await setDoc(
                ref,
                {
                    localUnitsPerUsd: Number(next.localUnitsPerUsd),
                    localCurrencyCode: next.localCurrencyCode,
                    countryCode: next.countryCode,
                    countryLabel: next.countryLabel,
                    exchangeRateUpdatedAt: serverTimestamp(),
                    exchangeRateUpdatedByUid: user?.uid ?? "",
                },
                { merge: true }
            );
        },
        [canManage, profile, user?.uid]
    );

    const value = useMemo<ExchangeRateContextValue>(
        () => ({
            loading,
            settings,
            localUnitsPerUsd,
            localCurrencyCode: settings.localCurrencyCode,
            countryLabel: settings.countryLabel,
            canManage,
            localToUsd: (local) =>
                Number.isFinite(local) && localUnitsPerUsd > 0 ? local / localUnitsPerUsd : 0,
            usdToLocal: (usd) =>
                Number.isFinite(usd) && localUnitsPerUsd > 0 ? usd * localUnitsPerUsd : 0,
            saveSettings,
        }),
        [loading, settings, localUnitsPerUsd, canManage, saveSettings]
    );

    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useExchangeRate(): ExchangeRateContextValue {
    const v = useContext(Ctx);
    if (!v) {
        const localUnitsPerUsd = DEFAULT_GLOBAL_FINANCE.localUnitsPerUsd;
        return {
            loading: false,
            settings: { ...DEFAULT_GLOBAL_FINANCE },
            localUnitsPerUsd,
            localCurrencyCode: DEFAULT_GLOBAL_FINANCE.localCurrencyCode,
            countryLabel: DEFAULT_GLOBAL_FINANCE.countryLabel,
            canManage: false,
            localToUsd: (local) =>
                Number.isFinite(local) && localUnitsPerUsd > 0 ? local / localUnitsPerUsd : 0,
            usdToLocal: (usd) =>
                Number.isFinite(usd) && localUnitsPerUsd > 0 ? usd * localUnitsPerUsd : 0,
            saveSettings: async () => {
                throw new Error("Aucun ExchangeRateProvider trouvé dans l'arbre.");
            },
        };
    }
    return v;
}

/**
 * Conservé pour rétro-compatibilité (utilisé par les anciens appels directs).
 * Préférer `saveSettings` exposé par `useExchangeRate()`.
 */
export async function saveGlobalFinanceSettings(
    next: Omit<GlobalFinanceSettings, "updatedAt">,
    uid: string
): Promise<void> {
    const ref = doc(db, APP_SETTINGS_COLLECTION, GLOBAL_FINANCE_DOC_ID);
    await setDoc(
        ref,
        {
            ...next,
            localUnitsPerUsd: Number(next.localUnitsPerUsd),
            updatedAt: serverTimestamp(),
            updatedByUid: uid,
        },
        { merge: true }
    );
}

/** Applique le pays choisi : libellé + devise + taux suggéré. */
export function applyRegionToDraft(
    draft: GlobalFinanceSettings,
    regionCode: string
): GlobalFinanceSettings {
    const r = findRegionByCode(regionCode);
    if (!r) return draft;
    return {
        ...draft,
        countryCode: r.code,
        countryLabel: r.label,
        localCurrencyCode: r.currency,
        localUnitsPerUsd: r.suggestedRate,
    };
}
