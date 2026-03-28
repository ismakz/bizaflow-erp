import { NextResponse } from "next/server";
import {
    canonicalPhoneDigits,
    hashPhoneSha256Hex,
    normalizeMatriculeKey,
} from "@/lib/parentPortalCryptoNode";
import { getAdminAuth, getAdminFirestore, isFirebaseAdminConfigured } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";

type Body = { matricule?: string; parentPhone?: string };

/**
 * Vérifie matricule + téléphone (hash = même logique que l’index portail),
 * puis émet un Firebase Custom Token avec claims { role: 'parent', studentId }.
 */
export async function POST(req: Request) {
    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json(
            {
                error: "configuration",
                message:
                    "Le serveur n’est pas configuré (FIREBASE_SERVICE_ACCOUNT_JSON). Impossible de sécuriser le portail parent côté Firestore.",
            },
            { status: 503 }
        );
    }

    let body: Body;
    try {
        body = (await req.json()) as Body;
    } catch {
        return NextResponse.json({ error: "invalid_json" }, { status: 400 });
    }

    const matriculeKey = normalizeMatriculeKey(String(body.matricule || ""));
    const canonical = canonicalPhoneDigits(String(body.parentPhone || ""));

    if (!matriculeKey) {
        return NextResponse.json({ error: "matricule_required" }, { status: 400 });
    }
    if (canonical.length < 9) {
        return NextResponse.json({ error: "phone_invalid" }, { status: 400 });
    }

    const db = getAdminFirestore();
    const indexRef = db.collection("parent_portal_index").doc(matriculeKey);
    const indexSnap = await indexRef.get();

    if (!indexSnap.exists) {
        return NextResponse.json({ error: "not_found" }, { status: 401 });
    }

    const idx = indexSnap.data() as { studentId?: string; phoneHash?: string };
    const studentId = idx.studentId;
    const storedHash = String(idx.phoneHash || "");

    if (!studentId) {
        return NextResponse.json({ error: "invalid_index" }, { status: 401 });
    }
    if (!storedHash) {
        return NextResponse.json({ error: "phone_not_configured" }, { status: 401 });
    }

    const enteredHash = hashPhoneSha256Hex(canonical);
    if (enteredHash !== storedHash) {
        return NextResponse.json({ error: "phone_mismatch" }, { status: 401 });
    }

    const uid = `parent_${studentId}`.slice(0, 128);
    const auth = getAdminAuth();
    const customToken = await auth.createCustomToken(uid, {
        role: "parent",
        studentId,
    });

    return NextResponse.json({
        customToken,
        studentId,
        matriculeKey,
    });
}
