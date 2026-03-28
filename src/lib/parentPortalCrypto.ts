/**
 * Utilitaires partagés (client / serveur) pour le portail parent — matricule & téléphone.
 */

export function normalizeMatriculeKey(raw: string): string {
    return (raw || "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "")
        .replace(/[^A-Z0-9_-]/g, "");
}

export function normalizePhoneDigits(phone: string): string {
    return (phone || "").replace(/\D/g, "");
}

/** Forme canonique (ex. RDC : +243 / 0…). */
export function canonicalPhoneDigits(phone: string): string {
    const d = normalizePhoneDigits(phone);
    if (!d) return "";
    if (d.startsWith("243")) return d.slice(3).replace(/^0+/, "") || d.slice(3);
    if (d.startsWith("0")) return d.slice(1).replace(/^0+/, "") || d.slice(1);
    return d;
}

export async function hashPhoneDigits(canonicalDigits: string): Promise<string> {
    if (!canonicalDigits || typeof crypto === "undefined" || !crypto.subtle) return "";
    const enc = new TextEncoder().encode(canonicalDigits);
    const buf = await crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

export const PARENT_LOCALSTORAGE_KEY = "bizaflow_parent_session_v1";
