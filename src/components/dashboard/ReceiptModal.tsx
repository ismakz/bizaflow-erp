"use client";

import { X, Printer, Download, FileText } from "lucide-react";
import jsPDF from "jspdf";
import "jspdf-autotable";
import { useAuth } from "@/lib/auth-context";

interface ReceiptModalProps {
    businessName: string;
    sale: {
        id: string;
        clientName?: string;
        paymentType?: string;
        items?: any[];
        productName?: string;
        quantity?: number;
        price?: number;
        total: number;
        amountPaid: number;
        amountRemaining: number;
        timestamp: any;
        invoiceNumber?: string;
        unite?: string;
        soldBy?: string;
    } | null;
    onClose: () => void;
}

export default function ReceiptModal({ businessName, sale, onClose }: ReceiptModalProps) {
    const { isMerchantApproved, profile } = useAuth();
    if (!sale) return null;

    const canPrint = isMerchantApproved && (profile?.role !== 'merchant' || profile?.subscriptionStatus === 'active');

    const displayBusinessName = (businessName && businessName.trim() !== "") ? businessName : "SYSTÈME ERP";
    const dateStr = sale.timestamp?.toDate ? sale.timestamp.toDate().toLocaleString() : new Date().toLocaleString();

    const handlePrint = () => {
        window.print();
    };

    const downloadPDF = () => {
        const doc = new jsPDF({
            unit: 'mm',
            format: 'a6' // Standard format that can grow or fit more items
        });

        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.text(displayBusinessName.toUpperCase(), 40, 10, { align: "center" });

        doc.setFontSize(8);
        doc.text(displayBusinessName.toUpperCase(), 40, 15, { align: "center" });

        doc.setLineWidth(0.1);
        doc.line(5, 18, 75, 18);

        doc.setFontSize(7);
        doc.setFont("helvetica", "normal");
        const invoiceLabel = sale.invoiceNumber || 'Facture';

        // Rect for Invoice Number
        doc.setFillColor(0, 0, 0);
        doc.roundedRect(5, 22, 35, 8, 1, 1, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.text(`N°: ${invoiceLabel}`, 7, 27);

        // Date
        doc.setTextColor(0, 0, 0);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6);
        doc.text(`DATE: ${sale.timestamp?.toDate ? sale.timestamp.toDate().toLocaleString() : new Date().toLocaleString()}`, 5, 34);

        if (sale.clientName) {
            // Rect for Client Name
            doc.setFillColor(0, 0, 0);
            doc.roundedRect(40, 22, 35, 8, 1, 1, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(7);
            doc.text(`${sale.clientName.toUpperCase()}`, 42, 27);
        }

        doc.setTextColor(0, 0, 0);

        const tableBody = sale.items && sale.items.length > 0
            ? sale.items.map(item => [
                item.productName,
                `${item.quantity} ${item.unite || ''}`,
                `${item.price.toFixed(2)}$`,
                `${(item.quantity * item.price).toFixed(2)}$`
            ])
            : [[
                sale.productName || "Produit",
                `${sale.quantity} ${sale.unite || ''}`,
                `${(sale.price || 0).toFixed(2)}$`,
                `${sale.total.toFixed(2)}$`
            ]];

        (doc as any).autoTable({
            startY: sale.clientName ? 40 : 35,
            head: [['PRODUIT', 'QTE', 'PRIX', 'TOTAL']],
            body: tableBody,
            theme: 'plain',
            styles: { fontSize: 6, cellPadding: 1 },
            headStyles: { fontStyle: 'bold', borderBottomWidth: 0.1 },
            margin: { left: 5, right: 5 }
        });

        const finalY = (doc as any).lastAutoTable.finalY + 10;

        doc.setFontSize(10);
        doc.setFont("helvetica", "bold");
        doc.text(`TOTAL PAYE: ${sale.total.toFixed(2)}$`, 75, finalY, { align: "right" });

        doc.setFontSize(6);
        doc.setFont("helvetica", "normal");
        doc.text(`VENDU PAR: ${(sale.soldBy || 'Administrateur').toUpperCase()}`, 5, finalY + 5);

        doc.setFontSize(6);
        doc.setFont("helvetica", "italic");
        doc.text("Merci pour votre confiance !", 40, finalY + 10, { align: "center" });
        doc.setTextColor(150, 150, 150);
        doc.text(`TRACE ID: ${sale.id}`, 40, finalY + 13, { align: "center" });
        doc.setTextColor(0, 0, 0);
        doc.text("Propulsé par BIZAFLOW", 40, finalY + 16, { align: "center" });

        doc.save(`Recu_${sale.invoiceNumber || 'Facture'}_${sale.clientName || 'Client'}.pdf`);
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#0A192F]/90 backdrop-blur-md receipt-container">
            {/* Action Buttons (Hidden on Print) */}
            <div className="absolute top-6 right-6 flex gap-3 print:hidden">
                <button
                    onClick={onClose}
                    className="p-3 bg-white/10 hover:bg-white/20 text-white rounded-2xl transition-all"
                >
                    <X size={24} />
                </button>
            </div>

            {/* Receipt Content */}
            <div className="bg-white w-[400px] p-10 shadow-2xl rounded-sm print:shadow-none print:m-0 print:w-full receipt-content flex flex-col min-h-fit">
                {/* Header */}
                <div className="text-center border-b-2 border-black pb-6 mb-6">
                    <h1 className="text-2xl font-black uppercase text-black tracking-tighter">{displayBusinessName}</h1>
                    <div className="w-12 h-1 bg-black mx-auto mt-2 mb-4" />
                </div>

                {/* Meta Section - Symmetrical Badges */}
                <div className="flex justify-between items-center mb-8 gap-4">
                    <div className="flex flex-col items-start flex-1">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Client</span>
                        <div className="bg-black text-white px-4 py-2 rounded-lg animate-in fade-in slide-in-from-left-4 duration-500">
                            <span className="text-xl font-black uppercase tracking-tighter leading-none block">
                                {sale.clientName?.toUpperCase() || 'COMPTANT'}
                            </span>
                        </div>
                    </div>
                    <div className="flex flex-col items-end flex-initial">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Facture</span>
                        <div className="bg-black text-white px-4 py-2 rounded-lg animate-in fade-in slide-in-from-right-4 duration-500">
                            <span className="font-mono text-xl font-black uppercase tracking-tighter leading-none block">
                                {sale.invoiceNumber || 'PROVISOIRE'}
                            </span>
                        </div>
                        <span className="text-[9px] font-bold text-gray-400 uppercase mt-2">{dateStr}</span>
                    </div>
                </div>

                <div className="flex-grow space-y-4 mb-8">
                    <div className="border-b border-gray-200 pb-2 flex justify-between text-[10px] font-black text-gray-400 uppercase tracking-widest">
                        <span>Détails Articles</span>
                        <span>Total</span>
                    </div>
                    <div className="space-y-4">
                        {sale.items && sale.items.length > 0 ? (
                            sale.items.map((item, idx) => (
                                <div key={idx} className="flex justify-between items-start py-1">
                                    <div className="flex flex-col">
                                        <span className="font-black text-black text-sm leading-tight">{item.productName}</span>
                                        <span className="text-[10px] font-bold text-gray-500 uppercase italic">
                                            {item.quantity} {item.unite || 'Unité(s)'} x {item.price?.toFixed(2)}$
                                        </span>
                                    </div>
                                    <span className="font-black text-black text-sm whitespace-nowrap">{(item.quantity * (item.price || 0)).toFixed(2)}$</span>
                                </div>
                            ))
                        ) : (
                            <div className="flex justify-between items-start">
                                <div className="flex flex-col">
                                    <span className="font-black text-black text-sm">{sale.productName}</span>
                                    <span className="text-[10px] font-bold text-gray-500 uppercase italic">
                                        {sale.quantity} {sale.unite || 'Unité(s)'} x {sale.price?.toFixed(2)}$
                                    </span>
                                </div>
                                <span className="font-black text-black text-sm">{sale.total.toFixed(2)}$</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Total Section */}
                <div className="border-t-4 border-black pt-6 space-y-2 mb-8">
                    <div className="flex justify-between items-center text-gray-500 text-[10px] font-black uppercase tracking-widest">
                        <span>Total Facture</span>
                        <span>{sale.total.toFixed(2)}$</span>
                    </div>
                    <div className="flex justify-between items-center text-black font-black">
                        <div className="flex flex-col">
                            <span className="text-[10px] uppercase tracking-[0.2em] text-gray-500">Montant Versé</span>
                            <span className="px-2 py-0.5 bg-black text-white text-[8px] font-black rounded mt-1 uppercase w-fit inline-block">
                                {sale.amountRemaining > 0 ? 'Paiement Partiel' : 'Soldé'}
                            </span>
                        </div>
                        <span className="text-3xl tracking-tighter">{(sale.amountPaid || sale.total).toFixed(2)}$</span>
                    </div>
                    {sale.amountRemaining > 0 && (
                        <div className="flex justify-between items-center pt-2 border-t border-dashed border-gray-200">
                            <span className="text-[10px] font-black text-red-600 uppercase tracking-widest">Reste à Payer</span>
                            <span className="text-sm font-black text-red-600">{sale.amountRemaining.toFixed(2)}$</span>
                        </div>
                    )}
                </div>

                <div className="text-center mt-12 pt-8 border-t border-dashed border-gray-300">
                    {sale.soldBy && (
                        <p className="text-[7px] font-black text-black uppercase tracking-widest mb-1 italic">Vendu par: {sale.soldBy}</p>
                    )}
                    <p className="text-[10px] font-black text-black italic">Merci de votre confiance !</p>
                    <p className="text-[8px] font-mono text-gray-300 mt-2 uppercase tracking-widest">TRACE ID: {sale.id}</p>
                    <p className="text-[8px] font-bold text-gray-400 mt-1 uppercase tracking-[0.3em]">Propulsé par {displayBusinessName}</p>
                </div>

                <div className="mt-8 flex gap-4 print:hidden">
                    <button
                        onClick={downloadPDF}
                        disabled={!canPrint}
                        className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg disabled:opacity-50 disabled:grayscale"
                    >
                        <FileText size={20} />
                        Facture PDF
                    </button>
                    <button
                        onClick={() => window.print()}
                        disabled={!canPrint}
                        className="flex-1 bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-all active:scale-95 shadow-lg disabled:opacity-50 disabled:grayscale"
                    >
                        <Printer size={20} />
                        Imprimer
                    </button>
                </div>
            </div>

            {/* Print Styles */}
            <style jsx global>{`
                @media print {
                    body {
                        background: white !important;
                    }
                    /* Hide everything by default */
                    body * {
                        visibility: hidden !important;
                    }
                    /* Show only the receipt and its children */
                    .receipt-content, .receipt-content * {
                        visibility: visible !important;
                    }
                    .receipt-container {
                        position: absolute !important;
                        left: 0 !important;
                        top: 0 !important;
                        width: 100% !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        display: block !important;
                        visibility: visible !important;
                    }
                    .receipt-content {
                        box-shadow: none !important;
                        border: none !important;
                        width: 100% !important;
                        max-width: none !important;
                    }
                    .print\\:hidden {
                        display: none !important;
                    }
                }
            `}</style>
        </div>
    );
}
