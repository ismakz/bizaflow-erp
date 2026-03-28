import { auth } from '@/lib/firebase';
import type { PayrollPaidWebhookPayload } from '@/lib/payroll-interop-types';

/**
 * Appelle l’API Next.js qui relaie vers `outboundWebhookUrl` (config Firestore `hr_payroll_integration`).
 * Ne bloque pas la paie en cas d’échec réseau.
 */
export async function dispatchPayrollPaidWebhookClient(payload: PayrollPaidWebhookPayload): Promise<void> {
    try {
        const user = auth.currentUser;
        if (!user) return;
        const token = await user.getIdToken();
        const res = await fetch('/api/hr/payroll-webhook-dispatch', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
        });
        if (!res.ok && res.status !== 503) {
            const txt = await res.text().catch(() => '');
            console.warn('[Bizaflow] payroll webhook dispatch', res.status, txt);
        }
    } catch (e) {
        console.warn('[Bizaflow] payroll webhook dispatch failed', e);
    }
}
