/**
 * Bulletin de paie — impression navigateur (A4).
 */

import { amountInWords } from '@/lib/number-to-words-fr';
import type { HrPayrollFiscalSnapshot, HrPayrollLineDetail } from '@/lib/hr-types';

export interface HrPayslipBranding {
    institutionName: string;
    address?: string;
    phone?: string;
    logoUrl?: string;
}

function esc(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function printHrPayslip(
    branding: HrPayslipBranding,
    period: string,
    line: HrPayrollLineDetail,
    currency = 'USD',
    fiscalApplied?: HrPayrollFiscalSnapshot | null
): void {
    const netWords = amountInWords(line.netPay);
    const w = window.open('', '_blank', 'width=800,height=1100');
    if (!w) return;

    const logoBlock = branding.logoUrl
        ? `<img src="${esc(branding.logoUrl)}" alt="" style="max-height:56px;max-width:180px;object-fit:contain;margin-bottom:8px;" />`
        : '';

    const plaf =
        fiscalApplied?.cnssMaxContributableMonthly != null && fiscalApplied.cnssMaxContributableMonthly > 0
            ? ` · Plafond base cotisable ${fiscalApplied.cnssMaxContributableMonthly} ${currency}`
            : '';
    const fiscalBlock = fiscalApplied
        ? `<p class="sub" style="margin-top:6px;">Taux en vigueur au paiement : IPR ${fiscalApplied.taxRateIpr}% · CNSS salarié ${fiscalApplied.socialRateEmployee}% · CNSS employeur ${fiscalApplied.socialRateEmployer}%${plaf}.</p>`
        : '';

    const baseCnssRow =
        line.cnssContributableBase != null && Math.abs(line.cnssContributableBase - line.grossTaxable) > 0.005
            ? `<tr><td>Base cotisable CNSS (plafonnée)</td><td class="num">${line.cnssContributableBase.toFixed(2)}</td></tr>`
            : '';
    const patRow =
        line.cnssEmployerAccrual != null && line.cnssEmployerAccrual > 0
            ? `<tr><td>CNSS (part employeur, informatif)</td><td class="num">${line.cnssEmployerAccrual.toFixed(2)}</td></tr>`
            : '';

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Bulletin de paie</title>
<style>
  body{font-family:system-ui,Segoe UI,sans-serif;padding:28px;color:#111;max-width:720px;margin:0 auto;font-size:13px;}
  h1{font-size:18px;margin:0 0 4px;letter-spacing:.04em;text-transform:uppercase;}
  .sub{color:#555;font-size:11px;margin-bottom:20px;}
  table{width:100%;border-collapse:collapse;margin:16px 0;}
  th,td{border:1px solid #ccc;padding:8px 10px;text-align:left;}
  th{background:#f4f4f4;font-size:11px;text-transform:uppercase;letter-spacing:.05em;}
  .num{text-align:right;font-variant-numeric:tabular-nums;}
  .net{font-size:15px;font-weight:800;color:#0a5;}
  .words{margin-top:12px;padding:12px;background:#f9f9f9;border-radius:8px;font-style:italic;}
  footer{margin-top:32px;padding-top:12px;border-top:1px solid #ddd;font-size:9px;color:#888;text-align:center;}
</style></head><body>
  ${logoBlock}
  <h1>${esc(branding.institutionName)}</h1>
  <div class="sub">${esc(branding.address || '')}${branding.phone ? ` · ${esc(branding.phone)}` : ''}</div>
  <h2 style="font-size:14px;margin:0;">Bulletin de paie — ${esc(period)}</h2>
  <p style="margin:8px 0 0;"><strong>${esc(line.fullName)}</strong> — ${esc(line.jobRole)}</p>
  ${fiscalBlock}
  <table>
    <tr><th>Élément</th><th class="num">Montant (${currency})</th></tr>
    <tr><td>Salaire de base</td><td class="num">${line.baseSalary.toFixed(2)}</td></tr>
    <tr><td>Primes</td><td class="num">+${line.bonuses.toFixed(2)}</td></tr>
    <tr><td>Heures supplémentaires</td><td class="num">+${line.overtimeAmount.toFixed(2)}</td></tr>
    <tr><td>Retenues absence</td><td class="num">−${line.absenceDeduction.toFixed(2)}</td></tr>
    <tr><td>Remboursement avance sur salaire</td><td class="num">−${line.advanceRepayment.toFixed(2)}</td></tr>
    <tr><td>Remboursement prêt employé</td><td class="num">−${(line.loanRepayment ?? 0).toFixed(2)}</td></tr>
    <tr><th>Brut imposable</th><th class="num">${line.grossTaxable.toFixed(2)}</th></tr>
    ${baseCnssRow}
    <tr><td>CNSS (part salariée)</td><td class="num">−${line.cnssEmployee.toFixed(2)}</td></tr>
    ${patRow}
    <tr><td>IPR</td><td class="num">−${line.ipr.toFixed(2)}</td></tr>
    <tr><th class="net">Net à payer</th><th class="num net">${line.netPay.toFixed(2)}</th></tr>
  </table>
  <div class="words"><strong>Net à payer en toutes lettres :</strong> ${esc(netWords)} ${currency}.</div>
  <footer>Powered by BIZAFLOW — Document indicatif, conserver pour vos archives.</footer>
  <script>window.onload=function(){window.print();};</script>
</body></html>`;

    w.document.write(html);
    w.document.close();
}
