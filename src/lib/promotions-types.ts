/**
 * Publicités institutionnelles — collection Firestore `promotions`.
 */

export interface InstitutionPromotion {
    id?: string;
    institutionId: string;
    title: string;
    imageUrl: string;
    linkUrl: string;
    startsAt: unknown;
    endsAt: unknown;
    priority?: number;
    createdAt?: unknown;
    updatedAt?: unknown;
}

export function isPromotionActive(
    p: Pick<InstitutionPromotion, 'startsAt' | 'endsAt'>,
    now = new Date(),
): boolean {
    const start = toDateSafe(p.startsAt);
    const end = toDateSafe(p.endsAt);
    if (!start || !end) return false;
    return now >= start && now <= end;
}

function toDateSafe(v: unknown): Date | null {
    if (!v) return null;
    if (v instanceof Date) return v;
    if (typeof v === 'object' && v !== null && 'toDate' in v && typeof (v as { toDate: () => Date }).toDate === 'function') {
        return (v as { toDate: () => Date }).toDate();
    }
    if (typeof v === 'string' || typeof v === 'number') {
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    return null;
}
