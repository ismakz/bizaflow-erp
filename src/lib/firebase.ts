import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import {
    getFirestore,
    initializeFirestore,
    memoryLocalCache,
    persistentLocalCache,
    persistentMultipleTabManager,
    doc,
    setDoc,
    getDoc,
    getDocs,
    collection,
    query,
    limit,
    where,
    serverTimestamp,
    increment,
    runTransaction,
    updateDoc,
    deleteDoc,
    deleteField,
    writeBatch,
    orderBy,
    onSnapshot,
    addDoc,
    DocumentSnapshot,
    Transaction as FirestoreTransaction
} from "firebase/firestore";
import {
    createUserWithEmailAndPassword,
    EmailAuthProvider,
    reauthenticateWithCredential,
    updatePassword,
    signOut
} from "firebase/auth";

export const AGENT_COMMISSION = 0.10; // 5% of 2.00
export const DIRECTOR_COMMISSION = 0.10; // 5% of 2.00
export const SUBSCRIPTION_UNIT_PRICE = 2.00;

export const PLAN_PRICES = {
    standard: 2.0,
    business:   20.0,
    /** Supermarches et grandes alimentations -- Multi-POS, Rayons, Sessions de caisse. */
    supermarket: 30.0,
    industry:   35.0,
    /** Licence mensuelle de référence établissement scolaire (facturation souvent par blocs 1–12 mois). */
    school: 50.0,
    /** Module AVEC — coopératives d’épargne et de crédit. */
    avec: 5.0,
    /** Microfinance / Institution de Micro-Crédit - COBAC/BCC compliant. */
    microfinance: 100.0,
} as const;

export type SubscriptionPlanKey = keyof typeof PLAN_PRICES;

/**
 * Plan tarifaire dérivé du profil (ne confond pas avec le rôle ERP : chaque businessType garde ses écrans).
 */
export const getMerchantPlan = (merchant: UserProfile | any): SubscriptionPlanKey => {
    if (merchant.businessType === "school") return "school";
    if (merchant.businessType === "avec") return "avec";
    if (merchant.businessType === "supermarket") return "supermarket";
    if (merchant.businessType === "microfinance") return "microfinance";
    const pt = merchant.plan_type as string | undefined;
    if (pt) {
        if (pt in PLAN_PRICES) return pt as SubscriptionPlanKey;
        const ptLc = pt.toLowerCase();
        if (ptLc in PLAN_PRICES) return ptLc as SubscriptionPlanKey;
    }
    if (merchant.selectedPlan) {
        if (merchant.selectedPlan === "expansion") return "business";
        const sp = merchant.selectedPlan as string;
        if (sp in PLAN_PRICES) return sp as SubscriptionPlanKey;
        const spLc = sp.toLowerCase();
        if (spLc in PLAN_PRICES) return spLc as SubscriptionPlanKey;
        if (sp === "standard" || spLc === "standard") return "standard";
    }
    if (merchant.businessType === "production") return "industry";
    if (merchant.businessType === "business") return "business";
    return "standard";
};

/**
 * Prix mensuel de référence pour un plan (USD).
 */
export const getPlanPrice = (plan: string): number => {
    return (PLAN_PRICES as Record<string, number>)[plan] ?? 2.0;
};

// OHADA Class 5 Treasury Accounts
export const ACCOUNTS = {
    BANK_LOCAL: '5211',
    BANK_DEVISES: '5212',
    POSTAL_CHECK: '531',
    MOBILE_MONEY: '552',
    CASH_MAIN: '5711',
    CASH_BRANCH: '572',
    INTERNAL_TRANSFER: '585',
    // Charges (Class 6)
    PURCHASES: '60',
    TRANSPORT: '61',
    EXTERNAL_SERVICES: '62'
};

export const changeUserPassword = async (oldPassword: string, newPassword: string) => {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error("Aucun utilisateur connecté");

    // Create credential
    const credential = EmailAuthProvider.credential(user.email, oldPassword);

    try {
        // Step 1: Reauthenticate
        await reauthenticateWithCredential(user, credential);

        // Step 2: Update Password
        await updatePassword(user, newPassword);

        // Step 3: Sign out
        await signOut(auth);

        return true;
    } catch (err: any) {
        if (err.code === 'auth/wrong-password') {
            throw new Error("Ancien mot de passe incorrect");
        }
        throw err;
    }
};


const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

// During `next build` on Vercel, env vars might not be present (depending on configuration).
// Avoid initializing Firebase if required values are missing, so the build can still succeed.
const hasFirebaseEnv =
    Object.values(firebaseConfig).every((v) => typeof v === "string" && v.trim().length > 0);

// Runtime Validation for Production
if (typeof window !== "undefined") {
    const missingKeys = Object.entries(firebaseConfig)
        .filter(([_, value]) => !value)
        .map(([key]) => key);

    if (missingKeys.length > 0) {
        // Only alert once per session to avoid infinite loops if it's in a re-render
        if (!(window as any).__BIZAFLOW_ALERTE_DONE__) {
            (window as any).__BIZAFLOW_ALERTE_DONE__ = true;
            alert(`🚨 ERREUR CONFIGURATION BIZAFLOW :\n\nLes variables suivantes sont manquantes sur Vercel :\n${missingKeys.join('\n')}\n\nVérifiez vos SECRETS dans le tableau de bord Vercel.`);
        }
    }
}

// Initialize Firebase (only when env vars are available)
const app = hasFirebaseEnv
    ? getApps().length > 0
        ? getApp()
        : initializeApp(firebaseConfig)
    : (null as any);
const auth = hasFirebaseEnv ? getAuth(app) : (null as any);

// Firestore: use persistent multi-tab cache in production so the app can work
// offline and sync when online. In development, use in-memory cache only: the
// IndexedDB + multi-tab layer is prone to INTERNAL ASSERTION / WatchChangeAggregator
// errors with Next.js Fast Refresh and React Strict Mode.
// In SSR (build time) we fall back to a plain Firestore instance.
const db = hasFirebaseEnv
    ? (() => {
        // Only customize local cache on the client side.
        if (typeof window !== "undefined") {
            try {
                const useMemoryOnly =
                    process.env.NODE_ENV === "development" ||
                    process.env.NEXT_PUBLIC_FIRESTORE_DEV_MEMORY === "1";
                return initializeFirestore(app, {
                    localCache: useMemoryOnly
                        ? memoryLocalCache()
                        : persistentLocalCache({
                              tabManager: persistentMultipleTabManager(),
                          }),
                });
            } catch (e: any) {
                // initializeFirestore throws if Firestore was already initialized.
                // Fall back to the existing instance.
                console.warn("[Firestore] Already initialized, reusing existing instance:", e?.message);
                return getFirestore(app);
            }
        }
        return getFirestore(app);
    })()
    : (null as any);

const storage = hasFirebaseEnv ? getStorage(app) : (null as any);

export { app, auth, db, storage };

// Initialize Secondary App for Staff Creation (to avoid signing out current user)
export const secondaryApp = hasFirebaseEnv
    ? getApps().find((a) => a.name === "Secondary") || initializeApp(firebaseConfig, "Secondary")
    : (null as any);
export const secondaryAuth = hasFirebaseEnv ? getAuth(secondaryApp) : (null as any);

// Portail parent : Auth + Firestore isolés pour ne pas écraser la session ERP (email/mot de passe)
export const parentPortalApp = hasFirebaseEnv
    ? getApps().find((a) => a.name === "ParentPortal") || initializeApp(firebaseConfig, "ParentPortal")
    : (null as any);
export const parentPortalAuth = hasFirebaseEnv ? getAuth(parentPortalApp) : (null as any);
export const parentPortalDb = hasFirebaseEnv ? getFirestore(parentPortalApp) : (null as any);

// Types for ERP Hierarchy
export type UserRole =
    | 'CEO'
    | 'director'
    | 'agent'
    | 'merchant'
    | 'admin_mf'
    | 'staff'
    | 'support'
    | 'member'
    | 'employee'
    | 'Enseignant'
    | 'Surveillant'
    | 'Comptable'
    | 'Directeur'
    | 'Proviseur adjoint'
    | 'Secrétaire'
    | 'Préfet des études'
    | 'Coordinateur'
    | 'Gardien de sécurité'
    | 'Bibliothécaire'
    | 'Laborantin'
    | 'Agent de maintenance';

export interface UserProfile {
    uid: string;
    email: string;
    name?: string;
    role: UserRole;
    createdAt: any;
    city?: string;
    province?: string;
    country?: string;
    canManageCities?: boolean;
    assignedCity?: string;
    assignedProvince?: string;
    assignedCountry?: string;
    managedBy?: string;
    supervisorId?: string;
    agentCode?: string;
    businessName?: string;
    recruitedBy?: string;
    location?: { lat: number; lng: number };
    // Economic fields (Legacy)
    balance?: number;
    // New Wallet Fields
    solde_actuel?: number;
    gains_totaux?: number;
    tenantId?: string;
    referralCode?: string;
    totalRecruitments?: number;
    // Recurring Subscription Fields
    subscriptionStatus?: 'active' | 'overdue' | 'unpaid';
    monthlySubscriptionAmount?: number;
    lastPaymentDate?: any;
    businessLogo?: string;
    branchCount?: number; // Number of additional branches
    merchantId?: string; // ID of the merchant for staff/agents
    groupId?: string; // AVEC group ID for members
    branchId?: string; // ID of the branch for staff/agents
    agentId?: string; // Standardized ID of the agent for recruitment
    isApproved?: boolean; // New: Subscription/Validation status

    // New: Payment & Plan Fields
    selectedPlan?: 'standard' | 'expansion';
    paymentProofUrl?: string; // URL or base64 of the receipt
    paymentStatus?: 'none' | 'pending' | 'verified' | 'rejected';
    totalDue?: number;
    solde_performance?: number; // New: Performance wallet for Directors
    phone?: string; // New: User phone number
    status?: string; // New: System status (e.g. 'PAIEMENT REQUIS', 'ABONNEMENT ACTIF')
    code_parrain?: string; // New: Raw referral code captured during registration
    total_sales_count?: number;
    businessType?: 'standard' | 'retail' | 'production' | 'business' | 'industry' | 'supermarket' | 'school' | 'avec' | 'microfinance'; // New: Business type
    plan_type?: SubscriptionPlanKey | string; // standard | business | industry | school | avec
    capital?: number;
    // New: AVEC Module
    hasAvecPremium?: boolean;
    // New: School Module
    subscriptionExpiresAt?: any;
    schoolId?: string;
    // Subscription upgrade
    pendingUpgradePlan?: SubscriptionPlanKey | string;
    /** Rôle métier MF pour le personnel (`merchantId` = institution) — voir `microfinance-rbac.ts`. */
    microfinanceRole?: string;
    /** Suspend l’accès au module MF pour ce compte staff. */
    microfinanceSuspended?: boolean;
    /** Dernière activité sur le dashboard (écriture client, best-effort). */
    mfLastActiveAt?: any;
    /** Plafond demande / épargne (×) — institution MF (document marchand). */
    mfMaxLoanVsSavingsMultiplier?: number;
    /** Frais de dossier (% du capital) — institution MF. */
    mfLoanFileFeePercent?: number;
    /** Logo institution (reçus, PDF microfinance) — URL HTTPS recommandée. */
    mfInstitutionLogoUrl?: string;
    /** Couleur marque institution (dashboard + bandeaux reçus PDF/HTML). */
    merchantBrandPrimaryColor?: string;
    /** Couleur d’accent (boutons, liens). */
    merchantBrandAccentColor?: string;
    /** Profil sectoriel (Bizaflow Switch) : ajuste terminologie / règles indicatives. */
    mfInstitutionSector?: 'market_mfi' | 'agricultural_coop' | 'school_bank';
    /** Commission bureau de change portail membre (% du montant reçu). */
    mfFxSpreadPercent?: number;
    /** Taux RWF / USD (optionnel) pour portefeuille RWF. */
    mfRwfUnitsPerUsd?: number;
    /** Taux CDF / USD si la devise principale n’est pas CDF (portefeuille CDF). */
    mfCdfUnitsPerUsd?: number;
    /**
     * Portail membre MF : ID document `mf_members/{id}` — avec `role: staff`, `merchantId` = institution,
     * `microfinanceRole: mf_member_portal`.
     */
    mfPortalMemberId?: string;
    /** Rôle dans le module RH institutionnel (`staff` rattaché au marchand). */
    hrInstitutionRole?: 'hr_manager' | 'accountant';
    /**
     * Portail employé (self-service) : `role: employee`, fiche `employees/{hrEmployeeId}`.
     * `companyId` (recommandé) ou `hrInstitutionId` = UID du marchand / institution.
     */
    hrEmployeeId?: string;
    hrInstitutionId?: string;
    /** Entreprise — filtrage strict portail `/dashboard/my-space` (défaut : même valeur que `hrInstitutionId`). */
    companyId?: string;
    /** Langue préférée (ex. `fr`, `en`) — portail employé / persistance profil. */
    preferredLanguage?: string;
}

export interface Branch {
    id: string;
    merchantId: string;
    name: string;
    location?: string;
    isApproved: boolean;
    activatedAt?: any;
    createdAt: any;
}

// --- NEW DEFINITIONS: AVEC MODULE ---
export interface AvecGroup {
    id: string; // Document ID
    merchantId: string; // The owner/admin of the group
    name: string;
    description?: string;
    sharePrice: number; // Prix d'une part
    /** Cotisation cas social obligatoire par membre à chaque achat de parts (séance), versée au fonds social */
    casSocialPerSession?: number;
    interestRate: number; // Taux d'intérêt pour les crédits (ex: 5% = 0.05)
    meetingFrequency?: 'Hebdomadaire' | 'Mensuelle'; // Fréquence des réunions
    totalSocialFund: number; // Fonds social total
    totalSavings: number; // Épargne totale accumulée
    createdAt: any;
    updatedAt: any;
}

export interface AvecSession {
    id: string; // ID for the meeting/session
    groupId: string;
    merchantId: string;
    sessionDate: string; // YYYY-MM-DD
    timestamp: any;
    totalSharesBought: number; // Total parts achetées lors de la session
    totalFinesCollected: number; // Total amendes collectées
    status: 'open' | 'closed'; // Status of the session
}

export interface AvecSharePurchase {
    id?: string;
    sessionId: string;
    groupId: string;
    merchantId: string;
    memberId: string; // ID of the member who bought
    memberName: string;
    numberOfShares: number;
    amountPaid: number;
    timestamp: any;
}

export interface AvecLoan {
    id: string;
    groupId: string;
    merchantId: string;
    memberId: string;
    memberName: string;
    amount: number;
    /** Taux décimal (ex. 0.05 pour 5 %) */
    interestRate?: number;
    interestAmount: number; // Montant total des intérêts
    totalToRepay: number; // amount + interestAmount
    amountRepaid: number;
    remainingAmount: number;
    status: 'active' | 'repaid' | 'defaulted';
    issueDate: any;
    expectedRepaymentDate: any; // Date promise de remboursement
    actualRepaymentDate?: any;
}
// ------------------------------------

// --- NEW DEFINITIONS: SCHOOL MODULE ---
export interface Student {
    id: string;
    schoolId: string; // The merchantId of the school
    name: string;
    classId: string;
    className: string;
    createdAt: any;
    updatedAt: any;
}

export interface FeeType {
    id: string; // e.g. 'inscription', 'minerval'
    schoolId: string;
    name: string;
    amount: number;
    createdAt: any;
}

export interface FeePayment {
    id?: string;
    schoolId: string;
    studentId: string;
    studentName: string;
    feeTypeId: string;
    feeTypeName: string;
    amountPaid: number;
    timestamp: any;
    recordedBy: string; // ID of the accountant/merchant who recorded it
}
// ------------------------------------

export interface Staff {
    id: string;
    merchantId: string;
    name: string;
    phone: string;
    role: 'Vendeur' | 'Gérant' | 'agent' | 'Enseignant' | 'Surveillant' | 'Comptable' | 'Directeur' | 'Proviseur adjoint' | 'Secrétaire' | 'Préfet des études' | 'Coordinateur' | 'Gardien de sécurité' | 'Bibliothécaire' | 'Laborantin' | 'Agent de maintenance';
    email?: string;
    password?: string;
    branchId: string;
    category?: string;
    className?: string;
    subject?: string;
    businessType?: string;
    photoURL?: string;
    createdAt: any;
    microfinanceRole?: string;
    microfinanceSuspended?: boolean;
}

export interface Product {
    id: string;
    merchantId: string;
    name: string;
    type: 'article' | 'service';
    stockCategory?: 'marchandise' | 'matiere_premiere' | 'produit_fini' | 'emballage' | 'finished' | 'raw_material'; // NEW: stock classification
    price: number;
    purchasePrice?: number;
    transportFees?: number; // Fees for the entire lot (initialQuantity)
    initialQuantity?: number; // Quantity at the time of purchase/last restock
    quantity: number;
    quantityInTransit?: number;
    unite?: string;
    alertLevel?: number;
    category?: string;
    barcode?: string;
    aisle?: string;
    updatedAt: any;
    createdAt?: any;
    branchId?: string; // ID of the branch this stock belongs to
}

export interface StockBatch {
    id?: string;
    merchantId: string;
    productId: string;
    initialQuantity: number;
    quantity: number; // Remaining
    purchasePrice?: number;
    provenance: string;
    timestamp: any;
}

export interface CostStructure {
    productId: string;
    merchantId: string;
    rawMaterials: {
        name: string;
        unitCost: number;
        quantityNeeded: number;
    }[];
    laborCost: number;
    energyCost: number;
    packagingCost: number;
    otherVariableCosts: number;
    batchQuantity: number;
    totalUnitCost: number;
    updatedAt: any;
}

export interface OperatingExpense {
    id?: string;
    merchantId: string;
    description: string;
    category: 'rent' | 'salaries' | 'energy' | 'other';
    amount: number;
    month: string; // YYYY-MM
    createdAt: any;
}

export interface Asset {
    id?: string;
    merchantId: string;
    name: string;
    purchaseValue: number;
    durationMonths: number;
    purchaseDate: string; // YYYY-MM-DD
    createdAt: any;
}

export interface RawMaterial {
    id?: string;
    merchantId: string;
    name: string;
    unit: string; // kg, L, sac, etc.
    purchasePrice: number; // Base purchase price
    logisticsCost: number; // Transport/Logistics fees
    unitCost: number; // purchasePrice + logisticsCost
    stockQty: number;
    createdAt: any;
}

export interface ProductionRecord {
    id?: string;
    merchantId: string;
    materials: {
        id: string;
        name: string;
        quantity: number;
        unitCost: number;
        unit: string;
    }[];
    productId: string;
    productName: string;
    productQtyProduced: number;
    additionalCharges: { label: string; amount: number }[];
    machineAmortization: number;
    totalCost: number; // Sum of (materials * unitCost) + industrial charges + amortization
    wasteWeight?: number;
    wasteCost?: number;
    timestamp: any;
}

export interface ProductionObjective {
    id?: string;
    merchantId: string;
    month: string; // YYYY-MM
    targetSales: number;
    targetProduction: number;
}

export interface SaleItem {
    productId?: string;
    productName: string;
    quantity: number;
    price: number;
    purchasePrice?: number;
    profit?: number; // Individual item profit
    unite?: string;
    saleType?: '701' | '707' | '702'; // NEW: 701=Produit Fini, 707=Matière Première
    isFromConsignment?: boolean; // NEW: Sale from consignment stock
}

export interface Sale {
    id: string;
    merchantId: string;
    clientName: string;
    paymentType: 'comptant' | 'credit';
    items: SaleItem[];
    // Single-item fields (for backward compatibility)
    productId?: string;
    productName?: string;
    quantity?: number;
    price?: number;
    purchasePrice?: number;
    unite?: string;
    profit?: number; // Total profit for this sale

    total: number;
    amountPaid: number;
    amountRemaining: number;
    promiseDate?: any;
    timestamp: any;
    invoiceNumber?: string;
    branchId?: string; // ID of the branch where sale occurred
    staffId?: string;  // ID of the employee who made the sale
    soldBy?: string; // Name of the agent/staff who sold
    isFromConsignment?: boolean; // NEW: Global consignment flag
}

export interface JournalLine {
    accountCode: string; // e.g., '701' for Ventes, '601' for Achats, '401' for Fournisseurs, etc.
    accountLabel: string;
    debit: number;
    credit: number;
}

export interface JournalEntry {
    id?: string;
    merchantId: string;
    timestamp: any;
    label: string;
    reference: string; // e.g., Invoice number or Production ID
    type: 'sale' | 'production' | 'expense' | 'other' | 'recharge' | 'withdrawal' | 'depreciation';
    lines: JournalLine[];
    month?: string; // YYYY-MM for ease of filtering
}

export interface Expense {
    id: string;
    merchantId: string;
    category: 'Loyer' | 'Électricité' | 'Internet' | 'Autre';
    description: string;
    amount: number;
    date: string; // ISO string or simple date
    timestamp: any;
}

export interface Transaction {
    id: string;
    amount: number;
    type: 'sale' | 'commission_agent' | 'commission_director' | 'subscription_payment' | 'subscription_commission_agent' | 'subscription_commission_director' | 'debt_collection' | 'manual_topup' | 'internal_transfer_sent' | 'internal_transfer_received' | 'withdrawal' | 'DEPOSIT';
    status: 'PENDING' | 'COMPLETED' | 'REJECTED' | 'pending' | 'completed' | 'rejected';
    userId?: string;
    senderId?: string;
    receiverId?: string;
    merchantId?: string;
    agentId?: string;
    directorId?: string;
    relatedSaleId?: string;
    clientName?: string;
    amountBeforeCommission?: number;
    city?: string;
    timestamp: any;
    description?: string;
    method?: string;
    originName?: string;
    originCity?: string;
    transactionRef?: string;
    proofBase64?: string;
    depositDetails?: any;
    balanceDeducted?: boolean;
    updatedAt?: any;
    // School Module
    durationMonths?: number;
}

export interface Invitation {
    code: string;
    role: UserRole;
    city: string;
    province?: string;
    country?: string;
    createdBy: string;
    used: boolean;
    usedBy?: string;
    createdAt: any;
}

export interface SubscriptionPlan {
    id: string;
    name: string;
    price: number;
    description: string;
    features: string[];
}

export interface SystemSettings {
    current_price: number;
    plans?: SubscriptionPlan[];
}

/**
 * Creates or updates a user profile in Firestore
 */
export const createUserProfile = async (uid: string, data: Partial<UserProfile>) => {
    const userRef = doc(db, "users", uid);

    // Initialize balance fields for all roles
    if (data.solde_actuel === undefined) data.solde_actuel = 0;
    if (data.solde_performance === undefined) data.solde_performance = 0;
    if (data.gains_totaux === undefined) data.gains_totaux = 0;
    if (data.balance === undefined) data.balance = 0;

    // Auto-generate referral code for Agents
    if (data.role === 'agent' && !data.referralCode) {
        data.referralCode = `REF-${uid.substring(0, 5).toUpperCase()}`;
        data.totalRecruitments = 0;
    }

    await setDoc(userRef, {
        uid,
        createdAt: serverTimestamp(),
        ...data
    }, { merge: true });
};

/**
 * Checks if the platform has any users.
 */
export const isFirstUser = async () => {
    const usersRef = collection(db, "users");
    const q = query(usersRef, limit(1));
    const querySnapshot = await getDocs(q);
    return querySnapshot.empty;
};

/**
 * Validates invitation code and returns metadata
 */
export const validateInviteCode = async (code: string) => {
    if (!code) return null;

    if (code === "MASTER-CEO-2026") {
        return { role: 'CEO' as UserRole, city: 'Global', supervisorId: null };
    }

    const invitationsRef = collection(db, "invitations");
    const q = query(invitationsRef, where("code", "==", code), where("used", "==", false), limit(1));
    const querySnapshot = await getDocs(q);

    if (!querySnapshot.empty) {
        const inviteDoc = querySnapshot.docs[0];
        const inviteData = inviteDoc.data() as Invitation;
        return {
            role: inviteData.role,
            city: inviteData.city,
            province: inviteData.province || "",
            country: inviteData.country || "",
            supervisorId: inviteData.createdBy
        };
    }

    return null;
};

/**
 * Resolves an agent code (e.g. AGT-GOM-...) or UID to a valid Firestore UID
 */
export const getAgentUidByCode = async (code: string): Promise<string | null> => {
    if (!code) return null;

    // 1. Try if code is already a direct UID
    const directSnap = await getDoc(doc(db, "users", code));
    if (directSnap.exists()) return code;

    // 2. Try lookup by agentCode
    const usersRef = collection(db, "users");
    const q = query(usersRef, where("agentCode", "==", code), limit(1));
    const snap = await getDocs(q);

    if (!snap.empty) {
        return snap.docs[0].id;
    }

    return null;
};

/**
 * Generates and saves a new invitation code
 */
export const generateInvitation = async (role: UserRole, city: string, province: string, country: string, creatorId: string) => {
    const prefix = role === 'director' ? 'DIR' : (role === 'support' ? 'SAV' : 'AGT');
    const randomSuffix = Math.random().toString(36).substring(2, 7).toUpperCase();
    const code = `${prefix}-${city.substring(0, 3).toUpperCase()}-${randomSuffix}`;

    const inviteRef = doc(db, "invitations", code);
    await setDoc(inviteRef, {
        code,
        role,
        city,
        province,
        country,
        createdBy: creatorId,
        used: false,
        createdAt: serverTimestamp(),
    });

    return code;
};

/**
 * Global Stats Fetcher
 */
export const getGlobalStats = async () => {
    const usersRef = collection(db, "users");

    const directorsSnapshot = await getDocs(query(usersRef, where("role", "==", "director")));
    const agentsSnapshot = await getDocs(query(usersRef, where("role", "==", "agent")));
    const merchantsSnapshot = await getDocs(query(usersRef, where("role", "==", "merchant")));

    const settingsRef = doc(db, "stats", "global");
    const settingsSnap = await getDoc(settingsRef);
    const settingsData = settingsSnap.exists() ? settingsSnap.data() : {};

    return {
        totalDirectors: directorsSnapshot.size,
        totalAgents: agentsSnapshot.size,
        totalMerchants: merchantsSnapshot.size,
        grossRevenue: settingsData.gross_revenue || 0,
        totalCommissions: settingsData.total_commissions_paid || 0,
        netCeoProfit: settingsData.revenus_nets_ceo || 0
    };
};

/**
 * Atomically record a sale and distribute pro-rated commissions
 * FORCED: distributeGains(0.10 / 0.10 / 1.80)
 */
export const recordSaleAndDistributeRoyalty = async (merchantId: string, paidAmount: number, totalAmount: number, relatedSaleId?: string, clientName?: string) => {
    try {
        const merchantRef = doc(db, "users", merchantId);
        const merchantSnap = await getDoc(merchantRef);

        if (!merchantSnap.exists()) return;

        const merchantData = merchantDocToProfile(merchantSnap);
        const agentId = merchantData.recruitedBy;
        const city = merchantData.city;

        // 1. Record the sale transaction
        const txRef = doc(collection(db, "transactions"));
        await setDoc(txRef, {
            amount: paidAmount,
            type: relatedSaleId ? 'debt_collection' : 'sale',
            merchantId,
            agentId: agentId || null,
            city: city || null,
            relatedSaleId: relatedSaleId || null,
            clientName: clientName || null,
            timestamp: serverTimestamp(),
            originName: merchantData.businessName || merchantData.name || 'Merchant',
            originCity: city || 'Unknown',
            description: `Vente ${relatedSaleId ? 'Dette' : 'Cash'} - ${clientName || merchantData.name}`
        });

        // REMOVED: BIZAFLOW commissions are no longer earned on sales.
        // Only subscriptions and renewals trigger commissions.
    } catch (err) {
        console.error("Error in recordSaleAndDistributeRoyalty:", err);
    }
};

/**
 * Paiement licence école (blocs de mois × 50 $).
 * Commissions homogènes : 5 % agent + 5 % directeur de ville + 90 % net (via distributeGains).
 */
export const recordSchoolSubscriptionPayment = async (merchantId: string, durationMonths: 1 | 3 | 6 | 12) => {
    const merchantRef = doc(db, "users", merchantId);
    const merchantSnap = await getDoc(merchantRef);

    if (!merchantSnap.exists()) throw new Error("École introuvable");
    const merchantData = merchantSnap.data() as UserProfile;

    const amount = durationMonths * PLAN_PRICES.school;
    const agentId = merchantData.agentId || merchantData.recruitedBy;
    const city = merchantData.city || "Unknown";
    const originName = merchantData.businessName || merchantData.name || "École";

    let currentExpiresDate = new Date();
    if (merchantData.subscriptionExpiresAt) {
        const existingExpires = merchantData.subscriptionExpiresAt.toDate();
        if (existingExpires > currentExpiresDate) {
            currentExpiresDate = existingExpires;
        }
    }
    currentExpiresDate.setMonth(currentExpiresDate.getMonth() + durationMonths);

    const directorsQuery = query(
        collection(db, "users"),
        where("role", "==", "director"),
        where("assignedCity", "==", city),
        limit(1)
    );
    const directorsSnap = await getDocs(directorsQuery);
    const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

    await runTransaction(db, async (transaction) => {
        transaction.update(merchantRef, {
            subscriptionStatus: "active",
            lastPaymentDate: serverTimestamp(),
            subscriptionExpiresAt: currentExpiresDate,
            monthlySubscriptionAmount: PLAN_PRICES.school,
        });

        const paymentRef = doc(collection(db, "subscription_payments"));
        transaction.set(paymentRef, {
            merchantId,
            merchantName: originName,
            amount,
            type: "school_subscription",
            city,
            agentId: agentId || "Direct",
            timestamp: serverTimestamp(),
            durationMonths,
            ceoShare: parseFloat((amount * 0.9).toFixed(2)),
        });
    });

    await distributeGains(agentId || null, directorId || null, merchantId, originName, city, amount);
};

/**
 * Abonnement marchand (Standard / Business / Industry / AVEC) — commissions homogènes via distributeGains : 5 % agent, 5 % directeur, 90 % net.
 */
export const recordSubscriptionPayment = async (merchantId: string, amount: number) => {
    const merchantRef = doc(db, "users", merchantId);
    const merchantSnap = await getDoc(merchantRef);

    if (!merchantSnap.exists()) throw new Error("Client introuvable");
    const merchantData = merchantSnap.data() as UserProfile;

    // Security: Check for recent payment (within 25 days)
    if (merchantData.lastPaymentDate) {
        const lastPay = merchantData.lastPaymentDate.toDate();
        const now = new Date();
        const diffDays = Math.floor((now.getTime() - lastPay.getTime()) / (1000 * 3600 * 24));
        if (diffDays < 25) {
            throw new Error("Abonnement déjà payé pour ce mois.");
        }
    }

    const agentId = merchantData.agentId || merchantData.recruitedBy;
    const city = merchantData.city;

    // Find the director of this city
    const directorsQuery = query(
        collection(db, "users"),
        where("role", "==", "director"),
        where("assignedCity", "==", city),
        limit(1)
    );
    const directorsSnap = await getDocs(directorsQuery);
    const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

    const plan = getMerchantPlan(merchantData);
    const calculatedPrice = amount || getPlanPrice(plan);

    const originName = merchantData.businessName || merchantData.name || 'Merchant';
    const originCity = city || 'Unknown';

    await runTransaction(db, async (transaction) => {
        // 1. Update Merchant status
        transaction.update(merchantRef, {
            subscriptionStatus: 'active',
            lastPaymentDate: serverTimestamp(),
            monthlySubscriptionAmount: calculatedPrice
        });

        // 2. Record the payment for the Dashboard
        const paymentRef = doc(collection(db, "subscription_payments"));
        transaction.set(paymentRef, {
            merchantId,
            merchantName: originName,
            amount: calculatedPrice,
            type: 'renewal',
            city: originCity,
            agentId: agentId || "Direct",
            timestamp: serverTimestamp(),
            ceoShare: parseFloat((calculatedPrice * 0.9).toFixed(2))
        });
    });

    // 3. Distribute Gains (Strict 90/5/5 per $2.00 unit)
    await distributeGains(agentId || null, directorId || null, merchantId, originName, originCity, calculatedPrice);
};

/**
 * Resets a user's current balance (after physical payment)
 * but keeps gains_totaux intact.
 */
export const resetUserBalance = async (uid: string) => {
    const userRef = doc(db, "users", uid);
    await setDoc(userRef, {
        solde_actuel: 0,
        balance: 0 // Keep legacy in sync
    }, { merge: true });
};

/**
 * Record a new sale for a merchant and update statistics with atomic stock decrement
 */
export const recordNewSale = async (sale: Omit<Sale, "id" | "timestamp">) => {
    let finalSaleId = "";
    let finalInvoiceNum = "";

    const items = sale.items || [
        {
            productId: sale.productId,
            productName: sale.productName || "Produit inconnu",
            quantity: sale.quantity || 0,
            price: sale.price || 0,
            unite: sale.unite,
            purchasePrice: sale.purchasePrice
        }
    ];

    try {
        // 1. PHASE 1: READS
        const merchantRef = doc(db, "users", sale.merchantId);
        const merchantSnap = await getDoc(merchantRef);
        const mData = merchantSnap.exists() ? merchantSnap.data() as UserProfile : {} as UserProfile;

        // Block if subscription is not active (if merchant exists)
        if (merchantSnap.exists() && mData.subscriptionStatus && mData.subscriptionStatus !== 'active') {
            throw new Error("Abonnement interrompu. Veuillez régulariser votre situation.");
        }

        const bName = mData.businessName || "BIZAFLOW";
        const initials = bName.replace(/\s/g, '').substring(0, 2).toUpperCase() || "BI";
        const year = new Date().getFullYear();

        const counterRef = doc(db, "counters", `sales_${sale.merchantId}`);
        const counterSnap = await getDoc(counterRef);
        const currentCount = counterSnap.exists() ? counterSnap.data().count : 0;
        const newCount = currentCount + 1;

        const invoiceNum = `${initials}${year}-${newCount.toString().padStart(3, '0')}`;
        finalInvoiceNum = invoiceNum;

        // Process products and calculate profit
        let totalSaleProfit = 0;
        const productsToUpdate = [];

        for (const item of items) {
            if (item.productId) {
                const pRef = doc(db, "products", item.productId);
                const pSnap = await getDoc(pRef);

                if (pSnap.exists()) {
                    const pData = pSnap.data() as Product;
                    const isService = pData.type === 'service';

                    let unitCost = 0;

                    // Analytic Accounting: Check for production cost structure
                    if (mData.businessType === 'production') {
                        const costRef = doc(db, "cost_structures", item.productId);
                        const costSnap = await getDoc(costRef);
                        if (costSnap.exists()) {
                            const costData = costSnap.data() as CostStructure;
                            unitCost = costData.totalUnitCost || 0;
                        } else {
                            // Fallback to basic cost calculation if no structure found
                            unitCost = isService ? (pData.purchasePrice || 0) : ((pData.transportFees || 0) / (pData.initialQuantity || 1));
                        }
                    } else {
                        unitCost = isService ? (pData.purchasePrice || 0) : ((pData.purchasePrice || 0) + ((pData.transportFees || 0) / (pData.initialQuantity || 1)));
                    }

                    const itemProfit = (item.price - unitCost) * item.quantity;
                    totalSaleProfit += itemProfit;

                    item.purchasePrice = pData.purchasePrice || 0;
                    item.profit = itemProfit;

                    if (!isService) {
                        productsToUpdate.push({
                            ref: pRef,
                            newStock: pData.quantity - item.quantity,
                            prevStock: pData.quantity,
                            item
                        });
                    }
                } else {
                    console.warn(`[recordNewSale] Produit ${item.productId} introuvable. Profit ignoré pour cet article.`);
                }
            }
        }

        // 2. PHASE 2: WRITES

        // Update Counter
        await setDoc(counterRef, { count: newCount }, { merge: true });

        // Update Products & Log movements
        for (const up of productsToUpdate) {
            await setDoc(doc(collection(db, "mouvements_stock")), {
                productId: up.item.productId,
                productName: up.item.productName,
                merchantId: sale.merchantId,
                quantityRemoved: up.item.quantity,
                prevStock: up.prevStock,
                newStock: up.newStock,
                type: 'vente',
                isFromConsignment: up.item.isFromConsignment || false,
                timestamp: serverTimestamp()
            });

            if (up.item.isFromConsignment) {
                await updateDoc(up.ref, {
                    quantityInTransit: increment(-up.item.quantity),
                    updatedAt: serverTimestamp()
                });
            } else {
                await updateDoc(up.ref, {
                    quantity: up.newStock,
                    updatedAt: serverTimestamp()
                });

                // FIFO Consumption of Product Batches
                const q = query(collection(up.ref, "stock_batches"), orderBy("timestamp", "asc"));
                const batchSnap = await getDocs(q);
                let remaining = up.item.quantity;
                for (const d of batchSnap.docs) {
                    if (remaining <= 0) break;
                    const bData = d.data() as StockBatch;
                    const toTake = Math.min(bData.quantity, remaining);
                    await updateDoc(d.ref, {
                        quantity: increment(-toTake)
                    });
                    remaining -= toTake;
                }
            }
        }

        // Create Sale Document
        const saleRef = doc(collection(db, "sales"));
        finalSaleId = saleRef.id;

        const mainItem = items[0];
        const saleDoc = {
            ...sale,
            items,
            id: saleRef.id,
            profit: totalSaleProfit,
            timestamp: serverTimestamp(),
            invoiceNumber: finalInvoiceNum,
            status: sale.amountRemaining > 0 ? 'crédit' : 'soldé',
            soldBy: sale.soldBy || "Administrateur",
            branchId: sale.branchId || null,
            staffId: sale.staffId || null,
            productName: items.length > 1 ? "Vente Multiple" : mainItem.productName,
            quantity: items.length > 1 ? items.reduce((sum, i) => sum + i.quantity, 0) : mainItem.quantity,
            price: items.length > 1 ? (sale.total / (items.reduce((sum, i) => sum + i.quantity, 0) || 1)) : mainItem.price
        };

        await setDoc(saleRef, saleDoc);

        // Accounting Journal Entry
        const totalCOGS = Math.max(0, sale.total - totalSaleProfit);
        const paymentMethod = (sale as any).paymentMethod || 'cash';
        let debitAccount = ACCOUNTS.CASH_MAIN;
        let debitLabel = 'Caisse Siège (5711)';

        if (paymentMethod === 'bank') {
            debitAccount = ACCOUNTS.BANK_LOCAL;
            debitLabel = 'Banques locales (5211)';
        } else if (paymentMethod === 'mobile_money' || paymentMethod === 'momo') {
            debitAccount = ACCOUNTS.MOBILE_MONEY;
            debitLabel = 'Monnaie électronique (552)';
        } else if (paymentMethod === 'credit' || sale.amountRemaining > 0) {
            debitAccount = '411';
            debitLabel = 'Clients (SYSCOHADA 411)';
        }

        // Update Treasury Balance (for cash/bank/momo)
        if (debitAccount !== '411' && sale.amountPaid > 0) {
            await updateTreasuryBalance(sale.merchantId, debitAccount, sale.amountPaid, 'debit');
        }


        // Mixed Revenue and Inventory Logic
        const journalLines: JournalLine[] = [
            { accountCode: debitAccount, accountLabel: debitLabel, debit: sale.total, credit: 0 }
        ];

        // Aggregate by account code for revenue and inventory
        const revenueByAccount: Record<string, number> = {};
        const inventoryByAccount: Record<string, number> = {};
        const cogsBySaleType: Record<string, number> = {};

        for (const item of items) {
            const itemRevenue = item.price * item.quantity;
            const itemCOGS = (item.purchasePrice || 0) * item.quantity;

            // Get product category from the fetched data
            const pData = (await getDoc(doc(db, "products", item.productId!))).data() as Product;
            const cat = pData.stockCategory || (item.saleType === '701' ? 'produit_fini' : 'marchandise');

            let saleType = item.saleType || (cat === 'marchandise' ? '701' : (cat === 'matiere_premiere' ? '707' : '702'));
            if (cat === 'marchandise') saleType = '701';
            if (cat === 'matiere_premiere') saleType = '707';
            if (cat === 'produit_fini') saleType = '702';

            revenueByAccount[saleType] = (revenueByAccount[saleType] || 0) + itemRevenue;

            // Determine inventory account (31/311/36/38x)
            let invAcc = '36'; // Default PF
            if (item.isFromConsignment || sale.isFromConsignment) {
                // SELEMANI REQUEST: Credit the specific transit/logistique account
                if (cat === 'marchandise') invAcc = '381';
                else if (cat === 'matiere_premiere') invAcc = '382';
                else if (cat === 'emballage') invAcc = '386';
                else invAcc = '387'; // Consignation tiers
            } else if (cat === 'marchandise') {
                invAcc = '31';
            } else if (cat === 'matiere_premiere') {
                invAcc = '311';
            } else if (cat === 'emballage') {
                invAcc = '33';
            } else if (cat === 'produit_fini') {
                invAcc = '36';
            }

            inventoryByAccount[invAcc] = (inventoryByAccount[invAcc] || 0) + itemCOGS;

            // COGS Account mapping
            const cogsAcc = saleType === '701' ? '601' : '603'; // 601 for Trading, 603 for PF/MP variation
            cogsBySaleType[cogsAcc] = (cogsBySaleType[cogsAcc] || 0) + itemCOGS;
        }

        // Add Revenue lines
        Object.entries(revenueByAccount).forEach(([code, amount]) => {
            let label = 'Ventes';
            if (code === '701') label = 'Ventes de marchandises (701)';
            else if (code === '702') label = 'Ventes de produits finis (702)';
            else if (code === '707') label = 'Ventes de matières premières (707)';
            journalLines.push({ accountCode: code, accountLabel: label, debit: 0, credit: amount });
        });

        // Add COGS (601 for Trading, 603 for others)
        Object.entries(cogsBySaleType).forEach(([code, amount]) => {
            if (amount > 0) {
                const cogsLabel = code === '601' ? 'Achats de marchandises (601)' : 'Variation de stocks (603)';
                journalLines.push({ accountCode: code, accountLabel: cogsLabel, debit: amount, credit: 0 });
            }
        });

        // Add Inventory lines
        Object.entries(inventoryByAccount).forEach(([code, amount]) => {
            if (amount > 0) {
                let invLabel = 'Stocks';
                if (code === '31') invLabel = 'Stocks de marchandises (31)';
                else if (code === '311') invLabel = 'Stocks de matières premières (311)';
                else if (code === '36') invLabel = 'Stocks de produits finis (36)';
                else if (code === '33') invLabel = 'Stocks d\'emballages (33)';
                else if (code.startsWith('38')) invLabel = `Stocks en cours/consignation (${code})`;

                journalLines.push({ accountCode: code, accountLabel: invLabel, debit: 0, credit: amount });
            }
        });

        await recordJournalEntry({
            merchantId: sale.merchantId,
            label: `Vente (${paymentMethod.toUpperCase()}): ${items.length > 1 ? "Mixte" : mainItem.productName} (Facture: ${finalInvoiceNum})`,
            reference: finalInvoiceNum,
            type: 'sale',
            month: new Date().toISOString().slice(0, 7),
            lines: journalLines
        });

        // Task 4: Increment total_sales_amount for the merchant
        await updateDoc(merchantRef, {
            total_sales_amount: increment(sale.total)
        });

        // Industrial Accounting Connection (Legacy / Real-time sync)
        if (mData.businessType === 'production') {
            const revenueRef = doc(collection(db, "industrial_revenue"));
            await setDoc(revenueRef, {
                merchantId: sale.merchantId,
                amount: sale.total,
                label: `Vente: ${items.length > 1 ? "Mixte" : mainItem.productName}`,
                timestamp: serverTimestamp()
            });
        }

    } catch (err: any) {
        console.error("Critical error in recordNewSale:", err);
        throw err;
    }

    // 3. Trigger the royalty distribution (only on amountPaid)
    await recordSaleAndDistributeRoyalty(sale.merchantId, sale.amountPaid, sale.total, finalSaleId, sale.clientName);

    return { id: finalSaleId, invoiceNumber: finalInvoiceNum };
};


/**
 * Helper to convert Firestore doc to UserProfile
 */
export const merchantDocToProfile = (snap: any): UserProfile => {
    return { id: snap.id, ...snap.data() } as UserProfile;
};

/**
 * Règle stricte BIZAFLOW 5% / 5% / 90%
 * Utilise une transaction pour garantir la cohérence multi-comptes.
 */
/**
 * Distribue les gains d'un paiement d'abonnement (ou réabonnement) :
 *   5 % agent parrain · 5 % directeur de ville · 90 % net CEO.
 * S'applique SYSTÉMATIQUEMENT sur chaque paiement validé par le CEO,
 * qu'il s'agisse d'un premier abonnement ou d'un réabonnement.
 *
 * @param isRenewal  true = réabonnement (précise le libellé dans l'historique des transactions).
 */
export const distributeGains = async (
    agentId: string | null,
    directorId: string | null,
    merchantId: string,
    originName: string,
    originCity: string,
    amount: number,
    isRenewal = false,
) => {
    const partAgent     = parseFloat((amount * 0.05).toFixed(2));
    const partDirecteur = parseFloat((amount * 0.05).toFixed(2));
    const partCEO       = parseFloat((amount - (partAgent + partDirecteur)).toFixed(2));

    const labelType  = isRenewal ? 'Réabonnement' : 'Abonnement';
    const statsField = isRenewal ? 'renewals_revenue' : 'new_subscriptions_revenue';

    try {
        await runTransaction(db, async (transaction) => {
            // 1. Commission Agent (5 %)
            if (agentId) {
                const agentRef = doc(db, "users", agentId);
                transaction.update(agentRef, {
                    solde_performance: increment(partAgent),
                    gains_totaux:      increment(partAgent),
                });

                const agentTransRef = doc(collection(db, "transactions"));
                transaction.set(agentTransRef, {
                    userId:      agentId,
                    amount:      partAgent,
                    type:        'subscription_commission_agent',
                    agentId,
                    merchantId,
                    isRenewal,
                    timestamp:   serverTimestamp(),
                    description: `Commission ${labelType} BIZAFLOW — ${originName} ($${amount.toFixed(2)})`,
                });
            }

            // 2. Redevance Directeur de ville (5 %)
            if (directorId) {
                const directorRef = doc(db, "users", directorId);
                transaction.update(directorRef, {
                    solde_performance: increment(partDirecteur),
                    gains_totaux:      increment(partDirecteur),
                });

                const directorTransRef = doc(collection(db, "transactions"));
                transaction.set(directorTransRef, {
                    userId:      directorId,
                    amount:      partDirecteur,
                    type:        'subscription_commission_director',
                    directorId,
                    merchantId,
                    isRenewal,
                    timestamp:   serverTimestamp(),
                    description: `Redevance ${labelType} BIZAFLOW — ${originName} ($${amount.toFixed(2)})`,
                });
            }

            // 3. Stats globales + recette CEO (90 %)
            const statsRef = doc(db, "stats", "global");
            transaction.set(statsRef, {
                gross_revenue:           increment(amount),
                total_commissions_paid:  increment(partAgent + partDirecteur),
                revenus_nets_ceo:        increment(partCEO),
                [statsField]:            increment(amount),
            }, { merge: true });

            const ceoTransRef = doc(collection(db, "transactions"));
            transaction.set(ceoTransRef, {
                amount:      partCEO,
                type:        'subscription_payment',
                merchantId,
                isRenewal,
                timestamp:   serverTimestamp(),
                description: `Recette CEO — ${labelType} ${originName} (${originCity}) $${amount.toFixed(2)}`,
            });
        });

    } catch (error) {
        console.error("Erreur fatale lors de la distribution des gains:", error);
        throw error;
    }
};

/**
 * Settle or partially pay an existing debt
 */
export const settleSaleDebt = async (saleId: string, merchantId: string, paymentAmount: number, paymentMethod: 'cash' | 'bank' | 'mobile_money' = 'cash') => {
    const saleRef = doc(db, "sales", saleId);
    const saleSnap = await getDoc(saleRef);
    if (!saleSnap.exists()) throw new Error("Vente introuvable");

    const saleData = saleSnap.data() as Sale;
    if (saleData.amountRemaining < paymentAmount) {
        throw new Error("Le montant du paiement dépasse le reste à payer.");
    }

    // Update sale record
    await updateDoc(saleRef, {
        amountPaid: increment(paymentAmount),
        amountRemaining: increment(-paymentAmount),
        status: (saleData.amountRemaining - paymentAmount) <= 0 ? 'soldé' : 'crédit'
    });

    // Journal Entry (Règlement de créance)
    const debitAccount = paymentMethod === 'bank' ? ACCOUNTS.BANK_LOCAL : (paymentMethod === 'mobile_money' ? ACCOUNTS.MOBILE_MONEY : ACCOUNTS.CASH_MAIN);
    const debitLabel = paymentMethod === 'bank' ? 'Banques locales (5211)' : (paymentMethod === 'mobile_money' ? 'Monnaie électronique (552)' : 'Caisse Siège (5711)');

    await updateTreasuryBalance(merchantId, debitAccount, paymentAmount, 'debit');

    await recordJournalEntry({
        merchantId,
        label: `Règlement Client: ${saleData.clientName || 'Inconnu'} - Facture ${saleData.invoiceNumber}`,
        reference: saleId,
        type: 'other',
        month: new Date().toISOString().slice(0, 7),
        lines: [
            { accountCode: debitAccount, accountLabel: debitLabel, debit: paymentAmount, credit: 0 },
            { accountCode: '411', accountLabel: 'Clients (SYSCOHADA 411)', debit: 0, credit: paymentAmount }
        ]
    });

    // Distribute commissions for this specific payment
    await recordSaleAndDistributeRoyalty(merchantId, paymentAmount, saleData.total, saleId, saleData.clientName);

    return true;
};

/**
 * Add or update a product in inventory
 */
export const upsertProduct = async (product: Omit<Product, "updatedAt">) => {
    const isNew = !product.id;
    const productRef = doc(db, "products", product.id || doc(collection(db, "products")).id);
    const productData = {
        ...product,
        id: productRef.id,
        updatedAt: serverTimestamp()
    };
    await setDoc(productRef, productData, { merge: true });

    // If it's a new product with initial stock, create a stock batch for FIFO
    if (isNew && product.quantity > 0) {
        try {
            await addDoc(collection(db, "products", productRef.id, "stock_batches"), {
                merchantId: product.merchantId,
                productId: productRef.id,
                initialQuantity: product.quantity,
                quantity: product.quantity,
                purchasePrice: product.purchasePrice || 0,
                provenance: "Stock Initial / Inventaire",
                timestamp: serverTimestamp()
            });
        } catch (err) {
            console.error("Error creating initial stock batch:", err);
            // Non-blocking error for batch creation
        }
    }

    return productData;
};

/**
 * Delete a product from inventory
 */
export const deleteProduct = async (productId: string) => {
    const { deleteDoc } = await import("firebase/firestore");
    await deleteDoc(doc(db, "products", productId));
};

/**
 * Record a shop expense
 */
export const recordExpense = async (expense: Omit<Expense, "id" | "timestamp"> & { treasuryAccount: string, chargeAccount: string }) => {
    const expenseRef = doc(collection(db, "expenses"));
    const expenseDoc = {
        ...expense,
        id: expenseRef.id,
        timestamp: serverTimestamp()
    };
    await setDoc(expenseRef, expenseDoc);

    // Update Treasury (Credit treasury, Debit charge)
    await updateTreasuryBalance(expense.merchantId, expense.treasuryAccount, expense.amount, 'credit');

    // Journal Entry
    await recordJournalEntry({
        merchantId: expense.merchantId,
        label: `Dépense: ${expense.description}`,
        reference: expenseRef.id,
        type: 'expense',
        month: new Date(expense.date).toISOString().slice(0, 7),
        lines: [
            { accountCode: expense.chargeAccount, accountLabel: `Charge (${expense.chargeAccount})`, debit: expense.amount, credit: 0 },
            { accountCode: expense.treasuryAccount, accountLabel: `Trésorerie (${expense.treasuryAccount})`, debit: 0, credit: expense.amount }
        ]
    });

    return expenseDoc;
};

/**
 * Update real-time balance of a treasury account and log the movement
 */
export const updateTreasuryBalance = async (merchantId: string, accountCode: string, amount: number, direction: 'debit' | 'credit') => {
    const balanceRef = doc(db, "users", merchantId, "treasury", accountCode);
    const change = direction === 'debit' ? amount : -amount;

    await setDoc(balanceRef, {
        accountCode,
        balance: increment(change),
        updatedAt: serverTimestamp()
    }, { merge: true });

    // Log the movement
    await addDoc(collection(db, "users", merchantId, "treasury_movements"), {
        accountCode,
        amount,
        direction,
        timestamp: serverTimestamp()
    });
};

/**
 * Record an internal transfer between treasury accounts
 */
export const recordInternalTransfer = async (merchantId: string, fromAccount: string, toAccount: string, amount: number) => {
    // 1. Debit Pivot 585, Credit FromAccount
    await updateTreasuryBalance(merchantId, fromAccount, amount, 'credit');

    // 2. Credit Pivot 585, Debit ToAccount
    await updateTreasuryBalance(merchantId, toAccount, amount, 'debit');

    // Journal Entry for auditing
    await recordJournalEntry({
        merchantId,
        label: `Virement Interne: ${fromAccount} vers ${toAccount}`,
        reference: `TRF-${Date.now()}`,
        type: 'other',
        month: new Date().toISOString().slice(0, 7),
        lines: [
            { accountCode: toAccount, accountLabel: `Trésorerie Dest. (${toAccount})`, debit: amount, credit: 0 },
            { accountCode: ACCOUNTS.INTERNAL_TRANSFER, accountLabel: 'Virements de fonds (585)', debit: 0, credit: amount },
            { accountCode: ACCOUNTS.INTERNAL_TRANSFER, accountLabel: 'Virements de fonds (585)', debit: amount, credit: 0 },
            { accountCode: fromAccount, accountLabel: `Trésorerie Orig. (${fromAccount})`, debit: 0, credit: amount }
        ]
    });
};


/**
 * Fetch all expenses for a merchant
 */
export const fetchMerchantExpenses = async (merchantId: string) => {
    const q = query(
        collection(db, "expenses"),
        where("merchantId", "==", merchantId),
        orderBy("timestamp", "desc")
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Expense));
};

/**
 * Update user profile details
 */
export const updateUserProfile = async (uid: string, data: Partial<UserProfile>) => {
    const userRef = doc(db, "users", uid);
    await updateDoc(userRef, {
        ...data,
        updatedAt: serverTimestamp()
    });
};

/**
 * Fetch transaction history for a specific user
 */
export const fetchUserTransactions = async (userId: string, limitCount: number = 50) => {
    const q = query(
        collection(db, "transactions"),
        where("userId", "==", userId),
        orderBy("timestamp", "desc"),
        limit(limitCount)
    );

    // Also search for transactions where user is sender or receiver (for transfers)
    const qSender = query(
        collection(db, "transactions"),
        where("senderId", "==", userId),
        orderBy("timestamp", "desc"),
        limit(limitCount)
    );

    const qReceiver = query(
        collection(db, "transactions"),
        where("receiverId", "==", userId),
        orderBy("timestamp", "desc"),
        limit(limitCount)
    );

    // For simplicity in the first version, let's fetch by those who have this userId or agentId or directorId
    const qGeneral = query(
        collection(db, "transactions"),
        where("userId", "==", userId),
        orderBy("timestamp", "desc"),
        limit(limitCount)
    );

    // We'll use a more comprehensive query in the component or fetch multiple and merge
    const snap = await getDocs(qGeneral);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Transaction));
};

/**
 * Fetch all products for a specific merchant
 */
export const fetchMerchantProducts = async (merchantId: string) => {
    const q = query(collection(db, "products"), where("merchantId", "==", merchantId));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Product));
};

export const fetchStockBatches = async (productId: string, type: 'product' | 'raw_material' = 'product') => {
    const collName = type === 'product' ? 'products' : 'raw_materials';
    const q = query(collection(db, collName, productId, "stock_batches"), orderBy("timestamp", "desc"));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as StockBatch));
};

/**
 * Fetch top selling products for a merchant (simplified)
 */
export const fetchTopSellingProducts = async (merchantId: string) => {
    const q = query(collection(db, "sales"), where("merchantId", "==", merchantId), limit(5));
    const snap = await getDocs(q);
    const sales = snap.docs.map(d => d.data() as Sale);

    // Aggregate by product name
    const aggregation: { [key: string]: number } = {};
    sales.forEach(s => {
        if (s.items && s.items.length > 0) {
            s.items.forEach(item => {
                const name = item.productName || "Inconnu";
                aggregation[name] = (aggregation[name] || 0) + (item.quantity || 0);
            });
        } else {
            const name = s.productName || "Inconnu";
            const q = s.quantity || 0;
            aggregation[name] = (aggregation[name] || 0) + q;
        }
    });

    return Object.entries(aggregation)
        .sort((a, b) => b[1] - a[1])
        .map(([name, qty]) => ({ name, qty }));
};

/**
 * Fetch global system settings (e.g., subscription price)
 */
export const fetchSystemSettings = async () => {
    const settingsRef = doc(db, "settings", "subscription_plans");
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
        // Initialize with defaults if missing
        const defaults: SystemSettings = {
            current_price: 2.0,
            plans: [
                { id: 'basic', name: 'Pack Basic', price: 2.0, description: 'Essentiel pour gérer sa boutique', features: ['Gestion stock', 'Ventes live'] },
                { id: 'standard', name: 'Pack Standard', price: 5.0, description: 'Idéal pour les commerces en croissance', features: ['Gestion stock', 'Ventes live', 'Rapports détaillés'] },
                { id: 'premium', name: 'Pack Premium', price: 10.0, description: 'Solution complète pour entreprises', features: ['Gestion stock', 'Ventes live', 'Rapports détaillés', 'Support prioritaire'] }
            ]
        };
        await setDoc(settingsRef, defaults);
        return defaults;
    }
    return settingsSnap.data() as SystemSettings;
};

import { ThemeSettings, defaultDarkTheme } from "./theme-config";

export const updateSystemSettings = async (data: Partial<SystemSettings>) => {
    const settingsRef = doc(db, "settings", "subscription_plans");
    await setDoc(settingsRef, data, { merge: true });
};

export const fetchAppearanceSettings = async (): Promise<ThemeSettings> => {
    const appearanceRef = doc(db, "settings", "appearance");
    const appearanceSnap = await getDoc(appearanceRef);
    if (!appearanceSnap.exists()) {
        await setDoc(appearanceRef, defaultDarkTheme);
        return defaultDarkTheme;
    }
    return appearanceSnap.data() as ThemeSettings;
};

export const updateAppearanceSettings = async (data: Partial<ThemeSettings>) => {
    const appearanceRef = doc(db, "settings", "appearance");
    await setDoc(appearanceRef, data, { merge: true });
};

/**
 * Team & Branch Management
 */
export const recordBranch = async (branch: Omit<Branch, "id" | "createdAt" | "isApproved" | "activatedAt">) => {
    const branchRef = doc(collection(db, "branches"));
    const data = {
        ...branch,
        id: branchRef.id,
        isApproved: false,
        createdAt: serverTimestamp()
    };
    await setDoc(branchRef, data);
    return data;
};

export const fetchBranches = async (merchantId: string) => {
    const q = query(collection(db, "branches"), where("merchantId", "==", merchantId));
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Branch));
};

/**
 * Fetch all branches awaiting approval across the entire platform (CEO only)
 */
export const fetchAllPendingBranches = async () => {
    const q = query(collection(db, "branches"), where("isApproved", "==", false));
    const snap = await getDocs(q);

    // We need to bake in merchant info for the CEO view
    const branches = await Promise.all(snap.docs.map(async (d) => {
        const branchData = d.data() as Branch;
        const merchantSnap = await getDoc(doc(db, "users", branchData.merchantId));
        const merchantData = merchantSnap.exists() ? merchantSnap.data() : { businessName: 'Inconnu' };
        return {
            ...branchData,
            id: d.id,
            merchantName: (merchantData as any).businessName || (merchantData as any).name
        };
    }));

    return branches;
};

/**
 * Administrative approval of a branch by the CEO (Direct activation)
 */
export const ceoApproveBranch = async (branchId: string) => {
    const branchRef = doc(db, "branches", branchId);
    const branchSnap = await getDoc(branchRef);
    if (!branchSnap.exists()) throw new Error("Succursale introuvable");
    const branchData = branchSnap.data() as Branch;

    if (branchData.isApproved) throw new Error("Déjà approuvée");

    // 1. Priorité : Activation de la succursale
    // Task 5: Use setDoc with merge: true to avoid "No document to update" error
    await setDoc(branchRef, {
        isApproved: true,
        activatedAt: serverTimestamp()
    }, { merge: true });

    try {
        const merchantRef = doc(db, "users", branchData.merchantId);
        const merchantSnap = await getDoc(merchantRef);

        // Si le marchand est introuvable ou INCONNU, on s'arrête là (succursale activée quand même)
        if (!merchantSnap.exists()) {
            console.warn(`[ceoApproveBranch] Marchand ${branchData.merchantId} introuvable. Activation succursale uniquement.`);
            return;
        }

        const merchantData = merchantSnap.data() as UserProfile;
        const agentId = merchantData.agentId || merchantData.recruitedBy;
        const city = merchantData.city;
        const amount = 2.0;

        // Find city director
        const directorsQuery = query(
            collection(db, "users"),
            where("role", "==", "director"),
            where("assignedCity", "==", city || 'Goma'),
            limit(1)
        );
        const directorsSnap = await getDocs(directorsQuery);
        const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

        const ceoShare = amount * 0.90;
        const agentShare = amount * 0.05;
        const directorShare = amount * 0.05;
        const originName = merchantData.businessName || merchantData.name || 'Merchant';
        const originCity = city || 'Unknown';

        // 2. FORCED DISTRIBUTION (Strict 90/5/5 via centralized function)
        await distributeGains(agentId || null, directorId || null, branchData.merchantId, originName, originCity, amount);

        // 3. Record the payment for the Dashboard
        await setDoc(doc(collection(db, "subscription_payments")), {
            merchantId: branchData.merchantId,
            merchantName: originName,
            amount: amount,
            type: 'branch_activation',
            city: originCity,
            agentId: agentId || "Direct",
            timestamp: serverTimestamp(),
            ceoShare: amount * 0.9
        });

    } catch (err) {
        console.error("Error in commissions distribution (ceoApproveBranch):", err);
        // We don't throw here to ensure branch activation isn't rolled back
    }
};

/** 
 * Record a new staff member and create official Auth account
 */
const VALID_MICROFINANCE_STAFF_ROLES = new Set([
    'mf_agency_manager',
    'mf_credit_officer',
    'mf_teller',
    'mf_auditor',
    'mf_accountant',
]);

export const recordStaff = async (staff: Omit<Staff, "id" | "createdAt" | "password"> & { role: 'Vendeur' | 'Gérant' | 'agent' | 'Enseignant' | 'Surveillant' | 'Comptable' | 'Directeur' | 'Proviseur adjoint' | 'Secrétaire' | 'Préfet des études' | 'Coordinateur' | 'Gardien de sécurité' | 'Bibliothécaire' | 'Laborantin' | 'Agent de maintenance', branchId: string; microfinanceRole?: string }, customPassword?: string) => {
    const email = staff.email;
    if (!email) throw new Error("L'adresse email est requise.");
    const password = customPassword || `Bizaflow@2026`;

    try {
        let uid: string;
        try {
            // 1. Create Official Firebase Auth User
            const userCredential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
            uid = userCredential.user.uid;
        } catch (authErr: any) {
            if (authErr.code === 'auth/email-already-in-use') {
                // If account exists, we need to find it or just try to sync if we can get uid
                // Note: Client SDK doesn't allow fetching UID by email for security. 
                // However, we will proceed with setDoc on a computed/placeholder if needed, 
                // but ideally the user registers through this flow.
                throw new Error("Cet email est déjà utilisé. Si vous voulez synchroniser un compte existant, veuillez contacter le support.");
            }
            throw authErr;
        }

        const staffRef = doc(db, "staff", uid);
        const staffData = {
            ...staff,
            id: uid,
            email,
            password,
            createdAt: serverTimestamp()
        };

        // 2. Create entry in "users" collection for authentication logic
        // Use 'staff' for internal ERP routing, but 'agent' is also valid for specific UI roles
        const isStandardStaff = ['Vendeur', 'Gérant'].includes(staff.role);
        const userRole = staff.role === 'agent' ? 'agent' : (isStandardStaff ? 'staff' : staff.role);

        const userRef = doc(db, "users", uid);
        const userData: any = {
            uid: uid,
            email,
            name: staff.name,
            role: userRole,
            merchantId: staff.merchantId,
            branchId: staff.branchId || "",
            createdAt: serverTimestamp()
        };

        if (staff.businessType === 'school') {
            userData.businessType = 'school';
            userData.schoolId = staff.merchantId;
        }

        const merchantSnap = await getDoc(doc(db, 'users', staff.merchantId));
        const merchantData = merchantSnap.exists() ? (merchantSnap.data() as UserProfile) : null;
        const merchantIsMf =
            merchantData &&
            (getMerchantPlan(merchantData) === 'microfinance' || merchantData.businessType === 'microfinance');
        if (merchantIsMf) {
            userData.businessType = 'microfinance';
            userData.microfinanceSuspended = false;
            if (staff.microfinanceRole && VALID_MICROFINANCE_STAFF_ROLES.has(staff.microfinanceRole)) {
                userData.microfinanceRole = staff.microfinanceRole;
            }
        }

        await setDoc(userRef, userData);

        // 3. Save to "staff" collection
        await setDoc(staffRef, staffData);

        // 4. Sign out from secondary auth to clear it
        await secondaryAuth.signOut();

        return staffData;
    } catch (err: any) {
        console.error("Staff Creation Error:", err);
        throw err;
    }
};

export const fetchStaff = async (merchantId: string) => {
    const q = query(collection(db, "staff"), where("merchantId", "==", merchantId));
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Staff));
};

/**
 * Update staff member details across collections
 */
export const updateStaff = async (staffId: string, updates: Partial<Staff>) => {
    try {
        const staffRef = doc(db, "staff", staffId);
        const userRef = doc(db, "users", staffId);
        const staffPatch: Record<string, unknown> = { ...updates, updatedAt: serverTimestamp() };
        if (updates.microfinanceRole !== undefined) {
            if (updates.microfinanceRole === '') {
                staffPatch.microfinanceRole = deleteField();
            } else if (!VALID_MICROFINANCE_STAFF_ROLES.has(updates.microfinanceRole)) {
                delete staffPatch.microfinanceRole;
            }
        }

        await Promise.all([
            updateDoc(staffRef, staffPatch),
            updateDoc(userRef, {
                ...(updates.name && { name: updates.name }),
                ...(updates.phone && { phone: updates.phone }),
                ...(updates.role && { role: (updates.role === 'agent' ? 'agent' : (['Vendeur', 'Gérant'].includes(updates.role) ? 'staff' : updates.role)) }),
                ...(updates.branchId && { branchId: updates.branchId }),
                ...(updates.microfinanceRole !== undefined
                    ? updates.microfinanceRole === ''
                        ? { microfinanceRole: deleteField() }
                        : VALID_MICROFINANCE_STAFF_ROLES.has(updates.microfinanceRole)
                          ? { microfinanceRole: updates.microfinanceRole }
                          : {}
                    : {}),
                ...(updates.microfinanceSuspended !== undefined
                    ? { microfinanceSuspended: updates.microfinanceSuspended }
                    : {}),
                updatedAt: serverTimestamp()
            })
        ]);
        return true;
    } catch (err) {
        console.error("Error updating staff:", err);
        throw err;
    }
};

/**
 * Met à jour la dernière activité dashboard MF (best-effort, client).
 */
export const touchMicrofinanceLastActive = async (uid: string) => {
    try {
        await updateDoc(doc(db, "users", uid), {
            mfLastActiveAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
    } catch {
        /* ignore */
    }
};

/**
 * Delete a staff member and revoke their access
 */
export const deleteStaff = async (staffId: string) => {
    try {
        const staffRef = doc(db, "staff", staffId);
        const userRef = doc(db, "users", staffId);
        await Promise.all([
            deleteDoc(staffRef),
            deleteDoc(userRef)
        ]);
        return true;
    } catch (err) {
        console.error("Error deleting staff:", err);
        throw err;
    }
};

/**
 * Delete any user profile (Agent, Director, etc.)
 * Only intended for CEO administrative actions.
 */
export const deleteUserProfile = async (uid: string) => {
    try {
        const userRef = doc(db, "users", uid);
        await deleteDoc(userRef);
        return true;
    } catch (err) {
        console.error("Error deleting user profile:", err);
        throw err;
    }
};


/**
 * Approves a user profile, records the initial subscription payment, and distributes commissions.
 */
export async function approveUserProfile(uid: string) {
    const userRef = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) throw new Error("Client introuvable");
    const userData = userSnap.data() as UserProfile;

    const plan = getMerchantPlan(userData);
    const expectedAmount = getPlanPrice(plan);
    const amount = userData.totalDue || expectedAmount;

    // Security check: Don't allow validation of high-tier plans with low-tier prices
    if (amount < expectedAmount) {
        throw new Error(`Montant insuffisant pour le plan ${plan.toUpperCase()}. Attendu: ${expectedAmount}$, Reçu: ${amount}$`);
    }

    // We support multiple ways of tracking the recruiter
    let agentId = userData.agentId || userData.recruitedBy;
    const city = userData.city;

    // Special Case for Agent AGT-GOM-O1BDD (ycMNMbnASHW2OIsfW7Y1)
    if (userData.code_parrain === 'AGT-GOM-O1BDD' || agentId === 'AGT-GOM-O1BDD') {
        agentId = 'ycMNMbnASHW2OIsfW7Y1';
    }

    // Find the director of this city
    const directorsQuery = query(
        collection(db, "users"),
        where("role", "==", "director"),
        where("assignedCity", "==", city || "Unknown"),
        limit(1)
    );
    const directorsSnap = await getDocs(directorsQuery);
    const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

    const originName = userData.name || userData.businessName || 'Merchant';
    const originCity = city || 'Unknown';

    // 1. Update Merchant status (Instant Activation)
    await updateDoc(userRef, {
        isApproved: true,
        paymentStatus: 'verified',
        status: 'ABONNEMENT ACTIF',
        subscriptionStatus: 'active',
        lastPaymentDate: serverTimestamp(),
        monthlySubscriptionAmount: expectedAmount,
    });

    // 2. Distribute Gains (Strict 90/5/5)
    await distributeGains(agentId || null, directorId || null, uid, originName, originCity, amount);

    // 3. Record the payment for the Dashboard
    await setDoc(doc(collection(db, "subscription_payments")), {
        merchantId: uid,
        merchantName: originName,
        amount: amount,
        type: 'initial_activation',
        city: originCity,
        agentId: agentId || "Direct",
        timestamp: serverTimestamp(),
        ceoShare: amount * 0.9
    });
}


/**
 * Recharge a user's wallet (CEO only)
 */
export const rechargeUserWallet = async (uid: string, amount: number) => {
    const userRef = doc(db, "users", uid);
    const txRef = doc(collection(db, "transactions"));

    await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) throw new Error("Utilisateur introuvable");
        const userData = userSnap.data();

        transaction.update(userRef, {
            solde_actuel: increment(amount),
            balance: increment(amount)
        });

        transaction.set(txRef, {
            userId: uid,
            amount,
            type: 'manual_topup',
            description: 'Recharge de portefeuille par CEO',
            timestamp: serverTimestamp(),
            status: 'completed',
            originName: userData.name || userData.businessName || 'User',
            originCity: userData.city || 'Unknown'
        });
    });
};

/**
 * Delete a merchant profile (CEO only)
 * Task 3: Also delete associated commission transactions
 */
export const deleteMerchant = async (merchantId: string, callerRole: string) => {
    if (callerRole !== 'CEO') {
        throw new Error("Action non autorisée. Seul le CEO peut supprimer des commerçants.");
    }

    try {
        const merchantRef = doc(db, "users", merchantId);
        await deleteDoc(merchantRef);

        // Task 3: Suppression des transactions de commission associées
        const txQuery = query(
            collection(db, "transactions"),
            where("merchantId", "==", merchantId)
        );
        const txSnap = await getDocs(txQuery);
        const deletePromises = txSnap.docs.map(tDoc => deleteDoc(tDoc.ref));
        await Promise.all(deletePromises);

    } catch (error: any) {
        console.error("Error deleting merchant:", error);
        throw error;
    }
};

/**
 * Activate a merchant using an Agent/Director's wallet balance
 * DEFINITIVE LOGIC: 2.00$ price, 1.80$ to CEO, 0.10$ commission to agent.
 * Simplified using updateDoc to avoid transaction order errors.
 */
export const activateMerchantWithWallet = async (merchantId: string, payerUid: string, amount?: number) => {
    try {
        const merchantRef = doc(db, "users", merchantId);
        const payerRef = doc(db, "users", payerUid);
        const statsRef = doc(db, "stats", "global");

        // 1. GET PAYER DATA AND CHECK BALANCE
        const payerSnap = await getDoc(payerRef);
        if (!payerSnap.exists()) throw new Error("Payeur introuvable");
        const payerData = payerSnap.data();
        const currentSolde = payerData.solde_actuel || 0;
        const currentBalance = payerData.balance || 0;


        // 2. GET MERCHANT DATA (for commissions)
        const merchantSnap = await getDoc(merchantRef);
        if (!merchantSnap.exists()) throw new Error("Marchand introuvable");
        const merchantData = merchantSnap.data() as UserProfile;
        const agentUid = merchantData.agentId || merchantData.recruitedBy || (merchantData.code_parrain === 'AGT-GOM-O1BDD' ? 'ycMNMbnASHW2OIsfW7Y1' : null);
        const city = merchantData.city;

        // Find city director
        const directorsQuery = query(
            collection(db, "users"),
            where("role", "==", "director"),
            where("assignedCity", "==", city || 'Goma'),
            limit(1)
        );
        const directorsSnap = await getDocs(directorsQuery);
        const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

        // 3. EXECUTE FORCED UPDATES
        const plan = getMerchantPlan(merchantData);
        const TARGET_AMOUNT = amount || getPlanPrice(plan);

        // Deduct TARGET_AMOUNT from Agent (Payer)
        await updateDoc(payerRef, {
            solde_actuel: parseFloat((Math.max(0, currentSolde - TARGET_AMOUNT)).toFixed(2)),
            balance: parseFloat((Math.max(0, currentBalance - TARGET_AMOUNT)).toFixed(2))
        });

        // Update Merchant
        await updateDoc(merchantRef, {
            status: 'ABONNEMENT ACTIF',
            isApproved: true,
            subscriptionStatus: 'active',
            paymentStatus: 'verified',
            lastPaymentDate: serverTimestamp()
        });

        // 4. FORCED DISTRIBUTION (Strict 90/5/5)
        await distributeGains(agentUid, directorId, merchantId, merchantData.businessName || merchantId, merchantData.city || 'Unknown', TARGET_AMOUNT);

        // 5. Record the payment for the Dashboard
        await setDoc(doc(collection(db, "subscription_payments")), {
            merchantId,
            merchantName: merchantData.businessName || merchantId,
            amount: TARGET_AMOUNT,
            type: 'wallet_activation',
            city: merchantData.city || 'Unknown',
            agentId: agentUid || "Direct",
            timestamp: serverTimestamp(),
            ceoShare: TARGET_AMOUNT * 0.9
        });

        alert("Activation réussie !");
    } catch (error: any) {
        console.error("ERREUR ACTIVATION:", error);
        alert(`ERREUR : ${error.message || error}`);
    }
};

/**
 * Activate a branch using an Agent/Director's wallet balance with 90/5/5 distribution
 */
export const activateBranchWithWallet = async (branchId: string, payerUid: string) => {
    const branchRef = doc(db, "branches", branchId);
    const payerRef = doc(db, "users", payerUid);
    const amount = 2.00;

    // 1. Initial Data Fetch
    const branchSnap = await getDoc(branchRef);
    if (!branchSnap.exists()) throw new Error("Succursale introuvable");
    const branchData = branchSnap.data() as Branch;
    if (branchData.isApproved) throw new Error("Cette succursale est déjà active.");

    const payerSnap = await getDoc(payerRef);
    if (!payerSnap.exists()) throw new Error("Payeur introuvable");
    const payerData = payerSnap.data() as UserProfile;
    if ((payerData.solde_actuel || 0) < amount) throw new Error("Solde insuffisant");

    const mId = branchData.merchantId;
    const merchantSnap = await getDoc(doc(db, "users", mId));

    // 2. Priorité : Débit Payeur et Activation Branche
    await updateDoc(payerRef, {
        solde_actuel: increment(-amount),
        balance: increment(-amount)
    });

    await updateDoc(branchRef, {
        isApproved: true,
        activatedAt: serverTimestamp()
    });

    // 3. Distribution des Commissions (Strict 90/5/5)
    if (merchantSnap.exists()) {
        const merchantData = merchantSnap.data() as UserProfile;
        const agentId = merchantData.agentId || merchantData.recruitedBy;
        const city = merchantData.city || 'Goma';

        const directorsQuery = query(
            collection(db, "users"),
            where("role", "==", "director"),
            where("assignedCity", "==", city),
            limit(1)
        );
        const directorsSnap = await getDocs(directorsQuery);
        const directorId = !directorsSnap.empty ? directorsSnap.docs[0].id : null;

        const originName = merchantData.businessName || merchantData.name || 'Merchant';
        const originCity = city;

        await distributeGains(agentId || null, directorId, mId, originName, originCity, amount);

        // 4. Record the payment for the Dashboard
        await setDoc(doc(collection(db, "subscription_payments")), {
            merchantId: mId,
            merchantName: originName,
            amount: amount,
            type: 'branch_activation_wallet',
            city: originCity,
            agentId: agentId || "Direct",
            timestamp: serverTimestamp(),
            ceoShare: amount * 0.9
        });
    }
};

/**
 * CEO Tool: Manually add credit to a user's wallet (e.g. after cash recovery)
 */
export const topupUserWallet = async (userId: string, amount: number, ceoId: string) => {
    const userRef = doc(db, "users", userId);
    const txRef = doc(collection(db, "transactions"));
    const timestamp = serverTimestamp();

    await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) throw new Error("Utilisateur introuvable");
        const userData = userSnap.data();

        // 1. Update User Balances
        transaction.update(userRef, {
            solde_actuel: increment(amount),
            balance: increment(amount)
        });

        // 2. Record Transaction
        transaction.set(txRef, {
            userId,
            amount,
            type: 'manual_topup',
            description: `Recharge manuelle par CEO (${ceoId})`,
            timestamp,
            status: 'completed',
            originName: userData.name || userData.businessName || 'User',
            originCity: userData.city || 'Unknown'
        });
    });
};


// ---------------------------------------------------------------------------
// Subscription discount configuration (CEO-managed)
// Stored in Firestore at config/subscription_discounts
// ---------------------------------------------------------------------------

export interface SubscriptionDiscountTier {
    months: 1 | 3 | 6 | 12;
    discountPercent: number; // 0–100
}

export const DEFAULT_DISCOUNT_TIERS: SubscriptionDiscountTier[] = [
    { months: 1,  discountPercent: 0  },
    { months: 3,  discountPercent: 5  },
    { months: 6,  discountPercent: 10 },
    { months: 12, discountPercent: 15 },
];

export const getSubscriptionDiscounts = async (): Promise<SubscriptionDiscountTier[]> => {
    const snap = await getDoc(doc(db, "config", "subscription_discounts"));
    if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data.tiers)) return data.tiers as SubscriptionDiscountTier[];
    }
    return DEFAULT_DISCOUNT_TIERS;
};

export const saveSubscriptionDiscounts = async (tiers: SubscriptionDiscountTier[]): Promise<void> => {
    await setDoc(doc(db, "config", "subscription_discounts"), { tiers, updatedAt: serverTimestamp() });
};

/**
 * Calcule le montant total après remise.
 * prix_mensuel × mois × (1 - remise/100), arrondi à 2 décimales.
 */
export const calcSubscriptionAmount = (
    monthlyPrice: number,
    months: number,
    discountPercent: number
): number => {
    return parseFloat((monthlyPrice * months * (1 - discountPercent / 100)).toFixed(2));
};

export async function submitPaymentProof(
    uid: string,
    plan: SubscriptionPlanKey,
    proofUrl: string,
    amount: number,
    durationMonths: 1 | 3 | 6 | 12 = 1
) {
    const userRef = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);
    const userData = userSnap.exists() ? userSnap.data() : {};

    await updateDoc(userRef, {
        plan_type: plan,
        selectedPlan: plan,
        paymentProofUrl: proofUrl,
        paymentStatus: 'pending',
        totalDue: amount
    });

    await addDoc(collection(db, "payment_requests"), {
        userId: uid,
        businessName: userData.businessName || userData.name || "Client",
        amount,
        durationMonths,
        businessType: plan,
        status: 'pending',
        timestamp: serverTimestamp(),
        proofUrl,
    });
}

// ---------------------------------------------------------------------------
// Plan upgrade (Standard → Business → Industry) with prorated credit
// ---------------------------------------------------------------------------

export const UPGRADE_PATHS: Partial<Record<SubscriptionPlanKey, SubscriptionPlanKey[]>> = {
    standard: ['business', 'supermarket', 'industry'],
    business: ['supermarket', 'industry'],
    supermarket: ['industry'],
};

/**
 * Returns the monetary credit for remaining days on the current plan.
 * Uses a 30-day month for daily rate calculation.
 */
export const calcProrataCredit = (
    currentPlanMonthlyPrice: number,
    subscriptionExpiresAt: Date
): number => {
    const now = new Date();
    const remainingMs   = Math.max(0, subscriptionExpiresAt.getTime() - now.getTime());
    const remainingDays = remainingMs / (1000 * 3600 * 24);
    const dailyRate     = currentPlanMonthlyPrice / 30;
    return parseFloat((remainingDays * dailyRate).toFixed(2));
};

/**
 * Submits an upgrade request.
 * The CEO validates it; on validation the plan_type changes and expiry is set to today + durationMonths.
 */
export const submitUpgradeRequest = async (
    uid: string,
    currentPlan: SubscriptionPlanKey,
    newPlan: SubscriptionPlanKey,
    durationMonths: 1 | 3 | 6 | 12,
    proofUrl: string,
    discountPercent: number
): Promise<void> => {
    const userRef  = doc(db, "users", uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) throw new Error("Utilisateur introuvable");
    const userData = userSnap.data();

    const currentMonthlyPrice = getPlanPrice(currentPlan);
    const newMonthlyPrice     = getPlanPrice(newPlan);

    const expiresAt    = userData.subscriptionExpiresAt?.toDate?.() ?? new Date();
    const credit       = calcProrataCredit(currentMonthlyPrice, expiresAt);
    const grossAmount  = calcSubscriptionAmount(newMonthlyPrice, durationMonths, discountPercent);
    const amountToPay  = parseFloat(Math.max(0, grossAmount - credit).toFixed(2));

    await updateDoc(userRef, {
        paymentStatus: 'pending',
        pendingUpgradePlan: newPlan,
    });

    await addDoc(collection(db, "payment_requests"), {
        userId:       uid,
        businessName: userData.businessName || userData.name || "Client",
        requestType:  'upgrade',
        businessType: currentPlan,
        newPlan,
        durationMonths,
        creditAmount:  credit,
        grossAmount,
        amount:        amountToPay,
        discountPercent,
        status:       'pending',
        timestamp:    serverTimestamp(),
        proofUrl,
    });
};

// ---------------------------------------------------------------------------
// POS Sessions (plan Supermarket — Multi-caisses)
// ---------------------------------------------------------------------------

export interface POSSession {
    id?: string;
    merchantId: string;
    cashierId: string;
    cashierName: string;
    posLabel: string;
    openingFloat: number;
    closingFloat?: number;
    totalSales?: number;
    totalCash?: number;
    status: 'open' | 'closed';
    openedAt: any;
    closedAt?: any;
    salesCount?: number;
    notes?: string;
}

/** Ouvre une session de caisse (fond de départ). */
export const openPOSSession = async (
    merchantId: string,
    cashierId: string,
    cashierName: string,
    posLabel: string,
    openingFloat: number
): Promise<string> => {
    const ref = await addDoc(collection(db, 'pos_sessions'), {
        merchantId,
        cashierId,
        cashierName,
        posLabel,
        openingFloat,
        status: 'open',
        openedAt: serverTimestamp(),
        totalSales: 0,
        salesCount: 0,
    } satisfies Omit<POSSession, 'id'>);
    return ref.id;
};

/** Ferme une session de caisse avec rapport. */
export const closePOSSession = async (
    sessionId: string,
    closingFloat: number,
    notes?: string
): Promise<void> => {
    const sessionRef = doc(db, 'pos_sessions', sessionId);
    const snap = await getDoc(sessionRef);
    if (!snap.exists()) throw new Error('Session introuvable');

    await updateDoc(sessionRef, {
        status: 'closed',
        closingFloat,
        notes: notes ?? '',
        closedAt: serverTimestamp(),
    });
};

/** Écoute en temps réel les sessions ouvertes d'un marchand. */
export const subscribeActivePOSSessions = (
    merchantId: string,
    onChange: (sessions: POSSession[]) => void
) => {
    const q = query(
        collection(db, 'pos_sessions'),
        where('merchantId', '==', merchantId),
        where('status', '==', 'open'),
        orderBy('openedAt', 'desc')
    );
    return onSnapshot(q, snap =>
        onChange(snap.docs.map(d => ({ id: d.id, ...d.data() } as POSSession)))
    );
};

/** Récupère l'historique des sessions (ouvertes + fermées). */
export const fetchPOSSessions = async (merchantId: string, max = 50): Promise<POSSession[]> => {
    const q = query(
        collection(db, 'pos_sessions'),
        where('merchantId', '==', merchantId),
        orderBy('openedAt', 'desc'),
        limit(max)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as POSSession));
};

/** Met à jour les totaux d'une session après chaque vente (appelé depuis recordNewSale). */
export const incrementPOSSessionTotals = async (
    sessionId: string,
    saleTotal: number
): Promise<void> => {
    await updateDoc(doc(db, 'pos_sessions', sessionId), {
        totalSales: increment(saleTotal),
        salesCount: increment(1),
    });
};

/**
 * Internal Transfer between balances
 */
export const internalTransfer = async (senderId: string, receiverId: string, amount: number) => {
    const senderRef = doc(db, "users", senderId);
    const receiverRef = doc(db, "users", receiverId);
    const senderTxRef = doc(collection(db, "transactions"));
    const receiverTxRef = doc(collection(db, "transactions"));
    const timestamp = serverTimestamp();

    await runTransaction(db, async (transaction) => {
        const senderSnap = await transaction.get(senderRef);
        const receiverSnap = await transaction.get(receiverRef);

        if (!senderSnap.exists()) throw new Error("Expéditeur introuvable");
        if (!receiverSnap.exists()) throw new Error("Destinataire introuvable");

        const senderData = senderSnap.data();
        const currentBalance = senderData.solde_actuel || 0;

        if (currentBalance < amount) throw new Error("Solde insuffisant pour ce transfert");

        // 1. Update Sender
        transaction.update(senderRef, {
            solde_actuel: increment(-amount),
            balance: increment(-amount)
        });

        // 2. Update Receiver
        transaction.update(receiverRef, {
            solde_actuel: increment(amount),
            balance: increment(amount)
        });

        // 3. Log Sender Transaction
        transaction.set(senderTxRef, {
            userId: senderId,
            senderId,
            receiverId,
            amount: amount,
            type: 'internal_transfer_sent',
            description: `Transfert envoyé à ${receiverSnap.data()?.name || 'Agent'}`,
            timestamp,
            status: 'completed',
            originName: senderData.name || senderData.businessName || 'User',
            originCity: senderData.city || 'Unknown'
        });

        // 4. Log Receiver Transaction
        transaction.set(receiverTxRef, {
            userId: receiverId,
            senderId,
            receiverId,
            amount: amount,
            type: 'internal_transfer_received',
            description: `Transfert reçu de ${senderData.name || 'Agent'}`,
            timestamp,
            status: 'completed',
            originName: senderData.name || senderData.businessName || 'User',
            originCity: senderData.city || 'Unknown'
        });
    });
};

/**
 * Request a withdrawal from the wallet
 */
export const requestWithdrawal = async (userId: string, amount: number, method: string, details: any) => {
    const userRef = doc(db, "users", userId);
    const txRef = doc(collection(db, "transactions"));
    const timestamp = serverTimestamp();

    await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) throw new Error("Utilisateur introuvable");

        const userData = userSnap.data();
        const currentBalance = userData.solde_actuel || 0;

        if (currentBalance < amount) throw new Error("Solde insuffisant pour ce retrait");

        // 1. Deduct from balance immediately (Safety first)
        transaction.update(userRef, {
            solde_actuel: increment(-amount),
            balance: increment(-amount)
        });

        // 2. Create Pending Withdrawal Transaction
        transaction.set(txRef, {
            userId,
            amount,
            type: 'WITHDRAWAL',
            method,
            withdrawalDetails: details,
            status: 'PENDING',
            timestamp,
            description: `Demande de retrait via ${method}`,
            originName: userData.name || userData.businessName || 'User',
            originCity: userData.city || 'Unknown'
        });
    });
};

/**
 * Request a deposit (Agent/Director)
 */
const requestDeposit = async (userId: string, amount: number, method: string, transactionRef: string, proofBase64?: string) => {
    const txRef = doc(collection(db, "transactions"));
    const userRef = doc(db, "users", userId);
    const timestamp = serverTimestamp();

    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) throw new Error("Utilisateur introuvable");
    const userData = userSnap.data();

    await setDoc(txRef, {
        userId,
        amount,
        type: 'DEPOSIT',
        method,
        transactionRef,
        proofBase64: proofBase64 || null,
        status: 'PENDING',
        timestamp,
        description: `Dépôt ${method} - Ref: ${transactionRef}`,
        originName: userData.name || userData.businessName || 'User',
        originCity: userData.city || 'Unknown'
    });
};

/**
 * Update transaction status (CEO only)
 */
const updateTransactionStatus = async (transactionId: string, newStatus: string) => {
    const txRef = doc(db, "transactions", transactionId);
    await updateDoc(txRef, {
        status: newStatus,
        updatedAt: serverTimestamp()
    });
};

/**
 * Validate an existing transaction (CEO Power)
 * Ensures balance deduction for withdrawals or increment for deposits.
 */
const validateTransaction = async (transactionId: string) => {
    const txRef = doc(db, "transactions", transactionId);
    await runTransaction(db, async (transaction) => {
        const txSnap = await transaction.get(txRef);
        if (!txSnap.exists()) throw new Error("Transaction introuvable");
        const txData = txSnap.data();

        // Normalize status check (both COMPLETED and completed)
        if (txData.status?.toUpperCase() === 'COMPLETED') return;

        const userRef = doc(db, "users", txData.userId);
        const userSnap = await transaction.get(userRef);

        if (txData.type === 'WITHDRAWAL' && !txData.balanceDeducted) {
            if (userSnap.exists()) {
                transaction.update(userRef, {
                    solde_actuel: increment(-txData.amount),
                    balance: increment(-txData.amount)
                });
            }
        } else if (txData.type === 'DEPOSIT' || txData.type === 'manual_topup') {
            if (userSnap.exists()) {
                transaction.update(userRef, {
                    solde_actuel: increment(txData.amount),
                    balance: increment(txData.amount),
                    gains_totaux: increment(txData.amount)
                });
            }
        } else if (['subscription_commission_agent', 'commission_agent', 'subscription_commission_director', 'commission_director'].includes(txData.type)) {
            if (userSnap.exists()) {
                transaction.update(userRef, {
                    solde_performance: increment(txData.amount),
                    gains_totaux: increment(txData.amount)
                });
            }
        }

        // Safe status update avoiding undefined values
        const finalUpdate: any = {
            status: 'COMPLETED',
            updatedAt: serverTimestamp()
        };

        // As requested: balanceDeducted: data.balanceDeducted || 0 (using false for boolean consistency)
        if (txData.type === 'WITHDRAWAL') {
            finalUpdate.balanceDeducted = true;
        } else {
            finalUpdate.balanceDeducted = txData.balanceDeducted || false;
        }

        transaction.update(txRef, finalUpdate);
    });
};

export const uploadBrandingFile = async (file: File, path: string): Promise<string> => {
    const storageRef = ref(storage, path);
    await uploadBytes(storageRef, file);
    return await getDownloadURL(storageRef);
};

/**
 * Analytic Accounting: Cost Structure helpers
 */
export const fetchCostStructure = async (productId: string) => {
    const costRef = doc(db, "cost_structures", productId);
    const snap = await getDoc(costRef);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as unknown as CostStructure;
};

export const upsertCostStructure = async (cost: Omit<CostStructure, "updatedAt">) => {
    const costRef = doc(db, "cost_structures", cost.productId);
    const data = {
        ...cost,
        updatedAt: serverTimestamp()
    };
    await setDoc(costRef, data, { merge: true });
    return data;
};

export const addOperatingExpense = async (expense: Omit<OperatingExpense, "id" | "createdAt">) => {
    const data = {
        ...expense,
        createdAt: serverTimestamp()
    };
    const docRef = await addDoc(collection(db, "operating_expenses"), data);

    // Journal Entry
    const categoryMapping: Record<string, { code: string; label: string }> = {
        'rent': { code: '613', label: 'Locations / Loyers (SYSCOHADA 613)' },
        'salaries': { code: '641', label: 'Rémunérations du personnel (SYSCOHADA 641)' },
        'energy': { code: '606', label: 'Eau, électricité & combustible (SYSCOHADA 606)' },
        'other': { code: '628', label: 'Autres services extérieurs (SYSCOHADA 628)' }
    };

    const mapping = categoryMapping[expense.category] || categoryMapping['other'];

    await recordJournalEntry({
        merchantId: expense.merchantId,
        label: `Charge Fixe: ${expense.description} (${expense.month})`,
        reference: docRef.id,
        type: 'expense',
        month: expense.month,
        lines: [
            { accountCode: mapping.code, accountLabel: mapping.label, debit: expense.amount, credit: 0 },
            { accountCode: '571', accountLabel: 'Trésorerie / Caisse (SYSCOHADA 571)', debit: 0, credit: expense.amount }
        ]
    });

    return docRef;
};

export const fetchOperatingExpenses = async (merchantId: string, month?: string) => {
    let q = query(collection(db, "operating_expenses"), where("merchantId", "==", merchantId));
    if (month) {
        q = query(q, where("month", "==", month));
    }
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as OperatingExpense));
};

export const addAsset = async (asset: Omit<Asset, "id" | "createdAt">, paymentMethod: 'cash' | 'bank' | 'credit' = 'cash') => {
    const data = {
        ...asset,
        amountPaid: 0,
        amountRemaining: asset.purchaseValue,
        createdAt: serverTimestamp()
    };
    const docRef = await addDoc(collection(db, "assets"), data);

    // Journal Entry (Achat de matériel)
    const creditAccount = paymentMethod === 'bank' ? '521' : (paymentMethod === 'credit' ? '401' : '571');
    const creditLabel = paymentMethod === 'bank' ? 'Banques (SYSCOHADA 521)' : (paymentMethod === 'credit' ? 'Fournisseurs (SYSCOHADA 401)' : 'Trésorerie / Caisse (SYSCOHADA 571)');

    await recordJournalEntry({
        merchantId: asset.merchantId,
        label: `Investissement (${paymentMethod.toUpperCase()}): ${asset.name}`,
        reference: docRef.id,
        type: 'other',
        lines: [
            { accountCode: '241', accountLabel: 'Matériel Industriel (SYSCOHADA 241)', debit: asset.purchaseValue, credit: 0 },
            { accountCode: creditAccount, accountLabel: creditLabel, debit: 0, credit: asset.purchaseValue }
        ]
    });

    return docRef;
};

export const generateMonthlyDepreciation = async (merchantId: string, month: string) => {
    const assets = await fetchAssets(merchantId);

    // Check for existing entries for this month
    const qEntries = query(
        collection(db, "journal_comptable"),
        where("merchantId", "==", merchantId),
        where("month", "==", month),
        where("type", "==", "depreciation")
    );
    const existingSnap = await getDocs(qEntries);
    const processedAssetIds = existingSnap.docs.map(d => (d.data() as JournalEntry).reference);

    for (const asset of assets) {
        if (!asset.id || processedAssetIds.includes(asset.id)) continue;

        const monthlyDotation = asset.purchaseValue / asset.durationMonths;
        if (monthlyDotation <= 0) continue;

        await recordJournalEntry({
            merchantId,
            label: `Dotation aux Amortissements: ${asset.name} (${month})`,
            reference: asset.id,
            type: 'depreciation',
            month,
            lines: [
                { accountCode: '681', accountLabel: 'Dotations aux Amortissements (SYSCOHADA 681)', debit: monthlyDotation, credit: 0 },
                { accountCode: '284', accountLabel: 'Amortissements du Matériel (SYSCOHADA 284)', debit: 0, credit: monthlyDotation }
            ]
        });
    }
    return true;
};

export const fetchAssets = async (merchantId: string) => {
    const q = query(collection(db, "assets"), where("merchantId", "==", merchantId));
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Asset));
};

export const addRawMaterial = async (material: Omit<RawMaterial, "id" | "createdAt">, provenance: string = "Achat Direct") => {
    const data = {
        ...material,
        provenance,
        createdAt: serverTimestamp()
    };
    const materialRef = await addDoc(collection(db, "raw_materials"), data);

    // Create initial stock batch for FIFO tracking
    await addDoc(collection(db, "raw_materials", materialRef.id, "stock_batches"), {
        merchantId: material.merchantId,
        productId: materialRef.id,
        initialQuantity: material.stockQty,
        quantity: material.stockQty,
        purchasePrice: material.purchasePrice || material.unitCost,
        provenance: provenance,
        timestamp: serverTimestamp()
    });

    return materialRef;
};

export const fetchRawMaterials = async (merchantId: string) => {
    const q = query(collection(db, "raw_materials"), where("merchantId", "==", merchantId));
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RawMaterial));
};

export const updateRawMaterial = async (id: string, material: Partial<RawMaterial>) => {
    const ref = doc(db, "raw_materials", id);
    return await updateDoc(ref, {
        ...material,
        updatedAt: serverTimestamp()
    });
};

export const deleteRawMaterial = async (id: string) => {
    const ref = doc(db, "raw_materials", id);
    return await deleteDoc(ref);
};

export const recordIndustrialCharge = async (merchantId: string, amount: number, label: string, paymentMethod: 'cash' | 'bank' | 'credit' = 'cash') => {
    const chargeRef = doc(collection(db, "industrial_charges"));
    const data = {
        merchantId,
        amount,
        amountPaid: 0,
        amountRemaining: amount,
        label,
        paymentMethod,
        type: 'material_input',
        timestamp: serverTimestamp()
    };
    await setDoc(chargeRef, data);

    // Journal Entry (Achat de matière première)
    const creditAccount = paymentMethod === 'bank' ? '521' : (paymentMethod === 'credit' ? '401' : '571');
    const creditLabel = paymentMethod === 'bank' ? 'Banques (SYSCOHADA 521)' : (paymentMethod === 'credit' ? 'Fournisseurs (SYSCOHADA 401)' : 'Trésorerie / Caisse (SYSCOHADA 571)');

    await recordJournalEntry({
        merchantId,
        label: `Achat/Apport (${paymentMethod.toUpperCase()}): ${label}`,
        reference: chargeRef.id,
        type: 'other',
        lines: [
            { accountCode: '311', accountLabel: 'Stock Matières Premières (SYSCOHADA 311)', debit: amount, credit: 0 },
            { accountCode: creditAccount, accountLabel: creditLabel, debit: 0, credit: amount }
        ]
    });
};

export const recordIndustrialRevenue = async (merchantId: string, amount: number, label: string) => {
    const revenueRef = doc(collection(db, "industrial_revenue"));
    const data = {
        merchantId,
        amount,
        label,
        timestamp: serverTimestamp()
    };
    await setDoc(revenueRef, data);

    // Journal Entry
    await recordJournalEntry({
        merchantId,
        label: `Revenu: ${label}`,
        reference: revenueRef.id,
        type: 'other',
        lines: [
            { accountCode: '571', accountLabel: 'Trésorerie / Caisse (SYSCOHADA 571)', debit: amount, credit: 0 },
            { accountCode: '702', accountLabel: 'Ventes de produits finis (SYSCOHADA 702)', debit: 0, credit: amount }
        ]
    });
};

export const addProductionObjective = async (obj: ProductionObjective) => {
    const q = query(
        collection(db, "production_objectives"),
        where("merchantId", "==", obj.merchantId),
        where("month", "==", obj.month)
    );
    const snap = await getDocs(q);

    if (!snap.empty) {
        // Update existing for that month
        const docRef = doc(db, "production_objectives", snap.docs[0].id);
        await updateDoc(docRef, { ...obj as any });
        return snap.docs[0].id;
    } else {
        const docRef = await addDoc(collection(db, "production_objectives"), {
            ...obj,
            createdAt: serverTimestamp()
        });
        return docRef.id;
    }
};

export const fetchProductionObjectives = async (merchantId: string) => {
    const q = query(collection(db, "production_objectives"), where("merchantId", "==", merchantId));
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ProductionObjective));
};

export const recordProduction = async (production: Omit<ProductionRecord, "id" | "timestamp">) => {
    const prodRef = doc(db, "products", production.productId);
    const prodRecordRef = doc(collection(db, "productions"));

    // PRE-FETCH: Batches for FIFO (Transactions don't support queries)
    const batchesByMaterial: Record<string, { id: string, data: StockBatch }[]> = {};
    for (const mat of production.materials) {
        const q = query(collection(db, "raw_materials", mat.id, "stock_batches"), orderBy("timestamp", "asc"));
        const snap = await getDocs(q);
        batchesByMaterial[mat.id] = snap.docs.map(d => ({ id: d.id, data: d.data() as StockBatch }));
    }

    await runTransaction(db, async (transaction) => {
        // 1. ALL READS FIRST
        const prodSnap = await transaction.get(prodRef);
        if (!prodSnap.exists()) throw new Error("Produit fini introuvable dans la base de données.");
        const prodData = prodSnap.data() as Product;

        // Fetch all material snaps
        const materialSnaps: DocumentSnapshot[] = [];
        for (const mat of production.materials) {
            const snap = await transaction.get(doc(db, "raw_materials", mat.id));
            materialSnaps.push(snap);
        }

        // 2. VALIDATIONS
        const materialsToUpdate = production.materials.map((mat, idx) => {
            const snap = materialSnaps[idx];
            if (!snap.exists()) throw new Error(`Matière première ${mat.name} introuvable`);
            const data = snap.data() as RawMaterial;
            if (data.stockQty < mat.quantity) {
                throw new Error(`Stock insuffisant pour ${mat.name} (${data.stockQty} ${data.unit} disponibles)`);
            }
            return { mat, ref: snap.ref, data };
        });

        // 3. ALL WRITES LAST
        for (const { mat, ref } of materialsToUpdate) {
            // Update Main Stock
            transaction.update(ref, {
                stockQty: increment(-mat.quantity),
                updatedAt: serverTimestamp()
            });

            // Log Movement
            const mRawRef = doc(collection(db, "mouvements_stock_matiere"));
            transaction.set(mRawRef, {
                rawMaterialId: mat.id,
                rawMaterialName: mat.name,
                merchantId: production.merchantId,
                quantityRemoved: mat.quantity,
                type: 'production',
                timestamp: serverTimestamp()
            });

            // FIFO Consumption of Batches
            let remaining = mat.quantity;
            const batches = batchesByMaterial[mat.id] || [];
            for (const batch of batches) {
                if (remaining <= 0) break;
                const batchRef = doc(collection(ref, "stock_batches"), batch.id);
                const toTake = Math.min(batch.data.quantity, remaining);

                transaction.update(batchRef, {
                    quantity: increment(-toTake)
                });
                remaining -= toTake;
            }
            // Note: If remaining > 0, we consumed more than tracked in lots (Legacy stock)
        }

        // Update Finished Product Stock
        transaction.update(prodRef, {
            quantity: increment(production.productQtyProduced),
            updatedAt: serverTimestamp()
        });

        // Create Batch for Finished Product
        const prodBatchRef = doc(collection(prodRef, "stock_batches"));
        transaction.set(prodBatchRef, {
            merchantId: production.merchantId,
            productId: production.productId,
            initialQuantity: production.productQtyProduced,
            quantity: production.productQtyProduced,
            purchasePrice: production.totalCost / (production.productQtyProduced || 1),
            provenance: `Production: #${prodRecordRef.id.slice(0, 8)}`,
            timestamp: serverTimestamp()
        });

        // Record the Production Event
        transaction.set(prodRecordRef, {
            ...production,
            timestamp: serverTimestamp()
        });

        // Log Movement for Finished Product
        const mProdRef = doc(collection(db, "mouvements_stock"));
        transaction.set(mProdRef, {
            productId: production.productId,
            productName: production.productName,
            merchantId: production.merchantId,
            quantityAdded: production.productQtyProduced,
            type: 'production',
            timestamp: serverTimestamp()
        });

        // 4. Accounting Journal Entry (SYSCOHADA)
        const journalLines: JournalLine[] = [];

        // Material Consumption: Debit 601 / Credit 311
        const totalMaterialCost = production.materials.reduce((sum, m) => sum + (m.quantity * m.unitCost), 0);
        if (totalMaterialCost > 0) {
            journalLines.push({ accountCode: '601', accountLabel: 'Variation de stocks MP (Consommation)', debit: totalMaterialCost, credit: 0 });
            journalLines.push({ accountCode: '311', accountLabel: 'Stocks de matières premières', debit: 0, credit: totalMaterialCost });
        }

        // Production Entry: Debit 36 / Credit 711
        if (production.totalCost > 0) {
            journalLines.push({ accountCode: '36', accountLabel: 'Stocks de produits finis', debit: production.totalCost, credit: 0 });
            journalLines.push({ accountCode: '711', accountLabel: 'Production stockée de produits', debit: 0, credit: production.totalCost });
        }

        // Amortization: Debit 681 / Credit 282
        if (production.machineAmortization && production.machineAmortization > 0) {
            journalLines.push({ accountCode: '681', accountLabel: 'Dotations aux amortissements', debit: production.machineAmortization, credit: 0 });
            journalLines.push({ accountCode: '282', accountLabel: 'Amortissements du matériel industriel', debit: 0, credit: production.machineAmortization });
        }

        // Waste: Debit 658 / Credit 311
        if (production.wasteCost && production.wasteCost > 0) {
            journalLines.push({ accountCode: '658', accountLabel: 'Charges diverses (Pertes/Déchets)', debit: production.wasteCost, credit: 0 });
            journalLines.push({ accountCode: '311', accountLabel: 'Stocks de matières premières (Déchets)', debit: 0, credit: production.wasteCost });
        }

        // Additional Charges
        if (production.additionalCharges && production.additionalCharges.length > 0) {
            for (const charge of production.additionalCharges as any[]) {
                if (charge.amount > 0) {
                    const code = charge.label.toLowerCase().includes('transport') ? '612' : '628';
                    const paymentMethod = charge.paymentMethod || 'cash';
                    const creditAccount = paymentMethod === 'bank' ? '521' : (paymentMethod === 'credit' ? '401' : '571');
                    const creditLabel = paymentMethod === 'bank' ? 'Banques (SYSCOHADA 521)' : (paymentMethod === 'credit' ? 'Fournisseurs (SYSCOHADA 401)' : 'Trésorerie / Caisse (SYSCOHADA 571)');

                    journalLines.push({ accountCode: code, accountLabel: `${charge.label} (SYSCOHADA)`, debit: charge.amount, credit: 0 });
                    journalLines.push({ accountCode: creditAccount, accountLabel: `${creditLabel}`, debit: 0, credit: charge.amount });
                }
            }
        }

        transaction.set(doc(collection(db, "journal_comptable")), {
            merchantId: production.merchantId,
            label: `Production Analytique: ${production.productName}`,
            reference: prodRecordRef.id,
            type: 'production',
            month: new Date().toISOString().slice(0, 7),
            lines: journalLines,
            timestamp: serverTimestamp()
        });
    });

    return prodRecordRef.id;
};

/**
 * Record a double-entry accounting entry in the 'journal_comptable' collection
 */
export const recordJournalEntry = async (entry: Omit<JournalEntry, "id" | "timestamp">, transaction?: FirestoreTransaction) => {
    try {
        const journalRef = collection(db, "journal_comptable");
        // Ensure balance (Debit == Credit)
        const totalDebit = entry.lines.reduce((sum, line) => sum + line.debit, 0);
        const totalCredit = entry.lines.reduce((sum, line) => sum + line.credit, 0);

        if (Math.abs(totalDebit - totalCredit) > 0.01) {
            console.warn(`[recordJournalEntry] Unbalanced entry: ${entry.label}. D:${totalDebit} C:${totalCredit}`);
        }

        const data = {
            ...entry,
            timestamp: serverTimestamp()
        };

        if (transaction) {
            transaction.set(doc(journalRef), data);
            return null;
        } else {
            return await addDoc(journalRef, data);
        }
    } catch (err) {
        console.error("Error recording journal entry:", err);
        throw err;
    }
};

export const addToTransit = async (
    productId: string | "new",
    quantity: number,
    merchantId: string,
    supplierName: string = "Fournisseur en Transit",
    extra?: {
        name?: string,
        category?: 'matiere_premiere' | 'marchandise',
        purchasePrice?: number,
        unite?: string,
        paymentMethod?: 'cash' | 'bank' | 'credit'
    }
) => {
    return runTransaction(db, async (transaction) => {
        let prodRef: any;
        let prodData: Partial<Product>;
        let finalId: string;

        if (productId === "new") {
            if (!extra?.name) throw new Error("Le nom de l'article est obligatoire pour une nouvelle création.");
            const newDocRef = doc(collection(db, "products"));
            finalId = newDocRef.id;
            prodRef = newDocRef;
            prodData = {
                id: finalId,
                merchantId,
                name: extra.name,
                stockCategory: extra.category || 'marchandise',
                purchasePrice: extra.purchasePrice || 0,
                quantity: 0,
                quantityInTransit: quantity,
                unite: extra.unite || 'pcs',
                type: 'article',
                price: extra.purchasePrice ? extra.purchasePrice * 1.5 : 0, // Placeholder price
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };
            transaction.set(prodRef, prodData);
        } else {
            finalId = productId;
            prodRef = doc(db, "products", productId);
            const prodDoc = await transaction.get(prodRef);
            if (!prodDoc.exists()) throw new Error("Produit introuvable");
            prodData = prodDoc.data() as Product;

            transaction.update(prodRef, {
                quantityInTransit: increment(quantity),
                updatedAt: serverTimestamp()
            });
        }

        const cat = prodData.stockCategory || 'marchandise';
        const method = extra?.paymentMethod || 'credit';

        // 2. Comptabilité OHADA (Débit 38x, Crédit 571/521/401)
        const account38 = cat === 'marchandise' ? '381' : (cat === 'matiere_premiere' ? '382' : (cat === 'emballage' ? '386' : '387'));
        let label38 = 'Stocks en cours de route';
        if (account38 === '381') label38 = 'Marchandises en cours de route (381)';
        else if (account38 === '382') label38 = 'Matières premières en cours de route (382)';
        else if (account38 === '386') label38 = 'Emballages en cours de route (386)';

        // Source de Financement
        const creditAccount = method === 'cash' ? '571' : (method === 'bank' ? '521' : '401');
        const creditLabel = method === 'cash' ? 'Caisse (571)' : (method === 'bank' ? 'Banque (521)' : `Fournisseurs (401) - ${supplierName}`);

        const totalValue = (prodData.purchasePrice || 0) * quantity;

        const journalRef = doc(collection(db, "journal_comptable"));
        transaction.set(journalRef, {
            date: serverTimestamp(),
            merchantId,
            label: `Achat ${prodData.name} - En Route (${supplierName})`,
            reference: `TR-${finalId.slice(0, 6).toUpperCase()}`,
            lines: [
                { accountCode: account38, accountLabel: label38, debit: totalValue, credit: 0 },
                { accountCode: creditAccount, accountLabel: creditLabel, debit: 0, credit: totalValue }
            ],
            type: 'other',
            timestamp: serverTimestamp()
        });

        // 3. Log de mouvement
        const moveRef = doc(collection(db, "mouvements_stock"));
        transaction.set(moveRef, {
            productId: finalId,
            productName: prodData.name,
            merchantId,
            quantityAdded: quantity,
            type: 'entree_transit',
            accountUsed: account38,
            timestamp: serverTimestamp()
        });
    });
};

/**
 * Réceptionne des produits en transit pour les placer en stock physique (Arrivage)
 */
export const receiveFromTransit = async (merchantId: string, productId: string, quantity: number) => {
    const productRef = doc(db, "products", productId);

    return await runTransaction(db, async (transaction) => {
        const prodSnap = await transaction.get(productRef);
        if (!prodSnap.exists()) throw new Error("Produit introuvable");

        const prodData = prodSnap.data() as Product;
        if ((prodData.quantityInTransit || 0) < quantity) {
            throw new Error(`Quantité en transit insuffisante (${prodData.quantityInTransit || 0} disponibles)`);
        }

        // 1. Décrémenter le transit et incrémenter le stock physique
        transaction.update(productRef, {
            quantity: increment(quantity),
            quantityInTransit: increment(-quantity),
            updatedAt: serverTimestamp()
        });

        // 2. Comptabilité OHADA (Débit 3x, Crédit 38x)
        const cat = prodData.stockCategory || 'marchandise';
        const account38 = cat === 'marchandise' ? '381' : (cat === 'matiere_premiere' ? '382' : (cat === 'emballage' ? '386' : '387'));

        let stockAccount = '31';
        let stockLabel = 'Stocks de marchandises (31)';

        if (cat === 'matiere_premiere' || cat === 'raw_material') {
            stockAccount = '311';
            stockLabel = 'Stocks de matières premières (311)';
        } else if (cat === 'produit_fini' || cat === 'finished') {
            stockAccount = '36';
            stockLabel = 'Stocks de produits finis (36)';
        } else if (cat === 'emballage') {
            stockAccount = '33';
            stockLabel = 'Stocks d\'emballages (33)';
        }

        const totalValue = (prodData.purchasePrice || 0) * quantity;
        const today = new Date().toLocaleDateString('fr-FR');

        const journalRef = doc(collection(db, "journal_comptable"));
        transaction.set(journalRef, {
            date: serverTimestamp(),
            merchantId,
            label: `Réception physique - Arrivage du ${today} (${prodData.name})`,
            reference: `REC-${productId.slice(0, 6).toUpperCase()}`,
            lines: [
                { accountCode: stockAccount, accountLabel: stockLabel, debit: totalValue, credit: 0 },
                { accountCode: account38, accountLabel: `Solder stock en route (${account38})`, debit: 0, credit: totalValue }
            ],
            type: 'other',
            timestamp: serverTimestamp()
        });

        // 3. Log de mouvement
        const moveRef = doc(collection(db, "mouvements_stock"));
        transaction.set(moveRef, {
            productId,
            productName: prodData.name,
            merchantId,
            quantityAdded: quantity,
            type: 'reception_transit',
            accountUsed: stockAccount,
            description: `Réception physique (Arrivage du ${today})`,
            timestamp: serverTimestamp()
        });

        // 4. Créer un Lot (FIFO Traceability)
        const batchRef = doc(collection(productRef, "stock_batches"));
        transaction.set(batchRef, {
            merchantId,
            productId,
            initialQuantity: quantity,
            quantity: quantity,
            purchasePrice: prodData.purchasePrice || 0,
            provenance: `Transit: Arrivage du ${today}`,
            timestamp: serverTimestamp()
        });
    });
};

/**
 * Expédier des produits en consignation (Compte 38)
 */
export const shipToConsignment = async (merchantId: string, productId: string, quantity: number, destination: string) => {
    const productRef = doc(db, "products", productId);

    return await runTransaction(db, async (transaction) => {
        const prodSnap = await transaction.get(productRef);
        if (!prodSnap.exists()) throw new Error("Produit introuvable");

        const prodData = prodSnap.data() as Product;
        if (prodData.quantity < quantity) {
            throw new Error(`Stock insuffisant (${prodData.quantity} disponibles)`);
        }

        // 1. Décrémenter le stock local et incrémenter le transit
        transaction.update(productRef, {
            quantity: increment(-quantity),
            quantityInTransit: increment(quantity),
            updatedAt: serverTimestamp()
        });

        // 2. Enregistrer le mouvement de stock (Audit)
        const movementRef = doc(collection(db, "mouvements_stock"));
        transaction.set(movementRef, {
            productId,
            productName: prodData.name,
            merchantId,
            quantityRemoved: quantity,
            type: 'consignment_shipment',
            destination,
            description: `Mise en route vers ${destination}`,
            timestamp: serverTimestamp()
        });

        // 3. Écriture Comptable (Partie Double)
        // Débit 38x (Stocks en cours de route / Consignation)
        // Crédit 3x (Stock d'origine)

        // Determine Destination Account
        let debitAccount = '381'; // Default Marchandises en cours de route
        let debitLabel = 'Marchandises en cours de route (381)';

        const isConsignment = destination.toLowerCase().includes('consign') || destination.toLowerCase().includes('tiers');

        if (isConsignment) {
            debitAccount = '387';
            debitLabel = 'Stocks en consignation (387)';
        } else {
            if (prodData.stockCategory === 'matiere_premiere' || prodData.stockCategory === 'raw_material') {
                debitAccount = '382';
                debitLabel = 'Matières premières en cours de route (382)';
            } else if (prodData.stockCategory === 'emballage') {
                debitAccount = '386';
                debitLabel = 'Emballages en cours de route (386)';
            } else if (prodData.stockCategory === 'produit_fini' || prodData.stockCategory === 'finished') {
                debitAccount = '381'; // Using 381 for PF transit as well, or 385 if standard
                debitLabel = 'Produits en cours de route (381)';
            }
        }

        // Determine Origin Inventory Account
        let creditAccount = '311';
        let creditLabel = 'Stocks de matières premières';

        if (prodData.stockCategory === 'marchandise') {
            creditAccount = '31';
            creditLabel = 'Stocks de marchandises (31)';
        } else if (prodData.stockCategory === 'produit_fini' || prodData.stockCategory === 'finished') {
            creditAccount = '36'; // Flour/PF as requested
            creditLabel = 'Stocks de produits finis (36)';
        } else if (prodData.stockCategory === 'emballage') {
            creditAccount = '33';
            creditLabel = 'Stocks d\'emballages (33)';
        }

        const unitValue = prodData.purchasePrice || 0;
        const totalValue = quantity * unitValue;

        const journalRef = doc(collection(db, "journal_comptable"));
        transaction.set(journalRef, {
            merchantId,
            label: `Expédition ${isConsignment ? 'Consignation' : 'Transit'}: ${prodData.name} vers ${destination}`,
            reference: `STOCK-${Date.now().toString().slice(-6)}`,
            type: 'inventory',
            month: new Date().toISOString().slice(0, 7),
            timestamp: serverTimestamp(),
            lines: [
                { accountCode: debitAccount, accountLabel: debitLabel, debit: totalValue, credit: 0 },
                { accountCode: creditAccount, accountLabel: creditLabel, debit: 0, credit: totalValue }
            ]
        });

        return true;
    });
};

/**
 * Settle a supplier debt (Account 401)
 */
export const settleSupplierDebt = async (refId: string, collectionName: 'assets' | 'industrial_charges', merchantId: string, paymentAmount: number, paymentMethod: 'cash' | 'bank' = 'cash') => {
    return runTransaction(db, async (transaction) => {
        const docRef = doc(db, collectionName, refId);
        const snapshot = await transaction.get(docRef);

        if (!snapshot.exists()) {
            throw new Error("Document de dette introuvable.");
        }

        const data = snapshot.data();
        const amountRemaining = data.amountRemaining || 0;
        const label = data.name || data.label || "Achat";

        if (paymentAmount > amountRemaining) {
            throw new Error(`Le montant (${paymentAmount}$) dépasse le reste à payer (${amountRemaining}$).`);
        }

        // 1. Update the source document (Asset or Charge)
        transaction.update(docRef, {
            amountPaid: increment(paymentAmount),
            amountRemaining: increment(-paymentAmount)
        });

        // 2. Create the Journal Entry (Règlement fournisseur)
        const creditAccount = paymentMethod === 'bank' ? '521' : '571';
        const creditLabel = paymentMethod === 'bank' ? 'Banques (SYSCOHADA 521)' : 'Trésorerie / Caisse (SYSCOHADA 571)';

        const journalRef = doc(collection(db, "journal_comptable"));
        transaction.set(journalRef, {
            merchantId,
            label: `Règlement Fournisseur: ${label}`,
            reference: refId,
            type: 'other',
            timestamp: serverTimestamp(),
            month: new Date().toISOString().slice(0, 7),
            lines: [
                { accountCode: '401', accountLabel: 'Fournisseurs (SYSCOHADA 401)', debit: paymentAmount, credit: 0 },
                { accountCode: creditAccount, accountLabel: creditLabel, debit: 0, credit: paymentAmount }
            ]
        });

        return true;
    });
};
export const fetchJournalEntries = async (merchantId: string, month?: string) => {
    const q = query(collection(db, "journal_comptable"), where("merchantId", "==", merchantId), orderBy("timestamp", "desc"));
    const snap = await getDocs(q);
    let entries = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as JournalEntry));

    if (month) {
        entries = entries.filter(e => {
            const date = e.timestamp?.seconds ? new Date(e.timestamp.seconds * 1000) : new Date();
            const entryMonth = e.month || date.toISOString().slice(0, 7);
            return entryMonth === month;
        });
    }
    return entries;
};

/**
 * Update the merchant's capital social and record it in general ledger
 */
export const updateCapital = async (merchantId: string, amount: number) => {
    const merchantRef = doc(db, "merchants", merchantId);
    const userRef = doc(db, "users", merchantId); // Profile used by useAuth()

    const numericAmount = Number(amount);
    if (isNaN(numericAmount)) throw new Error("Montant invalide");

    // 1. Update both locations to ensure UI reflects the change
    await Promise.all([
        updateDoc(merchantRef, {
            capital: numericAmount,
            updatedAt: serverTimestamp()
        }).catch(err => console.warn("Merchants update failed (might not exist):", err)),
        updateDoc(userRef, {
            capital: numericAmount,
            updatedAt: serverTimestamp()
        })
    ]);

    // 2. Record in journal_comptable (primary source for Audit page)
    const journalRef = collection(db, "journal_comptable");
    const entryData = {
        merchantId,
        timestamp: serverTimestamp(),
        type: "EQUITY",
        label: "Apport en Capital (Initial)",
        reference: `CAP-${Date.now().toString().slice(-6)}`,
        lines: [
            {
                accountCode: "101",
                accountLabel: "Capital Social",
                debit: 0,
                credit: Number(amount)
            },
            {
                accountCode: "52",
                accountLabel: "Banque/Caisse", // Asset side balancing
                debit: Number(amount),
                credit: 0
            }
        ]
    };
    await addDoc(journalRef, entryData);

    // 3. Record in comptabilite_generale as specifically requested by user
    const ledgerRef = collection(db, "comptabilite_generale");
    await addDoc(ledgerRef, {
        merchantId,
        timestamp: serverTimestamp(),
        type: "EQUITY",
        label: "Capital Social (OHADA 101)",
        amount: Number(amount),
        accountCode: "101",
        reference: entryData.reference
    });
};

export { updateTransactionStatus, validateTransaction, requestDeposit };
export default app;

