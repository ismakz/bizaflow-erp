/**
 * RDC Curriculum — Data constants (National Levels).
 *
 * Structure:
 * - Group by "Domaines" (DOMAINE DES ...).
 * - Optional sub-groups (e.g. Mathématiques -> Algèbre, Arithmétique, ...).
 * - Each subject has "maxima" (max points).
 *
 * Note:
 * - This is the national standard (for generating the subject structure).
 * - School-specific maxima/weights can be derived from these constants.
 */

export type RdcCurriculumSubject = {
  id: string;
  name: string;
  /** Points Max (input range) */
  maxPoints: number;
  /** Optional display format (e.g. "40/80") */
  maxPointsDisplay?: string;
  weight?: number;
  /** Domain id for grouping (e.g. "sciences") */
  domainId?: string;
  /** Sub-group label if any (e.g. "Mathématiques") */
  subGroup?: string;
};

export type RdcCurriculumSubGroup = {
  id: string;
  label: string;
  subjects: RdcCurriculumSubject[];
};

export type RdcCurriculumDomain = {
  id: string;
  label: string;
  subGroups?: RdcCurriculumSubGroup[];
  subjects?: RdcCurriculumSubject[];
};

export type RdcCurriculumLevelConfig = {
  id: string;
  label: string;
  domains: RdcCurriculumDomain[];
};

export const RDC_LEVELS: Record<string, RdcCurriculumLevelConfig> = {
  "7eme_8eme_EB": {
    id: "7eme_8eme_EB",
    label: "7ème / 8ème EB",
    domains: [
      {
        id: "sciences",
        label: "DOMAINE DES SCIENCES",
        subGroups: [
          {
            id: "math",
            label: "Mathématiques",
            subjects: [
              // Example from your spec: Algèbre: 40/80
              { id: "alg", name: "Algèbre", maxPoints: 40, maxPointsDisplay: "40/80", weight: 1, domainId: "sciences", subGroup: "Mathématiques" },
              { id: "arith", name: "Arithmétique", maxPoints: 20, weight: 1, domainId: "sciences", subGroup: "Mathématiques" },
              { id: "geo", name: "Géométrie", maxPoints: 20, weight: 1, domainId: "sciences", subGroup: "Mathématiques" },
              { id: "stat", name: "Statistique", maxPoints: 20, weight: 1, domainId: "sciences", subGroup: "Mathématiques" },
            ],
          },
          {
            id: "sciences_phys",
            label: "Sciences physiques",
            subjects: [
              { id: "phys", name: "Sciences physiques", maxPoints: 40, weight: 1, domainId: "sciences", subGroup: "Sciences physiques" },
            ],
          },
          {
            id: "svt",
            label: "SVT",
            subjects: [
              { id: "svt", name: "SVT", maxPoints: 40, weight: 1, domainId: "sciences", subGroup: "SVT" },
            ],
          },
        ],
      },
      {
        id: "langues",
        label: "DOMAINE DES LANGUES",
        subGroups: [
          {
            id: "langues_gen",
            label: "Langues",
            subjects: [
              { id: "fr", name: "Français", maxPoints: 40, weight: 1, domainId: "langues", subGroup: "Langues" },
              { id: "en", name: "Anglais", maxPoints: 40, weight: 1, domainId: "langues", subGroup: "Langues" },
            ],
          },
        ],
      },
      {
        id: "humaines",
        label: "DOMAINE DES SCIENCES HUMAINES",
        subGroups: [
          {
            id: "humaines_gen",
            label: "Sciences humaines",
            subjects: [
              { id: "hist", name: "Histoire", maxPoints: 20, weight: 1, domainId: "humaines", subGroup: "Sciences humaines" },
              { id: "geog", name: "Géographie", maxPoints: 20, weight: 1, domainId: "humaines", subGroup: "Sciences humaines" },
              { id: "epc", name: "Éducation civique", maxPoints: 20, weight: 1, domainId: "humaines", subGroup: "Sciences humaines" },
            ],
          },
        ],
      },
      {
        id: "autres",
        label: "AUTRES",
        subjects: [{ id: "eps", name: "EPS", maxPoints: 20, weight: 1, domainId: "autres" }],
      },
    ],
  },

  PRIMAIRE: {
    id: "PRIMAIRE",
    label: "Primaire",
    domains: [
      {
        id: "primaire_gen",
        label: "Enseignement général",
        subjects: [
          { id: "fr_prim", name: "Français", maxPoints: 40, weight: 1, domainId: "primaire_gen" },
          { id: "math_prim", name: "Mathématiques", maxPoints: 40, weight: 1, domainId: "primaire_gen" },
          { id: "eveil", name: "Éveil", maxPoints: 20, weight: 1, domainId: "primaire_gen" },
          { id: "dessin", name: "Dessin", maxPoints: 20, weight: 1, domainId: "primaire_gen" },
          { id: "travail_manuel", name: "Travail Manuel", maxPoints: 20, weight: 1, domainId: "primaire_gen" },
        ],
      },
    ],
  },
};

export const RDC_LEVEL_IDS = ["PRIMAIRE", "7eme_8eme_EB"] as const;
export type RdcLevelId = (typeof RDC_LEVEL_IDS)[number];

export function getLevelLabel(levelId: string): string {
  return RDC_LEVELS[levelId]?.label ?? levelId;
}

