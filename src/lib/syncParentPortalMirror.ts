/**
 * Portail parent : miroir lecture seule + index matricule → élève.
 * Appelé après sauvegarde élève, exemptions, encaissement.
 */
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    setDoc,
    where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
    canonicalPhoneDigits,
    hashPhoneDigits,
    normalizeMatriculeKey,
    normalizePhoneDigits,
} from "@/lib/parentPortalCrypto";

export {
    normalizeMatriculeKey,
    normalizePhoneDigits,
    canonicalPhoneDigits,
    hashPhoneDigits,
} from "@/lib/parentPortalCrypto";

export type ParentPortalMotifRow = {
    motif_id: string;
    motif_name: string;
    montant_attendu: number;
    montant_paye: number;
    reste: number;
};

export type ParentPortalPaymentRow = {
    amount: number;
    motif_name: string;
    dateLabel: string;
};

export type ParentPortalDisciplineEntry = {
    kind: string;
    title: string;
    message: string;
    dateLabel: string;
};

/**
 * Reconstruit le miroir public et l’index matricule.
 * Si pas de matricule : supprime miroir + entrée d’index connue via `portalMatriculeKey` sur l’élève.
 */
export async function syncParentPortalMirror(studentId: string): Promise<void> {
    if (!db) return;

    const sref = doc(db, "students", studentId);
    const snap = await getDoc(sref);
    if (!snap.exists()) return;

    const d = snap.data() as Record<string, unknown>;
    const schoolId = String(d.schoolId || "");
    if (!schoolId) return;

    const matriculeRaw = String(d.matricule || "");
    const newKey = normalizeMatriculeKey(matriculeRaw);
    const oldKey = typeof d.portalMatriculeKey === "string" ? normalizeMatriculeKey(d.portalMatriculeKey) : "";

    const contact = String(d.contact || "");
    const canonical = canonicalPhoneDigits(contact);
    const phoneHash = canonical.length >= 9 ? await hashPhoneDigits(canonical) : "";

    // Nettoyer ancienne clé d’index si le matricule a changé
    if (oldKey && oldKey !== newKey) {
        try {
            await deleteDoc(doc(db, "parent_portal_index", oldKey));
        } catch {
            /* ignore */
        }
    }

    if (!newKey) {
        try {
            await deleteDoc(doc(db, "students", studentId, "public_parent_mirror", "summary"));
        } catch {
            /* ignore */
        }
        if (oldKey) {
            try {
                await deleteDoc(doc(db, "parent_portal_index", oldKey));
            } catch {
                /* ignore */
            }
        }
        await setDoc(
            sref,
            { portalMatriculeKey: null, updatedAt: serverTimestamp() },
            { merge: true }
        );
        return;
    }

    // --- Fee types (motifs) ---
    const feeSnap = await getDocs(query(collection(db, "fee_types"), where("schoolId", "==", schoolId)));
    const feeTypes: Record<string, number> = {};
    feeSnap.docs.forEach((fd) => {
        feeTypes[fd.id] = Number((fd.data() as { amount?: number }).amount) || 0;
    });
    const exemptedFees = (d.exemptedFees ?? {}) as Record<string, { reason: string; exemptedBy: string }>;
    const hasFeeTypes = Object.keys(feeTypes).length > 0;
    let effectiveTotalFees = Number(d.totalFees) || 0;
    let exemptedAmount = 0;
    if (hasFeeTypes) {
        const totalAllFeeTypes = Object.values(feeTypes).reduce((a, b) => a + b, 0);
        exemptedAmount = Object.keys(exemptedFees).reduce((sum, ftId) => sum + (feeTypes[ftId] ?? 0), 0);
        effectiveTotalFees = Math.max(0, totalAllFeeTypes - exemptedAmount);
    }

    // --- Paiements ---
    const paySnap = await getDocs(
        query(
            collection(db, "payments"),
            where("schoolId", "==", schoolId),
            where("studentId", "==", studentId)
        )
    );

    let amountPaid = 0;
    const byMotif: Record<string, { name: string; attendu: number; paye: number }> = {};
    const paymentLines: { amount: number; motif_name: string; at: number }[] = [];

    paySnap.docs.forEach((pd) => {
        const p = pd.data() as Record<string, unknown>;
        const amt = Number(p.amount) || 0;
        amountPaid += amt;
        const mid = p.motif_id as string | undefined;
        const mname = (p.motif_name as string) || (p.category as string) || "—";
        const mattend = Number(p.montant_attendu) || 0;
        if (mid) {
            if (!byMotif[mid]) byMotif[mid] = { name: mname, attendu: mattend, paye: 0 };
            byMotif[mid].paye += amt;
            if (mattend > byMotif[mid].attendu) byMotif[mid].attendu = mattend;
        }
        const ts = p.date as { seconds?: number } | undefined;
        const at = ts?.seconds ? ts.seconds * 1000 : Date.now();
        paymentLines.push({ amount: amt, motif_name: mname, at });
    });

    const motifs: ParentPortalMotifRow[] = Object.entries(byMotif).map(([mid, v]) => ({
        motif_id: mid,
        motif_name: v.name,
        montant_attendu: v.attendu,
        montant_paye: v.paye,
        reste: Math.max(0, v.attendu - v.paye),
    }));

    paymentLines.sort((a, b) => b.at - a.at);
    const recentPayments: ParentPortalPaymentRow[] = paymentLines.slice(0, 8).map((row) => ({
        amount: row.amount,
        motif_name: row.motif_name,
        dateLabel: new Date(row.at).toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        }),
    }));

    const amountRemaining = Math.max(0, effectiveTotalFees - amountPaid);

    // Nom établissement (optionnel)
    let schoolName = "";
    try {
        const u = await getDoc(doc(db, "users", schoolId));
        if (u.exists()) {
            const ud = u.data() as Record<string, unknown>;
            schoolName = String(ud.businessName || ud.name || ud.displayName || "");
        }
    } catch {
        /* ignore */
    }

    const latestBulletinPdfUrl =
        typeof d.latestBulletinPdfUrl === "string" && d.latestBulletinPdfUrl
            ? d.latestBulletinPdfUrl
            : null;

    // Billets de sortie / remarques (tableau optionnel sur la fiche élève, géré par l’école)
    const rawLog = Array.isArray(d.parentDisciplineLog) ? d.parentDisciplineLog : [];
    const disciplineEntries: ParentPortalDisciplineEntry[] = rawLog
        .slice(-25)
        .reverse()
        .map((entry: unknown) => {
            const e = entry as Record<string, unknown>;
            const ts = e.createdAt as { seconds?: number; toDate?: () => Date } | undefined;
            let at = Date.now();
            if (ts?.seconds) at = ts.seconds * 1000;
            else if (typeof ts?.toDate === "function") {
                try {
                    at = ts.toDate()!.getTime();
                } catch {
                    /* ignore */
                }
            }
            return {
                kind: String(e.kind || "remarque"),
                title: String(e.title || (e.kind === "sortie" ? "Sortie" : "Remarque")),
                message: String(e.message || e.body || "—"),
                dateLabel: new Date(at).toLocaleDateString("fr-FR", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                }),
            };
        });

    const mirrorPayload = {
        studentName: String(d.name || "—"),
        className: String(d.className || "—"),
        schoolId,
        schoolName: schoolName || null,
        totalFees: Number(d.totalFees) || 0,
        effectiveTotalFees,
        amountPaid,
        amountRemaining,
        motifs,
        recentPayments,
        latestBulletinPdfUrl,
        disciplineEntries,
        updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, "students", studentId, "public_parent_mirror", "summary"), mirrorPayload);

    await setDoc(doc(db, "parent_portal_index", newKey), {
        studentId,
        schoolId,
        phoneHash,
        updatedAt: serverTimestamp(),
    });

    await setDoc(
        sref,
        { portalMatriculeKey: newKey, updatedAt: serverTimestamp() },
        { merge: true }
    );
}
