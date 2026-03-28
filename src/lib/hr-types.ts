/**
 * RH / Paie — collections Firestore :
 * - `employees` (+ sous-collection `payroll_history`)
 * - `hr_departments`, `hr_payroll_runs`, `hr_payroll_settings`, `hr_salary_advances`, `hr_attendance`
 *
 * Les souscriptions client (`mapQueryDocs` / `onSnapshot`) renseignent toujours `id` depuis `doc.id`.
 */

export type HrEmploymentStatus = 'pending_kyc' | 'active' | 'inactive' | 'terminated';

export type HrEmployeeKycStatus = 'pending' | 'verified' | 'rejected';

export interface HrEmployee {
    /** Renseigné côté client après lecture Firestore (`doc.id`). */
    id?: string;
    institutionId: string;
    fullName: string;
    email?: string;
    phone?: string;
    gender?: 'M' | 'F' | '';
    jobRole: string;
    employmentStatus: HrEmploymentStatus;
    kycStatus?: HrEmployeeKycStatus;
    kycVerifiedAt?: unknown;
    kycVerifiedBy?: string;
    baseSalaryMonthly: number;
    employeeNumber?: string;
    department?: string;
    departmentId?: string;
    hireDate?: string;
    contractEndDate?: string;
    /** Adresse postale (peut être renseignée après validation RH via portail employé). */
    address?: string;
    /** Compte Mobile Money ou référence de paiement. */
    mobileMoneyNumber?: string;
    /** IBAN / RIB (export virements bancaires). */
    iban?: string;
    /** BIC / SWIFT (optionnel). */
    swiftBic?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export interface HrDepartment {
    id?: string;
    institutionId: string;
    name: string;
    code?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
}

/** Cycle : brouillon RH → validation RH → comptable → payé */
export type HrPayrollRunStatus =
    | 'draft'
    | 'awaiting_hr_validation'
    | 'awaiting_accountant'
    | 'accountant_approved'
    | 'paid';

export interface HrPayrollLineDetail {
    employeeId: string;
    fullName: string;
    jobRole: string;
    baseSalary: number;
    bonuses: number;
    overtimeAmount: number;
    absenceDeduction: number;
    advanceRepayment: number;
    /** Remboursement prêt employé (interne), déduit du brut imposable comme l’avance. */
    loanRepayment?: number;
    /** Surlignage UX : montant issu d’une suggestion automatique à la création / bouton « Appliquer suggestions ». */
    advanceRepaymentAutoSuggested?: boolean;
    loanRepaymentAutoSuggested?: boolean;
    grossTaxable: number;
    /** Base soumise au calcul CNSS (après plafond éventuel). */
    cnssContributableBase?: number;
    cnssEmployee: number;
    /** Part patronale CNSS estimée sur la période (information comptable / fiche). */
    cnssEmployerAccrual?: number;
    ipr: number;
    netPay: number;
}

/** Taux et plafonds figés sur une paie (brouillon créé à un instant T). */
export interface HrPayrollFiscalSnapshot {
    taxRateIpr: number;
    socialRateEmployee: number;
    socialRateEmployer: number;
    /** Plafond mensuel de la base cotisable CNSS ; `null` = sans plafond. */
    cnssMaxContributableMonthly: number | null;
}

/** Document `hr_payroll_settings/{institutionId}` — paramètres par défaut de l’entreprise. */
export interface HrPayrollSettings extends HrPayrollFiscalSnapshot {
    institutionId: string;
    updatedAt?: unknown;
    updatedBy?: string;
}

export interface HrPayrollRun {
    id?: string;
    institutionId: string;
    period: string;
    status: HrPayrollRunStatus;
    /** @deprecated préférer lecture via snapshot fiscal ; conservé pour compatibilité Firestore. */
    cnssEmployeePercent: number;
    /** @deprecated préférer taxRateIpr dans fiscalSnapshotApplied ou champs explicites identiques. */
    iprPercentOnTaxable: number;
    /** Part employeur (%) — figé avec le brouillon. */
    cnssEmployerPercent?: number;
    /** Plafond base cotisable — figé avec le brouillon. */
    cnssMaxContributableMonthly?: number | null;
    lines: HrPayrollLineDetail[];
    totalNetPay?: number;
    submittedToAccountantAt?: unknown;
    hrValidatedAt?: unknown;
    hrValidatedBy?: string;
    accountantApprovedAt?: unknown;
    accountantApprovedBy?: string;
    paidAt?: unknown;
    paidBy?: string;
    journalEntryRef?: string;
    /** À l’enregistrement « payé » : IDs employés présents sur la paie (contrôle d’accès portail). */
    paidLineEmployeeIds?: string[];
    createdAt?: unknown;
    updatedAt?: unknown;
    createdBy?: string;
}

/** Annonces internes entreprise (hors publicités `promotions`). */
export interface CompanyAnnouncement {
    id?: string;
    companyId: string;
    title: string;
    body: string;
    imageUrl?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
    createdBy?: string;
}

/** Métadonnées document RH (PDF) — fichier dans Storage à `storagePath` ou URL directe. */
export interface EmployeeDocumentMeta {
    id?: string;
    companyId: string;
    employeeId: string;
    label: string;
    kind?: 'contract' | 'rules' | 'other';
    storagePath?: string;
    downloadUrl?: string;
    fileName?: string;
    createdAt?: unknown;
}

export interface HrPayrollHistoryEntry {
    id?: string;
    runId: string;
    period: string;
    snapshot: HrPayrollLineDetail;
    /** Taux et plafonds effectivement appliqués au moment du paiement. */
    fiscalSnapshotApplied?: HrPayrollFiscalSnapshot;
    paidAt?: unknown;
    createdAt?: unknown;
}

export type HrSalaryAdvanceStatus =
    | 'pending_accountant'
    | 'approved'
    | 'rejected'
    | 'disbursed';

export interface HrSalaryAdvance {
    id?: string;
    institutionId: string;
    employeeId: string;
    employeeName: string;
    amount: number;
    /** Solde restant à rembourser (renseigné à la mise en paiement de l’avance, puis diminué à chaque paie). */
    remainingBalance?: number;
    reason?: string;
    status: HrSalaryAdvanceStatus;
    requestedBy?: string;
    requestedAt?: unknown;
    validatedBy?: string;
    validatedAt?: unknown;
    rejectedReason?: string;
    disbursedAt?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export type HrAttendanceStatus = 'present' | 'absent' | 'leave' | 'half_day';

export interface HrAttendanceRecord {
    id?: string;
    institutionId: string;
    employeeId: string;
    date: string;
    status: HrAttendanceStatus;
    note?: string;
    recordedBy?: string;
    createdAt?: unknown;
}

export interface HrPayrollParams {
    cnssEmployeePercent: number;
    iprPercentOnTaxable: number;
    cnssEmployerPercent: number;
    /** Base maximale soumise aux cotisations CNSS (salarié + patronale) ; `null` / omis = pas de plafond. */
    cnssMaxContributableMonthly?: number | null;
}

export type HrLeaveRequestStatus = 'pending_manager' | 'approved' | 'rejected';

export type HrLeaveType = 'annual' | 'sick' | 'unpaid' | 'other';

export type HrEmployeeProfileRequestStatus = 'pending_hr' | 'approved' | 'rejected';

/** Demande de mise à jour des coordonnées employé (portail → validation RH). */
export interface HrEmployeeProfileRequest {
    id?: string;
    institutionId: string;
    employeeId: string;
    employeeUserUid?: string;
    proposedPhone?: string;
    proposedAddress?: string;
    proposedMobileMoney?: string;
    note?: string;
    status: HrEmployeeProfileRequestStatus;
    createdAt?: unknown;
    updatedAt?: unknown;
    decidedBy?: string;
    decidedAt?: unknown;
    rejectionReason?: string;
}

export interface HrLeaveRequest {
    id?: string;
    institutionId: string;
    employeeId: string;
    employeeName: string;
    leaveType: HrLeaveType;
    startDate: string;
    endDate: string;
    note?: string;
    status: HrLeaveRequestStatus;
    requestedBy?: string;
    requestedAt?: unknown;
    decidedBy?: string;
    decidedAt?: unknown;
    rejectionReason?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export type HrEmployeeLoanStatus = 'active' | 'completed' | 'suspended';

export interface HrLoanInstallment {
    payrollPeriod: string;
    totalDue: number;
    principal: number;
    interest: number;
    paid: boolean;
    paidAt?: unknown;
    paidPayrollRunId?: string;
}

export interface HrEmployeeLoan {
    id?: string;
    institutionId: string;
    employeeId: string;
    employeeName: string;
    principal: number;
    annualRatePercent: number;
    durationMonths: number;
    startPeriod: string;
    status: HrEmployeeLoanStatus;
    installments: HrLoanInstallment[];
    remainingPrincipal?: number;
    createdAt?: unknown;
    updatedAt?: unknown;
    createdBy?: string;
}

/** @deprecated utiliser HrPayrollLineDetail */
export interface HrPayrollLine {
    employeeId: string;
    fullName: string;
    jobRole: string;
    baseGross: number;
    cnssEmployee: number;
    ipr: number;
    netPay: number;
}
