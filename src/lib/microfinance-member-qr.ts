/**
 * QR membre guichet — format stable `BIZAFLOW_MF|institutionId|memberId|memberNumber`.
 */

export const MF_MEMBER_QR_PREFIX = 'BIZAFLOW_MF';

export function encodeMemberQrPayload(institutionId: string, memberId: string, memberNumber: string): string {
    return [MF_MEMBER_QR_PREFIX, institutionId, memberId, memberNumber].join('|');
}

export function parseMemberQrPayload(input: string): {
    institutionId: string;
    memberId: string;
    memberNumber: string;
} | null {
    const s = input.trim();
    if (!s.startsWith(`${MF_MEMBER_QR_PREFIX}|`)) return null;
    const parts = s.split('|');
    if (parts.length < 4) return null;
    const [, institutionId, memberId, memberNumber] = parts;
    if (!institutionId || !memberId || !memberNumber) return null;
    return { institutionId, memberId, memberNumber };
}
