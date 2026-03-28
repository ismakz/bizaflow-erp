/**
 * Centralized Subject Structure — RDC National Levels.
 * Defines domains, sub-groups, and maxima (points max) per level.
 * When a school creates a class with a Level, subjects are linked from here;
 * grade entry fetches subjects by class level and generates input rows automatically.
 */

export type RdcSubject = {
  id: string;
  name: string;
  /** Points max (Maxima) for this subject, e.g. 40 */
  maxPoints: number;
  weight?: number;
  /** Domain id for grouping (e.g. "sciences") */
  domainId?: string;
  /** Sub-group label if any (e.g. "Mathématiques") */
  subGroup?: string;
};

export type RdcSubGroup = {
  id: string;
  label: string;
  subjects: RdcSubject[];
};

export type RdcDomain = {
  id: string;
  label: string;
  /** Optional sub-groups (e.g. Mathématiques: Algèbre, Arithmétique...) */
  subGroups?: RdcSubGroup[];
  /** Direct subjects when no sub-groups (e.g. PRIMAIRE) */
  subjects?: RdcSubject[];
};

export type RdcLevelConfig = {
  id: string;
  label: string;
  domains: RdcDomain[];
};

/** RDC National Levels — subjects per level, grouped by Domaines. */
export const RDC_LEVELS: Record<string, RdcLevelConfig> = {
  PRIMAIRE: {
    id: "PRIMAIRE",
    label: "Primaire",
    domains: [
      {
        id: "primaire_gen",
        label: "Enseignement général",
        subjects: [
          { id: "fr_prim", name: "Français", maxPoints: 40, weight: 1, domainId: "primaire_gen" },
              { id: "math_prim", name: "Calcul", maxPoints: 40, weight: 1, domainId: "primaire_gen" },
              { id: "eveil", name: "Éveil", maxPoints: 20, weight: 1, domainId: "primaire_gen" },
          { id: "dessin", name: "Dessin", maxPoints: 20, weight: 1, domainId: "primaire_gen" },
          { id: "travail_manuel", name: "Travail Manuel", maxPoints: 20, weight: 1, domainId: "primaire_gen" },
        ],
      },
    ],
  },

  "7eme_8eme_EB": {
    id: "7eme_8eme_EB",
    label: "7ème / 8ème EB (Éducation de Base)",
    domains: [
      {
        id: "sciences",
        label: "DOMAINE DES SCIENCES",
        subGroups: [
          {
            id: "math",
            label: "Mathématiques",
            subjects: [
              { id: "alg", name: "Algèbre", maxPoints: 40, weight: 1, domainId: "sciences", subGroup: "Mathématiques" },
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
        subjects: [
          { id: "eps", name: "EPS", maxPoints: 20, weight: 1, domainId: "autres" },
        ],
      },
    ],
  },

  HUMANITES: {
    id: "HUMANITES",
    label: "Humanités",
    domains: [
      {
        id: "hum_gen",
        label: "Enseignement général (Humanités)",
        subjects: [
          { id: "fr_h", name: "Français", maxPoints: 40, weight: 1, domainId: "hum_gen" },
          { id: "en_h", name: "Anglais", maxPoints: 40, weight: 1, domainId: "hum_gen" },
          { id: "math_h", name: "Mathématiques", maxPoints: 40, weight: 1, domainId: "hum_gen" },
          { id: "phys_h", name: "Sciences physiques", maxPoints: 40, weight: 1, domainId: "hum_gen" },
          { id: "hist_h", name: "Histoire", maxPoints: 20, weight: 1, domainId: "hum_gen" },
          { id: "geog_h", name: "Géographie", maxPoints: 20, weight: 1, domainId: "hum_gen" },
        ],
      },
    ],
  },
};

/** Level ids for class setup dropdown (Primaire, EB, Humanités). */
export const RDC_LEVEL_IDS = ["PRIMAIRE", "7eme_8eme_EB", "HUMANITES"] as const;
export type RdcLevelId = (typeof RDC_LEVEL_IDS)[number];

export function getLevelLabel(levelId: string): string {
  return RDC_LEVELS[levelId]?.label ?? levelId;
}

/**
 * Flattens domains/subGroups/subjects into a single list for grade entry (bulletin order).
 */
function flattenSubjects(config: RdcLevelConfig): RdcSubject[] {
  const out: RdcSubject[] = [];
  for (const domain of config.domains) {
    if (domain.subGroups?.length) {
      for (const sg of domain.subGroups) {
        for (const s of sg.subjects) {
          out.push({ ...s, domainId: s.domainId ?? domain.id });
        }
      }
    } else if (domain.subjects?.length) {
      for (const s of domain.subjects) {
        out.push({ ...s, domainId: s.domainId ?? domain.id });
      }
    }
  }
  return out;
}

/**
 * Returns the list of subjects (with maxima) for a given RDC level.
 * Used by the grade entry form to generate input rows automatically.
 */
export function getSubjectsForLevel(levelId: string | null | undefined): RdcSubject[] | null {
  if (!levelId || !RDC_LEVELS[levelId]) return null;
  return flattenSubjects(RDC_LEVELS[levelId]);
}

/**
 * Returns the full level config (domains, sub-groups) for display or export.
 */
export function getLevelConfig(levelId: string | null | undefined): RdcLevelConfig | null {
  if (!levelId || !RDC_LEVELS[levelId]) return null;
  return RDC_LEVELS[levelId];
}
