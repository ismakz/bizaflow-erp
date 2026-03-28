import { cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

/**
 * Admin SDK — requis pour émettre les custom tokens parent.
 * Définir `FIREBASE_SERVICE_ACCOUNT_JSON` = JSON string du compte de service Firebase.
 */
export function getFirebaseAdminApp(): App {
    const existing = getApps()[0];
    if (existing) return existing;

    const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!json?.trim()) {
        throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON manquant — impossible d’émettre un token parent.");
    }
    const credentials = JSON.parse(json) as ServiceAccount;
    return initializeApp({
        credential: cert(credentials),
    });
}

export function getAdminFirestore() {
    return getFirestore(getFirebaseAdminApp());
}

export function getAdminAuth() {
    return getAuth(getFirebaseAdminApp());
}

export function isFirebaseAdminConfigured(): boolean {
    return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim());
}
