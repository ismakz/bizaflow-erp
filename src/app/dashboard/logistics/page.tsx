'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { db, Product } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { useTranslation } from '@/lib/i18n-context';
import { Truck, Package, MapPin, AlertCircle, ArrowRight, CheckCircle2, Plus, X, Download } from 'lucide-react';
import { addToTransit, receiveFromTransit } from '@/lib/firebase';

export default function LogisticsPage() {
    const { user } = useAuth();
    const { t } = useTranslation();
    const [transitProducts, setTransitProducts] = useState<Product[]>([]);
    const [allProducts, setAllProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
    const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);

    // Form state
    const [selectedProductId, setSelectedProductId] = useState("");
    const [quantity, setQuantity] = useState("");
    const [supplier, setSupplier] = useState("Siège Social");

    // On-the-fly creation state
    const [isNewProduct, setIsNewProduct] = useState(false);
    const [newItemName, setNewItemName] = useState("");
    const [newItemNature, setNewItemNature] = useState<'matiere_premiere' | 'marchandise'>('marchandise');
    const [newItemPrice, setNewItemPrice] = useState("");
    const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bank' | 'credit'>('credit');

    // Form state (Reception)
    const [receivingProduct, setReceivingProduct] = useState<Product | null>(null);
    const [receiveQuantity, setReceiveQuantity] = useState("");

    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (!user) return;

        // Listen for transit products
        const qTransit = query(
            collection(db, "products"),
            where("merchantId", "==", user.uid),
            where("quantityInTransit", ">", 0)
        );

        const unsubTransit = onSnapshot(qTransit, (snapshot) => {
            const products: Product[] = [];
            snapshot.forEach((doc) => {
                products.push({ id: doc.id, ...doc.data() } as Product);
            });
            setTransitProducts(products);
            setLoading(false);
        });

        // Listen for all products for the entry form
        const qAll = query(
            collection(db, "products"),
            where("merchantId", "==", user.uid)
        );
        const unsubAll = onSnapshot(qAll, (snapshot) => {
            const products: Product[] = [];
            snapshot.forEach((doc) => {
                products.push({ id: doc.id, ...doc.data() } as Product);
            });
            setAllProducts(products);
        });

        return () => {
            unsubTransit();
            unsubAll();
        };
    }, [user]);

    const handleTransitEntry = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || (!selectedProductId && !isNewProduct) || !quantity || !supplier || !paymentMethod) {
            alert("Veuillez remplir tous les champs obligatoires (Produit, Quantité, Fournisseur et Mode de règlement).");
            return;
        }

        setIsSubmitting(true);
        try {
            await addToTransit(
                isNewProduct ? "new" : selectedProductId,
                parseFloat(quantity),
                user.uid,
                supplier,
                {
                    name: newItemName,
                    category: newItemNature,
                    purchasePrice: parseFloat(newItemPrice) || (allProducts.find(p => p.id === selectedProductId)?.purchasePrice || 0),
                    paymentMethod: paymentMethod
                }
            );
            setIsEntryModalOpen(false);
            setSelectedProductId("");
            setQuantity("");
            setSupplier("");
            setNewItemName("");
            setNewItemPrice("");
            setIsNewProduct(false);
            alert("Entrée en transit réussie !");
        } catch (error: any) {
            console.error("Transit entry error:", error);
            alert("Erreur : " + error.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleTransitReception = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !receivingProduct || !receiveQuantity) return;

        setIsSubmitting(true);
        try {
            await receiveFromTransit(user.uid, receivingProduct.id, parseFloat(receiveQuantity));
            setIsReceiveModalOpen(false);
            setReceivingProduct(null);
            setReceiveQuantity("");
            alert("Réception physique effectuée avec succès !");
        } catch (error: any) {
            console.error("Transit reception error:", error);
            alert("Erreur : " + error.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    const getTotalTransitValue = () => {
        return transitProducts.reduce((acc, p) => acc + ((p.quantityInTransit || 0) * (p.purchasePrice || 0)), 0);
    };

    return (
        <div className="space-y-6 animate-in fade-in duration-700">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-[#112240] p-6 rounded-3xl border border-blue-900/20 shadow-2xl relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl group-hover:bg-blue-500/10 transition-all duration-700"></div>
                <div className="relative z-10">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-blue-500/20 rounded-xl border border-blue-500/30">
                            <Truck className="text-blue-400" size={24} />
                        </div>
                        <h1 className="text-3xl font-black text-white tracking-tighter uppercase italic">{t('logistics')}</h1>
                    </div>
                    <p className="text-gray-400 text-sm font-bold uppercase tracking-widest flex items-center gap-2">
                        <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
                        Vue "Transit" - Stocks en cours de route (Camions)
                    </p>
                </div>
                <div className="bg-[#1D2D50] px-6 py-4 rounded-2xl border border-blue-900/30 flex flex-col items-end shadow-inner relative z-10">
                    <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Valeur Totale en Transit</span>
                    <span className="text-2xl font-black text-white">{getTotalTransitValue().toLocaleString()}$</span>
                </div>
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/20 shadow-xl flex items-center gap-4 hover:border-blue-500/30 transition-all">
                    <div className="p-3 bg-blue-500/10 rounded-2xl">
                        <Package className="text-blue-400" size={24} />
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Articles en Route</p>
                        <p className="text-xl font-black text-white">{transitProducts.length}</p>
                    </div>
                </div>
                <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/20 shadow-xl flex items-center gap-4 hover:border-orange-500/30 transition-all">
                    <div className="p-3 bg-orange-500/10 rounded-2xl">
                        <MapPin className="text-orange-400" size={24} />
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Compte OHADA Principal</p>
                        <p className="text-xl font-black text-white">38 - EN ROUTE</p>
                    </div>
                </div>
                <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/20 shadow-xl flex items-center gap-4 hover:border-green-500/30 transition-all">
                    <div className="p-3 bg-green-500/10 rounded-2xl">
                        <CheckCircle2 className="text-green-400" size={24} />
                    </div>
                    <div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Statut Flotte</p>
                        <p className="text-xl font-black text-white">OPÉRATIONNEL</p>
                    </div>
                </div>
            </div>

            {/* Transit List */}
            <div className="bg-[#112240] rounded-3xl border border-blue-900/20 shadow-2xl overflow-hidden">
                <div className="p-6 border-b border-blue-900/10 flex justify-between items-center bg-white/5">
                    <h2 className="text-lg font-black text-white uppercase tracking-tighter italic flex items-center gap-2">
                        <ArrowRight className="text-blue-500" size={20} />
                        Articles Actuellement dans les Camions
                    </h2>
                    <button
                        onClick={() => setIsEntryModalOpen(true)}
                        className="bg-[#FF8C00] hover:bg-orange-600 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-all active:scale-95 border border-orange-400/20"
                    >
                        <Plus size={14} />
                        Saisie En-Route (38)
                    </button>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-[#0A192F] text-gray-400 uppercase text-[9px] font-black tracking-[0.2em]">
                                <th className="px-6 py-4">Produit / Catégorie</th>
                                <th className="px-6 py-4">Compte OHADA</th>
                                <th className="px-6 py-4">Quantité en Transit</th>
                                <th className="px-6 py-4">Valeur Unitaire (Achat)</th>
                                <th className="px-6 py-4">Sous-Total</th>
                                <th className="px-6 py-4 text-center">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-900/10">
                            {loading ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500 font-bold uppercase tracking-widest animate-pulse">
                                        Chargement du flux logistique...
                                    </td>
                                </tr>
                            ) : transitProducts.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-20 text-center">
                                        <div className="flex flex-col items-center gap-4">
                                            <div className="w-16 h-16 bg-blue-500/5 rounded-full flex items-center justify-center border border-blue-500/10">
                                                <Truck className="text-gray-600" size={32} />
                                            </div>
                                            <p className="text-gray-500 font-black uppercase tracking-widest text-xs">Aucun article n'est actuellement en transit (Camions vides).</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                transitProducts.map((product) => {
                                    const accountCode =
                                        product.stockCategory === 'marchandise' ? '381' :
                                            product.stockCategory === 'matiere_premiere' ? '382' :
                                                product.stockCategory === 'emballage' ? '386' : '387';

                                    const accountLabel =
                                        accountCode === '381' ? 'Marchandises' :
                                            accountCode === '382' ? 'Mat. Premières' :
                                                accountCode === '386' ? 'Emballages' : 'Consignation';

                                    const value = (product.quantityInTransit || 0) * (product.purchasePrice || 0);

                                    return (
                                        <tr key={product.id} className="group hover:bg-blue-500/5 transition-all">
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 bg-[#0A192F] rounded-xl flex items-center justify-center font-black text-blue-400 border border-blue-900/30 shadow-lg">
                                                        {product.name.charAt(0)}
                                                    </div>
                                                    <div>
                                                        <p className="text-sm font-black text-white group-hover:text-blue-400 transition-colors uppercase italic">{product.name}</p>
                                                        <p className="text-[9px] font-black text-gray-500 uppercase tracking-widest mt-0.5">{product.stockCategory || 'Standard'}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex flex-col">
                                                    <span className="text-[10px] font-black text-[#FF8C00]">{accountCode}</span>
                                                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tight">{accountLabel}</span>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className="bg-blue-600/20 text-blue-400 px-3 py-1 rounded-lg text-xs font-black border border-blue-500/20">
                                                    {product.quantityInTransit} {product.unite || 'pcs'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-sm font-black text-gray-300">
                                                {(product.purchasePrice || 0).toLocaleString()}$
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className="text-sm font-black text-white">{value.toLocaleString()}$</span>
                                            </td>
                                            <td className="px-6 py-4 text-center">
                                                <button
                                                    onClick={() => {
                                                        setReceivingProduct(product);
                                                        setReceiveQuantity((product.quantityInTransit || 0).toString());
                                                        setIsReceiveModalOpen(true);
                                                    }}
                                                    className="p-2 bg-green-500/10 hover:bg-green-500/20 text-green-500 rounded-xl transition-all group/btn border border-green-500/20"
                                                    title="Réceptionner en magasin"
                                                >
                                                    <Download size={18} className="group-hover/btn:scale-110 transition-transform" />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Note Section */}
            <div className="bg-blue-900/10 border border-blue-500/20 p-4 rounded-2xl flex items-start gap-3">
                <AlertCircle className="text-blue-500 shrink-0 mt-0.5" size={18} />
                <p className="text-[10px] text-gray-400 font-bold leading-relaxed uppercase tracking-wide">
                    Note : Ces articles ont été sortis du stock principal (Compte 31/36) pour être mis en transit logistique.
                    Tant qu'ils ne sont pas vendus ou réceptionnés, ils restent valorisés au Bilan dans la ligne
                    <span className="text-blue-400 ml-1">"Stocks en cours de route (Camions)"</span>.
                </p>
            </div>

            {/* Entry Modal */}
            {isEntryModalOpen && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-300">
                    <div className="bg-[#112240] w-full max-w-md rounded-3xl border border-blue-900/30 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
                        <div className="p-6 border-b border-blue-900/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-orange-500/20 rounded-xl">
                                    <Truck className="text-orange-400" size={20} />
                                </div>
                                <h3 className="text-xl font-black text-white uppercase tracking-tighter italic">Saisie En-Route (38)</h3>
                            </div>
                            <button onClick={() => setIsEntryModalOpen(false)} className="text-gray-500 hover:text-white transition-colors">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleTransitEntry} className="p-6 space-y-4">
                            <div className="flex items-center justify-between bg-blue-500/5 p-3 rounded-xl border border-blue-500/10 mb-2">
                                <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Nouveau Produit ?</span>
                                <button
                                    type="button"
                                    onClick={() => setIsNewProduct(!isNewProduct)}
                                    className={`w-12 h-6 rounded-full transition-all relative ${isNewProduct ? 'bg-orange-500' : 'bg-gray-700'}`}
                                >
                                    <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${isNewProduct ? 'right-1' : 'left-1'}`}></div>
                                </button>
                            </div>

                            {!isNewProduct ? (
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Sélectionner le Produit</label>
                                    <select
                                        required
                                        value={selectedProductId}
                                        onChange={(e) => setSelectedProductId(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black focus:outline-none focus:ring-2 focus:ring-[#FF8C00]/50"
                                    >
                                        <option value="">Choisir un article...</option>
                                        {allProducts.map(p => (
                                            <option key={p.id} value={p.id}>{p.name} ({p.stockCategory || 'Standard'})</option>
                                        ))}
                                    </select>
                                </div>
                            ) : (
                                <div className="space-y-4 animate-in slide-in-from-top-2 duration-300">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Nom de l'article (Nouveau)</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Ex: Sac de Ciment 50kg"
                                            value={newItemName}
                                            onChange={(e) => setNewItemName(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black outline-none focus:border-orange-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Nature de l'article (Mandatoire OHADA)</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setNewItemNature('matiere_premiere')}
                                                className={`py-3 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all ${newItemNature === 'matiere_premiere' ? 'bg-blue-500 border-blue-400 text-white shadow-lg' : 'bg-[#0A192F] border-blue-900/30 text-gray-500'}`}
                                            >
                                                Matière Première (382)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setNewItemNature('marchandise')}
                                                className={`py-3 rounded-xl text-[9px] font-black uppercase tracking-widest border transition-all ${newItemNature === 'marchandise' ? 'bg-orange-500 border-orange-400 text-white shadow-lg' : 'bg-[#0A192F] border-blue-900/30 text-gray-500'}`}
                                            >
                                                Produit Fini (381)
                                            </button>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Valeur d'Achat Unitaire ($)</label>
                                        <input
                                            type="number"
                                            step="any"
                                            required
                                            placeholder="0.00"
                                            value={newItemPrice}
                                            onChange={(e) => setNewItemPrice(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black outline-none focus:border-orange-500"
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Quantité En-Route</label>
                                    <input
                                        type="number"
                                        step="any"
                                        required
                                        placeholder="0.00"
                                        value={quantity}
                                        onChange={(e) => setQuantity(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black focus:outline-none focus:ring-2 focus:ring-[#FF8C00]/50"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Fournisseur / Réf.</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Nom + Réf. Facture..."
                                        value={supplier}
                                        onChange={(e) => setSupplier(e.target.value)}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black focus:outline-none focus:ring-2 focus:ring-[#FF8C00]/50"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1.5 ml-1">Mode de Règlement (Mandatoire)</label>
                                <select
                                    required
                                    value={paymentMethod}
                                    onChange={(e) => setPaymentMethod(e.target.value as any)}
                                    className="w-full bg-[#0A192F] border border-blue-400/30 rounded-xl px-4 py-3 text-white text-xs font-black focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                                >
                                    <option value="cash">ESPECES (Caisse 571)</option>
                                    <option value="bank">BANQUE (521)</option>
                                    <option value="credit">A CREDIT (Dette Fournisseur 401)</option>
                                </select>
                            </div>

                            <div className="bg-orange-500/5 border border-orange-500/10 p-3 rounded-xl flex items-start gap-3">
                                <AlertCircle className="text-orange-500 shrink-0" size={16} />
                                <p className="text-[9px] text-gray-400 font-bold uppercase leading-tight">
                                    Cette saisie débitera le compte **38 (En Route)** et créditera le compte **401 (Fournisseurs)** sans impacter le stock physique instantanément.
                                </p>
                            </div>

                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="w-full bg-[#FF8C00] hover:bg-orange-600 disabled:opacity-50 text-white py-4 rounded-xl font-black uppercase tracking-[0.2em] transition-all transform active:scale-95 shadow-lg shadow-orange-900/20"
                            >
                                {isSubmitting ? "ENREGISTREMENT..." : "VALIDER L'ENTRÉE"}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Reception Modal */}
            {isReceiveModalOpen && receivingProduct && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-300">
                    <div className="bg-[#112240] w-full max-w-md rounded-3xl border border-blue-900/30 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
                        <div className="p-6 border-b border-blue-900/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-green-500/20 rounded-xl">
                                    <Download className="text-green-400" size={20} />
                                </div>
                                <h3 className="text-xl font-black text-white uppercase tracking-tighter italic">Réception en Stock</h3>
                            </div>
                            <button onClick={() => setIsReceiveModalOpen(false)} className="text-gray-500 hover:text-white transition-colors">
                                <X size={24} />
                            </button>
                        </div>

                        <form onSubmit={handleTransitReception} className="p-6 space-y-4">
                            <div className="bg-[#0A192F] p-4 rounded-2xl border border-blue-900/30">
                                <p className="text-[10px] font-black text-gray-500 uppercase mb-1">Produit à réceptionner</p>
                                <p className="text-sm font-black text-white uppercase italic">{receivingProduct.name}</p>
                                <p className="text-[9px] font-bold text-blue-400 uppercase mt-1">En Transit : {receivingProduct.quantityInTransit} {receivingProduct.unite || 'pcs'}</p>
                            </div>

                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1.5 ml-1">Quantité Réceptionnée</label>
                                <input
                                    type="number"
                                    step="any"
                                    required
                                    max={receivingProduct.quantityInTransit}
                                    placeholder="0.00"
                                    value={receiveQuantity}
                                    onChange={(e) => setReceiveQuantity(e.target.value)}
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black focus:outline-none focus:ring-2 focus:ring-green-500/50"
                                />
                            </div>

                            <div className="bg-green-500/5 border border-green-500/10 p-3 rounded-xl flex items-start gap-3">
                                <AlertCircle className="text-green-500 shrink-0" size={16} />
                                <p className="text-[9px] text-gray-400 font-bold uppercase leading-tight">
                                    Cette action créditera le compte **38 (En Route)** et débitera le compte **31/32/36 (Stock Physique)**. L'article redeviendra disponible pour la vente directe.
                                </p>
                            </div>

                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="w-full bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white py-4 rounded-xl font-black uppercase tracking-[0.2em] transition-all transform active:scale-95 shadow-lg shadow-green-900/20"
                            >
                                {isSubmitting ? "ENREGISTREMENT..." : "CONFIRMER L'ARRIVAGE"}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
