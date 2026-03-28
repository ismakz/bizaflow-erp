/**
 * Code PIN portail membre MF — stockage hash côté `users/{uid}` (jamais en clair).
 */

import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'crypto';

export const MF_PORTAL_PIN_ITERATIONS = 120_000;
const KEYLEN = 32;

export function hashMfPortalPin(pin: string): { salt: string; hash: string; iterations: number } {
    const salt = randomBytes(16).toString('hex');
    const hash = pbkdf2Sync(pin, salt, MF_PORTAL_PIN_ITERATIONS, KEYLEN, 'sha256').toString('hex');
    return { salt, hash, iterations: MF_PORTAL_PIN_ITERATIONS };
}

export function verifyMfPortalPin(
    pin: string,
    salt: string,
    hash: string,
    iterations?: number,
): boolean {
    if (!salt || !hash || !pin) return false;
    const it = iterations && iterations > 0 ? iterations : MF_PORTAL_PIN_ITERATIONS;
    const derived = pbkdf2Sync(pin, salt, it, KEYLEN, 'sha256').toString('hex');
    try {
        return timingSafeEqual(Buffer.from(derived, 'hex'), Buffer.from(hash, 'hex'));
    } catch {
        return false;
    }
}

export function isValidMfPortalPinFormat(pin: string): boolean {
    return /^\d{4,8}$/.test(pin);
}
