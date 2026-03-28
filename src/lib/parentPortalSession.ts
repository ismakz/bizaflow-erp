"use client";

import { signInWithCustomToken, signOut, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { parentPortalAuth, parentPortalDb } from "@/lib/firebase";
import { PARENT_LOCALSTORAGE_KEY } from "@/lib/parentPortalCrypto";
import type {
    ParentPortalDisciplineEntry,
    ParentPortalMotifRow,
    ParentPortalPaymentRow,
} from "@/lib/syncParentPortalMirror";

export type ParentMirrorSnapshot = {
    studentName: string;
    className: string;
    schoolName: string | null;
    totalFees: number;
    effectiveTotalFees: number;
    amountPaid: number;
    amountRemaining: number;
    motifs: ParentPortalMotifRow[];
    recentPayments: ParentPortalPaymentRow[];
    latestBulletinPdfUrl: string | null;
    disciplineEntries: ParentPortalDisciplineEntry[];
};

export type ParentLocalSession = {
    studentId: string;
    matriculeKey?: string;
    updatedAt: number;
};

export function readParentLocalSession(): ParentLocalSession | null {
    if (typeof window === "undefined") return null;
    try {
        const raw = localStorage.getItem(PARENT_LOCALSTORAGE_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw) as ParentLocalSession;
        if (!p?.studentId) return null;
        return p;
    } catch {
        return null;
    }
}

export function writeParentLocalSession(data: ParentLocalSession) {
    if (typeof window === "undefined") return;
    localStorage.setItem(PARENT_LOCALSTORAGE_KEY, JSON.stringify(data));
}

export function clearParentLocalSession() {
    if (typeof window === "undefined") return;
    localStorage.removeItem(PARENT_LOCALSTORAGE_KEY);
}

export async function signInParentWithApiToken(customToken: string, meta: Omit<ParentLocalSession, "updatedAt">) {
    if (!parentPortalAuth) throw new Error("Firebase non configuré");
    await signInWithCustomToken(parentPortalAuth, customToken);
    writeParentLocalSession({ ...meta, updatedAt: Date.now() });
}

export async function signOutParentPortal() {
    clearParentLocalSession();
    if (parentPortalAuth?.currentUser) {
        await signOut(parentPortalAuth);
    }
}

export async function getParentClaims(user: User) {
    const tr = await user.getIdTokenResult(true);
    const role = tr.claims.role;
    const studentId = tr.claims.studentId;
    if (role !== "parent" || typeof studentId !== "string" || !studentId) {
        return null;
    }
    return { studentId };
}

export async function fetchParentMirror(studentId: string): Promise<ParentMirrorSnapshot | null> {
    if (!parentPortalDb) return null;
    const ref = doc(parentPortalDb, "students", studentId, "public_parent_mirror", "summary");
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const m = snap.data() as Record<string, unknown>;
    return {
        studentName: String(m.studentName || "—"),
        className: String(m.className || "—"),
        schoolName: m.schoolName != null ? String(m.schoolName) : null,
        totalFees: Number(m.totalFees) || 0,
        effectiveTotalFees: Number(m.effectiveTotalFees) || 0,
        amountPaid: Number(m.amountPaid) || 0,
        amountRemaining: Number(m.amountRemaining) || 0,
        motifs: Array.isArray(m.motifs) ? (m.motifs as ParentPortalMotifRow[]) : [],
        recentPayments: Array.isArray(m.recentPayments)
            ? (m.recentPayments as ParentPortalPaymentRow[])
            : [],
        latestBulletinPdfUrl:
            typeof m.latestBulletinPdfUrl === "string" && m.latestBulletinPdfUrl
                ? m.latestBulletinPdfUrl
                : null,
        disciplineEntries: Array.isArray(m.disciplineEntries)
            ? (m.disciplineEntries as ParentPortalDisciplineEntry[])
            : [],
    };
}
