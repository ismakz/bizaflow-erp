/**
 * BIZAFLOW — Microfinance Secure Client Calls
 *
 * Toutes les opérations sensibles (dépôt, retrait, décaissement, remboursement)
 * transitent par les API Routes Next.js (Firebase Admin SDK côté serveur).
 *
 * Le client n'écrit JAMAIS directement dans Firestore pour ces opérations.
 * Le token Firebase Auth est envoyé en Bearer pour authentifier chaque appel.
 */

import { auth } from './firebase';
import { MfApiError } from '@/lib/microfinance-api-error';

export { MfApiError, formatMfApiUserMessage, mfApiErrorCode } from '@/lib/microfinance-api-error';

function parseResponseJson(text: string): { ok: true; data: Record<string, unknown> } | { ok: false } {
    const t = text.trim();
    if (!t) return { ok: true, data: {} };
    try {
        return { ok: true, data: JSON.parse(t) as Record<string, unknown> };
    } catch {
        return { ok: false };
    }
}

async function securePost<T>(path: string, body: unknown): Promise<T> {
    const attempt = async (forceRefresh: boolean): Promise<T> => {
        const user = auth.currentUser;
        if (!user) throw new Error('Non connecté — impossible d\'obtenir le token.');
        const token = await user.getIdToken(forceRefresh);
        const res = await fetch(path, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(body),
        });
        const text = await res.text();
        const parsed = parseResponseJson(text);

        if (!parsed.ok) {
            if (!res.ok) {
                const snippet = text.replace(/\s+/g, ' ').slice(0, 220).trim();
                throw new MfApiError(
                    res.status === 401 ? 'unauthenticated' : `HTTP_${res.status}`,
                    res.status,
                    {
                        detail:
                            snippet.length > 0
                                ? `Réponse non JSON (${res.status}). Extrait : ${snippet}`
                                : `Réponse vide ou illisible (${res.status}).`,
                    },
                );
            }
            throw new MfApiError('invalid_server_response', res.status, {
                detail: 'Le serveur n’a pas renvoyé de JSON valide.',
            });
        }

        const data = parsed.data;
        if (!res.ok) {
            const errMsg =
                typeof data.error === 'string'
                    ? data.error
                    : typeof data.message === 'string'
                      ? data.message
                      : `HTTP_${res.status}`;
            const hint = typeof data.hint === 'string' ? data.hint : undefined;
            const detail = typeof data.detail === 'string' ? data.detail : undefined;
            const opts = hint || detail ? { ...(hint ? { hint } : {}), ...(detail ? { detail } : {}) } : undefined;
            throw new MfApiError(errMsg, res.status, opts);
        }

        return data as T;
    };

    try {
        return await attempt(false);
    } catch (e) {
        if (e instanceof MfApiError && e.httpStatus === 401) {
            return await attempt(true);
        }
        throw e;
    }
}

// ---------------------------------------------------------------------------
// Transaction interfaces
// ---------------------------------------------------------------------------

export interface SecureTxnResult {
    success: true;
    transactionId: string;
    reference: string;
    newBalance: number;
    agencyCashBalance: number;
}

export interface SecureLoanResult {
    success: true;
    loanId?: string;
    transactionId?: string;
    reference?: string;
    newAccountBalance?: number;
    newRemaining?: number;
    isCompleted?: boolean;
    status?: string;
}

// ---------------------------------------------------------------------------
// Dépôt sécurisé
// ---------------------------------------------------------------------------

export async function secureDeposit(
    accountId: string,
    amount: number,
    description?: string,
    tellerSessionId?: string,
): Promise<SecureTxnResult> {
    return securePost<SecureTxnResult>('/api/microfinance/transaction', {
        accountId,
        type: 'deposit',
        amount,
        description,
        ...(tellerSessionId ? { tellerSessionId } : {}),
    });
}

// ---------------------------------------------------------------------------
// Retrait sécurisé (double validation pour gros montants)
// ---------------------------------------------------------------------------

export async function secureWithdrawal(
    accountId: string,
    amount: number,
    description?: string,
    approverId?: string,
    tellerSessionId?: string,
    dualApprovalCode?: string,
): Promise<SecureTxnResult> {
    return securePost<SecureTxnResult>('/api/microfinance/transaction', {
        accountId,
        type: 'withdrawal',
        amount,
        description,
        ...(approverId ? { approverId } : {}),
        ...(dualApprovalCode ? { dualApprovalCode } : {}),
        ...(tellerSessionId ? { tellerSessionId } : {}),
    });
}

export async function requestMfDualApprovalCode(body: {
    institutionId: string;
    purpose?: 'withdrawal' | 'loan_disburse' | 'any';
    minAmount?: number;
    maxAmount?: number;
}): Promise<{ success: true; code: string; expiresAt: string; purpose: string }> {
    return securePost('/api/microfinance/dual-approval-code', body);
}

// ---------------------------------------------------------------------------
// Approbation de prêt
// ---------------------------------------------------------------------------

export async function secureLoanApprove(loanId: string): Promise<SecureLoanResult> {
    return securePost<SecureLoanResult>('/api/microfinance/loan', {
        action: 'approve',
        loanId,
    });
}

/**
 * Validation + décaissement atomiques (Admin MF / Gérant uniquement).
 * Passe le prêt en actif, crédite le compte membre, débite la caisse agence.
 */
export async function secureLoanApproveAndDisburse(loanId: string): Promise<SecureLoanResult> {
    return securePost<SecureLoanResult>('/api/microfinance/loan', {
        action: 'approve_loan',
        loanId,
    });
}

// ---------------------------------------------------------------------------
// Rejet de prêt
// ---------------------------------------------------------------------------

export async function secureLoanReject(loanId: string, reason: string): Promise<SecureLoanResult> {
    return securePost<SecureLoanResult>('/api/microfinance/loan', {
        action: 'reject',
        loanId,
        reason,
    });
}

// ---------------------------------------------------------------------------
// Décaissement de prêt
// ---------------------------------------------------------------------------

export async function secureLoanDisburse(
    loanId: string,
    disbursementAccountId: string,
    tellerSessionId?: string,
    dualApprovalCode?: string,
): Promise<SecureLoanResult> {
    return securePost<SecureLoanResult>('/api/microfinance/loan', {
        action: 'disburse',
        loanId,
        disbursementAccountId,
        ...(tellerSessionId ? { tellerSessionId } : {}),
        ...(dualApprovalCode ? { dualApprovalCode } : {}),
    });
}

// ---------------------------------------------------------------------------
// Remboursement de prêt
// ---------------------------------------------------------------------------

export async function secureLoanRepay(
    loanId: string,
    repaymentAccountId: string,
    amount: number,
    tellerSessionId?: string,
): Promise<SecureLoanResult> {
    return securePost<SecureLoanResult>('/api/microfinance/loan', {
        action: 'repay',
        loanId,
        repaymentAccountId,
        amount,
        ...(tellerSessionId ? { tellerSessionId } : {}),
    });
}

// ---------------------------------------------------------------------------
// Transfert interne entre comptes du même membre
// ---------------------------------------------------------------------------

export interface SecureTransferResult {
    success: true;
    fromBalance: number;
    toBalance: number;
    references: [string, string];
}

export async function secureInternalTransfer(
    fromAccountId: string,
    toAccountId: string,
    amount: number,
    description?: string,
    tellerSessionId?: string,
): Promise<SecureTransferResult> {
    return securePost<SecureTransferResult>('/api/microfinance/transfer', {
        fromAccountId,
        toAccountId,
        amount,
        description,
        ...(tellerSessionId ? { tellerSessionId } : {}),
    });
}

// ---------------------------------------------------------------------------
// Portail membre (self-service + change + transfert — PIN requis sauf statut)
// ---------------------------------------------------------------------------

async function secureGet<T>(path: string): Promise<T> {
    const user = auth.currentUser;
    if (!user) throw new Error('Non connecté — impossible d\'obtenir le token.');
    const token = await user.getIdToken();
    const res = await fetch(path, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    const parsed = parseResponseJson(text);
    if (!parsed.ok) {
        throw new MfApiError('invalid_server_response', res.status, {});
    }
    const data = parsed.data;
    if (!res.ok) {
        const errMsg = typeof data.error === 'string' ? data.error : `HTTP_${res.status}`;
        throw new MfApiError(errMsg, res.status, {});
    }
    return data as T;
}

export async function mfPortalPinStatusGet(): Promise<{ pinSet: boolean }> {
    return secureGet<{ pinSet: boolean }>('/api/microfinance/member-portal/pin');
}

export async function mfPortalSetPin(body: {
    action: 'set' | 'change';
    pin: string;
    currentPin?: string;
}): Promise<{ success: true }> {
    return securePost('/api/microfinance/member-portal/pin', body);
}

export async function mfPortalExchange(body: {
    accountId: string;
    direction: 'usd_to_local' | 'local_to_usd';
    amount: number;
    pin: string;
}): Promise<{
    success: true;
    reference: string;
    newBalanceUsd: number;
    newBalanceLocal: number;
    transactionId: string;
}> {
    return securePost('/api/microfinance/member-portal/exchange', body);
}

export async function mfPortalTransferBetweenAccounts(body: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    pin: string;
}): Promise<{ success: true; reference: string; newFromBalance: number; newToBalance: number }> {
    return securePost('/api/microfinance/member-portal/transfer', body);
}

export async function mfPortalMarkNotificationsRead(ids: string[]): Promise<{ success: true }> {
    return securePost('/api/microfinance/member-portal/notifications/read', { ids });
}

export type MfPortalWalletFxPreviewPlan =
    | {
          ok: true;
          from: string;
          to: string;
          amountFrom: number;
          amountTo: number;
          rateUsed: number;
          spreadPercent: number;
      }
    | { ok: false; error: string };

export type MfPortalWalletFxPreviewResponse = {
    localUnitsPerUsd: number;
    localCurrencyCode: string;
    spreadPercent: number;
    rwfUnitsPerUsd: number;
    cdfUnitsPerUsd: number;
    plan?: MfPortalWalletFxPreviewPlan;
};

export async function mfPortalWalletFxPreview(q?: {
    from?: 'USD' | 'CDF' | 'RWF';
    to?: 'USD' | 'CDF' | 'RWF';
    amount?: number;
}): Promise<MfPortalWalletFxPreviewResponse> {
    const sp = new URLSearchParams();
    if (q?.from) sp.set('from', q.from);
    if (q?.to) sp.set('to', q.to);
    if (q?.amount != null && Number.isFinite(q.amount)) sp.set('amount', String(q.amount));
    const qs = sp.toString();
    return secureGet<MfPortalWalletFxPreviewResponse>(
        `/api/microfinance/member-portal/wallet-fx-preview${qs ? `?${qs}` : ''}`,
    );
}

export async function mfPortalWalletConvert(body: {
    accountId: string;
    fromCurrency: 'USD' | 'CDF' | 'RWF';
    toCurrency: 'USD' | 'CDF' | 'RWF';
    amount: number;
    pin: string;
}): Promise<{
    success: true;
    reference: string;
    transactionId: string;
    from: string;
    to: string;
    amountFrom: number;
    amountTo: number;
    rateUsed: number;
    spreadPercent: number;
}> {
    return securePost('/api/microfinance/member-portal/wallet-convert', body);
}

export async function mfPortalWalletsReconcile(): Promise<{ success: true; usdWalletBalance: number }> {
    return securePost('/api/microfinance/member-portal/wallets/reconcile', {});
}

export async function mfPortalFcmToken(token: string): Promise<{ success: true }> {
    return securePost('/api/microfinance/member-portal/fcm-token', { token });
}

export async function mfPortalExternalTransfer(body: {
    channel: 'mobile_money' | 'bank' | 'bizaflow_member';
    amount: number;
    currency?: string;
    pin: string;
    phone?: string;
    bankName?: string;
    bankAccount?: string;
    beneficiaryMemberNumber?: string;
    note?: string;
}): Promise<{
    success: true;
    simulation: true;
    reference: string;
    gatewaySummary: string;
    gateway: { gatewayRef: string; status: string; latencyMs: number };
}> {
    return securePost('/api/microfinance/member-portal/external-transfer', body);
}
