import jsPDF from 'jspdf';
import 'jspdf-autotable';

export const generateIndustrialPDF = (data: {
    merchantName: string;
    month: string;
    grossRevenue: number;
    totalCosts: number;
    netProfit: number;
    profitPercentage: number;
    wasteWeight: number;
    wasteCost: number;
    performanceData: any[];
}) => {
    const doc = new jsPDF() as any;
    const pageWidth = doc.internal.pageSize.getWidth();

    // Header
    doc.setFillColor(8, 18, 33); // Dark theme color
    doc.rect(0, 0, pageWidth, 40, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(22);
    doc.setFont('helvetica', 'bold');
    doc.text("RAPPORT DE PERFORMANCE INDUSTRIELLE", pageWidth / 2, 20, { align: 'center' });

    doc.setFontSize(10);
    doc.text(`${data.merchantName} - Période: ${data.month}`, pageWidth / 2, 30, { align: 'center' });

    // Summary Section
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(14);
    doc.text("Résumé Financier", 14, 55);

    const summaryRows = [
        ["Revenu Brut", `${data.grossRevenue.toFixed(2)}$`],
        ["Coûts Totaux", `${data.totalCosts.toFixed(2)}$`],
        ["Marge Nette", `${data.netProfit.toFixed(2)}$ (${data.profitPercentage.toFixed(1)}%)`],
        ["Pertes (Déchets)", `${data.wasteWeight.toFixed(2)}kg (${data.wasteCost.toFixed(2)}$ )`]
    ];

    doc.autoTable({
        startY: 60,
        head: [['Indicateur', 'Valeur']],
        body: summaryRows,
        theme: 'striped',
        headStyles: { fillColor: [20, 184, 166] } // Teal
    });

    // Performance Section
    const finalY = doc.lastAutoTable.finalY + 15;
    doc.text("Objectifs vs Réalisé", 14, finalY);

    const perfRows = data.performanceData.map(p => [
        p.name,
        p.target.toString(),
        p.actual.toString(),
        `${((p.actual / (p.target || 1)) * 100).toFixed(1)}%`
    ]);

    doc.autoTable({
        startY: finalY + 5,
        head: [['Métrique', 'Objectif', 'Réel', 'Progression']],
        body: perfRows,
        theme: 'grid',
        headStyles: { fillColor: [59, 130, 246] } // Blue
    });

    // Footer
    const footerY = doc.internal.pageSize.getHeight() - 10;
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text("Généré automatiquement par BIZAFLOW ERP", 14, footerY);

    return doc;
};

export const shareOnWhatsApp = (phone: string, text: string, pdfUrl?: string) => {
    const message = encodeURIComponent(text);
    const url = `https://wa.me/${phone}?text=${message}`;
    window.open(url, '_blank');
};
