/**
 * Conversions entre portefeuilles USD / CDF / RWF avec spread institutionnel.
 */

import type { MfInstitutionFxSettings } from '@/lib/microfinance-member-portal-server';
import type { MFWalletCurrencyCode } from '@/lib/microfinance-wallets-server';

export function fxReceiveFactor(spreadPercent: number): number {
    return Math.max(0, 1 - spreadPercent / 100);
}

export type WalletConvertPlan =
    | {
          ok: true;
          from: MFWalletCurrencyCode;
          to: MFWalletCurrencyCode;
          amountFrom: number;
          amountTo: number;
          rateUsed: number;
          spreadPercent: number;
      }
    | { ok: false; error: string };

function usdToCdf(amountUsd: number, cdfPerUsd: number, spread: number): number {
    if (cdfPerUsd <= 0) return -1;
    const f = fxReceiveFactor(spread);
    return Math.round(amountUsd * cdfPerUsd * f * 100) / 100;
}

function cdfToUsd(amountCdf: number, cdfPerUsd: number, spread: number): number {
    if (cdfPerUsd <= 0) return -1;
    const f = fxReceiveFactor(spread);
    return Math.round((amountCdf / cdfPerUsd) * f * 10000) / 10000;
}

function usdToRwf(amountUsd: number, rwfPerUsd: number, spread: number): number {
    if (rwfPerUsd <= 0) return -1;
    const f = fxReceiveFactor(spread);
    return Math.round(amountUsd * rwfPerUsd * f * 100) / 100;
}

function rwfToUsd(amountRwf: number, rwfPerUsd: number, spread: number): number {
    if (rwfPerUsd <= 0) return -1;
    const f = fxReceiveFactor(spread);
    return Math.round((amountRwf / rwfPerUsd) * f * 10000) / 10000;
}

export function planWalletConversion(
    from: MFWalletCurrencyCode,
    to: MFWalletCurrencyCode,
    amountFrom: number,
    fx: MfInstitutionFxSettings,
): WalletConvertPlan {
    if (from === to) return { ok: false, error: 'SAME_CURRENCY' };
    if (!Number.isFinite(amountFrom) || amountFrom <= 0) return { ok: false, error: 'INVALID_AMOUNT' };

    const { spreadPercent, cdfUnitsPerUsd, rwfUnitsPerUsd } = fx;
    const sp = spreadPercent;

    if (from === 'USD' && to === 'CDF') {
        const out = usdToCdf(amountFrom, cdfUnitsPerUsd, sp);
        if (out < 0) return { ok: false, error: 'CDF_RATE_UNAVAILABLE' };
        return {
            ok: true,
            from,
            to,
            amountFrom,
            amountTo: Math.round(out),
            rateUsed: cdfUnitsPerUsd,
            spreadPercent: sp,
        };
    }
    if (from === 'CDF' && to === 'USD') {
        const out = cdfToUsd(Math.round(amountFrom), cdfUnitsPerUsd, sp);
        if (out < 0) return { ok: false, error: 'CDF_RATE_UNAVAILABLE' };
        return {
            ok: true,
            from,
            to,
            amountFrom: Math.round(amountFrom),
            amountTo: out,
            rateUsed: cdfUnitsPerUsd,
            spreadPercent: sp,
        };
    }
    if (from === 'USD' && to === 'RWF') {
        const out = usdToRwf(amountFrom, rwfUnitsPerUsd, sp);
        if (out < 0) return { ok: false, error: 'RWF_NOT_CONFIGURED' };
        return {
            ok: true,
            from,
            to,
            amountFrom,
            amountTo: Math.round(out),
            rateUsed: rwfUnitsPerUsd,
            spreadPercent: sp,
        };
    }
    if (from === 'RWF' && to === 'USD') {
        const out = rwfToUsd(Math.round(amountFrom), rwfUnitsPerUsd, sp);
        if (out < 0) return { ok: false, error: 'RWF_NOT_CONFIGURED' };
        return {
            ok: true,
            from,
            to,
            amountFrom: Math.round(amountFrom),
            amountTo: out,
            rateUsed: rwfUnitsPerUsd,
            spreadPercent: sp,
        };
    }
    if (from === 'CDF' && to === 'RWF') {
        if (cdfUnitsPerUsd <= 0 || rwfUnitsPerUsd <= 0) return { ok: false, error: 'CROSS_RATE_UNAVAILABLE' };
        const usdMid = cdfToUsd(Math.round(amountFrom), cdfUnitsPerUsd, 0);
        if (usdMid < 0) return { ok: false, error: 'CROSS_RATE_UNAVAILABLE' };
        const rwfOut = usdToRwf(usdMid, rwfUnitsPerUsd, sp);
        if (rwfOut < 0) return { ok: false, error: 'CROSS_RATE_UNAVAILABLE' };
        return {
            ok: true,
            from,
            to,
            amountFrom: Math.round(amountFrom),
            amountTo: Math.round(rwfOut),
            rateUsed: rwfUnitsPerUsd / cdfUnitsPerUsd,
            spreadPercent: sp,
        };
    }
    if (from === 'RWF' && to === 'CDF') {
        if (cdfUnitsPerUsd <= 0 || rwfUnitsPerUsd <= 0) return { ok: false, error: 'CROSS_RATE_UNAVAILABLE' };
        const usdMid = rwfToUsd(Math.round(amountFrom), rwfUnitsPerUsd, 0);
        if (usdMid < 0) return { ok: false, error: 'CROSS_RATE_UNAVAILABLE' };
        const cdfOut = usdToCdf(usdMid, cdfUnitsPerUsd, sp);
        if (cdfOut < 0) return { ok: false, error: 'CROSS_RATE_UNAVAILABLE' };
        return {
            ok: true,
            from,
            to,
            amountFrom: Math.round(amountFrom),
            amountTo: Math.round(cdfOut),
            rateUsed: cdfUnitsPerUsd / rwfUnitsPerUsd,
            spreadPercent: sp,
        };
    }
    return { ok: false, error: 'PAIR_NOT_SUPPORTED' };
}
