"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { UserProfile } from "@/lib/firebase";
import type { TeacherScope } from "@/lib/school-logic";

export function useTeacherScope(
    user: UserProfile | null | undefined,
    enabled: boolean
): { data: TeacherScope | null; isLoading: boolean } {
    const [data, setData] = useState<TeacherScope | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        if (!user?.uid || !enabled) {
            setData(null);
            setIsLoading(false);
            return;
        }
        setIsLoading(true);
        const unsub = onSnapshot(
            doc(db, "users", user.uid),
            (snap) => {
                const d = snap.exists() ? (snap.data() as Record<string, unknown> | undefined) : undefined;
                setData({
                    assignedClasses: Array.isArray(d?.assignedClasses) ? (d!.assignedClasses as string[]) : [],
                    assignedSubjects: Array.isArray(d?.assignedSubjects) ? (d!.assignedSubjects as string[]) : [],
                });
                setIsLoading(false);
            },
            (err) => {
                console.error(err);
                setData({ assignedClasses: [], assignedSubjects: [] });
                setIsLoading(false);
            }
        );
        return () => unsub();
    }, [user?.uid, enabled]);

    return { data, isLoading };
}
