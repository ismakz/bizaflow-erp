/**
 * Phase D — Interopérabilité paie (exports MM / banque, webhooks).
 */

export type MobileMoneyOperatorId = 'mpesa_bulk' | 'orange_money' | 'airtel_money' | 'generic_mm';

export type BankExportFormatId = 'csv_sepa_style' | 'csv_swift_reference';

/** Document `hr_payroll_integration/{institutionId}` */
export interface HrPayrollIntegrationSettings {
    institutionId: string;
    /** URL HTTPS appelée lorsque `payroll.paid` (serveur Next.js relaie la requête). */
    outboundWebhookUrl?: string;
    /** Secret pour signature `X-Bizaflow-Signature` (HMAC-SHA256 du corps JSON). */
    outboundWebhookSecret?: string;
    /** Indicatif pays par défaut pour normaliser les MSISDN (ex. 243, 254). */
    defaultPhoneCountryCode?: string;
    updatedAt?: unknown;
    updatedBy?: string;
}

export interface PayrollPaidWebhookPayload {
    event: 'payroll.paid';
    institutionId: string;
    runId: string;
    period: string;
    paidByUid: string;
    totals: {
        totalNet: number;
        employeeCount: number;
    };
    occurredAt: string;
}
