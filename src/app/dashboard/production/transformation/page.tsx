"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import {
    db,
    Asset,
    addAsset,
    RawMaterial,
    Product,
    recordProduction
} from "@/lib/firebase";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import {
    IterationCcw,
    Plus,
    HardDrive,
    Loader2,
    Calculator,
    Zap,
    Cpu,
    Check,
    X,
    Settings,
    ArrowRight,
    Package,
    AlertTriangle
} from "lucide-react";
import { useRouter } from "next/navigation";

export default function TransformationPage() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();

    const [assets, setAssets] = useState<Asset[]>([]);
    const [rawMaterials, setRawMaterials] = useState<RawMaterial[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [showAddModal, setShowAddModal] = useState(false);
    const [showProductionModal, setShowProductionModal] = useState(false);

    const [form, setForm] = useState({
        name: "",
        purchaseValue: 0,
        durationMonths: 60,
        purchaseDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'cash' as 'cash' | 'bank' | 'credit'
    });

    const [prodForm, setProdForm] = useState({
        materials: [] as { id: string; name: string; quantity: number; unitCost: number; unit: string }[],
        productId: "",
        productQtyProduced: 0,
        wasteWeight: 0,
        selectedMachineIds: [] as string[],
        additionalCharges: [] as { label: string; amount: number; paymentMethod: 'cash' | 'bank' | 'credit' }[]
    });

    useEffect(() => {
        if (!user) return;

        const qAssets = query(collection(db, "assets"), where("merchantId", "==", user.uid));
        const qRaw = query(collection(db, "raw_materials"), where("merchantId", "==", user.uid));
        const qProducts = query(collection(db, "products"), where("merchantId", "==", user.uid));

        const unsubAssets = onSnapshot(qAssets, (snap) => setAssets(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Asset))));
        const unsubRaw = onSnapshot(qRaw, (snap) => setRawMaterials(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as RawMaterial))));
        const unsubProd = onSnapshot(qProducts, (snap) => {
            setProducts(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product)));
            setLoading(false);
        });

        return () => {
            unsubAssets();
            unsubRaw();
            unsubProd();
        };
    }, [user]);

    const handleAdd = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        try {
            const { paymentMethod, ...assetData } = form;
            await addAsset({
                ...assetData,
                merchantId: user.uid
            }, paymentMethod);
            setShowAddModal(false);
            setForm({ name: "", purchaseValue: 0, durationMonths: 60, purchaseDate: new Date().toISOString().split('T')[0], paymentMethod: 'cash' });
        } catch (err) {
            console.error(err);
            alert("Erreur lors de l'ajout de l'équipement.");
        }
    };

    const addCharge = () => {
        setProdForm(prev => ({
            ...prev,
            additionalCharges: [...prev.additionalCharges, { label: "", amount: 0, paymentMethod: 'cash' }]
        }));
    };

    const updateCharge = (index: number, field: 'label' | 'amount' | 'paymentMethod', value: string | number) => {
        setProdForm(prev => {
            const newCharges = [...prev.additionalCharges];
            newCharges[index] = { ...newCharges[index], [field]: value } as any;
            return { ...prev, additionalCharges: newCharges };
        });
    };

    const removeCharge = (index: number) => {
        setProdForm(prev => ({
            ...prev,
            additionalCharges: prev.additionalCharges.filter((_, i) => i !== index)
        }));
    };

    const toggleMachine = (id: string) => {
        setProdForm(prev => {
            const current = prev.selectedMachineIds;
            if (current.includes(id)) {
                return { ...prev, selectedMachineIds: current.filter(m => m !== id) };
            } else {
                return { ...prev, selectedMachineIds: [...current, id] };
            }
        });
    };

    const toggleMaterialSelection = (material: RawMaterial) => {
        setProdForm(prev => {
            const exists = prev.materials.find(m => m.id === material.id);
            if (exists) {
                return { ...prev, materials: prev.materials.filter(m => m.id !== material.id) };
            } else {
                return {
                    ...prev,
                    materials: [...prev.materials, {
                        id: material.id!,
                        name: material.name,
                        quantity: 0,
                        unitCost: material.unitCost,
                        unit: material.unit
                    }]
                };
            }
        });
    };

    const updateMaterialQty = (id: string, qty: number) => {
        setProdForm(prev => ({
            ...prev,
            materials: prev.materials.map(m => m.id === id ? { ...m, quantity: qty } : m)
        }));
    };

    const handleProduction = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        if (prodForm.materials.length === 0) {
            alert("Veuillez sélectionner au moins une matière première.");
            return;
        }

        const prod = products.find(p => p.id === prodForm.productId);
        if (!prod) {
            alert("Veuillez sélectionner un produit fini.");
            return;
        }

        // Targeted Automation Logic
        const selectedAssets = assets.filter(a => prodForm.selectedMachineIds.includes(a.id!));
        const targetedAmortizationTotal = selectedAssets.reduce((sum, a) => sum + (a.purchaseValue / a.durationMonths), 0);
        const machineAmortizationShare = targetedAmortizationTotal / 100; // Simplified batch allocation

        const rawCostTotal = prodForm.materials.reduce((sum, m) => sum + (m.unitCost * m.quantity), 0);
        const totalInputQty = prodForm.materials.reduce((sum, m) => sum + m.quantity, 0);
        const avgUnitCost = totalInputQty > 0 ? rawCostTotal / totalInputQty : 0;
        const wasteCost = prodForm.wasteWeight * avgUnitCost;

        const totalProductionCost = rawCostTotal + machineAmortizationShare + additionalChargesTotal;

        try {
            await recordProduction({
                merchantId: user.uid,
                materials: prodForm.materials,
                productId: prod.id!,
                productName: prod.name,
                productQtyProduced: prodForm.productQtyProduced,
                wasteWeight: prodForm.wasteWeight,
                wasteCost: wasteCost,
                additionalCharges: prodForm.additionalCharges,
                machineAmortization: machineAmortizationShare,
                totalCost: totalProductionCost
            });
            setShowProductionModal(false);
            setProdForm({ materials: [], productId: "", productQtyProduced: 0, wasteWeight: 0, selectedMachineIds: [], additionalCharges: [] });
            alert("Production Multi-Matières enregistrée avec succès !");
        } catch (err: any) {
            console.error(err);
            alert(err.message || "Erreur de production.");
        }
    };

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-[#081221]">
                <Loader2 className="animate-spin text-blue-500" size={48} />
            </div>
        );
    }

    const previewTargetedAmort = assets
        .filter(a => prodForm.selectedMachineIds.includes(a.id!))
        .reduce((sum, a) => sum + (a.purchaseValue / a.durationMonths), 0);
    const additionalChargesTotal = prodForm.additionalCharges.reduce((sum, c) => sum + c.amount, 0);
    const rawCostPreview = prodForm.materials.reduce((sum, m) => sum + (m.unitCost * m.quantity), 0);
    const totalBatchCostPreview = rawCostPreview + (previewTargetedAmort / 100) + additionalChargesTotal;

    return (
        <div className="p-6 space-y-8 animate-in fade-in duration-700 bg-[#081221] min-h-screen">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div className="flex items-center gap-4">
                    <div className="p-4 bg-blue-500/10 rounded-2xl border border-blue-500/20">
                        <IterationCcw size={32} className="text-blue-500" />
                    </div>
                    <div>
                        <h1 className="text-3xl font-black text-white uppercase tracking-tighter">{t('transformation')}</h1>
                        <p className="text-gray-400 font-medium italic">Production Multi-Matières & Algorithme de Coût Ciblé</p>
                    </div>
                </div>

                <div className="flex gap-4">
                    <button
                        onClick={() => setShowProductionModal(true)}
                        className="bg-green-600 hover:bg-green-700 text-white font-black py-4 px-8 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-green-900/20 uppercase tracking-widest text-xs"
                    >
                        <Plus size={18} />
                        Lancer Production
                    </button>
                    <button
                        onClick={() => setShowAddModal(true)}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-black py-4 px-8 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-blue-900/20 uppercase tracking-widest text-xs"
                    >
                        <HardDrive size={18} />
                        Ajouter Machine
                    </button>
                </div>
            </div>

            {/* Assets Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-[#112240] rounded-[2.5rem] border border-blue-900/20 p-8 shadow-2xl h-full flex flex-col">
                    <div className="flex items-center gap-3 mb-8">
                        <Cpu className="text-blue-400" size={24} />
                        <h2 className="text-xl font-black text-white uppercase tracking-tighter">Parc Machine Actuel</h2>
                    </div>

                    <div className="space-y-4 flex-1">
                        {assets.map((asset) => (
                            <div key={asset.id} className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/20 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:border-blue-500/30 transition-all group">
                                <div className="flex items-center gap-4">
                                    <div className="w-12 h-12 bg-blue-500/10 rounded-xl flex items-center justify-center text-blue-400">
                                        <HardDrive size={24} />
                                    </div>
                                    <div>
                                        <p className="font-black text-white uppercase text-sm">{asset.name}</p>
                                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mt-1">Amortissement : {(asset.purchaseValue / asset.durationMonths).toFixed(2)}$ / mois</p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <p className="text-[9px] font-black text-gray-500 uppercase tracking-tighter italic">Acquisition le {asset.purchaseDate}</p>
                                </div>
                            </div>
                        ))}
                        {assets.length === 0 && (
                            <div className="flex flex-col items-center justify-center py-10 opacity-20">
                                <Settings size={48} className="text-gray-500 mb-2" />
                                <p className="text-gray-500 font-bold uppercase text-[10px]">Aucune machine enregistrée</p>
                            </div>
                        )}
                    </div>
                </div>

                <div className="bg-gradient-to-br from-[#112240] to-blue-900/10 rounded-[2.5rem] border border-blue-900/20 p-8 shadow-2xl h-full">
                    <div className="flex items-center gap-3 mb-8">
                        <Calculator className="text-[#FF8C00]" size={24} />
                        <h2 className="text-xl font-black text-white uppercase tracking-tighter">Comptabilité Industrielle</h2>
                    </div>
                    <div className="space-y-6">
                        <div className="p-6 bg-white/5 rounded-3xl border border-white/10">
                            <p className="text-xs text-gray-400 leading-relaxed font-medium">
                                Le système déduit automatiquement les stocks de chaque matière lors d'une production.
                                Le <span className="text-white font-bold">Coût de Revient</span> est calculé dynamiquement en incluant l'amortissement proratisé des machines sélectionnées et les charges libres.
                            </p>
                        </div>
                        <button
                            onClick={() => router.push("/dashboard/accounting/production")}
                            className="w-full bg-[#0A192F] hover:bg-white/5 border border-blue-900/30 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-all uppercase tracking-widest text-[10px]"
                        >
                            Voir Rapport de Rentabilité
                            <ArrowRight size={14} />
                        </button>
                    </div>
                </div>
            </div>

            {/* Production Modal */}
            {showProductionModal && (
                <div className="fixed inset-0 bg-black/90 backdrop-blur-xl z-[100] flex items-center justify-center p-4">
                    <div className="bg-[#112240] w-full max-w-xl rounded-[2rem] border border-blue-900/30 p-8 shadow-3xl relative animate-in zoom-in duration-300 max-h-[90vh] overflow-y-auto scrollbar-hide">
                        <div className="flex justify-between items-center mb-8">
                            <div className="flex items-center gap-3">
                                <div className="p-3 bg-green-500/10 rounded-xl text-green-500">
                                    <Plus size={24} />
                                </div>
                                <h2 className="text-2xl font-black text-white uppercase tracking-tighter">Nouvelle Production Multi-Matières</h2>
                            </div>
                            <button onClick={() => setShowProductionModal(false)} className="text-gray-500 hover:text-white transition-colors">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleProduction} className="space-y-8">
                            {/* 1. Machines */}
                            <div className="space-y-4">
                                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">1. Parc Machine à Imputer</label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {assets.map(a => (
                                        <label key={a.id} className={`flex items-center justify-between p-4 rounded-2xl border transition-all cursor-pointer group ${prodForm.selectedMachineIds.includes(a.id!) ? 'bg-blue-500/10 border-blue-500/30 text-blue-400 ring-2 ring-blue-500/20' : 'bg-[#0A192F] border-blue-900/30 text-gray-500'}`}>
                                            <div className="flex items-center gap-3">
                                                <input type="checkbox" className="hidden" checked={prodForm.selectedMachineIds.includes(a.id!)} onChange={() => toggleMachine(a.id!)} />
                                                <div className={`w-6 h-6 rounded-lg flex items-center justify-center border transition-all ${prodForm.selectedMachineIds.includes(a.id!) ? 'bg-blue-500 border-blue-500' : 'bg-transparent border-blue-900/50 group-hover:border-blue-500/50'}`}>
                                                    {prodForm.selectedMachineIds.includes(a.id!) && <Check size={16} className="text-white" />}
                                                </div>
                                                <span className="text-[11px] font-black uppercase">{a.name}</span>
                                            </div>
                                        </label>
                                    ))}
                                </div>
                            </div>

                            {/* 2. Ingrédients */}
                            <div className="space-y-4">
                                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">2. Ingrédients & Matières</label>
                                <div className="p-5 bg-[#0A192F] rounded-[1.5rem] border border-blue-900/30">
                                    <div className="flex flex-wrap gap-2 mb-6">
                                        {rawMaterials.map(r => (
                                            <button
                                                key={r.id} type="button" onClick={() => toggleMaterialSelection(r)}
                                                className={`px-4 py-2 rounded-full text-[9px] font-black border transition-all uppercase tracking-widest ${prodForm.materials.find(m => m.id === r.id) ? 'bg-green-500 text-white border-green-500 shadow-lg shadow-green-900/20' : 'bg-[#112240] border-blue-900/50 text-gray-400 hover:border-gray-500'}`}
                                            >
                                                {r.name}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="space-y-3">
                                        {prodForm.materials.map((m) => (
                                            <div key={m.id} className="flex items-center gap-4 bg-[#112240] p-4 rounded-2xl border border-blue-900/20 animate-in slide-in-from-bottom-2">
                                                <div className="flex-1">
                                                    <p className="text-xs font-black text-white uppercase">{m.name}</p>
                                                    <p className="text-[9px] text-gray-500 font-bold uppercase mt-0.5">Dispo: {rawMaterials.find(rm => rm.id === m.id)?.stockQty} {m.unit}</p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="number" step="0.01" placeholder="0.00"
                                                        className="w-24 bg-[#0A192F] border border-blue-900/50 rounded-xl p-2.5 text-xs text-center text-white font-black outline-none focus:border-green-500"
                                                        value={m.quantity || ""} onChange={e => updateMaterialQty(m.id, parseFloat(e.target.value) || 0)}
                                                    />
                                                    <span className="text-[10px] font-black text-gray-500 w-10 uppercase tracking-tighter">{m.unit}</span>
                                                </div>
                                                <button type="button" onClick={() => toggleMaterialSelection(rawMaterials.find(rm => rm.id === m.id)!)} className="text-red-500/30 hover:text-red-500 transition-colors">
                                                    <X size={16} />
                                                </button>
                                            </div>
                                        ))}
                                        {prodForm.materials.length === 0 && (
                                            <div className="flex flex-col items-center justify-center py-6 border border-dashed border-blue-900/30 rounded-2xl opacity-40">
                                                <Package size={24} className="text-gray-500 mb-2" />
                                                <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest text-center px-4">Sélectionnez les matières ci-dessus pour composer votre recette</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* 3. Charges Libres & Produit Fini */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-4">
                                    <div className="flex justify-between items-center ml-1">
                                        <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">3. Charges Libres</label>
                                        <button type="button" onClick={addCharge} className="text-[9px] font-black text-blue-400 bg-blue-400/10 px-3 py-1.5 rounded-lg hover:bg-blue-400/20 transition-all uppercase tracking-widest">+ Ajouter</button>
                                    </div>
                                    <div className="space-y-3 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
                                        {prodForm.additionalCharges.map((charge, idx) => (
                                            <div key={idx} className="space-y-2 p-3 bg-[#112240] rounded-xl border border-blue-900/20">
                                                <div className="flex gap-2">
                                                    <input
                                                        type="text" placeholder="Libellé"
                                                        className="flex-1 bg-[#0A192F] border border-blue-900/50 rounded-xl p-3 text-[11px] text-white font-bold outline-none"
                                                        value={charge.label} onChange={e => updateCharge(idx, 'label', e.target.value)}
                                                    />
                                                    <input
                                                        type="number" placeholder="$$"
                                                        className="w-20 bg-[#0A192F] border border-blue-900/50 rounded-xl p-3 text-[11px] text-white font-black text-center outline-none"
                                                        value={charge.amount || ""} onChange={e => updateCharge(idx, 'amount', parseFloat(e.target.value) || 0)}
                                                    />
                                                    <button type="button" onClick={() => removeCharge(idx)} className="text-red-500/40 hover:text-red-500"><X size={16} /></button>
                                                </div>
                                                <select
                                                    className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-2 text-[9px] text-white font-black uppercase tracking-widest outline-none"
                                                    value={charge.paymentMethod} onChange={e => updateCharge(idx, 'paymentMethod', e.target.value)}
                                                >
                                                    <option value="cash">ESPECES (571)</option>
                                                    <option value="bank">BANQUE (521)</option>
                                                    <option value="credit">A CREDIT (401)</option>
                                                </select>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-4">
                                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">4. Résultat Attendu</label>
                                    <div className="p-5 bg-blue-500/5 rounded-[1.5rem] border border-blue-500/10 space-y-4">
                                        <select
                                            required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-xs text-white font-bold outline-none focus:border-blue-500"
                                            value={prodForm.productId} onChange={e => setProdForm({ ...prodForm, productId: e.target.value })}
                                        >
                                            <option value="">Sélectionner Produit...</option>
                                            {products.map(p => (
                                                <option key={p.id} value={p.id}>{p.name}</option>
                                            ))}
                                        </select>
                                        <div className="relative">
                                            <input
                                                type="number" step="0.01" required
                                                className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-sm text-center text-white font-black outline-none focus:border-green-500"
                                                placeholder="Quantité Totale Produite"
                                                value={prodForm.productQtyProduced || ""}
                                                onChange={e => setProdForm({ ...prodForm, productQtyProduced: parseFloat(e.target.value) || 0 })}
                                            />
                                            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-green-500">
                                                <Package size={16} />
                                            </div>
                                        </div>
                                        <div className="relative">
                                            <input
                                                type="number" step="0.01"
                                                className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-sm text-center text-white font-black outline-none focus:border-red-500/50"
                                                placeholder="Quantité Déchet (kg)"
                                                value={prodForm.wasteWeight || ""}
                                                onChange={e => setProdForm({ ...prodForm, wasteWeight: parseFloat(e.target.value) || 0 })}
                                            />
                                            <div className="absolute left-4 top-1/2 -translate-y-1/2 text-red-400">
                                                <AlertTriangle size={16} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Recap */}
                            <div className="p-6 bg-gradient-to-r from-blue-900/20 to-green-900/10 rounded-[1.5rem] border border-blue-500/20">
                                <div className="p-4 bg-blue-900/10 rounded-2xl border border-blue-500/20">
                                    <div className="flex justify-between items-center mb-1 italic opacity-50">
                                        <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Coût Matières ({prodForm.materials.length})</p>
                                        <p className="text-[10px] font-black text-white">{rawCostPreview.toFixed(2)}$</p>
                                    </div>
                                    <div className="flex justify-between items-center mb-1">
                                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Amortissement Machines (Selected)</p>
                                        <p className="text-xs font-black text-blue-400">{(previewTargetedAmort / 100).toFixed(2)}$</p>
                                    </div>
                                    <div className="flex justify-between items-center mb-1">
                                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Charges Libres Total</p>
                                        <p className="text-xs font-black text-blue-400">{additionalChargesTotal.toFixed(2)}$</p>
                                    </div>
                                    <div className="flex justify-between items-center border-t border-blue-500/20 pt-2 mt-2">
                                        <p className="text-[11px] font-black text-white uppercase tracking-tighter">Budget Total de Production</p>
                                        <p className="text-2xl font-black text-green-400 drop-shadow-[0_0_10px_rgba(74,222,128,0.2)]">
                                            {totalBatchCostPreview.toFixed(2)}$
                                        </p>
                                    </div>
                                </div>
                                <button type="submit" className="w-full bg-green-600 hover:bg-green-500 text-white font-black py-5 rounded-[1.5rem] uppercase tracking-widest text-[11px] flex items-center justify-center gap-3 shadow-2xl shadow-green-900/40 transition-all active:scale-95">
                                    <Zap size={20} fill="currentColor" />
                                    Lancer la Production Multi-Matières
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Add Machine Modal */}
            {showAddModal && (
                <div className="fixed inset-0 bg-black/90 backdrop-blur-xl z-[100] flex items-center justify-center p-4">
                    <div className="bg-[#112240] w-full max-w-lg rounded-[2rem] border border-blue-900/30 p-8 shadow-3xl relative animate-in zoom-in duration-300">
                        <div className="flex justify-between items-center mb-8">
                            <div className="flex items-center gap-3">
                                <div className="p-3 bg-blue-500/10 rounded-xl text-blue-400">
                                    <HardDrive size={24} />
                                </div>
                                <h2 className="text-2xl font-black text-white uppercase tracking-tighter">Nouvelle Machine</h2>
                            </div>
                            <button onClick={() => setShowAddModal(false)} className="text-gray-500 hover:text-white">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleAdd} className="space-y-6">
                            <div>
                                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Désignation de l'équipement</label>
                                <input
                                    type="text" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl p-4 text-white font-bold outline-none focus:border-blue-500"
                                    placeholder="ex: Moulin Industriel A1" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Valeur ($)</label>
                                    <input
                                        type="number" step="0.01" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl p-4 text-white font-black outline-none focus:border-blue-500"
                                        value={form.purchaseValue} onChange={e => setForm({ ...form, purchaseValue: parseFloat(e.target.value) })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Amort. (Années)</label>
                                    <input
                                        type="number" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl p-4 text-white font-black outline-none focus:border-blue-500"
                                        value={Math.floor(form.durationMonths / 12)} onChange={e => setForm({ ...form, durationMonths: parseInt(e.target.value) * 12 })}
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Date d'Acquisition</label>
                                <input
                                    type="date" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl p-4 text-white font-black outline-none focus:border-blue-500"
                                    value={form.purchaseDate} onChange={e => setForm({ ...form, purchaseDate: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1 mb-2">Mode de Règlement</label>
                                <select
                                    required
                                    className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl p-4 text-white font-black outline-none focus:border-blue-500 appearance-none cursor-pointer"
                                    value={form.paymentMethod}
                                    onChange={e => setForm({ ...form, paymentMethod: e.target.value as any })}
                                >
                                    <option value="cash">ESPECES (Caisse 571)</option>
                                    <option value="bank">BANQUE (521)</option>
                                    <option value="credit">A CREDIT (Dette 401)</option>
                                </select>
                            </div>
                            <button type="submit" className="w-full bg-blue-600 hover:bg-blue-500 text-white font-black py-5 rounded-[1.5rem] uppercase tracking-widest text-[11px] shadow-2xl shadow-blue-900/40 transition-all active:scale-95">
                                Enregistrer la Machine
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
