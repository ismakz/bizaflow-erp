"use client";

import { useEffect, useState } from "react";
import { StockBatch, fetchStockBatches } from "@/lib/firebase";
import { X, Calendar, MapPin, Tag, Package, Box, Clock, TrendingUp } from "lucide-react";
import { useTranslation } from "@/lib/i18n-context";

interface StockDetailsModalProps {
    productId: string;
    productName: string;
    type?: 'product' | 'raw_material';
    isOpen: boolean;
    onClose: () => void;
}

export default function StockDetailsModal({ productId, productName, type = 'product', isOpen, onClose }: StockDetailsModalProps) {
    const { t } = useTranslation();
    const [batches, setBatches] = useState<StockBatch[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (isOpen && productId) {
            loadBatches();
        }
    }, [isOpen, productId]);

    const loadBatches = async () => {
        setLoading(true);
        try {
            const data = await fetchStockBatches(productId, type);
            setBatches(data);
        } catch (err) {
            console.error("Error fetching batches:", err);
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    const totalQty = batches.reduce((sum, b) => sum + b.quantity, 0);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#0A192F]/95 backdrop-blur-xl">
            <div className="bg-[#112240] w-full max-w-2xl rounded-[2.5rem] border border-blue-900/30 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                {/* Header */}
                <div className="p-8 border-b border-blue-900/20 bg-[#0A192F]/50">
                    <div className="flex justify-between items-start">
                        <div>
                            <div className="flex items-center gap-2 mb-2">
                                <span className="text-[10px] font-black bg-[#FF8C00]/10 text-[#FF8C00] px-2 py-1 rounded-md uppercase tracking-widest border border-[#FF8C00]/20">
                                    Traçabilité Lot
                                </span>
                                <span className="text-[10px] font-black bg-blue-500/10 text-blue-400 px-2 py-1 rounded-md uppercase tracking-widest border border-blue-500/10">
                                    FIFO / PEPS
                                </span>
                            </div>
                            <h2 className="text-2xl font-black text-white italic uppercase tracking-tighter flex items-center gap-3">
                                <Box className="text-[#FF8C00]" size={24} />
                                {productName}
                            </h2>
                            <p className="text-gray-500 text-xs font-medium mt-1">Détails des arrivages et provenance du stock physique</p>
                        </div>
                        <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-full transition-colors text-gray-500 hover:text-white">
                            <X size={24} />
                        </button>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-8">
                        <div className="bg-[#0A192F] p-4 rounded-2xl border border-blue-900/20">
                            <p className="text-[8px] font-black uppercase tracking-widest text-gray-500 mb-1">Stock Total</p>
                            <p className="text-xl font-black text-[#FF8C00]">{totalQty.toLocaleString()}</p>
                        </div>
                        <div className="bg-[#0A192F] p-4 rounded-2xl border border-blue-900/20">
                            <p className="text-[8px] font-black uppercase tracking-widest text-gray-500 mb-1">Lots Actifs</p>
                            <p className="text-xl font-black text-blue-400">{batches.filter(b => b.quantity > 0).length}</p>
                        </div>
                        <div className="bg-[#0A192F] p-4 rounded-2xl border border-blue-900/20 hidden md:block">
                            <p className="text-[8px] font-black uppercase tracking-widest text-gray-500 mb-1">Dernier Arrivage</p>
                            <p className="text-xl font-black text-green-500">
                                {batches.length > 0 ? new Date(batches[0].timestamp.toDate()).toLocaleDateString() : 'N/A'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-4">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-4">
                            <div className="w-10 h-10 border-4 border-[#FF8C00] border-t-transparent rounded-full animate-spin" />
                            <p className="text-sm font-black text-gray-500 uppercase tracking-widest animate-pulse">Chargement des lots...</p>
                        </div>
                    ) : batches.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-4 opacity-50">
                            <Package size={48} className="text-gray-600" />
                            <p className="text-sm font-black text-gray-400 uppercase tracking-widest italic">Aucun lot enregistré (Stock Hérité)</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {batches.map((batch, idx) => (
                                <div
                                    key={batch.id}
                                    className={`relative bg-[#0A192F] p-5 rounded-3xl border transition-all ${batch.quantity <= 0 ? 'opacity-50 grayscale border-transparent' : 'border-blue-900/10 hover:border-[#FF8C00]/30 hover:bg-[#0A192F]/80'}`}
                                >
                                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                        <div className="space-y-2">
                                            <div className="flex items-center gap-3">
                                                <div className="bg-blue-500/10 p-2 rounded-xl text-blue-400">
                                                    <Clock size={16} />
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">
                                                        Arrivage #{batch.id?.slice(0, 6)}
                                                    </p>
                                                    <p className="text-white font-bold">
                                                        {new Date(batch.timestamp.toDate()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-3">
                                                <div className="bg-[#FF8C00]/10 p-2 rounded-xl text-[#FF8C00]">
                                                    <MapPin size={16} />
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Provenance</p>
                                                    <p className="text-gray-300 font-bold text-xs">{batch.provenance || 'Non spécifiée'}</p>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-8 bg-[#112240] p-4 rounded-2xl border border-blue-900/20 w-full md:w-auto">
                                            <div className="text-center">
                                                <p className="text-[8px] font-black text-gray-500 uppercase tracking-widest mb-1">Restant</p>
                                                <p className={`text-xl font-black ${batch.quantity > 0 ? 'text-green-500' : 'text-gray-600'}`}>
                                                    {batch.quantity.toLocaleString()}
                                                </p>
                                            </div>
                                            <div className="h-8 w-[1px] bg-blue-900/30" />
                                            <div className="text-center">
                                                <p className="text-[8px] font-black text-gray-500 uppercase tracking-widest mb-1">Initial</p>
                                                <p className="text-xl font-black text-blue-400/50">
                                                    {batch.initialQuantity.toLocaleString()}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Progress Bar */}
                                    {batch.quantity > 0 && (
                                        <div className="mt-4 h-1 bg-blue-900/30 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-gradient-to-r from-blue-500 to-[#FF8C00] transition-all duration-500"
                                                style={{ width: `${(batch.quantity / batch.initialQuantity) * 100}%` }}
                                            />
                                        </div>
                                    )}

                                    {/* FIFO Badge for oldest non-empty lot */}
                                    {idx === batches.filter(b => b.quantity > 0).length - 1 && batch.quantity > 0 && (
                                        <div className="absolute -top-2 -right-2 bg-[#FF8C00] text-white text-[8px] font-black px-2 py-1 rounded-full shadow-lg transform rotate-12">
                                            PROCHAIN À SORTIR (FIFO)
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-8 border-t border-blue-900/20 bg-[#0A192F]/50 flex justify-between items-center text-[10px] font-bold text-gray-600 uppercase tracking-widest">
                    <div className="flex items-center gap-2">
                        <TrendingUp size={12} className="text-[#FF8C00]" />
                        Valorisation: FIFO (Premier Entré, Premier Sorti)
                    </div>
                    <div>
                        © {new Date().getFullYear()} BIZAFLOW ERP
                    </div>
                </div>
            </div>
        </div>
    );
}
