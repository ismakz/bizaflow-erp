"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, orderBy, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

export type SchoolPedagogyBundle = {
    structures: { id: string; baseLevel?: string | null }[];
    structureSubjects: {
        structureId: string;
        subjectId?: string;
        name?: string;
        weight?: number;
        maxPoints?: number;
        domainId?: string;
    }[];
    subjects: { id: string; name: string; weight?: number; maxPoints?: number; domainId?: string }[];
};

/**
 * Données nécessaires pour résoudre « quelles matières pour quelle classe » (aligné bulletins).
 * Chargement ponctuel quand un enseignant a besoin du périmètre matières.
 */
export function useSchoolPedagogyForTeacherScope(schoolId: string, enabled: boolean): {
    data: SchoolPedagogyBundle;
    loading: boolean;
} {
    const [data, setData] = useState<SchoolPedagogyBundle>({
        structures: [],
        structureSubjects: [],
        subjects: [],
    });
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!schoolId || !enabled) {
            setData({ structures: [], structureSubjects: [], subjects: [] });
            setLoading(false);
            return;
        }

        let cancelled = false;
        setLoading(true);

        (async () => {
            try {
                const [stSnap, ssSnap, subjSnap] = await Promise.all([
                    getDocs(
                        query(
                            collection(db, "school_pedagogical_structures"),
                            where("schoolId", "==", schoolId),
                            orderBy("createdAt", "desc")
                        )
                    ),
                    getDocs(
                        query(
                            collection(db, "school_structure_subjects"),
                            where("schoolId", "==", schoolId),
                            orderBy("createdAt", "desc")
                        )
                    ),
                    getDocs(
                        query(
                            collection(db, "school_subjects"),
                            where("schoolId", "==", schoolId),
                            orderBy("createdAt", "desc")
                        )
                    ),
                ]);
                if (cancelled) return;
                setData({
                    structures: stSnap.docs.map((d) => {
                        const x = d.data() as Record<string, unknown>;
                        return {
                            id: d.id,
                            baseLevel: (x.baseLevel as string) ?? null,
                        };
                    }),
                    structureSubjects: ssSnap.docs.map((d) => {
                        const x = d.data() as Record<string, unknown>;
                        return {
                            structureId: String(x.structureId ?? ""),
                            subjectId: x.subjectId != null ? String(x.subjectId) : undefined,
                            name: x.name != null ? String(x.name) : undefined,
                            weight: typeof x.weight === "number" ? x.weight : undefined,
                            maxPoints: typeof x.maxPoints === "number" ? x.maxPoints : undefined,
                            domainId: x.domainId != null ? String(x.domainId) : undefined,
                        };
                    }),
                    subjects: subjSnap.docs.map((d) => {
                        const x = d.data() as Record<string, unknown>;
                        return {
                            id: d.id,
                            name: String(x.name ?? ""),
                            weight: typeof x.weight === "number" ? x.weight : undefined,
                            maxPoints: typeof x.maxPoints === "number" ? x.maxPoints : undefined,
                            domainId: x.domainId != null ? String(x.domainId) : undefined,
                        };
                    }),
                });
            } catch (e) {
                console.error(e);
                if (!cancelled) setData({ structures: [], structureSubjects: [], subjects: [] });
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [schoolId, enabled]);

    return { data, loading };
}
