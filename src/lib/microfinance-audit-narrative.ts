import type { MFTransaction } from '@/lib/microfinance-types';

const money = (n: number) =>
    new Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'USD' }).format(n);

/**
 * Phrase lisible pour le journal de sécurité MF (à partir des traces immuables).
 */
export function formatMicrofinanceAuditSentence(t: MFTransaction): string {
    const agent = (t.cashierName || 'Opérateur').trim();
    const membre = (t.memberName || 'Membre').trim();
    const ref = t.reference || t.id || '—';

    switch (t.type) {
        case 'deposit':
            return `${agent} a enregistré un dépôt de ${money(t.amount)} pour le membre ${membre} (réf. ${ref}).`;
        case 'withdrawal':
            if (t.approvedBy) {
                return `${agent} a effectué un retrait de ${money(t.amount)} pour ${membre} avec validation superviseur (réf. ${ref}).`;
            }
            return `${agent} a effectué un retrait de ${money(t.amount)} pour le membre ${membre} (réf. ${ref}).`;
        case 'internal_transfer':
            return `${agent} a enregistré un virement interne de ${money(t.amount)} pour ${membre} (réf. ${ref}).`;
        case 'loan_disbursement':
            return `${agent} a enregistré un décaissement de crédit de ${money(t.amount)} au profit de ${membre} (réf. ${ref}).`;
        case 'loan_repayment':
            return `${agent} a enregistré un remboursement de crédit de ${money(t.amount)} pour ${membre} (réf. ${ref}).`;
        case 'interest_credit':
            return `Crédit d’intérêts ${money(t.amount)} — ${membre} (réf. ${ref}).`;
        case 'account_fee':
            return `Frais de compte ${money(t.amount)} — ${membre} (réf. ${ref}).`;
        case 'penalty':
            return `Pénalité ${money(t.amount)} — ${membre} (réf. ${ref}).`;
        default:
            return `${agent} — opération ${t.type} de ${money(t.amount)} pour ${membre} (réf. ${ref}).`;
    }
}
