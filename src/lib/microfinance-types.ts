/**
 * BIZAFLOW — Module Microfinance
 * Conforme aux normes COBAC / BCC (Banque Centrale du Congo)
 */

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export type MFAccountType = 'savings' | 'current' | 'term_deposit';
export type MFAccountStatus = 'active' | 'frozen' | 'closed';
export type MFMemberStatus = 'active' | 'suspended' | 'closed';
export type MFTransactionType =
    | 'deposit'
    | 'withdrawal'
    | 'interest_credit'
    | 'account_fee'
    | 'loan_disbursement'
    | 'loan_repayment'
    | 'internal_transfer'
    | 'currency_exchange'
    | 'penalty';
export type MFTransactionChannel = 'teller' | 'mobile' | 'system' | 'eod';
export type MFTransactionStatus = 'pending' | 'completed' | 'rejected' | 'awaiting_approval';

export type MFLoanStatus =
    | 'pending'
    | 'pending_approval'
    | 'under_review'
    | 'approved'
    | 'rejected'
    | 'disbursed'
    | 'active'
    | 'completed'
    | 'written_off';

/** Classification COBAC des créances */
export type MFLoanClassification =
    | 'performing'    // Saines — 0-30 j retard
    | 'watch'         // Sous surveillance — 30-90 j
    | 'substandard'   // Douteuses — 90-180 j
    | 'doubtful'      // Contentieux — 180-365 j
    | 'loss';         // Pertes — > 365 j

// ---------------------------------------------------------------------------
// Beneficiary
// ---------------------------------------------------------------------------

export interface MFBeneficiary {
    name: string;
    relationship: string;
    phone: string;
    nationalId?: string;
    percentage: number; // % of estate (must sum to 100)
}

// ---------------------------------------------------------------------------
// Member (KYC)
// ---------------------------------------------------------------------------

export interface MFMember {
    id?: string;
    institutionId: string;          // UID du marchand microfinance
    memberNumber: string;           // Numéro de membre unique (ex: MBR-2024-0001)
    fullName: string;
    gender?: 'M' | 'F';
    dateOfBirth?: string;           // YYYY-MM-DD
    phone: string;
    email?: string;
    address?: string;
    city?: string;
    occupation?: string;
    nationalId: string;             // Numéro CNI / Passeport
    nationalIdType?: 'cni' | 'passport' | 'permis';
    photoUrl?: string;
    signatureUrl?: string;
    nationalIdDocumentUrl?: string;
    addressProofUrl?: string;
    beneficiaries: MFBeneficiary[];
    status: MFMemberStatus;
    createdAt: any;
    createdBy: string;              // UID de l'agent
    /** Nom affiché de l'agent ayant enregistré le membre (audit) */
    registeredByName?: string;
    updatedAt?: any;
    kycVerified: boolean;
    /** 'verified' = seul statut autorisant un retrait (vérifié par API Route) */
    kycStatus?: 'pending' | 'verified' | 'rejected';
    kycVerifiedBy?: string;
    kycVerifiedAt?: any;
    notes?: string;
    /** Langue préférée pour SMS / notifications (fr, en, ln, sw, rw, …). */
    preferredLanguage?: string;
    /** Jetons FCM pour notifications push (portail membre). */
    fcmTokens?: string[];
}

/** Portefeuille agrégé par devise — sous-collection `mf_members/{id}/wallets/{USD|CDF|RWF}`. */
export interface MFWallet {
    institutionId: string;
    memberId: string;
    currencyCode: 'USD' | 'CDF' | 'RWF';
    balance: number;
    updatedAt?: unknown;
}

// ---------------------------------------------------------------------------
// Account (sub-compte membre)
// ---------------------------------------------------------------------------

export interface MFAccount {
    id?: string;
    institutionId: string;
    memberId: string;
    memberName: string;
    accountNumber: string;          // Numéro de compte unique (ex: ACC-2024-001-001)
    type: MFAccountType;
    balance: number;                // Solde courant (USD)
    /** Solde affiché en devise locale (guichet / portail membre), si renseigné. */
    localBalance?: number;
    interestRate: number;           // Taux d'intérêt annuel (%)
    maintenanceFee?: number;        // Frais de tenue de compte mensuel
    status: MFAccountStatus;
    openedAt: any;
    openedBy: string;
    closedAt?: any;
    lastInterestDate?: any;         // Dernière application d'intérêts
    maturityDate?: any;             // Pour les DAT uniquement
    termMonths?: number;            // Durée DAT
    minimumBalance?: number;
    // Totaux cumulés pour reporting
    totalDeposits: number;
    totalWithdrawals: number;
    totalInterestEarned: number;
}

// ---------------------------------------------------------------------------
// Transaction (piste d'audit immuable)
// ---------------------------------------------------------------------------

export interface MFTransaction {
    id?: string;
    institutionId: string;
    accountId: string;
    memberId: string;
    memberName: string;
    accountNumber: string;
    type: MFTransactionType;
    amount: number;
    balanceBefore: number;
    balanceAfter: number;
    reference: string;              // Référence unique (ex: TXN-20240101-0001)
    description: string;
    cashierId: string;
    cashierName: string;
    approvedBy?: string;            // Pour les gros montants (double validation)
    approvedAt?: any;
    status: MFTransactionStatus;
    timestamp: any;
    channel: MFTransactionChannel;
    loanId?: string;                // Si lié à un crédit
    /** Devise du montant principal `amount` (défaut historique : USD). */
    currency?: string;
    /** Deuxième jambe de change (ex. CDF reçu). */
    counterCurrency?: string;
    counterAmount?: number;
    fxRateUsed?: number;
    fxSpreadPercent?: number;
    // Immutabilité : jamais de delete ni d'update côté client
    ipAddress?: string;
    deviceId?: string;
}

// ---------------------------------------------------------------------------
// Amortization entry (ligne du tableau d'amortissement)
// ---------------------------------------------------------------------------

export interface MFAmortizationEntry {
    period: number;             // Numéro d'échéance
    paymentDate: string;        // YYYY-MM-DD
    principal: number;          // Part capital
    interest: number;           // Part intérêts
    insurance: number;          // Part assurance
    /** Frais de dossier (souvent sur la 1re échéance — aperçu simulation) */
    dossierFee?: number;
    penalty: number;            // Pénalités si retard (0 par défaut)
    totalPayment: number;       // Mensualité totale
    remainingBalance: number;   // Capital restant dû
    paidAt?: string;            // Date de paiement effectif
    status: 'pending' | 'paid' | 'overdue' | 'partial';
}

// ---------------------------------------------------------------------------
// Loan
// ---------------------------------------------------------------------------

export interface MFLoan {
    id?: string;
    institutionId: string;
    memberId: string;
    memberName: string;
    accountNumber: string;
    loanNumber: string;             // Numéro de prêt (ex: LN-2024-0001)
    /** Compte épargne/courant cible pour le décaissement (ID Firestore) */
    linkedAccountId?: string;
    amount: number;                 // Montant sollicité
    disbursedAmount?: number;       // Montant effectivement décaissé
    interestRate: number;           // Taux annuel (%)
    penaltyRate: number;            // Taux pénalité de retard (% / mois)
    insuranceRate: number;          // Taux assurance (% du capital)
    durationMonths: number;
    installmentAmount: number;      // Mensualité calculée (référence moteur mensuel)
    purpose: string;
    /** Catégorie d'objet (commerce, agriculture, etc.) */
    purposeCategory?: string;
    /** Fréquence de remboursement souhaitée (métadonnée — échéancier opérationnel mensuel au décaissement) */
    repaymentFrequency?: 'weekly' | 'biweekly' | 'monthly';
    /** Montant périodique simulé (hors mensualité standard) */
    simulatedPeriodicInstallment?: number;
    /** Frais de dossier facturés (aperçu / une fois) */
    fileFeeAmount?: number;
    /** Multiplicateur épargne appliqué à la soumission */
    loanSavingsMultiplierRule?: number;
    /** Indicateur mensualité / épargne (%) au moment de la demande */
    debtToSavingsRatioPercent?: number;
    /** Mensualité / revenu déclaré (%) si revenu renseigné */
    debtToIncomeRatioPercent?: number;
    /** Membres garants (IDs) */
    guarantorMemberIds?: string[];
    /** URLs Storage (garanties, contrats) */
    guaranteeDocumentUrls?: string[];
    /** Avis technique agent de crédit */
    agentTechnicalNote?: string;
    /** Revenu mensuel déclaré (optionnel) — pour ratio d’endettement */
    declaredMonthlyIncome?: number;
    guaranteeType?: string;
    guaranteeDescription?: string;
    guaranteeValue?: number;
    status: MFLoanStatus;
    classification: MFLoanClassification;
    agentId: string;                // Agent de crédit demandeur
    agentName: string;
    reviewedBy?: string;
    reviewedAt?: any;
    approvedBy?: string;
    approvedAt?: any;
    rejectionReason?: string;
    disbursedBy?: string;
    disbursementDate?: any;
    disbursementAccountId?: string; // Compte crédité
    paidAmount: number;
    remainingBalance: number;
    overdueAmount: number;          // Montant des impayés
    overdueInstallments: number;    // Nombre d'échéances en retard
    daysPastDue: number;
    provisionRate?: number;         // Taux de provision requis (selon classification)
    nextPaymentDate?: any;
    lastPaymentDate?: any;
    completedAt?: any;
    createdAt: any;
    // Amortization stored as sub-collection /mf_loans/{id}/schedule
}

/** Demande issue du simulateur — collection Firestore `loan_applications`. */
export type MFLoanApplicationStatus = 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';

export interface MFLoanApplicationScheduleRow {
    month: number;
    principalPaid: number;
    interest: number;
    remainingBalance: number;
}

export interface MFLoanApplication {
    id?: string;
    institutionId: string;
    status: MFLoanApplicationStatus;
    principalAmount: number;
    annualInterestRatePercent: number;
    durationMonths: number;
    /** Échéancier mensuel (capital + intérêt + solde, sans assurance ici). */
    schedule: MFLoanApplicationScheduleRow[];
    createdByUid: string;
    createdByName: string;
    source: 'loan_simulator';
    createdAt?: unknown;
    reviewedByUid?: string;
    reviewedByName?: string;
    reviewedAt?: unknown;
    rejectionReason?: string;
}

// ---------------------------------------------------------------------------
// EOD (End of Day) Report
// ---------------------------------------------------------------------------

export interface MFEODReport {
    id?: string;
    institutionId: string;
    date: string;                   // YYYY-MM-DD
    openingBalance: number;         // Solde caisse ouverture
    closingBalance: number;         // Solde caisse fermeture
    totalDeposits: number;
    totalWithdrawals: number;
    totalLoanDisbursements: number;
    totalLoanRepayments: number;
    totalInterestCredited: number;
    totalFees: number;
    transactionCount: number;
    cashVariance: number;           // Écart (closingBalance - openingBalance - net flow)
    status: 'open' | 'closed' | 'reconciled';
    closedBy?: string;
    closedAt?: any;
    notes?: string;
    createdAt: any;
}

// ---------------------------------------------------------------------------
// SMS Queue (hook pour futures intégrations)
// ---------------------------------------------------------------------------

/**
 * Trace guichet immuable écrite par l’API (collection `audit_logs`).
 * Lecture côté client selon règles Firestore.
 */
export interface MFAuditLog {
    id?: string;
    institutionId: string;
    category: string;
    action: 'deposit' | 'withdrawal' | 'internal_transfer' | 'loan_disbursement';
    agentUid: string;
    agentName: string;
    ip: string;
    reference: string;
    transactionId: string;
    amount: number;
    accountId?: string | null;
    memberId?: string | null;
    memberName?: string | null;
    accountNumber?: string | null;
    doubleSignatureRequired: boolean;
    approverUid?: string | null;
    approverName?: string | null;
    extra?: Record<string, unknown> | null;
    occurredAt: unknown;
}

/** Notification in-app portail membre (écriture Admin SDK). */
export interface MFMemberNotification {
    id?: string;
    institutionId: string;
    memberId: string;
    type: 'deposit' | 'withdrawal' | 'currency_exchange' | 'internal_transfer' | 'loan_repayment' | 'loan_disbursement' | 'info';
    title: string;
    body: string;
    read: boolean;
    reference?: string;
    transactionId?: string;
    createdAt: unknown;
    readAt?: unknown;
}

export interface MFSMSQueue {
    id?: string;
    institutionId: string;
    memberId: string;
    phone: string;
    message: string;
    transactionRef: string;
    status: 'pending' | 'sent' | 'failed';
    scheduledAt: any;
    sentAt?: any;
    provider?: string;              // 'twilio' | 'africastalking' | 'vonage'
    retryCount: number;
}

// ---------------------------------------------------------------------------
// Dashboard KPIs
// ---------------------------------------------------------------------------

export interface MFDashboardKPIs {
    totalMembers: number;
    activeAccounts: number;
    totalSavings: number;           // Total épargne collectée
    totalCreditDisbursed: number;   // Total crédit décaissé
    totalOutstanding: number;       // Encours de crédit
    totalOverdue: number;           // Impayés
    portfolioAtRisk: number;        // PAR > 30 jours (%)
    /** PAR : part de l'encours avec retard > 1 jour (jours calendaires). */
    portfolioAtRisk1d: number;
    /** PAR : part de l'encours avec retard > 30 jours. */
    portfolioAtRisk30d: number;
    /** PAR : part de l'encours avec retard > 90 jours. */
    portfolioAtRisk90d: number;
    liquidityRatio: number;         // Ratio de liquidité (%)
    todayDeposits: number;
    todayWithdrawals: number;
    todayLoanRepayments: number;
    pendingLoanApplications: number;
}

// ---------------------------------------------------------------------------
// Provision rates per classification (COBAC)
// ---------------------------------------------------------------------------

export const MF_PROVISION_RATES: Record<MFLoanClassification, number> = {
    performing:  0.0,
    watch:       0.05,
    substandard: 0.25,
    doubtful:    0.50,
    loss:        1.00,
};

// ---------------------------------------------------------------------------
// Account type labels
// ---------------------------------------------------------------------------

export const MF_ACCOUNT_TYPE_LABELS: Record<MFAccountType, string> = {
    savings:      'Compte Épargne à Vue',
    current:      'Compte Courant',
    term_deposit: 'Dépôt à Terme (DAT)',
};

export const MF_ACCOUNT_TYPE_COLORS: Record<MFAccountType, string> = {
    savings:      'text-emerald-400 border-emerald-400/30 bg-emerald-400/5',
    current:      'text-blue-400 border-blue-400/30 bg-blue-400/5',
    term_deposit: 'text-amber-400 border-amber-400/30 bg-amber-400/5',
};

export const MF_LOAN_CLASSIFICATION_LABELS: Record<MFLoanClassification, string> = {
    performing:  'Saine',
    watch:       'Sous surveillance',
    substandard: 'Douteuse',
    doubtful:    'Contentieux',
    loss:        'Perte',
};

export const MF_LOAN_CLASSIFICATION_COLORS: Record<MFLoanClassification, string> = {
    performing:  'text-green-400 bg-green-500/10 border-green-500/20',
    watch:       'text-yellow-400 bg-yellow-500/10 border-yellow-500/20',
    substandard: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
    doubtful:    'text-red-400 bg-red-500/10 border-red-500/20',
    loss:        'text-gray-400 bg-gray-500/10 border-gray-500/20',
};

// ---------------------------------------------------------------------------
// Double-Entry Bookkeeping (Comptabilité en partie double)
// ---------------------------------------------------------------------------

export type MFJournalEntryType = 'debit' | 'credit';

export interface MFJournalLine {
    accountCode: string;        // ex: 'AGENCY_CASH' | 'CLIENT_SAV_001' | 'LOAN_PORTFOLIO'
    accountLabel: string;
    type: MFJournalEntryType;
    amount: number;
}

/**
 * Chaque écriture comptable lie exactement 2 lignes (débit = crédit).
 * Stockée dans /mf_double_entries (immuable).
 */
export interface MFDoubleEntry {
    id?: string;
    institutionId: string;
    date: string;               // YYYY-MM-DD
    reference: string;          // même référence que MFTransaction
    transactionId: string;
    description: string;
    lines: MFJournalLine[];     // toujours sum(debit) == sum(credit)
    createdAt: any;
    createdBy: string;
}

/**
 * Compte de Caisse de l'Agence — solde agrégé en temps réel.
 * Une seule entrée par institution dans /mf_agency_cash/{institutionId}.
 */
export interface MFAgencyCash {
    institutionId: string;
    balance: number;            // Solde courant caisse physique
    totalIn: number;            // Total encaissements cumulés
    totalOut: number;           // Total décaissements cumulés
    lastMovementAt: any;
    lastMovementRef: string;
}

/**
 * Seuil (USD) : retrait guichet nécessitant une double signature (ID superviseur).
 * Aligné demande produit (ex. > 1000 $).
 */
export const MF_LARGE_AMOUNT_THRESHOLD = 1000;

/** Alias explicite pour la doc métier « double signature ». */
export const MF_DOUBLE_SIGNATURE_WITHDRAWAL_USD = MF_LARGE_AMOUNT_THRESHOLD;

// Default interest rates
export const MF_DEFAULT_SAVINGS_RATE = 4.0;   // 4% p.a.
export const MF_DEFAULT_LOAN_RATE    = 18.0;  // 18% p.a.
export const MF_DEFAULT_PENALTY_RATE = 2.0;   // 2% / mois
export const MF_DEFAULT_INSURANCE_RATE = 0.5; // 0.5% du capital
/** Frais de dossier par défaut (% du capital demandé) — paramétrable par l’admin MF */
export const MF_DEFAULT_LOAN_FILE_FEE_PERCENT = 1;
/** Plafond demande / solde épargne par défaut (×) — paramétrable par l’admin MF */
export const MF_DEFAULT_MAX_LOAN_VS_SAVINGS_MULTIPLIER = 5;

// ---------------------------------------------------------------------------
// Internal Credit Score (Score Interne de Crédit)
// ---------------------------------------------------------------------------

export interface MFCreditGrade {
    grade: 'A' | 'B' | 'C' | 'D';
    score: number;           // 0–100
    label: string;
    color: string;           // Tailwind text class
    bgColor: string;         // Tailwind bg+border classes
    details: string[];       // Human-readable breakdown
    /** Plafond indicatif de crédit (USD) à partir de l'épargne + la note. */
    suggestedMaxLoanUsd: number;
}

// ---------------------------------------------------------------------------
// Teller Session (Session de Guichet)
// ---------------------------------------------------------------------------

export interface MFTellerSession {
    id?: string;
    institutionId: string;
    cashierId: string;
    cashierName: string;
    status: 'open' | 'closed';
    openedAt: any;
    closedAt?: any;
    /** Fond de caisse à l'ouverture (total calculé depuis denominations) */
    openingCash: number;
    openingDenominations: Record<string, number>;
    /** Cash physique compté à la fermeture */
    closingCash?: number;
    closingDenominations?: Record<string, number>;
    /** Solde système attendu (caisse d'ouverture + dépôts - retraits de la session) */
    systemClosingBalance?: number;
    /** Écart : closingCash - systemClosingBalance */
    variance?: number;
    totalDeposits: number;
    totalWithdrawals: number;
    totalTransfers: number;
    totalTransactions: number;
    notes?: string;
}

/** Coupures disponibles pour le comptage de caisse (USD) */
export const MF_BILL_DENOMINATIONS = [100, 50, 20, 10, 5, 2, 1] as const;
export type MFBillDenomination = (typeof MF_BILL_DENOMINATIONS)[number];
