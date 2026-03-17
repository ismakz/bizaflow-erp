"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import {
    db,
    RawMaterial,
    addRawMaterial,
    fetchRawMaterials,
    updateRawMaterial,
    deleteRawMaterial,
    recordIndustrialCharge,
    fetchStockBatches
} from "@/lib/firebase";
import StockDetailsModal from "@/components/dashboard/StockDetailsModal";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import {
    Package,
    Plus,
    Search,
    Filter,
    MoreVertical,
    TrendingUp,
    AlertCircle,
    Loader2,
    Database,
    Tag,
    Scale,
    Edit2,
    Edit3,
    Trash2,
    X,
    Check,
    ChevronDown
} from "lucide-react";

export default function RawMaterialsPage() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();

    const [materials, setMaterials] = useState<RawMaterial[]>([]);
    const [loading, setLoading] = useState(true);
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedMaterial, setSelectedMaterial] = useState<RawMaterial | null>(null);
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

    // Stock Details Modal state
    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [selectedItemForDetails, setSelectedItemForDetails] = useState<{ id: string, name: string } | null>(null);

    const [form, setForm] = useState({
        name: "",
        unit: "kg",
        purchasePrice: 0,
        logisticsCost: 0,
        unitCost: 0,
        stockQty: 0,
        provenance: "",
        paymentMethod: 'cash' as 'cash' | 'bank' | 'credit'
    });

    useEffect(() => {
        if (!user) return;

        const q = query(collection(db, "raw_materials"), where("merchantId", "==", user.uid));
        const unsub = onSnapshot(q, (snap) => {
            setMaterials(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RawMaterial)));
            setLoading(false);
        });

        return () => unsub();
    }, [user]);

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        try {
            await addRawMaterial({
                ...form,
                unitCost: form.purchasePrice + form.logisticsCost,
                merchantId: user.uid
            }, form.provenance || "Achat Direct");

            // Auto-Accounting Record
            await recordIndustrialCharge(
                user.uid,
                (form.purchasePrice + form.logisticsCost) * form.stockQty,
                `Entrée Stock: ${form.name}`,
                form.paymentMethod
            );

            setShowAddModal(false);
            setForm({ name: "", unit: "kg", purchasePrice: 0, logisticsCost: 0, unitCost: 0, stockQty: 0, provenance: "", paymentMethod: 'cash' });
        } catch (err) {
            console.error(err);
            alert("Erreur lors de l'ajout de la matière première.");
        }
    };

    const groupedMaterials = useMemo(() => {
        const groups: Record<string, {
            name: string;
            unit: string;
            totalStock: number;
            weightedAvgCost: number;
            batches: RawMaterial[];
        }> = {};

        materials.forEach(m => {
            if (!groups[m.name]) {
                groups[m.name] = {
                    name: m.name,
                    unit: m.unit,
                    totalStock: 0,
                    weightedAvgCost: 0,
                    batches: []
                };
            }
            groups[m.name].batches.push(m);
            groups[m.name].totalStock += m.stockQty;
        });

        Object.values(groups).forEach(g => {
            const totalValue = g.batches.reduce((sum, b) => sum + (b.stockQty * b.unitCost), 0);
            g.weightedAvgCost = g.totalStock > 0 ? totalValue / g.totalStock : g.batches[0].unitCost;
            g.batches.sort((a, b) => {
                const dateA = a.createdAt?.seconds || 0;
                const dateB = b.createdAt?.seconds || 0;
                return dateB - dateA; // Newest first
            });
        });

        return Object.values(groups).sort((a, b) => a.name.localeCompare(b.name));
    }, [materials]);

    const toggleGroup = (name: string) => {
        setExpandedGroups(prev => ({ ...prev, [name]: !prev[name] }));
    };

    const handleDeleteLot = async (id: string, name: string) => {
        if (!confirm(`Supprimer ce lot de ${name} ? cette action est irréversible.`)) return;
        try {
            await deleteRawMaterial(id);
        } catch (err) {
            console.error(err);
            alert("Erreur lors de la suppression du lot.");
        }
    };

    const handleEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedMaterial?.id) return;
        try {
            await updateRawMaterial(selectedMaterial.id, {
                ...form,
                unitCost: form.purchasePrice + form.logisticsCost
            });
            setShowEditModal(false);
            setSelectedMaterial(null);
            setForm({ name: "", unit: "kg", purchasePrice: 0, logisticsCost: 0, unitCost: 0, stockQty: 0, provenance: "", paymentMethod: 'cash' });
        } catch (err) {
            console.error(err);
            alert("Erreur lors de la modification.");
        }
    };

    const handleDelete = async (id: string) => {
        if (confirm("Êtes-vous sûr de vouloir supprimer ce lot de matière première ? Cette action est irréversible.")) {
            try {
                await deleteRawMaterial(id);
                alert("Lot supprimé avec succès.");
            } catch (err) {
                console.error(err);
                alert("Erreur lors de la suppression du lot.");
            }
        }
    };

    const openEditModal = (m: RawMaterial) => {
        setSelectedMaterial(m);
        setForm({
            name: m.name,
            unit: m.unit,
            purchasePrice: m.purchasePrice || m.unitCost, // Fallback for legacy data
            logisticsCost: m.logisticsCost || 0,
            unitCost: m.unitCost,
            stockQty: m.stockQty,
            provenance: (m as any).provenance || "",
            paymentMethod: (m as any).paymentMethod || 'cash'
        });
        setShowEditModal(true);
    };

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center">
                <Loader2 className="animate-spin text-[#FF8C00]" size={48} />
            </div>
        );
    }

    return (
        <div className="p-6 space-y-8 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div className="flex items-center gap-4">
                    <div className="p-4 bg-[#FF8C00]/10 rounded-2xl border border-[#FF8C00]/20">
                        <Package size={32} className="text-[#FF8C00]" />
                    </div>
                    <div>
                        <h1 className="text-3xl font-black text-white uppercase tracking-tighter">{t('raw_materials')}</h1>
                        <p className="text-gray-400 font-medium italic">Gestion du Stock de Production - PREMIDIS</p>
                    </div>
                </div>

                <button
                    onClick={() => {
                        setForm({ name: "", unit: "kg", purchasePrice: 0, logisticsCost: 0, unitCost: 0, stockQty: 0, provenance: "Siège Social", paymentMethod: 'cash' });
                        setShowAddModal(true);
                    }}
                    className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 px-8 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-orange-900/20 uppercase tracking-widest text-xs"
                >
                    <Plus size={18} />
                    Nouvelle Matière
                </button>
            </div>

            {/* Stats / Quick Info */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Total Références</p>
                    <p className="text-4xl font-black text-white">{groupedMaterials.length}</p>
                </div>
                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Valeur du Stock</p>
                    <p className="text-4xl font-black text-[#14B8A6]">
                        {groupedMaterials.reduce((sum, g) => sum + (g.weightedAvgCost * g.totalStock), 0).toFixed(2)}$
                    </p>
                    <p className="text-[9px] text-gray-500 mt-2 italic">Mise à jour en temps réel</p>
                </div>
                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Alertes Stock Bas</p>
                    <p className="text-4xl font-black text-orange-500">
                        {groupedMaterials.filter(g => g.totalStock < 10).length}
                    </p>
                </div>
            </div>

            {/* Inventory Table */}
            <div className="bg-[#112240] rounded-[2.5rem] border border-blue-900/20 overflow-hidden shadow-2xl">
                <div className="p-6 border-b border-blue-900/10 flex flex-col md:flex-row gap-4 justify-between items-center bg-blue-900/5">
                    <div className="relative w-full md:w-96">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
                        <input
                            type="text"
                            placeholder="Rechercher une matière..."
                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl py-3 pl-12 pr-4 text-white outline-none focus:border-[#FF8C00] transition-all"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="text-[10px] text-gray-500 uppercase font-black tracking-[0.2em] border-b border-blue-900/10 bg-[#0A192F]/40">
                                <th className="px-6 py-5">Désignation</th>
                                <th className="px-4 py-5">Unité</th>
                                <th className="px-4 py-5">Coût Unitaire Moyen ($)</th>
                                <th className="px-4 py-5">Stock Total</th>
                                <th className="px-4 py-5">Valeur Totale ($)</th>
                                <th className="px-4 py-5 text-right">Lots</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-900/10">
                            {groupedMaterials.map((group) => (
                                <React.Fragment key={group.name}>
                                    <tr
                                        onClick={() => toggleGroup(group.name)}
                                        className="hover:bg-white/5 transition-colors cursor-pointer group/row"
                                    >
                                        <td className="p-4 px-6">
                                            <div className="flex items-center gap-3">
                                                <div className={`p-1 rounded bg-blue-500/10 text-blue-400 transition-transform ${expandedGroups[group.name] ? 'rotate-180' : ''}`}>
                                                    <ChevronDown size={14} />
                                                </div>
                                                <span className="text-white font-black text-xs uppercase tracking-tight">{group.name}</span>
                                            </div>
                                        </td>
                                        <td className="p-4">
                                            <span className="text-blue-400 font-bold text-xs uppercase">{group.unit}</span>
                                        </td>
                                        <td className="p-4">
                                            <span className="text-[#FF8C00] font-black text-xs">{group.weightedAvgCost.toFixed(2)}$</span>
                                            <p className="text-[9px] text-gray-500 font-bold uppercase">Moy. Pondérée</p>
                                        </td>
                                        <td className="p-4">
                                            <span className={`text-xs font-black ${group.totalStock <= 10 ? 'text-red-500' : 'text-green-500'}`}>
                                                {group.totalStock.toLocaleString()} {group.unit}
                                            </span>
                                        </td>
                                        <td className="p-4">
                                            <span className="text-white font-black text-xs">{(group.totalStock * group.weightedAvgCost).toFixed(2)}$</span>
                                        </td>
                                        <td className="p-4 text-right">
                                            <div className="flex justify-end items-center gap-3">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSelectedItemForDetails({ id: group.batches[0].id!, name: group.name });
                                                        setIsDetailsModalOpen(true);
                                                    }}
                                                    className="p-2 hover:bg-blue-500/10 text-blue-400 rounded-lg transition-all"
                                                    title="Voir Traçabilité FIFO"
                                                >
                                                    <TrendingUp size={16} />
                                                </button>
                                                <span className="text-[10px] font-black text-blue-400/50 uppercase tracking-widest group-hover/row:text-blue-400 transition-colors">
                                                    {group.batches.length} Lot(s)
                                                </span>
                                            </div>
                                        </td>
                                    </tr>

                                    {expandedGroups[group.name] && group.batches.map((batch) => (
                                        <tr key={batch.id} className="bg-blue-900/5 border-l-2 border-l-[#FF8C00]/30 animate-in slide-in-from-left-2 duration-300">
                                            <td className="p-3 pl-12">
                                                <div className="flex flex-col">
                                                    <span className="text-gray-400 text-[10px] font-bold uppercase italic">
                                                        Entrée: {batch.createdAt?.seconds ? new Date(batch.createdAt.seconds * 1000).toLocaleDateString() : 'Date inconnue'}
                                                    </span>
                                                    <span className="text-[9px] text-gray-500 font-black tracking-tighter uppercase mt-1">LOT #{batch.id?.substring(0, 8)}</span>
                                                </div>
                                            </td>
                                            <td className="p-3">
                                                <span className="text-gray-500 text-[10px] font-bold">BATCH</span>
                                            </td>
                                            <td className="p-3">
                                                <div className="flex flex-col">
                                                    <span className="text-white font-bold text-[11px]">{batch.unitCost.toFixed(2)}$</span>
                                                    <span className="text-[8px] text-gray-500 font-black uppercase tracking-tighter">Achat: {batch.purchasePrice?.toFixed(2)}$ + Trans: {batch.logisticsCost?.toFixed(2)}$</span>
                                                </div>
                                            </td>
                                            <td className="p-3">
                                                <span className="text-white font-bold text-[11px]">{batch.stockQty.toLocaleString()}</span>
                                            </td>
                                            <td className="p-3">
                                                <span className="text-gray-400 font-bold text-[11px]">{(batch.stockQty * batch.unitCost).toFixed(2)}$</span>
                                            </td>
                                            <td className="p-4 text-right">
                                                <div className="flex justify-end items-center gap-2">
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setSelectedItemForDetails({ id: batch.id!, name: `${group.name} (Lot #${batch.id?.substring(0, 8)})` });
                                                            setIsDetailsModalOpen(true);
                                                        }}
                                                        className="p-2 hover:bg-white/5 text-blue-400 rounded-lg transition-all"
                                                        title="Détails Lot"
                                                    >
                                                        <TrendingUp size={14} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            openEditModal(batch);
                                                        }}
                                                        className="p-2 hover:bg-[#FF8C00]/10 text-gray-400 hover:text-[#FF8C00] rounded-lg transition-all"
                                                        title="Modifier ce lot"
                                                    >
                                                        <Edit2 size={14} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            if (confirm('Supprimer ce lot ?')) handleDelete(batch.id!);
                                                        }}
                                                        className="p-2 hover:bg-red-500/10 text-gray-400 hover:text-red-500 rounded-lg transition-all"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </React.Fragment>
                            ))}
                            {groupedMaterials.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="p-12 text-center text-gray-500 text-xs font-black italic uppercase tracking-widest">
                                        Aucune matière première en stock
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                    {groupedMaterials.length === 0 && (
                        <div className="p-20 text-center">
                            <Database size={48} className="text-gray-700 mx-auto mb-4 opacity-20" />
                            <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">Aucune matière trouvée</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Add/Edit Modal */}
            {(showAddModal || showEditModal) && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
                    <div className="bg-[#112240] w-full max-w-lg rounded-3xl border border-blue-900/30 p-8 shadow-2xl relative animate-in zoom-in duration-300">
                        <div className="flex items-center justify-between mb-6">
                            <div className="flex items-center gap-3">
                                <div className="p-3 bg-[#FF8C00]/10 rounded-xl">
                                    {showEditModal ? <Edit3 className="text-[#FF8C00]" size={20} /> : <Tag className="text-[#FF8C00]" size={20} />}
                                </div>
                                <h2 className="text-2xl font-black text-white uppercase tracking-tighter">
                                    {showEditModal ? "Modifier la Matière" : "Ajouter une Matière"}
                                </h2>
                            </div>
                            <button onClick={() => { setShowAddModal(false); setShowEditModal(false); }} className="text-gray-500 hover:text-white transition-colors">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={showEditModal ? handleEdit : handleAdd} className="space-y-4">
                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Désignation</label>
                                <input
                                    type="text" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00]"
                                    placeholder="Farine de Blé, Huile, etc." value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Unité (kg, L, sac)</label>
                                    <input
                                        type="text" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00]"
                                        placeholder="kg" value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Fournisseur / Provenance</label>
                                    <input
                                        type="text" className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00]"
                                        placeholder="ex: Ferme Kibuye, Import Burundi, etc." value={form.provenance} onChange={e => setForm({ ...form, provenance: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Prix d'Achat ($)</label>
                                    <input
                                        type="number" step="0.01" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00]"
                                        value={form.purchasePrice || ""} onChange={e => setForm({ ...form, purchasePrice: parseFloat(e.target.value) || 0, unitCost: (parseFloat(e.target.value) || 0) + form.logisticsCost })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Transport / Logistique ($)</label>
                                    <input
                                        type="number" step="0.01" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00]"
                                        value={form.logisticsCost || ""} onChange={e => setForm({ ...form, logisticsCost: parseFloat(e.target.value) || 0, unitCost: form.purchasePrice + (parseFloat(e.target.value) || 0) })}
                                    />
                                </div>
                            </div>
                            <div className="p-4 bg-orange-500/5 border border-orange-500/10 rounded-2xl flex justify-between items-center px-4">
                                <span className="text-[10px] font-black text-orange-500 uppercase tracking-widest">Coût de Revient Unitaire Réel :</span>
                                <span className="text-lg font-black text-orange-500">{(form.purchasePrice + form.logisticsCost).toFixed(2)}$</span>
                            </div>
                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">
                                    {showEditModal ? "Stock Restant (Correction)" : "Stock Initial"}
                                </label>
                                <input
                                    type="number" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00]"
                                    value={form.stockQty || ""} onChange={e => setForm({ ...form, stockQty: parseFloat(e.target.value) || 0 })}
                                />
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Mode de Règlement (Obligatoire)</label>
                                <select
                                    required
                                    className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white outline-none focus:border-[#FF8C00] font-black uppercase text-xs"
                                    value={form.paymentMethod}
                                    onChange={e => setForm({ ...form, paymentMethod: e.target.value as any })}
                                >
                                    <option value="cash">ESPECES / CAISSE (571)</option>
                                    <option value="bank">VIREMENT / BANQUE (521)</option>
                                    <option value="credit">A CREDIT / DETTE (401)</option>
                                </select>
                            </div>
                            {showEditModal && (
                                <p className="text-[9px] text-gray-400 mt-1 italic font-medium px-1">
                                    Note: Cette correction impactera immédiatement la valeur totale de votre inventaire.
                                </p>
                            )}
                            <div className="flex gap-4 mt-8">
                                <button
                                    type="button"
                                    onClick={() => { setShowAddModal(false); setShowEditModal(false); }}
                                    className="flex-1 bg-white/5 hover:bg-white/10 text-white font-black py-4 rounded-2xl uppercase tracking-widest text-xs transition-all"
                                >
                                    Annuler
                                </button>
                                <button
                                    type="submit"
                                    className="flex-1 bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 rounded-2xl uppercase tracking-widest text-xs transition-all flex items-center justify-center gap-2"
                                >
                                    <Check size={16} />
                                    {showEditModal ? "Mettre à jour" : "Enregistrer"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Stock Traceability Modal */}
            {isDetailsModalOpen && selectedItemForDetails && (
                <StockDetailsModal
                    isOpen={isDetailsModalOpen}
                    productId={selectedItemForDetails.id}
                    productName={selectedItemForDetails.name}
                    type="raw_material"
                    onClose={() => setIsDetailsModalOpen(false)}
                />
            )}
        </div>
    );
}
