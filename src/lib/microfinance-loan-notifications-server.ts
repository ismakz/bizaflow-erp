/**
 * Notifications décaissement crédit (Plan MF) — Twilio (fetch) + Nodemailer (optionnel).
 * Variables d’environnement :
 * - TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
 * - SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 * - MF_NOTIFICATION_FROM_EMAIL (expéditeur affiché si différent)
 */

function firstName(fullName: string): string {
    const t = (fullName || '').trim();
    if (!t) return 'Membre';
    return t.split(/\s+/)[0] ?? t;
}

export function buildLoanActivatedSmsBody(params: {
    memberName: string;
    amount: number;
    currencyLabel: string;
    firstInstallmentDateLabel: string;
}): string {
    const prenom = firstName(params.memberName);
    const amt = params.amount.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `BIZAFLOW MF : Félicitations ${prenom}, votre crédit de ${amt} ${params.currencyLabel} a été approuvé et versé sur votre compte. Votre première échéance est prévue pour le ${params.firstInstallmentDateLabel}. Merci de votre confiance.`;
}

export function buildAdminDisbursementEmailHtml(params: {
    institutionName: string;
    loanNumber: string;
    memberName: string;
    amount: number;
    currencyLabel: string;
    reference: string;
    firstInstallmentDateLabel: string;
    approvedByLabel: string;
}): string {
    const amt = params.amount.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `
<!DOCTYPE html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111">
  <h2>Décaissement confirmé — ${escapeHtml(params.institutionName)}</h2>
  <p>Le prêt <strong>${escapeHtml(params.loanNumber)}</strong> a été approuvé et décaissé.</p>
  <ul>
    <li><strong>Membre :</strong> ${escapeHtml(params.memberName)}</li>
    <li><strong>Montant :</strong> ${escapeHtml(amt)} ${escapeHtml(params.currencyLabel)}</li>
    <li><strong>Référence :</strong> ${escapeHtml(params.reference)}</li>
    <li><strong>1ère échéance :</strong> ${escapeHtml(params.firstInstallmentDateLabel)}</li>
    <li><strong>Validé par :</strong> ${escapeHtml(params.approvedByLabel)}</li>
  </ul>
  <p style="color:#666;font-size:12px">BIZAFLOW Microfinance — notification automatique</p>
</body></html>`;
}

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

async function sendTwilioSms(to: string, body: string): Promise<{ ok: boolean; detail?: string }> {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_PHONE_NUMBER;
    if (!sid || !token || !from || !to?.trim()) {
        return { ok: false, detail: 'twilio_env_or_phone_missing' };
    }
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: to.trim(), From: from, Body: body }).toString(),
    });
    if (!res.ok) {
        const t = await res.text();
        return { ok: false, detail: t.slice(0, 200) };
    }
    return { ok: true };
}

async function sendSmtpMail(params: { to: string; subject: string; html: string }): Promise<{ ok: boolean; detail?: string }> {
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT ?? '587', 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const from = process.env.SMTP_FROM || process.env.MF_NOTIFICATION_FROM_EMAIL || user;
    if (!host || !from || !params.to) {
        return { ok: false, detail: 'smtp_env_missing' };
    }
    try {
        const nodemailer = await import('nodemailer');
        const transporter = nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            auth: user && pass ? { user, pass } : undefined,
        });
        await transporter.sendMail({
            from,
            to: params.to,
            subject: params.subject,
            html: params.html,
        });
        return { ok: true };
    } catch (e: unknown) {
        return { ok: false, detail: e instanceof Error ? e.message : 'nodemailer_failed' };
    }
}

export type LoanActivatedNotifyContext = {
    memberPhone?: string;
    memberEmail?: string;
    memberName: string;
    amount: number;
    currencyLabel: string;
    firstInstallmentDate: Date;
    institutionName: string;
    adminEmail?: string;
    loanNumber: string;
    reference: string;
    approvedByLabel: string;
};

/**
 * Appelé après décaissement réussi (statut actif). Ne bloque pas la réponse HTTP en cas d’échec envoi.
 */
export async function notifyLoanActivatedChannels(ctx: LoanActivatedNotifyContext): Promise<void> {
    const dateLabel = ctx.firstInstallmentDate.toLocaleDateString('fr-CD', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });
    const smsBody = buildLoanActivatedSmsBody({
        memberName: ctx.memberName,
        amount: ctx.amount,
        currencyLabel: ctx.currencyLabel,
        firstInstallmentDateLabel: dateLabel,
    });

    const smsResult = ctx.memberPhone ? await sendTwilioSms(ctx.memberPhone, smsBody) : { ok: false, detail: 'no_phone' };
    if (!smsResult.ok && process.env.NODE_ENV === 'development') {
        console.info('[MF notify SMS]', smsResult.detail, smsBody);
    }

    const memberMail = ctx.memberEmail?.trim();
    if (memberMail) {
        const r = await sendSmtpMail({
            to: memberMail,
            subject: `BIZAFLOW MF — Crédit approuvé (${ctx.loanNumber})`,
            html: `<p>${escapeHtml(smsBody)}</p>`,
        });
        if (!r.ok && process.env.NODE_ENV === 'development') {
            console.info('[MF notify email member]', r.detail);
        }
    }

    const adminMail = ctx.adminEmail?.trim();
    if (adminMail) {
        const html = buildAdminDisbursementEmailHtml({
            institutionName: ctx.institutionName,
            loanNumber: ctx.loanNumber,
            memberName: ctx.memberName,
            amount: ctx.amount,
            currencyLabel: ctx.currencyLabel,
            reference: ctx.reference,
            firstInstallmentDateLabel: dateLabel,
            approvedByLabel: ctx.approvedByLabel,
        });
        const r = await sendSmtpMail({
            to: adminMail,
            subject: `[BIZAFLOW MF] Décaissé ${ctx.loanNumber} — ${ctx.memberName}`,
            html,
        });
        if (!r.ok && process.env.NODE_ENV === 'development') {
            console.info('[MF notify email admin]', r.detail);
        }
    }
}
