/**
 * Plan de Comptes OHADA — Module Scolaire
 * Basé sur le Système Comptable OHADA (SYSCOHADA Révisé)
 * Adapté aux établissements d'enseignement en Afrique Centrale (RDC)
 */

export type OhadaAccount = {
    number: string;         // N° de compte (ex: "571")
    label: string;          // Libellé court (ex: "Caisse")
    fullLabel: string;      // Libellé complet OHADA
    class: number;          // Classe OHADA (1-8)
    type: "actif" | "passif" | "charge" | "produit"; // Nature
    normalSide: "debit" | "credit"; // Solde normal
    category?: string;      // Catégorie pour les dépenses
    isDefault?: boolean;    // Visible par défaut dans les formulaires
};

export const OHADA_ACCOUNTS: OhadaAccount[] = [
    // ── Classe 5 : Trésorerie ─────────────────────────────────────────────────
    {
        number: "571",
        label: "Caisse",
        fullLabel: "Caisse – espèces",
        class: 5,
        type: "actif",
        normalSide: "debit",
        isDefault: true,
    },
    {
        number: "521",
        label: "Banque",
        fullLabel: "Banque – compte courant",
        class: 5,
        type: "actif",
        normalSide: "debit",
        isDefault: true,
    },
    {
        number: "552",
        label: "Mobile Money",
        fullLabel: "Mobile Money (M-Pesa, Airtel Money)",
        class: 5,
        type: "actif",
        normalSide: "debit",
        isDefault: true,
    },

    // ── Classe 4 : Comptes de tiers ────────────────────────────────────────────
    {
        number: "4111",
        label: "Élèves – créances",
        fullLabel: "Élèves et étudiants – frais à percevoir",
        class: 4,
        type: "actif",
        normalSide: "debit",
        isDefault: true,
    },
    {
        number: "401",
        label: "Fournisseurs",
        fullLabel: "Fournisseurs – dettes",
        class: 4,
        type: "passif",
        normalSide: "credit",
    },

    // ── Classe 7 : Produits (recettes) ────────────────────────────────────────
    {
        number: "706",
        label: "Services scolaires",
        fullLabel: "Prestations de services – frais scolaires",
        class: 7,
        type: "produit",
        normalSide: "credit",
        isDefault: true,
    },
    {
        number: "7071",
        label: "Inscriptions",
        fullLabel: "Ventes – Frais d'inscription",
        class: 7,
        type: "produit",
        normalSide: "credit",
    },
    {
        number: "7081",
        label: "Subventions reçues",
        fullLabel: "Produits divers – Subventions",
        class: 7,
        type: "produit",
        normalSide: "credit",
    },

    // ── Classe 6 : Charges (dépenses) ─────────────────────────────────────────
    {
        number: "661",
        label: "Salaires",
        fullLabel: "Rémunérations directes versées au personnel",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Salaires",
        isDefault: true,
    },
    {
        number: "663",
        label: "Indemnités",
        fullLabel: "Indemnités et avantages divers",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Salaires",
    },
    {
        number: "6051",
        label: "Fournitures bureau",
        fullLabel: "Fournitures de bureau non stockables",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Fournitures de bureau",
        isDefault: true,
    },
    {
        number: "6052",
        label: "Fournitures scolaires",
        fullLabel: "Fournitures scolaires et pédagogiques",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Fournitures de bureau",
    },
    {
        number: "6045",
        label: "Entretien / Maintenance",
        fullLabel: "Entretien, réparations et maintenance",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Maintenance",
        isDefault: true,
    },
    {
        number: "6252",
        label: "Transport personnel",
        fullLabel: "Transport du personnel",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Transport",
        isDefault: true,
    },
    {
        number: "626",
        label: "Frais d'État / Taxes",
        fullLabel: "Frais de correspondance et d'actes administratifs",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Frais d'État",
        isDefault: true,
    },
    {
        number: "605",
        label: "Électricité / Eau",
        fullLabel: "Autres achats – énergie, eau, fournitures diverses",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Électricité / Eau",
        isDefault: true,
    },
    {
        number: "625",
        label: "Communication",
        fullLabel: "Déplacements, missions et réceptions / Communication",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Communication",
        isDefault: true,
    },
    {
        number: "658",
        label: "Charges diverses",
        fullLabel: "Charges diverses de gestion courante",
        class: 6,
        type: "charge",
        normalSide: "debit",
        category: "Autre",
        isDefault: true,
    },
];

/** Quick lookup by account number */
export const OHADA_BY_NUMBER: Record<string, OhadaAccount> = Object.fromEntries(
    OHADA_ACCOUNTS.map((a) => [a.number, a])
);

/** Get expense accounts (charges — class 6) for the depenses form dropdown */
export const OHADA_EXPENSE_ACCOUNTS = OHADA_ACCOUNTS.filter(
    (a) => a.class === 6 && a.isDefault
);

/** Suggested account by expense category (from depenses form) */
export const OHADA_BY_CATEGORY: Record<string, string> = {
    "Salaires": "661",
    "Fournitures de bureau": "6051",
    "Maintenance": "6045",
    "Transport": "6252",
    "Frais d'État": "626",
    "Électricité / Eau": "605",
    "Communication": "625",
    "Autre": "658",
};

/** Standard accounts for school income entries */
export const OHADA_CAISSE = "571";
export const OHADA_SERVICES_SCOLAIRES = "706";
