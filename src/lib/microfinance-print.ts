/**
 * BIZAFLOW — Microfinance Print & PDF Module
 * Reçu thermique 80mm | Contrat A4 | Tableau d'amortissement A4
 */

import { amountInWords } from './number-to-words-fr';
import type { MFTransaction, MFMember, MFAccount, MFLoan, MFAmortizationEntry } from './microfinance-types';
import { MF_ACCOUNT_TYPE_LABELS } from './microfinance-types';

/** jspdf-autotable default export — avoid the unsafe built-in `Function` type (ESLint). */
type JspdfAutoTable = (doc: object, options: Record<string, unknown>) => void;

// ---------------------------------------------------------------------------
// QR Code generation (dynamic import to keep bundle small)
// ---------------------------------------------------------------------------

function verifyBaseUrl(): string {
    if (typeof window !== 'undefined' && window.location?.origin) {
        return `${window.location.origin}/verify/mf`;
    }
    return 'https://bizaflow.app/verify/mf';
}

async function generateQRDataURL(text: string): Promise<string> {
    try {
        const QRCode = (await import('qrcode')).default;
        return await QRCode.toDataURL(text, { width: 120, margin: 1, color: { dark: '#000000', light: '#ffffff' } });
    } catch {
        return '';
    }
}

/** Identité affichée sur reçus / PDF (institution en tête, BIZAFLOW en pied). */
export interface MFInstitutionPrintBranding {
    institutionName: string;
    agencyAddress: string;
    institutionPhone?: string;
    /** URL HTTPS du logo (Firebase Storage, etc.). */
    institutionLogoUrl?: string;
    /** Couleur institution (#hex) — filets et accents sur reçus / PDF. */
    primaryColorHex?: string;
}

/** Construit le bloc d’identité à partir du profil institution / utilisateur connecté. */
export function buildMfInstitutionBranding(
    profile:
        | {
              businessName?: string;
              phone?: string;
              mfInstitutionLogoUrl?: string;
              businessLogo?: string;
              merchantBrandPrimaryColor?: string;
              merchantBrandAccentColor?: string;
          }
        | null
        | undefined,
    user: { displayName?: string | null } | null | undefined,
    addressFallback = '',
): MFInstitutionPrintBranding {
    const p = profile as Record<string, string | undefined> | undefined;
    const resolvedLogo =
        (profile?.mfInstitutionLogoUrl && String(profile.mfInstitutionLogoUrl).trim()) ||
        (profile?.businessLogo && String(profile.businessLogo).trim()) ||
        undefined;
    const primary =
        (profile?.merchantBrandPrimaryColor && String(profile.merchantBrandPrimaryColor).trim()) ||
        (profile?.merchantBrandAccentColor && String(profile.merchantBrandAccentColor).trim()) ||
        undefined;
    return {
        institutionName: profile?.businessName ?? user?.displayName ?? 'Institution',
        agencyAddress: p?.agencyAddress ?? p?.businessAddress ?? addressFallback,
        institutionPhone: profile?.phone,
        institutionLogoUrl: resolvedLogo,
        primaryColorHex: primary,
    };
}

/** Pour le personnel MF : fusionne logo / couleurs du document marchand `users/{merchantId}`. */
export function brandingProfileForMicrofinanceStaff(
    profile:
        | {
              role?: string;
              merchantId?: string;
              businessName?: string;
              phone?: string;
              mfInstitutionLogoUrl?: string;
              businessLogo?: string;
              merchantBrandPrimaryColor?: string;
              merchantBrandAccentColor?: string;
          }
        | null
        | undefined,
    institutionUser:
        | {
              businessName?: string;
              phone?: string;
              mfInstitutionLogoUrl?: string;
              businessLogo?: string;
              merchantBrandPrimaryColor?: string;
              merchantBrandAccentColor?: string;
              agencyAddress?: string;
              businessAddress?: string;
          }
        | null
        | undefined,
): typeof profile {
    if (!profile) return undefined;
    const role = (profile.role || '').toLowerCase();
    if (role === 'merchant' || role === 'admin_mf') return profile;
    const mid = profile.merchantId;
    if (!mid || !institutionUser) return profile;
    const i = institutionUser as Record<string, string | undefined>;
    const pr = profile as Record<string, string | undefined>;
    return {
        ...profile,
        businessName: institutionUser.businessName ?? profile.businessName,
        phone: institutionUser.phone ?? profile.phone,
        mfInstitutionLogoUrl: institutionUser.mfInstitutionLogoUrl ?? profile.mfInstitutionLogoUrl,
        businessLogo: institutionUser.businessLogo ?? profile.businessLogo,
        merchantBrandPrimaryColor:
            institutionUser.merchantBrandPrimaryColor ?? profile.merchantBrandPrimaryColor,
        merchantBrandAccentColor:
            institutionUser.merchantBrandAccentColor ?? profile.merchantBrandAccentColor,
        agencyAddress: i.agencyAddress ?? pr.agencyAddress,
        businessAddress: i.businessAddress ?? pr.businessAddress,
    } as typeof profile;
}

function escHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/** RVB pour bandeau PDF (reçus institution) — repli indigo si hex absent ou invalide. */
export function mfBrandingHexToRgb(hex: string | undefined): [number, number, number] {
    const h = hex?.trim();
    if (!h || !/^#[0-9A-Fa-f]{6}$/.test(h)) return [79, 70, 229];
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Tente d’insérer le logo institution dans un PDF (échoue silencieusement si CORS / réseau). */
async function tryAddInstitutionLogoPdf(
    doc: { addImage: (data: string, format: string, x: number, y: number, w: number, h: number) => void },
    url: string | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
): Promise<boolean> {
    if (!url?.trim()) return false;
    try {
        const r = await fetch(url.trim(), { mode: 'cors' });
        if (!r.ok) return false;
        const blob = await r.blob();
        const fmt =
            blob.type.includes('png') || url.toLowerCase().includes('.png')
                ? 'PNG'
                : 'JPEG';
        const dataUrl = await new Promise<string>((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result as string);
            fr.onerror = reject;
            fr.readAsDataURL(blob);
        });
        doc.addImage(dataUrl, fmt, x, y, w, h);
        return true;
    } catch {
        return false;
    }
}

// ---------------------------------------------------------------------------
// Thermal Receipt (80mm) — printed via window.print()
// ---------------------------------------------------------------------------

function formatDate(ts: unknown): string {
    if (!ts) return new Date().toLocaleString('fr-CD');
    const d = (ts as { toDate?: () => Date }).toDate ? (ts as { toDate: () => Date }).toDate() : new Date(ts as string);
    return d.toLocaleString('fr-CD', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function maskBalance(balance: number): string {
    const s = balance.toFixed(2);
    const visible = s.slice(-5); // show last 5 chars
    return '***' + visible;
}

function txnTypeLabel(type: string): string {
    const map: Record<string, string> = {
        deposit:          'DÉPÔT',
        withdrawal:       'RETRAIT',
        loan_disbursement:'DÉCAISSEMENT CRÉDIT',
        loan_repayment:   'REMBOURSEMENT CRÉDIT',
        interest_credit:  'INTÉRÊTS CRÉDITEURS',
        account_fee:      'FRAIS DE TENUE',
        penalty:          'PÉNALITÉ',
    };
    return map[type] ?? type.toUpperCase();
}

export async function printTransactionReceipt(
    txn: MFTransaction,
    branding: MFInstitutionPrintBranding,
    accountType: MFAccount['type'],
): Promise<void> {
    const { institutionName, agencyAddress, institutionPhone, institutionLogoUrl, primaryColorHex } = branding;
    const accent = primaryColorHex?.trim() && /^#[0-9A-Fa-f]{6}$/.test(primaryColorHex.trim())
        ? primaryColorHex.trim()
        : '#000000';
    const verifyUrl = `${verifyBaseUrl()}/txn/${encodeURIComponent(txn.id ?? txn.reference)}`;
    const qrDataUrl = await generateQRDataURL(verifyUrl);
    const isCredit = ['deposit', 'loan_disbursement', 'interest_credit'].includes(txn.type);
    const logoBlock =
        institutionLogoUrl?.trim()
            ? `<div class="logo-wrap"><img src="${escHtml(institutionLogoUrl.trim())}" alt="" crossorigin="anonymous" /></div>`
            : '';
    const phoneLine = institutionPhone?.trim()
        ? `<div style="font-size:9px; color:#555;">Tél. ${escHtml(institutionPhone.trim())}</div>`
        : '';

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Reçu — ${txn.reference}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: 80mm auto; margin: 0; }
  body {
    font-family: 'Courier New', Courier, monospace;
    font-size: 11px;
    width: 76mm;
    padding: 3mm;
    background: #fff;
    color: #000;
  }
  .center { text-align: center; }
  .right  { text-align: right; }
  .bold   { font-weight: bold; }
  .large  { font-size: 14px; }
  .xlarge { font-size: 17px; }
  .sep    { border-top: 1px dashed #000; margin: 4px 0; }
  .sep2   { border-top: 2px solid ${escHtml(accent)}; margin: 4px 0; }
  .row    { display: flex; justify-content: space-between; margin: 2px 0; }
  .label  { color: #555; }
  .amount-words { font-size: 9px; font-style: italic; margin: 3px 0; padding: 3px; border: 1px dashed #999; }
  .footer { font-size: 9px; margin-top: 6px; }
  .qr     { text-align: center; margin-top: 6px; }
  .qr img { width: 22mm; height: 22mm; }
  .logo-wrap { text-align: center; margin-bottom: 4px; }
  .logo-wrap img { max-height: 16mm; max-width: 62mm; object-fit: contain; }
  .badge  { display: inline-block; padding: 2px 6px; border-radius: 3px; font-weight: bold; font-size: 13px; }
  .credit { background: #d4edda; color: #155724; }
  .debit  { background: #f8d7da; color: #721c24; }
  @media print {
    body { width: 76mm; }
    .no-print { display: none; }
  }
</style>
</head>
<body>

<!-- HEADER — institution en tête -->
<div class="center">
  ${logoBlock}
  <div class="bold xlarge">${escHtml(institutionName).toUpperCase()}</div>
  <div style="font-size:9px; color:#555; white-space:pre-wrap; max-width:72mm; margin:2px auto 0;">${escHtml(agencyAddress)}</div>
  ${phoneLine}
</div>
<div class="sep2"></div>

<!-- TYPE BADGE -->
<div class="center" style="margin: 5px 0;">
  <span class="badge ${isCredit ? 'credit' : 'debit'}">${txnTypeLabel(txn.type)}</span>
</div>

<!-- TRANSACTION DETAILS -->
<div class="sep"></div>
<div class="row"><span class="label">N° Transaction:</span><span class="bold">${txn.reference}</span></div>
<div class="row"><span class="label">Date & Heure:</span><span>${formatDate(txn.timestamp)}</span></div>
<div class="sep"></div>
<div class="row"><span class="label">Membre:</span><span class="bold">${txn.memberName}</span></div>
<div class="row"><span class="label">N° Compte:</span><span class="bold">${txn.accountNumber}</span></div>
<div class="row"><span class="label">Type de compte:</span><span>${MF_ACCOUNT_TYPE_LABELS[accountType] ?? accountType}</span></div>
<div class="sep"></div>

<!-- AMOUNT -->
<div class="center" style="margin: 6px 0;">
  <div style="font-size: 10px; color:#555;">Montant de l'opération</div>
  <div class="xlarge bold" style="letter-spacing:1px;">
    ${isCredit ? '+' : '-'}$${txn.amount.toFixed(2)}
  </div>
  <div class="amount-words">
    ${amountInWords(txn.amount)}
  </div>
</div>

<!-- BALANCES -->
<div class="sep"></div>
<div class="row"><span class="label">Solde avant:</span><span>$${txn.balanceBefore.toFixed(2)}</span></div>
<div class="row"><span class="label">Nouveau solde:</span><span class="bold">${maskBalance(txn.balanceAfter)} USD</span></div>
<div class="sep"></div>

<!-- CASHIER -->
<div class="row"><span class="label">Guichetier:</span><span>${txn.cashierName}</span></div>
${txn.approvedBy ? `<div class="row"><span class="label">Superviseur:</span><span>${txn.approvedBy}</span></div>` : ''}
<div class="row"><span class="label">Canal:</span><span>${txn.channel.toUpperCase()}</span></div>

<!-- QR CODE -->
<div class="sep"></div>
<div class="qr">
  ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR Code vérification" />` : ''}
  <div style="font-size:8px; color:#555; margin-top:2px;">Scannez pour vérifier l'authenticité</div>
  <div style="font-size:7px; color:#999; word-break:break-all;">${verifyUrl}</div>
</div>

<!-- FOOTER -->
<div class="sep2"></div>
<div class="footer center">
  <div>Signature Guichetier: _____________________</div>
  <div style="margin-top: 10px;">Je soussigné(e) reconnaît avoir vérifié</div>
  <div>le montant de l'opération ci-dessus.</div>
  <div style="margin-top: 8px;">Signature Client: _____________________</div>
  <div style="margin-top: 6px; color:#777;">Conservez ce reçu — Document officiel</div>
</div>
<div class="center" style="margin-top:10px; padding-top:6px; border-top:1px dashed #ccc; font-size:6.5px; color:#aaa; line-height:1.35;">
  Plateforme technique : BIZAFLOW · bizaflow.app
</div>

<div class="no-print" style="margin-top:10px; text-align:center;">
  <button onclick="window.print()" style="padding:8px 20px; background:#6366f1; color:white; border:none; border-radius:6px; cursor:pointer; font-size:13px;">
    🖨 Imprimer
  </button>
  <button onclick="window.close()" style="padding:8px 20px; background:#6b7280; color:white; border:none; border-radius:6px; cursor:pointer; font-size:13px; margin-left:8px;">
    Fermer
  </button>
</div>

</body>
</html>`;

    const win = window.open('', '_blank', 'width=340,height=650,scrollbars=yes');
    if (!win) { alert('Autorisez les popups pour imprimer le reçu.'); return; }
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 600);
}

// ---------------------------------------------------------------------------
// Account Opening Contract (A4 PDF via jsPDF)
// ---------------------------------------------------------------------------

export async function downloadAccountContractPDF(
    member: MFMember,
    account: MFAccount,
    branding: MFInstitutionPrintBranding,
): Promise<void> {
    const { institutionName, agencyAddress, institutionPhone, institutionLogoUrl, primaryColorHex } = branding;
    const headerRgb = mfBrandingHexToRgb(primaryColorHex);
    const [{ default: jsPDF }, qrDataUrl] = await Promise.all([
        import('jspdf'),
        generateQRDataURL(`${verifyBaseUrl()}/member/${encodeURIComponent(member.id ?? member.memberNumber)}`),
    ]);

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210;
    const margin = 20;
    let y = 20;

    const addLine = (text: string, size = 11, bold = false, center = false) => {
        doc.setFontSize(size);
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        const x = center ? W / 2 : margin;
        if (center) doc.text(text, x, y, { align: 'center' });
        else doc.text(text, x, y);
        y += size * 0.5 + 2;
    };

    const hRule = (thick = false) => {
        doc.setLineWidth(thick ? 0.8 : 0.3);
        doc.setDrawColor(thick ? 50 : 180);
        doc.line(margin, y, W - margin, y);
        y += 4;
    };

    // ── HEADER — institution (logo optionnel) ──
    doc.setFillColor(headerRgb[0], headerRgb[1], headerRgb[2]);
    doc.rect(0, 0, W, 30, 'F');
    const hasLogo = await tryAddInstitutionLogoPdf(doc, institutionLogoUrl, margin, 5, 22, 11);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text(institutionName.toUpperCase(), W / 2, hasLogo ? 12 : 10, { align: 'center' });
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    const addrLines = doc.splitTextToSize(agencyAddress, W - 2 * margin - 10);
    let hy = hasLogo ? 18 : 16;
    addrLines.forEach((line: string) => {
        doc.text(line, W / 2, hy, { align: 'center' });
        hy += 4;
    });
    if (institutionPhone?.trim()) {
        doc.text(`Tél. ${institutionPhone.trim()}`, W / 2, hy + 1, { align: 'center' });
    }
    doc.setFontSize(6);
    doc.setTextColor(220, 220, 255);
    doc.text('Document émis via plateforme technique BIZAFLOW', W / 2, 28, { align: 'center' });
    doc.setTextColor(0, 0, 0);
    y = 36;

    addLine('CONTRAT D\'OUVERTURE DE COMPTE', 15, true, true);
    addLine(`Document N° : OC-${account.accountNumber}`, 10, false, true);
    addLine(`Date : ${new Date().toLocaleDateString('fr-CD')}`, 10, false, true);
    y += 4;
    hRule(true);

    // ── SECTION 1 — IDENTITÉ DU MEMBRE ──
    doc.setFillColor(245, 245, 255);
    doc.rect(margin, y, W - 2 * margin, 7, 'F');
    addLine('1. IDENTITÉ DU TITULAIRE DU COMPTE', 12, true);
    y += 2;

    const fields: [string, string][] = [
        ['Nom complet', member.fullName],
        ['N° de membre', member.memberNumber],
        ['Genre', member.gender === 'M' ? 'Masculin' : member.gender === 'F' ? 'Féminin' : '—'],
        ['Date de naissance', member.dateOfBirth ?? '—'],
        ['Téléphone', member.phone],
        ['Email', member.email ?? '—'],
        ['Adresse', member.address ?? '—'],
        ['Ville', member.city ?? '—'],
        ['Profession', member.occupation ?? '—'],
        ['Pièce d\'identité', `${member.nationalIdType?.toUpperCase() ?? 'CNI'} N° ${member.nationalId}`],
    ];

    fields.forEach(([label, value]) => {
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(`${label} :`, margin + 2, y);
        doc.setFont('helvetica', 'normal');
        doc.text(value, margin + 55, y);
        y += 6;
    });

    y += 2;
    hRule();

    // ── SECTION 2 — CARACTÉRISTIQUES DU COMPTE ──
    doc.setFillColor(245, 245, 255);
    doc.rect(margin, y, W - 2 * margin, 7, 'F');
    addLine('2. CARACTÉRISTIQUES DU COMPTE', 12, true);
    y += 2;

    const accFields: [string, string][] = [
        ['N° de compte', account.accountNumber],
        ['Type de compte', MF_ACCOUNT_TYPE_LABELS[account.type]],
        ['Taux d\'intérêt créditeur', `${account.interestRate}% par an`],
        ['Frais de tenue mensuel', account.maintenanceFee ? `$${account.maintenanceFee.toFixed(2)}` : 'Néant'],
        ['Solde minimum requis', account.minimumBalance ? `$${account.minimumBalance.toFixed(2)}` : 'Non défini'],
        ['Date d\'ouverture', new Date().toLocaleDateString('fr-CD')],
        ['Agence', agencyAddress],
    ];

    accFields.forEach(([label, value]) => {
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text(`${label} :`, margin + 2, y);
        doc.setFont('helvetica', 'normal');
        doc.text(value, margin + 65, y);
        y += 6;
    });

    y += 2;
    hRule();

    // ── SECTION 3 — BÉNÉFICIAIRES ──
    if (member.beneficiaries.length > 0) {
        doc.setFillColor(245, 245, 255);
        doc.rect(margin, y, W - 2 * margin, 7, 'F');
        addLine('3. DÉSIGNATION DES BÉNÉFICIAIRES', 12, true);
        y += 2;

        member.beneficiaries.forEach((b, i) => {
            doc.setFontSize(10);
            doc.setFont('helvetica', 'normal');
            doc.text(`${i + 1}. ${b.name} (${b.relationship}) — Tél: ${b.phone} — Part: ${b.percentage}%`, margin + 2, y);
            y += 6;
        });
        y += 2;
        hRule();
    }

    // ── SECTION 4 — CONDITIONS GÉNÉRALES ──
    if (y > 220) { doc.addPage(); y = 20; }

    doc.setFillColor(245, 245, 255);
    doc.rect(margin, y, W - 2 * margin, 7, 'F');
    const sectionNum = member.beneficiaries.length > 0 ? '4' : '3';
    addLine(`${sectionNum}. CONDITIONS GÉNÉRALES`, 12, true);
    y += 2;

    const conditions = [
        '• Le titulaire s\'engage à maintenir le solde minimum requis dans son compte.',
        '• Les intérêts créditeurs sont calculés quotidiennement sur le solde disponible.',
        '• Tout retrait dépassant $500 nécessite une validation préalable du responsable.',
        '• Les frais de tenue de compte sont prélevés automatiquement chaque mois.',
        '• En cas de solde insuffisant, les frais seront prélevés dès que le solde le permettra.',
        '• Le titulaire est responsable de signaler immédiatement toute opération irrégulière.',
        '• La clôture de compte entraîne la restitution du solde sous 30 jours ouvrables.',
        `• Institution régie par les normes ${institutionName.toUpperCase()} conformément à la réglementation COBAC/BCC.`,
    ];

    conditions.forEach(c => {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        const lines = doc.splitTextToSize(c, W - 2 * margin - 4);
        doc.text(lines, margin + 2, y);
        y += lines.length * 5 + 1;
    });

    y += 4;
    hRule(true);

    // ── SECTION 5 — SIGNATURES ──
    if (y > 240) { doc.addPage(); y = 20; }

    addLine('SIGNATURES', 12, true, true);
    y += 6;

    // Left: Client
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Le Client / Titulaire du compte :', margin, y);
    doc.setFont('helvetica', 'normal');
    y += 5;
    doc.text('Lu et approuvé', margin, y);
    y += 14;
    doc.line(margin, y, margin + 65, y);
    y += 5;
    doc.setFontSize(9);
    doc.text('Signature ou empreinte digitale', margin, y);
    doc.text(`Date : ____/____/________`, margin, y + 6);

    // Right: Institution
    const rx = W / 2 + 5;
    let ry = y - 25;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Pour l\'institution :', rx, ry);
    doc.setFont('helvetica', 'normal');
    ry += 5;
    doc.text(institutionName, rx, ry);
    ry += 14;
    doc.line(rx, ry, rx + 65, ry);
    ry += 5;
    doc.setFontSize(9);
    doc.text('Signature & Cachet', rx, ry);
    doc.text(`Date : ____/____/________`, rx, ry + 6);

    y += 20;
    hRule();

    // ── QR CODE ──
    if (qrDataUrl) {
        doc.setFontSize(9);
        doc.text('Vérification d\'authenticité :', margin, y + 4);
        doc.addImage(qrDataUrl, 'PNG', margin, y + 7, 25, 25);
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text(`${verifyBaseUrl()}/member/${encodeURIComponent(member.id ?? member.memberNumber)}`, margin + 28, y + 20);
        doc.setTextColor(0, 0, 0);
    }

    // ── FOOTER ──
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i}/${pages} — ${institutionName} · ${agencyAddress}`, W / 2, 286, { align: 'center' });
        doc.setFontSize(6);
        doc.text('Fournisseur technique : BIZAFLOW · bizaflow.app', W / 2, 292, { align: 'center' });
        doc.setTextColor(0, 0, 0);
    }

    doc.save(`Contrat-Compte-${account.accountNumber}.pdf`);
}

// ---------------------------------------------------------------------------
// Amortization Schedule (A4 PDF via jsPDF + autotable)
// ---------------------------------------------------------------------------

export async function downloadAmortizationPDF(
    loan: MFLoan,
    schedule: MFAmortizationEntry[],
    branding: MFInstitutionPrintBranding,
): Promise<void> {
    const { institutionName, agencyAddress, institutionPhone, institutionLogoUrl, primaryColorHex } = branding;
    const headerRgbAm = mfBrandingHexToRgb(primaryColorHex);
    const [{ default: jsPDF }, autoTableMod, qrDataUrl] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
        generateQRDataURL(`${verifyBaseUrl()}/loan/${encodeURIComponent(loan.id ?? loan.loanNumber)}`),
    ]);
    const autoTable = (
        autoTableMod.default ??
        (autoTableMod as unknown as { default: JspdfAutoTable }).default ??
        autoTableMod
    ) as JspdfAutoTable;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210;
    const margin = 15;

    // ── HEADER ──
    doc.setFillColor(headerRgbAm[0], headerRgbAm[1], headerRgbAm[2]);
    doc.rect(0, 0, W, 34, 'F');
    await tryAddInstitutionLogoPdf(doc, institutionLogoUrl, margin, 5, 16, 8);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.text(institutionName.toUpperCase(), W / 2, 11, { align: 'center' });
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    const addrAm = doc.splitTextToSize(agencyAddress, W - 2 * margin - 24);
    let ay = 15;
    addrAm.forEach((ln: string) => {
        doc.text(ln, W / 2, ay, { align: 'center' });
        ay += 3.5;
    });
    if (institutionPhone?.trim()) {
        doc.text(`Tél. ${institutionPhone.trim()}`, W / 2, ay + 1, { align: 'center' });
    }
    doc.setFontSize(7.5);
    doc.text('TABLEAU D\'AMORTISSEMENT', W / 2, 28, { align: 'center' });
    doc.setFontSize(5.5);
    doc.setTextColor(200, 220, 255);
    doc.text('Plateforme : BIZAFLOW', W / 2, 32, { align: 'center' });
    doc.setTextColor(0, 0, 0);

    let y = 40;

    // ── LOAN SUMMARY ──
    doc.setFillColor(239, 246, 255);
    doc.rect(margin, y, W - 2 * margin, 40, 'F');
    doc.setDrawColor(147, 197, 253);
    doc.rect(margin, y, W - 2 * margin, 40, 'S');

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('INFORMATIONS DU CRÉDIT', margin + 3, y + 7);
    doc.setFont('helvetica', 'normal');

    const col1: [string, string][] = [
        ['N° Prêt', loan.loanNumber],
        ['Emprunteur', loan.memberName],
        ['N° Compte', loan.accountNumber],
    ];
    const col2: [string, string][] = [
        ['Montant emprunté', `$${loan.amount.toFixed(2)}`],
        ['Taux annuel', `${loan.interestRate}%`],
        ['Durée', `${loan.durationMonths} mois`],
    ];
    const col3: [string, string][] = [
        ['Mensualité', `$${loan.installmentAmount.toFixed(2)}`],
        ['Assurance', `${loan.insuranceRate}%`],
        ['Date début', loan.disbursementDate
            ? (loan.disbursementDate.toDate ? loan.disbursementDate.toDate() : new Date(loan.disbursementDate)).toLocaleDateString('fr-CD')
            : new Date().toLocaleDateString('fr-CD')],
    ];

    let cx = margin + 3;
    [col1, col2, col3].forEach(col => {
        let cy = y + 15;
        col.forEach(([k, v]) => {
            doc.setFont('helvetica', 'bold');
            doc.text(`${k}:`, cx, cy);
            doc.setFont('helvetica', 'normal');
            doc.text(v, cx + 30, cy);
            cy += 6;
        });
        cx += 60;
    });

    y += 46;

    // ── TOTAL COST ──
    const totalPayable = schedule.reduce((s, e) => s + e.totalPayment, 0);
    const totalInterest = schedule.reduce((s, e) => s + e.interest, 0);
    const totalInsurance = schedule.reduce((s, e) => s + e.insurance, 0);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 99, 235);
    doc.text(`Coût total du crédit : $${totalPayable.toFixed(2)}`, margin, y);
    doc.text(`(dont intérêts $${totalInterest.toFixed(2)} + assurance $${totalInsurance.toFixed(2)})`, margin + 60, y);
    doc.setTextColor(0, 0, 0);
    y += 6;

    // ── AMORTIZATION TABLE ──
    const tableColumns = [
        { header: '#', dataKey: 'period' },
        { header: 'Date', dataKey: 'paymentDate' },
        { header: 'Capital (USD)', dataKey: 'principal' },
        { header: 'Intérêts (USD)', dataKey: 'interest' },
        { header: 'Assurance (USD)', dataKey: 'insurance' },
        { header: 'Total (USD)', dataKey: 'totalPayment' },
        { header: 'Restant dû (USD)', dataKey: 'remainingBalance' },
        { header: 'Statut', dataKey: 'status' },
    ];

    const tableRows = schedule.map(e => ({
        period: e.period,
        paymentDate: e.paymentDate,
        principal: e.principal.toFixed(2),
        interest: e.interest.toFixed(2),
        insurance: e.insurance.toFixed(2),
        totalPayment: e.totalPayment.toFixed(2),
        remainingBalance: e.remainingBalance.toFixed(2),
        status: e.status === 'paid' ? '✓ Payé' : e.status === 'overdue' ? '⚠ En retard' : 'En attente',
    }));

    // Totals row
    tableRows.push({
        period: 'TOTAL' as unknown as number,
        paymentDate: '—',
        principal: schedule.reduce((s, e) => s + e.principal, 0).toFixed(2),
        interest: totalInterest.toFixed(2),
        insurance: totalInsurance.toFixed(2),
        totalPayment: totalPayable.toFixed(2),
        remainingBalance: '0.00',
        status: '—',
    });

    autoTable(doc, {
        startY: y,
        columns: tableColumns,
        body: tableRows,
        theme: 'grid',
        headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold', fontSize: 9 },
        bodyStyles: { fontSize: 8.5 },
        alternateRowStyles: { fillColor: [239, 246, 255] },
        foot: [],
        didParseCell: (data: { row: { index: number }; cell: { styles: { fontStyle: string; fillColor: number[] } } }) => {
            if (data.row.index === tableRows.length - 1) {
                data.cell.styles.fontStyle = 'bold';
                data.cell.styles.fillColor = [219, 234, 254];
            }
        },
        margin: { left: margin, right: margin },
    });

    const finalY: number = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? y + 60;

    // ── QR CODE + SIGNATURE ──
    let sy = finalY + 8;
    if (sy > 260) { doc.addPage(); sy = 20; }

    if (qrDataUrl) {
        doc.addImage(qrDataUrl, 'PNG', margin, sy, 22, 22);
        doc.setFontSize(8);
        doc.setTextColor(100, 100, 100);
        doc.text('Scanner pour vérifier', margin, sy + 25);
        doc.text(`${verifyBaseUrl()}/loan/${encodeURIComponent(loan.id ?? loan.loanNumber)}`, margin + 25, sy + 8);
        doc.setTextColor(0, 0, 0);
    }

    // Signature zone
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    const sigX = W / 2 + 10;
    doc.text('Lu et approuvé — Signature emprunteur:', sigX, sy + 5);
    doc.line(sigX, sy + 18, sigX + 65, sy + 18);
    doc.text(`Date: ____/____/________`, sigX, sy + 24);

    // ── FOOTER ──
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text(
            `Échéancier — ${institutionName} — Prêt ${loan.loanNumber} — p. ${i}/${pages}`,
            W / 2, 286, { align: 'center' },
        );
        doc.setFontSize(6);
        doc.text('Technique : BIZAFLOW · bizaflow.app', W / 2, 292, { align: 'center' });
        doc.setTextColor(0, 0, 0);
    }

    doc.save(`Echeancier-${loan.loanNumber}.pdf`);
}

/**
 * PDF d’échéancier pour simulation (sans dossier prêt Firestore).
 */
export async function downloadSimulationAmortizationPDF(params: {
    branding: MFInstitutionPrintBranding;
    principal: number;
    annualRatePercent: number;
    durationMonths: number;
    schedule: MFAmortizationEntry[];
}): Promise<void> {
    const { branding, principal, annualRatePercent, durationMonths, schedule } = params;
    const { institutionName, agencyAddress, institutionPhone, institutionLogoUrl, primaryColorHex } = branding;
    const headerRgbSim = mfBrandingHexToRgb(primaryColorHex);
    const [{ default: jsPDF }, autoTableMod] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
    ]);
    const autoTable = (
        autoTableMod.default ??
        (autoTableMod as unknown as { default: JspdfAutoTable }).default ??
        autoTableMod
    ) as JspdfAutoTable;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210;
    const margin = 15;
    doc.setFillColor(headerRgbSim[0], headerRgbSim[1], headerRgbSim[2]);
    doc.rect(0, 0, W, 28, 'F');
    await tryAddInstitutionLogoPdf(doc, institutionLogoUrl, margin, 4, 14, 7);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(institutionName.toUpperCase(), W / 2, 10, { align: 'center' });
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.text(agencyAddress || '—', W / 2, 16, { align: 'center' });
    if (institutionPhone?.trim()) doc.text(`Tél. ${institutionPhone}`, W / 2, 21, { align: 'center' });
    doc.setFontSize(8);
    doc.text('SIMULATION — TABLEAU D’AMORTISSEMENT (annuité constante)', W / 2, 25, { align: 'center' });
    doc.setTextColor(0, 0, 0);

    let y = 34;
    doc.setFontSize(9);
    doc.text(`Montant : $${principal.toFixed(2)}  ·  Taux : ${annualRatePercent}% / an  ·  Durée : ${durationMonths} mois`, margin, y);
    y += 8;

    const totalPayable = schedule.reduce((s, e) => s + e.totalPayment, 0);
    const totalInterest = schedule.reduce((s, e) => s + e.interest, 0);
    doc.setFont('helvetica', 'bold');
    doc.text(`Coût total estimé : $${totalPayable.toFixed(2)} (dont intérêts $${totalInterest.toFixed(2)})`, margin, y);
    y += 6;
    doc.setFont('helvetica', 'normal');

    const tableRows = schedule.map((e) => ({
        period: e.period,
        paymentDate: e.paymentDate,
        principal: e.principal.toFixed(2),
        interest: e.interest.toFixed(2),
        insurance: e.insurance.toFixed(2),
        totalPayment: e.totalPayment.toFixed(2),
        remainingBalance: e.remainingBalance.toFixed(2),
    }));

    autoTable(doc, {
        startY: y,
        columns: [
            { header: '#', dataKey: 'period' },
            { header: 'Date', dataKey: 'paymentDate' },
            { header: 'Capital', dataKey: 'principal' },
            { header: 'Intérêts', dataKey: 'interest' },
            { header: 'Assurance', dataKey: 'insurance' },
            { header: 'Total', dataKey: 'totalPayment' },
            { header: 'Reste dû', dataKey: 'remainingBalance' },
        ],
        body: tableRows,
        theme: 'grid',
        headStyles: {
            fillColor: [headerRgbSim[0], headerRgbSim[1], headerRgbSim[2]],
            textColor: 255,
            fontStyle: 'bold',
            fontSize: 8,
        },
        bodyStyles: { fontSize: 7.5 },
        margin: { left: margin, right: margin },
    });

    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(6);
        doc.setTextColor(150);
        doc.text(`Simulation BIZAFLOW — ${institutionName} — p. ${i}/${pages}`, W / 2, 292, { align: 'center' });
        doc.setTextColor(0, 0, 0);
    }

    doc.save(`Simulation-pret-${new Date().toISOString().slice(0, 10)}.pdf`);
}

// ---------------------------------------------------------------------------
// Account Statement PDF (Relevé de Compte officiel A4)
// ---------------------------------------------------------------------------

export async function downloadAccountStatementPDF(
    account: MFAccount,
    member: MFMember,
    transactions: MFTransaction[],
    fromDate: Date,
    toDate: Date,
    branding: MFInstitutionPrintBranding,
): Promise<void> {
    const { institutionName, agencyAddress, institutionPhone, institutionLogoUrl, primaryColorHex } = branding;
    const stmtRgb = mfBrandingHexToRgb(primaryColorHex);
    const [{ default: jsPDF }, autoTableMod] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
    ]);
    const autoTable = (
        autoTableMod.default ??
        (autoTableMod as unknown as { default: JspdfAutoTable }).default ??
        autoTableMod
    ) as JspdfAutoTable;

    const docPDF = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = 210;
    const margin = 15;
    let y = 20;

    const fmtD = (d: Date) => d.toLocaleDateString('fr-CD', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const fmtT = (ts: unknown): Date => {
        if (!ts) return new Date();
        return (ts as { toDate?: () => Date }).toDate
            ? (ts as { toDate: () => Date }).toDate()
            : new Date(ts as string);
    };

    // ── HEADER — institution en tête (logo + couleurs marque) ──
    docPDF.setFillColor(stmtRgb[0], stmtRgb[1], stmtRgb[2]);
    docPDF.rect(0, 0, W, 36, 'F');
    docPDF.setFillColor(
        Math.min(255, stmtRgb[0] + 25),
        Math.min(255, stmtRgb[1] + 25),
        Math.min(255, stmtRgb[2] + 40),
    );
    docPDF.rect(0, 32, W, 4, 'F');

    await tryAddInstitutionLogoPdf(docPDF, institutionLogoUrl, margin, 5, 22, 12);

    docPDF.setTextColor(255, 255, 255);
    docPDF.setFontSize(15);
    docPDF.setFont('helvetica', 'bold');
    docPDF.text(institutionName.toUpperCase(), margin, 22);
    docPDF.setFontSize(8);
    docPDF.setFont('helvetica', 'normal');
    const stmtAddr = docPDF.splitTextToSize(agencyAddress, 95);
    let syHead = 26;
    stmtAddr.forEach((ln: string) => {
        docPDF.text(ln, margin, syHead);
        syHead += 3.5;
    });
    if (institutionPhone?.trim()) {
        docPDF.text(`Tél. ${institutionPhone.trim()}`, margin, syHead + 1);
    }
    docPDF.setFontSize(6);
    docPDF.setTextColor(180, 190, 210);
    docPDF.text('Document via BIZAFLOW (fournisseur technique)', margin, 34);
    // Right: doc type
    docPDF.setTextColor(255, 255, 255);
    docPDF.setFontSize(11);
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('RELEVÉ DE COMPTE', W - margin, 12, { align: 'right' });
    docPDF.setFontSize(8);
    docPDF.setFont('helvetica', 'normal');
    docPDF.text(`Édité le ${fmtD(new Date())}`, W - margin, 19, { align: 'right' });

    docPDF.setTextColor(0, 0, 0);
    y = 46;

    // ── ACCOUNT INFO BOX ──
    docPDF.setFillColor(241, 245, 249);
    docPDF.roundedRect(margin, y, W - 2 * margin, 36, 3, 3, 'F');
    docPDF.setFontSize(9);
    docPDF.setFont('helvetica', 'bold');
    docPDF.text('TITULAIRE', margin + 4, y + 6);
    docPDF.text('COMPTE', W / 2 + 4, y + 6);
    docPDF.setFont('helvetica', 'normal');

    const left = margin + 4;
    const right = W / 2 + 4;
    let yi = y + 12;
    const row = (lbl: string, val: string, col: number) => {
        docPDF.setTextColor(100, 116, 139);
        docPDF.text(lbl, col, yi);
        docPDF.setTextColor(15, 23, 42);
        docPDF.text(val, col + 28, yi);
        yi += 5;
    };

    yi = y + 12;
    docPDF.setFontSize(9);
    row('Nom :', member.fullName, left);
    row('N° Membre :', member.memberNumber, left);
    row('Téléphone :', member.phone, left);

    yi = y + 12;
    row('N° Compte :', account.accountNumber, right);
    row('Type :', MF_ACCOUNT_TYPE_LABELS[account.type], right);
    row('Période :', `${fmtD(fromDate)} → ${fmtD(toDate)}`, right);

    y += 42;

    // ── PERIOD BALANCES ──
    const filtered = transactions
        .filter(t => {
            const d = fmtT(t.timestamp);
            return d >= fromDate && d <= toDate;
        })
        .sort((a, b) => fmtT(a.timestamp).getTime() - fmtT(b.timestamp).getTime());

    const openBal = filtered.length > 0 ? filtered[0].balanceBefore : account.balance;
    const closeBal = filtered.length > 0 ? filtered[filtered.length - 1].balanceAfter : account.balance;

    docPDF.setFillColor(30, 41, 59);
    docPDF.rect(margin, y, W - 2 * margin, 12, 'F');
    docPDF.setTextColor(255, 255, 255);
    docPDF.setFontSize(9);
    docPDF.setFont('helvetica', 'bold');
    docPDF.text(`Solde d'ouverture : $${openBal.toFixed(2)}`, margin + 6, y + 7.5);
    docPDF.text(`Solde de clôture : $${closeBal.toFixed(2)}`, W - margin - 6, y + 7.5, { align: 'right' });
    docPDF.setTextColor(0, 0, 0);
    y += 18;

    // ── TRANSACTIONS TABLE ──
    const tableBody = filtered.map(t => {
        const isCredit =
            t.type === 'internal_transfer'
                ? t.description.includes('←')
                : ['deposit', 'loan_disbursement', 'interest_credit'].includes(t.type);
        const d = fmtT(t.timestamp);
        return [
            `${d.toLocaleDateString('fr-CD')}\n${d.toLocaleTimeString('fr-CD', { hour: '2-digit', minute: '2-digit' })}`,
            t.reference,
            t.description.length > 45 ? t.description.substring(0, 45) + '…' : t.description,
            isCredit ? `+$${t.amount.toFixed(2)}` : '',
            !isCredit ? `-$${t.amount.toFixed(2)}` : '',
            `$${t.balanceAfter.toFixed(2)}`,
        ];
    });

    if (tableBody.length === 0) {
        tableBody.push(['', '', 'Aucune opération sur la période sélectionnée', '', '', '']);
    }

    autoTable(docPDF, {
        startY: y,
        head: [['Date/Heure', 'Référence', 'Description', 'Crédit', 'Débit', 'Solde']],
        body: tableBody,
        styles: { fontSize: 8, cellPadding: 2.5, valign: 'middle' },
        headStyles: {
            fillColor: [99, 102, 241],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8.5,
        },
        columnStyles: {
            0: { cellWidth: 22, halign: 'center' },
            1: { cellWidth: 32, fontStyle: 'bold', textColor: [71, 85, 105] },
            2: { cellWidth: 66 },
            3: { cellWidth: 22, halign: 'right', textColor: [5, 150, 105], fontStyle: 'bold' },
            4: { cellWidth: 22, halign: 'right', textColor: [220, 38, 38], fontStyle: 'bold' },
            5: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    // ── FOOTER ──
    const finalY: number = (docPDF as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
    const footerY = finalY + 12;

    if (footerY < 270) {
        docPDF.setLineWidth(0.3);
        docPDF.setDrawColor(203, 213, 225);
        docPDF.line(margin, footerY, W - margin, footerY);
        docPDF.setFontSize(7.5);
        docPDF.setFont('helvetica', 'italic');
        docPDF.setTextColor(100, 116, 139);
        docPDF.text(
            'Ce relevé est un document officiel émis par votre institution. En cas de litige, contactez votre conseiller sous 30 jours.',
            W / 2, footerY + 5, { align: 'center' },
        );
        docPDF.setFontSize(6);
        docPDF.text('Fournisseur technique : BIZAFLOW · bizaflow.app', W / 2, footerY + 10, { align: 'center' });
    }

    docPDF.save(`Releve-${account.accountNumber}-${fromDate.toISOString().split('T')[0]}_${toDate.toISOString().split('T')[0]}.pdf`);
}
