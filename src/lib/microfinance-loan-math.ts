/**
 * Moteur crédit — annuité constante (mensuelle).
 *
 * Formule standard : M = P × r(1+r)^n / ((1+r)^n − 1)
 * avec r = taux_annuel / 12 / 100 (mensualisation).
 *
 * @see calcMonthlyInstallment dans microfinance-logic.ts (implémentation de référence COBAC)
 */
export { calcMonthlyInstallment as calcConstantMonthlyAnnuity } from '@/lib/microfinance-logic';
