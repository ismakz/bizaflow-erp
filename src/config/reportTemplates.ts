/**
 * Armoire à Modèles — Global report/bulletin templates (RDC official structure).
 * When a teacher enters grades, the student's class is matched to a template;
 * the exact domain/subject rows (e.g. Algèbre, Géométrie) are shown as per the official bulletin.
 */

export type ReportSubject = {
  id: string;
  name: string;
  weight?: number;
  maxPoints?: number;
  /** Optional domain for grouping in bulletin (e.g. "Sciences", "Langues") */
  domain?: string;
};

export type ReportTemplate = {
  id: string;
  /** Display name of the template (e.g. "7ème/8ème EB") */
  name: string;
  /** Class name patterns that map to this template (e.g. "7ème EB", "8ème EB") */
  classPatterns: (string | RegExp)[];
  /** Domains as in official RDC bulletin (Sciences, Langues, etc.) */
  domains: { id: string; label: string }[];
  /** Subjects per domain, in bulletin order. Each subject appears in one domain. */
  subjects: ReportSubject[];
};

/** Default max points per subject (RDC often uses /10 or /20) */
const DEFAULT_MAX_POINTS = 20;
const DEFAULT_WEIGHT = 1;

/**
 * 7ème / 8ème EB — Official RDC bulletin structure.
 * Domains and subjects as shown on the official bulletin (Éducation de Base).
 */
const TEMPLATE_7_8_EB: ReportTemplate = {
  id: "7-8-eb",
  name: "7ème/8ème EB",
  classPatterns: [
    "7ème EB",
    "8ème EB",
    "7ème eb",
    "8ème eb",
    "7eme EB",
    "8eme EB",
    /^7\s*[eè]me\s*EB$/i,
    /^8\s*[eè]me\s*EB$/i,
  ],
  domains: [
    { id: "langues", label: "Langues" },
    { id: "math", label: "Mathématiques" },
    { id: "sciences", label: "Sciences" },
    { id: "humaines", label: "Sciences humaines" },
    { id: "autres", label: "Autres" },
  ],
  subjects: [
    // Langues
    { id: "fr", name: "Français", domain: "langues", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    { id: "en", name: "Anglais", domain: "langues", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    // Mathématiques
    { id: "alg", name: "Algèbre", domain: "math", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    { id: "geo", name: "Géométrie", domain: "math", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    // Sciences
    { id: "phys", name: "Sciences physiques", domain: "sciences", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    { id: "svt", name: "SVT", domain: "sciences", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    // Sciences humaines
    { id: "hist", name: "Histoire", domain: "humaines", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    { id: "geog", name: "Géographie", domain: "humaines", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    { id: "epc", name: "Éducation civique", domain: "humaines", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
    // Autres
    { id: "eps", name: "EPS", domain: "autres", weight: DEFAULT_WEIGHT, maxPoints: DEFAULT_MAX_POINTS },
  ],
};

/** All report templates (Armoire à Modèles). */
export const REPORT_TEMPLATES: ReportTemplate[] = [TEMPLATE_7_8_EB];

/**
 * Checks if a class name matches a template's classPatterns.
 */
export function classMatchesTemplate(className: string, template: ReportTemplate): boolean {
  const normalized = (className || "").trim();
  if (!normalized) return false;
  return template.classPatterns.some((p) => {
    if (typeof p === "string") return normalized === p || normalized.toLowerCase() === p.toLowerCase();
    return p.test(normalized);
  });
}

/**
 * Returns the report template for a given class name, or null if no match.
 */
export function getReportTemplateForClass(className: string): ReportTemplate | null {
  const normalized = (className || "").trim();
  if (!normalized) return null;
  return REPORT_TEMPLATES.find((t) => classMatchesTemplate(normalized, t)) ?? null;
}

/**
 * Returns the list of subjects (rows) to display for grade entry for a class.
 * If a template exists for the class, returns the template's subjects (official RDC rows).
 * Otherwise returns null (caller should use Firestore subjects or fallback).
 */
export function getSubjectsForClass(className: string): ReportSubject[] | null {
  const template = getReportTemplateForClass(className);
  return template ? template.subjects : null;
}

/**
 * Flattened list of subject names in bulletin order (for backward compatibility).
 */
export function getSubjectNamesForClass(className: string): string[] | null {
  const subjects = getSubjectsForClass(className);
  return subjects ? subjects.map((s) => s.name) : null;
}
