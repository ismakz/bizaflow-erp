import { createHash } from "crypto";
import { canonicalPhoneDigits, normalizeMatriculeKey } from "@/lib/parentPortalCrypto";

export { normalizeMatriculeKey, canonicalPhoneDigits };

/** SHA-256 hex (Node) — aligné sur `hashPhoneDigits` côté navigateur. */
export function hashPhoneSha256Hex(canonicalDigits: string): string {
    if (!canonicalDigits) return "";
    return createHash("sha256").update(canonicalDigits, "utf8").digest("hex");
}
