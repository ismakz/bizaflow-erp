import type { UserProfile } from "@/lib/firebase";
import { isSchoolLayoutRole } from "@/lib/dashboard-modules";
import { getSubjectsForClass } from "@/config/reportTemplates";
import { getSubjectsForLevel } from "@/config/subjectTemplates";

export function normalizeSchoolRole(role: string | undefined): string {
    return (role ?? "").toLowerCase().trim();
}

/** Secrétaire scolaire (accès encaissements, sans budget / dépenses / KPI globaux). */
export function isSchoolSecretaryRole(role: string | undefined): boolean {
    const r = normalizeSchoolRole(role);
    return r === "secrétaire" || r === "secretaire" || r === "secretary";
}

/** Préfet des études + secrétaire : emploi du temps, règles de délibération, etc. */
export function canEditPrefetSecretarySchoolSettings(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    return r === "préfet des études" || isSchoolSecretaryRole(user.role);
}

/** Édition de l’emploi du temps (Firestore `school_timetable_slots`). */
export function canEditSchoolTimetable(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    return canEditPrefetSecretarySchoolSettings(user) || r === "admin_ecole" || r === "admin ecole";
}

/** Édition des critères de délibération / passage (Firestore `school_deliberation_settings`). */
export function canEditSchoolDeliberationSettings(user: UserProfile | null | undefined): boolean {
    return canEditPrefetSecretarySchoolSettings(user);
}

/** Résultat final de délibération en fin d’année (Firestore `student_deliberation_outcomes`). */
export const STUDENT_DELIBERATION_OUTCOME_IDS = [
    "promotion_direct",
    "second_session_pending",
    "repeat_after_second_session",
    "repeat_direct",
] as const;

export type StudentDeliberationOutcomeId = (typeof STUDENT_DELIBERATION_OUTCOME_IDS)[number];

export const STUDENT_DELIBERATION_OUTCOME_LABELS: Record<
    StudentDeliberationOutcomeId,
    { title: string; hint: string }
> = {
    promotion_direct: {
        title: "Passage en classe supérieure",
        hint: "Sans autre condition (décision définitive fin d’année).",
    },
    second_session_pending: {
        title: "Deuxième session / réévaluation",
        hint: "Encore une chance : examens de 2ᵉ session ou mesure avant décision finale.",
    },
    repeat_after_second_session: {
        title: "Redoublement après 2ᵉ session",
        hint: "Échec malgré la 2ᵉ session — reprend la classe.",
    },
    repeat_direct: {
        title: "Redoublement direct",
        hint: "Reprend la classe sans passage par la 2ᵉ session.",
    },
};

export function parseStudentDeliberationOutcomeId(value: unknown): StudentDeliberationOutcomeId | null {
    const s = typeof value === "string" ? value : "";
    return (STUDENT_DELIBERATION_OUTCOME_IDS as readonly string[]).includes(s)
        ? (s as StudentDeliberationOutcomeId)
        : null;
}

/** ID document Firestore stable par établissement / année / élève. */
export function studentDeliberationOutcomeDocId(
    schoolId: string,
    schoolYear: string,
    studentId: string
): string {
    const y = schoolYear.replace(/[^a-zA-Z0-9_-]/g, "_");
    return `${schoolId}__${y}__${studentId}`;
}

/** Saisie du verdict final : préfet, secrétaire et admin école. */
export function canEditStudentDeliberationOutcome(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    return r === "préfet des études" || isSchoolSecretaryRole(user.role) || r === "admin_ecole" || r === "admin ecole";
}

/** Année scolaire type RDC (sept. → août). */
export function schoolYearLabelRdc(d = new Date()): string {
    const m = d.getMonth();
    const y = d.getFullYear();
    const start = m >= 8 ? y : y - 1;
    return `${start}-${start + 1}`;
}

/** Paramètres métier : passage, redoublement, éligibilité financière à la délibération. */
export type SchoolDeliberationSettings = {
    minAverageToPromote: number;
    minSubjectPassingGrade: number;
    maxSubjectFailsForPromotion: number;
    /** Somme minimale déjà versée (`students.amountPaid`) pour entrer dans la liste délibération. */
    minAmountPaidForDeliberation: number;
    /** Si vrai, `amountRemaining` doit être 0 pour être éligible. */
    requireZeroBalanceForDeliberation: boolean;
    /**
     * Moyenne annuelle strictement en dessous de ce seuil → redoublement direct (pas de 2ᵉ session).
     * Entre ce seuil et `minAverageToPromote` (sans satisfaire les autres critères) → 2ᵉ session possible.
     */
    minAverageForSecondSessionChance: number;
};

export const DEFAULT_SCHOOL_DELIBERATION_SETTINGS: SchoolDeliberationSettings = {
    minAverageToPromote: 10,
    minSubjectPassingGrade: 10,
    maxSubjectFailsForPromotion: 2,
    minAmountPaidForDeliberation: 0,
    requireZeroBalanceForDeliberation: false,
    minAverageForSecondSessionChance: 6,
};

function clampDelibNumber(value: unknown, min: number, max: number, fallback: number): number {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

/** Normalise un document Firestore vers le type applicatif. */
export function parseSchoolDeliberationSettings(raw: unknown): SchoolDeliberationSettings {
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const d = DEFAULT_SCHOOL_DELIBERATION_SETTINGS;
    return {
        minAverageToPromote: clampDelibNumber(o.minAverageToPromote, 0, 20, d.minAverageToPromote),
        minSubjectPassingGrade: clampDelibNumber(o.minSubjectPassingGrade, 0, 20, d.minSubjectPassingGrade),
        maxSubjectFailsForPromotion: clampDelibNumber(o.maxSubjectFailsForPromotion, 0, 50, d.maxSubjectFailsForPromotion),
        minAmountPaidForDeliberation: clampDelibNumber(o.minAmountPaidForDeliberation, 0, 1e12, d.minAmountPaidForDeliberation),
        requireZeroBalanceForDeliberation: Boolean(o.requireZeroBalanceForDeliberation),
        minAverageForSecondSessionChance: clampDelibNumber(
            o.minAverageForSecondSessionChance,
            0,
            20,
            d.minAverageForSecondSessionChance
        ),
    };
}

/** Moyenne par matière sur toutes les périodes enregistrées (bulletins). */
export function buildAnnualSubjectAverages(
    gradesByPeriod: Record<string, Record<string, number>>
): Record<string, number> {
    const bySubject: Record<string, number[]> = {};
    for (const periodMap of Object.values(gradesByPeriod)) {
        if (!periodMap || typeof periodMap !== "object") continue;
        for (const [sub, val] of Object.entries(periodMap)) {
            const n = Number(val);
            if (!Number.isFinite(n)) continue;
            if (!bySubject[sub]) bySubject[sub] = [];
            bySubject[sub].push(n);
        }
    }
    const out: Record<string, number> = {};
    for (const [sub, arr] of Object.entries(bySubject)) {
        out[sub] = arr.reduce((a, b) => a + b, 0) / arr.length;
    }
    return out;
}

export function overallMeanFromSubjectAverages(subjectAverages: Record<string, number>): number {
    const vals = Object.values(subjectAverages).filter((v) => Number.isFinite(v));
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}

export function countSubjectsBelowThreshold(
    subjectAverages: Record<string, number>,
    minGrade: number
): number {
    return Object.values(subjectAverages).filter((g) => Number.isFinite(g) && g < minGrade).length;
}

function hasSecondSessionGradesData(subjectGrades: Record<string, number> | null | undefined): boolean {
    if (!subjectGrades || typeof subjectGrades !== "object") return false;
    return Object.values(subjectGrades).some((v) => Number.isFinite(Number(v)));
}

/**
 * Verdict automatique fin d’année (moyennes annuelles par matière, puis règles + 2ᵉ session si saisie).
 */
export function computeDeliberationOutcome(args: {
    settings: SchoolDeliberationSettings;
    paymentOk: boolean;
    /** Toutes les périodes `grades.period` → matière → note. */
    gradesByPeriod: Record<string, Record<string, number>>;
    /** Notes 2ᵉ session (collection dédiée), par nom de matière. */
    secondSessionSubjectGrades: Record<string, number> | null | undefined;
}): StudentDeliberationOutcomeId {
    if (!args.paymentOk) return "repeat_direct";

    const subjectAnnual = buildAnnualSubjectAverages(args.gradesByPeriod);
    const overall = overallMeanFromSubjectAverages(subjectAnnual);
    const failCount = countSubjectsBelowThreshold(subjectAnnual, args.settings.minSubjectPassingGrade);

    const passesYear =
        overall >= args.settings.minAverageToPromote &&
        failCount <= args.settings.maxSubjectFailsForPromotion;

    if (passesYear) return "promotion_direct";

    const ss = args.secondSessionSubjectGrades || {};
    if (hasSecondSessionGradesData(ss)) {
        const ssOverall = overallMeanFromSubjectAverages(ss);
        const ssFails = countSubjectsBelowThreshold(ss, args.settings.minSubjectPassingGrade);
        const passesSS =
            ssOverall >= args.settings.minAverageToPromote &&
            ssFails <= args.settings.maxSubjectFailsForPromotion;
        if (passesSS) return "promotion_direct";
        return "repeat_after_second_session";
    }

    const floor = args.settings.minAverageForSecondSessionChance;
    if (overall < floor) return "repeat_direct";
    return "second_session_pending";
}

/** Filtre documents `grades` par année scolaire si le champ existe (sinon inclus = données historiques). */
export function gradeDocMatchesSchoolYear(data: Record<string, unknown>, schoolYear: string): boolean {
    const sy = data.schoolYear;
    if (sy == null || sy === "") return true;
    return String(sy) === schoolYear;
}

/** ID document `grades_second_session` (identique au pattern résultats délibération). */
export function gradesSecondSessionDocId(schoolId: string, schoolYear: string, studentId: string): string {
    return studentDeliberationOutcomeDocId(schoolId, schoolYear, studentId);
}

export type DeliberationPaymentCheck = { ok: boolean; reasons: string[] };

/** Éligibilité à figurer sur la liste des élèves « à délibérer » (critères financiers). */
export function studentMeetsDeliberationPaymentRules(
    student: { amountPaid?: unknown; amountRemaining?: unknown },
    settings: SchoolDeliberationSettings
): DeliberationPaymentCheck {
    const reasons: string[] = [];
    const paid = Number(student.amountPaid) || 0;
    const rem = Number(student.amountRemaining) || 0;
    if (settings.minAmountPaidForDeliberation > 0 && paid < settings.minAmountPaidForDeliberation) {
        reasons.push(
            `Montant payé (${paid}) inférieur au minimum exigé (${settings.minAmountPaidForDeliberation})`
        );
    }
    if (settings.requireZeroBalanceForDeliberation && rem > 0) {
        reasons.push(`Scolarité non soldée (reste : ${rem})`);
    }
    return { ok: reasons.length === 0, reasons };
}

/** Indicatif pédagogique (notes du trimestre / période courante : matière → points). */
export function studentMeetsPromotionAcademicGuidance(
    subjectGrades: Record<string, number>,
    settings: SchoolDeliberationSettings
): { ok: boolean; average: number; failCount: number; reasons: string[] } {
    const entries = Object.values(subjectGrades).filter((g) => Number.isFinite(g));
    const average =
        entries.length > 0 ? entries.reduce((a, b) => a + b, 0) / entries.length : 0;
    const threshold = settings.minSubjectPassingGrade;
    const failCount = Object.entries(subjectGrades).filter(([, g]) => Number(g) < threshold).length;
    const reasons: string[] = [];
    if (entries.length > 0 && average < settings.minAverageToPromote) {
        reasons.push(
            `Moyenne ${average.toFixed(2)}/${20} < minimum promotion (${settings.minAverageToPromote})`
        );
    }
    if (entries.length > 0 && failCount > settings.maxSubjectFailsForPromotion) {
        reasons.push(
            `${failCount} matière(s) sous ${threshold}/20 (max autorisé : ${settings.maxSubjectFailsForPromotion})`
        );
    }
    return {
        ok: reasons.length === 0,
        average,
        failCount,
        reasons,
    };
}

/** Aligné sur l’enregistrement des paiements (`accounting/encaisser`) pour filtrer « mes encaissements ». */
export function getSchoolPaymentRecordedByLabel(user: UserProfile | null | undefined): string {
    if (!user) return "";
    const u = user as unknown as Record<string, unknown>;
    const name = u.name != null ? String(u.name).trim() : "";
    const businessName = u.businessName != null ? String(u.businessName).trim() : "";
    const email = u.email != null ? String(u.email).trim() : "";
    return name || businessName || email || "";
}

/** Accès au module école (navigation, pages dédiées) — aligné sur la sidebar `isSchool`. */
export function canAccessSchoolModule(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    return user.businessType === "school" || isSchoolLayoutRole(user.role);
}

/** Page « Personnel » : propriétaire établissement, admin école, ou préfet (affectations seulement pour le préfet). */
export function canAccessSchoolStaffPage(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    if (user.role === "merchant") return true;
    const r = normalizeSchoolRole(user.role);
    return r === "admin_ecole" || r === "admin ecole" || r === "préfet des études" || isSchoolSecretaryRole(user.role);
}

/** Création / modification / suppression des fiches personnel (pas le préfet). */
export function canManageSchoolStaffDirectory(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    if (user.role === "merchant") return true;
    const r = normalizeSchoolRole(user.role);
    return r === "admin_ecole" || r === "admin ecole";
}

/**
 * Attribution des classes (`assignedClasses`) et matières (`assignedSubjects`) sur `users/{uid}`.
 * Admin école + préfet des études (même `schoolId` que l’enseignant, vérifié côté règles Firestore).
 */
export function canAssignTeachersToSchoolClasses(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    return r === "admin_ecole" || r === "admin ecole" || r === "préfet des études" || isSchoolSecretaryRole(user.role);
}

/** Lecture de l'historique complet des présences enseignants. */
export function canViewTeacherPresenceHistory(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    return (
        r === "admin_ecole" || r === "admin ecole" ||
        r === "préfet des études" ||
        isSchoolSecretaryRole(user.role) ||
        r === "directeur" ||
        r === "proviseur adjoint"
    );
}

/** Rôles pouvant scanner le QR d'un enseignant pour pointer son arrivée/départ. */
export function canScanTeacherPresence(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    return (
        r === "admin_ecole" || r === "admin ecole" ||
        r === "préfet des études" ||
        isSchoolSecretaryRole(user.role) ||
        r === "surveillant"
    );
}

export function getSchoolId(user: UserProfile | null | undefined): string {
    if (!user) return "";
    return ((user as { schoolId?: string }).schoolId ?? user.uid) || "";
}

/** Création / modification fiche élève, exemptions, transactions liées. */
export function canManageStudentRecords(user: UserProfile | null | undefined): boolean {
    if (!user) return false;
    const r = normalizeSchoolRole(user.role);
    if (user.businessType === "school") return true;
    return ["admin_ecole", "admin ecole", "comptable", "secrétaire", "secretaire", "secretary"].includes(r);
}

/** Lecture liste élèves (tous les profils « école »). */
export function canViewSchoolStudents(user: UserProfile | null | undefined): boolean {
    return canAccessSchoolModule(user);
}

/** Enseignant / titulaire : liste limitée aux classes assignées (`school_classes` ids). */
export function isClassScopedTeacher(user: UserProfile | null | undefined): boolean {
    const r = normalizeSchoolRole(user?.role);
    return r === "enseignant" || r === "titulaire";
}

export type TeacherScope = {
    assignedClasses: string[];
    assignedSubjects: string[];
};

export function slugifyClassName(name: string): string {
    return name.toLowerCase().replace(/\s+/g, "-");
}

/**
 * `assignedClasses` sur `users/{uid}` = IDs documents `school_classes`.
 * Les élèves portent `className` (libellé) et souvent `classId` = slug du nom.
 */
export type SchoolClassPedagogy = {
    id: string;
    name: string;
    level?: string | null;
    structureId?: string | null;
};

export type PedagogyStructure = { id: string; baseLevel?: string | null };

export type PedagogyStructureSubject = {
    structureId: string;
    subjectId?: string;
    name?: string;
    weight?: number;
    maxPoints?: number;
    domainId?: string;
};

export type PedagogyFirestoreSubject = {
    id: string;
    name: string;
    weight?: number;
    maxPoints?: number;
    domainId?: string;
};

/**
 * Même logique que les bulletins : matières actives pour une classe (structure / niveau / modèles / Firestore / défaut).
 */
export function getActiveSubjectsForSchoolClass(
    cls: SchoolClassPedagogy,
    structures: PedagogyStructure[],
    structureSubjects: PedagogyStructureSubject[],
    firestoreSubjects: PedagogyFirestoreSubject[]
): { id: string; name: string }[] {
    const selectedStructureId = cls.structureId || undefined;
    const selectedClass = (cls.name || "").trim();
    const selectedClassLevel = cls.level ?? null;
    const selectedStructure = selectedStructureId
        ? structures.find((s) => s.id === selectedStructureId) ?? null
        : null;

    if (selectedStructureId && selectedStructure?.baseLevel) {
        const structForClass = structureSubjects.filter((ss) => ss.structureId === selectedStructureId);
        const bySubjectId = new Map(
            structForClass
                .filter((ss): ss is PedagogyStructureSubject & { subjectId: string } => Boolean(ss.subjectId))
                .map((ss) => [ss.subjectId, ss])
        );
        const orderSubjects = getSubjectsForLevel(selectedStructure.baseLevel) ?? [];
        const filtered = orderSubjects.filter((s) => bySubjectId.has(s.id));
        if (filtered.length) {
            return filtered.map((s) => {
                const ss = bySubjectId.get(s.id);
                return { id: s.id, name: ss?.name ?? s.name };
            });
        }
    }

    const levelSubjects = selectedClassLevel ? getSubjectsForLevel(selectedClassLevel) : undefined;
    if (levelSubjects?.length) {
        return levelSubjects.map((s) => ({ id: s.id, name: s.name }));
    }

    const templateSubjects = getSubjectsForClass(selectedClass || "");
    if (templateSubjects?.length) {
        return templateSubjects.map((s) => ({ id: s.id, name: s.name }));
    }

    if (firestoreSubjects.length) {
        return firestoreSubjects.map((s) => ({ id: s.id, name: s.name }));
    }

    return [
        { id: "m", name: "Mathématiques" },
        { id: "f", name: "Français" },
        { id: "s", name: "Sciences" },
        { id: "h", name: "Histoire-Géo" },
        { id: "a", name: "Anglais" },
    ];
}

function assignmentTokenMatchesSubject(token: string, sub: { id: string; name: string }): boolean {
    const t = token.trim();
    if (!t) return false;
    if (sub.id === t) return true;
    if (sub.name === t) return true;
    return sub.name.toLowerCase() === t.toLowerCase();
}

/**
 * Périmètre classes pour enseignant / titulaire :
 * — classes explicitement assignées (`assignedClasses` = ids `school_classes`)
 * — **ou** classes dont le programme comporte au moins une matière dans `assignedSubjects` (id ou libellé).
 */
export function buildTeacherPedagogicalScopeKeys(
    scope: TeacherScope | null,
    schoolClasses: SchoolClassPedagogy[],
    structures: PedagogyStructure[],
    structureSubjects: PedagogyStructureSubject[],
    firestoreSubjects: PedagogyFirestoreSubject[]
): { classDocIds: Set<string>; classNames: Set<string>; classIdSlugs: Set<string> } {
    const classDocIds = new Set<string>();
    const classNames = new Set<string>();
    const classIdSlugs = new Set<string>();

    const addClass = (c: { id: string; name: string }) => {
        const n = (c.name || "").trim();
        if (!n) return;
        classDocIds.add(c.id);
        classNames.add(n);
        classIdSlugs.add(slugifyClassName(n));
    };

    const assignedClassIds = new Set((scope?.assignedClasses ?? []).filter(Boolean));
    for (const c of schoolClasses) {
        if (assignedClassIds.has(c.id)) addClass(c);
    }

    const assignedSubjects = (scope?.assignedSubjects ?? []).filter((s) => String(s).trim());
    if (assignedSubjects.length > 0) {
        for (const c of schoolClasses) {
            const active = getActiveSubjectsForSchoolClass(c, structures, structureSubjects, firestoreSubjects);
            const hit = active.some((sub) => assignedSubjects.some((a) => assignmentTokenMatchesSubject(String(a), sub)));
            if (hit) addClass(c);
        }
    }

    return { classDocIds, classNames, classIdSlugs };
}

/** @deprecated Préférer `buildTeacherPedagogicalScopeKeys` (inclut les matières). Conservé pour appels minimaux. */
export function buildTeacherAllowedClassKeys(
    scope: TeacherScope | null,
    schoolClasses: { id: string; name: string }[]
): { classDocIds: Set<string>; classNames: Set<string>; classIdSlugs: Set<string> } {
    return buildTeacherPedagogicalScopeKeys(
        scope,
        schoolClasses.map((c) => ({ ...c, level: null, structureId: null })),
        [],
        [],
        []
    );
}

export function studentInTeacherClassScope(
    student: { className?: string | null; classId?: string | null },
    keys: { classDocIds: Set<string>; classNames: Set<string>; classIdSlugs: Set<string> }
): boolean {
    const cid = (student.classId || "").trim();
    const cname = (student.className || "").trim();
    if (cid && keys.classDocIds.has(cid)) return true;
    if (cname && keys.classNames.has(cname)) return true;
    if (cid && keys.classIdSlugs.has(cid)) return true;
    return false;
}

/** Page scanner : rôles autorisés à utiliser la caméra (présence / contrôle paiement). */
export function canUseSchoolScanner(user: UserProfile | null | undefined): boolean {
    if (!canAccessSchoolModule(user)) return false;
    const r = normalizeSchoolRole(user?.role);
    if (user?.businessType === "school") return true;
    return (
        r === "admin_ecole" ||
        r === "admin ecole" ||
        r === "enseignant" ||
        r === "titulaire" ||
        r === "surveillant" ||
        r === "secrétaire" ||
        r === "secretaire" ||
        r === "comptable" ||
        r === "directeur"
    );
}
