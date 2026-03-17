"use client";

import { X, TrendingUp, AlertCircle, ShoppingBag, Wallet, CreditCard } from "lucide-react";
import { Product } from "@/lib/firebase";

interface ClosingReportModalProps {
    onClose: () => void;
    stats: {
        ventesJour: number;
        cashJour: number;
        creditJour: number;
    };
    criticalProducts: Product[];
    topProducts?: { name: string, qty: number }[];
}

export default function ClosingReportModal({ onClose, stats, criticalProducts, topProducts }: ClosingReportModalProps) {
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#0A192F]/90 backdrop-blur-md">
            <div className="bg-[#112240] w-full max-w-lg rounded-[2.5rem] border border-blue-900/30 shadow-2xl overflow-hidden flex flex-col">
                {/* Header */}
                <div className="p-8 border-b border-blue-900/10 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-[#14B8A6]/10 rounded-2xl flex items-center justify-center border border-[#14B8A6]/20">
                            <TrendingUp className="text-[#14B8A6]" size={24} />
                        </div>
                        <div>
                            <h2 className="text-2xl font-black text-white tracking-tight">Rapport de Clôture</h2>
                            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Résumé de la journée</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-3 bg-white/5 hover:bg-white/10 text-white rounded-2xl transition-all"
                    >
                        <X size={24} />
                    </button>
                </div>

                <div className="p-8 space-y-8">
                    {/* Financial Summary */}
                    <div className="grid grid-cols-2 gap-4">
                        <div className="bg-[#0A192F] p-6 rounded-3xl border border-blue-900/20 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                                <Wallet size={64} className="text-green-500" />
                            </div>
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Ventes Cash</p>
                            <p className="text-2xl font-black text-green-500">{stats.cashJour.toFixed(2)}$</p>
                        </div>
                        <div className="bg-[#0A192F] p-6 rounded-3xl border border-blue-900/20 relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
                                <ShoppingBag size={64} className="text-red-500" />
                            </div>
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Ventes à Crédit</p>
                            <p className="text-2xl font-black text-red-500">{stats.creditJour.toFixed(2)}$</p>
                        </div>
                    </div>

                    {/* Total Daily Sales Banner */}
                    <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 rounded-3xl shadow-lg shadow-blue-900/20">
                        <div className="flex justify-between items-center text-white">
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-[0.3em] opacity-80">Total Ventes Jour</p>
                                <p className="text-3xl font-black tracking-tighter mt-1">{stats.ventesJour.toFixed(2)}$</p>
                            </div>
                            <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center backdrop-blur-md">
                                <TrendingUp size={24} className="text-white" />
                            </div>
                        </div>
                    </div>

                    {/* Top Products of the Day */}
                    {topProducts && topProducts.length > 0 && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between px-2">
                                <h3 className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                                    <CreditCard size={22} className="text-[#F59E0B]" />
                                    Top 3 Produits (Journée)
                                </h3>
                            </div>
                            <div className="bg-[#0A192F] rounded-3xl border border-blue-900/20 divide-y divide-blue-900/10 overflow-hidden">
                                {topProducts.slice(0, 3).map((p, idx) => (
                                    <div key={idx} className="p-4 flex justify-between items-center group hover:bg-white/5 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <span className="text-[10px] font-black text-[#FF8C00] bg-[#FF8C00]/10 w-6 h-6 flex items-center justify-center rounded-lg border border-[#FF8C00]/20">
                                                {idx + 1}
                                            </span>
                                            <p className="font-bold text-white text-sm">{p.name}</p>
                                        </div>
                                        <div className="bg-blue-500/10 px-3 py-1 rounded-lg border border-blue-500/20">
                                            <p className="text-xs font-black text-blue-400">{p.qty} vendus</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Critical Stock Alerts */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between px-2">
                            <h3 className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                                <AlertCircle size={14} className="text-red-500" />
                                Alertes Stock Critique
                            </h3>
                            <span className="text-[10px] font-black text-red-500 py-1 px-2 bg-red-500/10 rounded-lg">
                                Stock &lt; 5
                            </span>
                        </div>

                        <div className="bg-[#0A192F] rounded-3xl border border-blue-900/20 divide-y divide-blue-900/30 overflow-hidden max-h-48 overflow-y-auto scrollbar-thin scrollbar-thumb-blue-900/50">
                            {criticalProducts.length > 0 ? (
                                criticalProducts.map((p) => (
                                    <div key={p.id} className="p-4 flex justify-between items-center hover:bg-white/5 transition-colors">
                                        <div>
                                            <p className="font-bold text-white text-sm">{p.name}</p>
                                            <p className="text-[10px] text-gray-500 font-medium">{p.category || 'Général'}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm font-black text-red-500">{p.quantity} {p.unite || 'Unité(s)'}</p>
                                            <p className="text-[10px] text-gray-600 uppercase font-bold tracking-tighter">Restant</p>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="p-8 text-center">
                                    <p className="text-xs text-gray-500 italic">Aucune alerte de stock pour le moment.</p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Actions */}
                    <button
                        onClick={onClose}
                        className="w-full bg-white/5 hover:bg-white/10 text-white font-black py-4 rounded-2xl transition-all active:scale-95 border border-white/10"
                    >
                        Fermer le Rapport
                    </button>
                </div>
            </div>
        </div>
    );
}
