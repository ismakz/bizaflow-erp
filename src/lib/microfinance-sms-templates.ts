/**
 * Textes courts pour SMS guichet (réception multilingue selon préférence membre).
 */

export type MfMemberSmsLang = 'fr' | 'en' | 'ln' | 'sw' | 'rw';

function normalizeMemberLang(raw: string | undefined | null): MfMemberSmsLang {
    const s = (raw || 'fr').toLowerCase().slice(0, 2);
    if (s === 'en') return 'en';
    if (s === 'ln') return 'ln';
    if (s === 'sw') return 'sw';
    if (s === 'rw') return 'rw';
    return 'fr';
}

export function mfTellerReceiptSms(
    memberLang: string | undefined | null,
    type: 'deposit' | 'withdrawal',
    p: { amount: number; accountNumber: string; newBalance: number; reference: string },
): string {
    const lang = normalizeMemberLang(memberLang);
    const amt = p.amount.toFixed(2);
    const bal = p.newBalance.toFixed(2);
    const ref = p.reference;
    const acc = p.accountNumber;

    if (type === 'deposit') {
        const m: Record<MfMemberSmsLang, string> = {
            fr: `BIZAFLOW: Dépôt $${amt} compte ${acc}. Solde: $${bal}. Réf: ${ref}`,
            en: `BIZAFLOW: Deposit $${amt} acct ${acc}. Balance: $${bal}. Ref: ${ref}`,
            ln: `BIZAFLOW: Kotia mbongo $${amt} na compte ${acc}. Solde: $${bal}. Ref: ${ref}`,
            sw: `BIZAFLOW: Kuweka $${amt} akaunti ${acc}. Salio: $${bal}. Ref: ${ref}`,
            rw: `BIZAFLOW: Kubitsa $${amt} kuri ${acc}. Saldo: $${bal}. Ref: ${ref}`,
        };
        return m[lang];
    }
    const m: Record<MfMemberSmsLang, string> = {
        fr: `BIZAFLOW: Retrait $${amt} compte ${acc}. Solde: $${bal}. Réf: ${ref}`,
        en: `BIZAFLOW: Withdrawal $${amt} acct ${acc}. Balance: $${bal}. Ref: ${ref}`,
        ln: `BIZAFLOW: Kozua mbongo $${amt} na compte ${acc}. Solde: $${bal}. Ref: ${ref}`,
        sw: `BIZAFLOW: Kutoa $${amt} akaunti ${acc}. Salio: $${bal}. Ref: ${ref}`,
        rw: `BIZAFLOW: Gukuramo $${amt} kuri ${acc}. Saldo: $${bal}. Ref: ${ref}`,
    };
    return m[lang];
}

export function mfLoanDisburseSms(
    memberLang: string | undefined | null,
    p: { amount: number; loanNumber: string; accountNumber: string; firstDue: Date },
): string {
    const lang = normalizeMemberLang(memberLang);
    const amt = p.amount.toFixed(2);
    const due = p.firstDue.toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-CD');
    const m: Record<MfMemberSmsLang, string> = {
        fr: `BIZAFLOW: Décaissement prêt ${p.loanNumber} $${amt} sur ${p.accountNumber}. 1ère échéance ${due}.`,
        en: `BIZAFLOW: Loan ${p.loanNumber} disbursed $${amt} to ${p.accountNumber}. 1st due ${due}.`,
        ln: `BIZAFLOW: Likopo ${p.loanNumber} $${amt} na compte ${p.accountNumber}. Liboso ${due}.`,
        sw: `BIZAFLOW: Mkopo ${p.loanNumber} $${amt} akaunti ${p.accountNumber}. Malipo ya kwanza ${due}.`,
        rw: `BIZAFLOW: Inguzanyo ${p.loanNumber} $${amt} kuri ${p.accountNumber}. Itariki y'ubu ${due}.`,
    };
    return m[lang];
}

export function mfLoanDisbursePortalAlert(
    memberLang: string | undefined | null,
    p: { amount: number; loanNumber: string; accountNumber: string; firstDue: Date },
): { title: string; body: string; sms: string } {
    const lang = normalizeMemberLang(memberLang);
    const sms = mfLoanDisburseSms(memberLang, p);
    const title: Record<MfMemberSmsLang, string> = {
        fr: 'Décaissement de crédit',
        en: 'Loan disbursement',
        ln: 'Kobakisa likopo',
        sw: 'Ugavi wa mkopo',
        rw: 'Gutanga inguzanyo',
    };
    return { title: title[lang], body: sms, sms };
}

function portalShortTitle(lang: MfMemberSmsLang, kind: 'deposit' | 'withdrawal'): string {
    const t: Record<MfMemberSmsLang, Record<'deposit' | 'withdrawal', string>> = {
        fr: { deposit: 'Dépôt confirmé', withdrawal: 'Retrait effectué' },
        en: { deposit: 'Deposit received', withdrawal: 'Withdrawal completed' },
        ln: { deposit: 'Dépôt eza malamu', withdrawal: 'Kozua eza malamu' },
        sw: { deposit: 'Amana imethibitishwa', withdrawal: 'Utoaji umekamilika' },
        rw: { deposit: 'Kubitsa byemejwe', withdrawal: 'Gukuramo byarangiye' },
    };
    return t[lang][kind];
}

/** Titre + corps in-app (corps = SMS) pour alertes portail membre. */
export function mfPortalDepositWithdrawalAlert(
    memberLang: string | undefined | null,
    type: 'deposit' | 'withdrawal',
    p: { amount: number; accountNumber: string; newBalance: number; reference: string },
): { title: string; body: string; sms: string } {
    const lang = normalizeMemberLang(memberLang);
    const sms = mfTellerReceiptSms(memberLang, type, p);
    return { title: portalShortTitle(lang, type), body: sms, sms };
}

export function mfMemberPortalForexSms(
    memberLang: string | undefined | null,
    p: {
        direction: 'usd_to_local' | 'local_to_usd';
        usdAmount: number;
        localAmount: number;
        localCode: string;
        reference: string;
    },
): { title: string; body: string; sms: string } {
    const lang = normalizeMemberLang(memberLang);
    const u = p.usdAmount.toFixed(2);
    const l = Math.round(p.localAmount).toLocaleString(lang === 'en' ? 'en-US' : 'fr-CD');
    const ref = p.reference;
    const code = p.localCode;
    if (p.direction === 'usd_to_local') {
        const sms: Record<MfMemberSmsLang, string> = {
            fr: `BIZAFLOW: Change $${u} → ${l} ${code}. Réf: ${ref}`,
            en: `BIZAFLOW: Exchange $${u} → ${l} ${code}. Ref: ${ref}`,
            ln: `BIZAFLOW: Échange $${u} → ${l} ${code}. Ref: ${ref}`,
            sw: `BIZAFLOW: Ubadilishaji $${u} → ${l} ${code}. Ref: ${ref}`,
            rw: `BIZAFLOW: Guhindura $${u} → ${l} ${code}. Ref: ${ref}`,
        };
        const title: Record<MfMemberSmsLang, string> = {
            fr: 'Change de devises',
            en: 'Currency exchange',
            ln: 'Échange ya mbongo',
            sw: 'Ubadilishaji wa sarafu',
            rw: 'Guhindura ifaranga',
        };
        const s = sms[lang];
        return { title: title[lang], body: s, sms: s };
    }
    const sms: Record<MfMemberSmsLang, string> = {
        fr: `BIZAFLOW: Change ${l} ${code} → $${u}. Réf: ${ref}`,
        en: `BIZAFLOW: Exchange ${l} ${code} → $${u}. Ref: ${ref}`,
        ln: `BIZAFLOW: Échange ${l} ${code} → $${u}. Ref: ${ref}`,
        sw: `BIZAFLOW: Ubadilishaji ${l} ${code} → $${u}. Ref: ${ref}`,
        rw: `BIZAFLOW: Guhindura ${l} ${code} → $${u}. Ref: ${ref}`,
    };
    const title: Record<MfMemberSmsLang, string> = {
        fr: 'Change de devises',
        en: 'Currency exchange',
        ln: 'Échange ya mbongo',
        sw: 'Ubadilishaji wa sarafu',
        rw: 'Guhindura ifaranga',
    };
    const s = sms[lang];
    return { title: title[lang], body: s, sms: s };
}

export function mfMemberPortalInternalTransferSms(
    memberLang: string | undefined | null,
    p: { amount: number; fromAccount: string; toAccount: string; reference: string },
): { title: string; body: string; sms: string } {
    const lang = normalizeMemberLang(memberLang);
    const amt = p.amount.toFixed(2);
    const ref = p.reference;
    const sms: Record<MfMemberSmsLang, string> = {
        fr: `BIZAFLOW: Transfert interne $${amt} de ${p.fromAccount} vers ${p.toAccount}. Réf: ${ref}`,
        en: `BIZAFLOW: Internal transfer $${amt} from ${p.fromAccount} to ${p.toAccount}. Ref: ${ref}`,
        ln: `BIZAFLOW: Transfert $${amt} ${p.fromAccount} → ${p.toAccount}. Ref: ${ref}`,
        sw: `BIZAFLOW: Uhamisho $${amt} ${p.fromAccount} → ${p.toAccount}. Ref: ${ref}`,
        rw: `BIZAFLOW: Kohereza $${amt} ${p.fromAccount} → ${p.toAccount}. Ref: ${ref}`,
    };
    const title: Record<MfMemberSmsLang, string> = {
        fr: 'Transfert entre comptes',
        en: 'Account transfer',
        ln: 'Transfert na ba comptes',
        sw: 'Uhamisho kati ya akaunti',
        rw: 'Kohereza hagati y’amakonti',
    };
    const s = sms[lang];
    return { title: title[lang], body: s, sms: s };
}

export function mfLoanRepaymentSms(
    memberLang: string | undefined | null,
    p: {
        amount: number;
        loanNumber: string;
        remainingBalance: number;
        isCompleted: boolean;
        reference: string;
    },
): { title: string; body: string; sms: string } {
    const lang = normalizeMemberLang(memberLang);
    const amt = p.amount.toFixed(2);
    const rem = p.remainingBalance.toFixed(2);
    const ref = p.reference;
    const done = p.isCompleted;
    const sms: Record<MfMemberSmsLang, string> = {
        fr: done
            ? `BIZAFLOW: Remboursement $${amt} prêt ${p.loanNumber}. PRÊT SOLDÉ. Réf: ${ref}`
            : `BIZAFLOW: Remboursement $${amt} prêt ${p.loanNumber}. Capital restant $${rem}. Réf: ${ref}`,
        en: done
            ? `BIZAFLOW: Repayment $${amt} loan ${p.loanNumber}. LOAN PAID OFF. Ref: ${ref}`
            : `BIZAFLOW: Repayment $${amt} loan ${p.loanNumber}. Balance $${rem}. Ref: ${ref}`,
        ln: done
            ? `BIZAFLOW: Koboya $${amt} likopo ${p.loanNumber}. Esili. Ref: ${ref}`
            : `BIZAFLOW: Koboya $${amt} likopo ${p.loanNumber}. Liboso $${rem}. Ref: ${ref}`,
        sw: done
            ? `BIZAFLOW: Malipo $${amt} mkopo ${p.loanNumber}. IMEKWISHA. Ref: ${ref}`
            : `BIZAFLOW: Malipo $${amt} mkopo ${p.loanNumber}. Salio $${rem}. Ref: ${ref}`,
        rw: done
            ? `BIZAFLOW: Kwishyura $${amt} inguzanyo ${p.loanNumber}. BYARANGIYE. Ref: ${ref}`
            : `BIZAFLOW: Kwishyura $${amt} inguzanyo ${p.loanNumber}. Hasigaye $${rem}. Ref: ${ref}`,
    };
    const title: Record<MfMemberSmsLang, string> = {
        fr: 'Paiement de crédit',
        en: 'Loan payment',
        ln: 'Koboya likopo',
        sw: 'Malipo ya mkopo',
        rw: 'Kwishyura inguzanyo',
    };
    const s = sms[lang];
    return { title: title[lang], body: s, sms: s };
}
