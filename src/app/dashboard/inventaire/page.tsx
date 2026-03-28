"use client";

import { useEffect, useState } from "react";
import { auth, db, UserProfile, fetchMerchantProducts, upsertProduct, deleteProduct, Product, fetchBranches, Branch, getMerchantPlan } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import Sidebar from "@/components/layout/sidebar";
import { Package, Plus, Search, AlertCircle, TrendingDown, TrendingUp, ArrowLeft, Loader2, Edit2, Trash2, Box, AlertTriangle, Truck, X as XIcon } from "lucide-react";
import { shipToConsignment } from "@/lib/firebase";
import Link from "next/link";
import { useTranslation } from "@/lib/i18n-context";
import StockDetailsModal from "@/components/dashboard/StockDetailsModal";

export default function InventoryPage() {
    const { t } = useTranslation();
    const [user, setUser] = useState<UserProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [products, setProducts] = useState<Product[]>([]);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [branches, setBranches] = useState<Branch[]>([]);
    const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>("all");

    // Form state
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const isSupermarket = user ? (getMerchantPlan(user) === 'supermarket' || user.businessType === 'supermarket') : false;

    const [formData, setFormData] = useState({
        name: "",
        barcode: "",
        aisle: "",
        type: "article" as "article" | "service",
        price: "",
        purchasePrice: "",
        transportFees: "",
        quantity: "",
        initialQuantity: "",
        unite: "Pièce",
        alertLevel: "5",
        branchId: "", // Default to Main
        stockCategory: "marchandise" as "marchandise" | "matiere_premiere" | "produit_fini" | "emballage"
    });

    // Consignment state
    const [isShipmentModalOpen, setIsShipmentModalOpen] = useState(false);
    const [selectedProductForShipment, setSelectedProductForShipment] = useState<Product | null>(null);
    const [shipmentData, setShipmentData] = useState({ quantity: "", destination: "" });
    const [isShipping, setIsShipping] = useState(false);

    // Stock Details state
    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [selectedProductForDetails, setSelectedProductForDetails] = useState<{ id: string, name: string } | null>(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
            if (firebaseUser) {
                const docRef = doc(db, "users", firebaseUser.uid);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const profile = docSnap.data() as UserProfile;
                    if (profile.role !== 'merchant') {
                        window.location.href = "/dashboard";
                        return;
                    }
                    setUser(profile);
                    await loadProducts(profile.uid);
                    await loadBranches(profile.uid);
                }
            } else {
                window.location.href = "/register";
            }
            setLoading(false);
        });
        return () => unsubscribe();
    }, []);

    const loadProducts = async (uid: string) => {
        const data = await fetchMerchantProducts(uid);
        setProducts(data);
    };

    const loadBranches = async (uid: string) => {
        const data = await fetchBranches(uid);
        setBranches(data);
    };

    const handleSaveProduct = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        try {
            await upsertProduct({
                id: editingProduct?.id || "",
                merchantId: user.uid,
                name: formData.name,
                barcode: formData.barcode || "",
                aisle: formData.aisle || undefined,
                type: formData.type,
                price: parseFloat(formData.price),
                purchasePrice: parseFloat(formData.purchasePrice || "0"),
                transportFees: parseFloat(formData.transportFees || "0"),
                initialQuantity: formData.type === 'service' ? 1 : parseInt(formData.initialQuantity || formData.quantity || "1"),
                quantity: formData.type === 'service' ? 999999 : parseInt(formData.quantity),
                unite: formData.unite,
                alertLevel: formData.type === 'service' ? 0 : parseInt(formData.alertLevel),
                branchId: formData.branchId || "",
                stockCategory: formData.stockCategory
            });
            await loadProducts(user.uid);
            setIsAddModalOpen(false);
            setEditingProduct(null);
            setFormData({ name: "", barcode: "", aisle: "", type: "article", price: "", purchasePrice: "", transportFees: "", quantity: "", initialQuantity: "", unite: "Pièce", alertLevel: "5", branchId: "", stockCategory: "marchandise" });
        } catch (err) {
            console.error("Save error:", err);
            alert(t('error'));
        }
    };

    const handleDeleteProduct = async (productId: string) => {
        if (!confirm("Voulez-vous vraiment supprimer cet article du stock ?")) return;
        try {
            await deleteProduct(productId);
            if (user) await loadProducts(user.uid);
        } catch (err) {
            console.error("Delete error:", err);
            alert(t('error'));
        }
    };

    const editProduct = (p: Product) => {
        setEditingProduct(p);
        setFormData({
            name: p.name,
            barcode: p.barcode || "",
            aisle: p.aisle || "",
            type: p.type || 'article',
            price: p.price.toString(),
            purchasePrice: (p.purchasePrice || 0).toString(),
            transportFees: (p.transportFees || 0).toString(),
            quantity: p.quantity.toString(),
            initialQuantity: (p.initialQuantity || p.quantity || 1).toString(),
            unite: p.unite || "Pièce",
            alertLevel: (p.alertLevel || 5).toString(),
            branchId: p.branchId || "",
            stockCategory: (p.stockCategory as any) || 'marchandise'
        });
        setIsAddModalOpen(true);
    };

    if (loading) return (
        <div className="flex h-screen bg-[#0A192F] items-center justify-center">
            <Loader2 className="animate-spin text-[#FF8C00]" size={40} />
        </div>
    );

    const filteredProducts = products.filter(p => {
        const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
        // Enforce branch isolation for agents
        const agentBranchId = user?.branchId || "";
        const isAgent = user?.role === 'agent';

        const matchesBranch = isAgent
            ? (p.branchId || "") === agentBranchId
            : (selectedBranchFilter === "all" || (p.branchId || "") === selectedBranchFilter);

        return matchesSearch && matchesBranch;
    });

    const isReadOnly = user?.role === 'agent';

    return (
        <div className="flex h-screen bg-[#0A192F] text-white overflow-hidden">
            <Sidebar />

            <main className="flex-1 overflow-y-auto p-4 md:p-8">
                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                    <div>
                        <Link href="/dashboard" className="flex items-center gap-2 text-gray-500 hover:text-[#FF8C00] transition-colors mb-4 text-sm font-bold group">
                            <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
                            {t('back')}
                        </Link>
                        <h1 className="text-3xl font-black flex items-center gap-3 italic">
                            <Package className="text-[#FF8C00]" size={28} />
                            {t('manage_stock')}
                        </h1>
                        <p className="text-gray-400 mt-1 font-medium">{t('inventory_real_time_desc')}</p>
                    </div>

                    {user?.role === 'merchant' && (
                        <button
                            onClick={() => {
                                setEditingProduct(null);
                                setFormData({ name: "", barcode: "", aisle: "", type: "article", price: "", purchasePrice: "", transportFees: "", quantity: "", initialQuantity: "", unite: "Pièce", alertLevel: "5", branchId: selectedBranchFilter === "all" ? "" : selectedBranchFilter, stockCategory: "marchandise" });
                                setIsAddModalOpen(true);
                            }}
                            className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black px-6 py-3 rounded-2xl transition-all transform active:scale-95 shadow-lg flex items-center gap-2"
                        >
                            <Plus size={20} />
                            {t('add_product_service')}
                        </button>
                    )}
                </div>

                {/* Filters & Actions */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
                    <div className="md:col-span-3 bg-[#112240] p-4 rounded-xl border border-blue-900/30 flex items-center gap-4">
                        <Search className="text-gray-500" size={20} />
                        <input
                            type="text"
                            placeholder={t('search_ref_placeholder')}
                            className="bg-transparent border-none outline-none flex-1 text-white font-bold"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        <div className="h-8 w-[1px] bg-blue-900/20" />
                        <select
                            disabled={isReadOnly}
                            className="bg-transparent border-none outline-none text-xs font-black uppercase text-[#FF8C00] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            value={isReadOnly ? (user?.branchId || "") : selectedBranchFilter}
                            onChange={(e) => setSelectedBranchFilter(e.target.value)}
                        >
                            {!isReadOnly && <option value="all">{t('all_branches')}</option>}
                            <option value="">{t('main_office')}</option>
                            {branches.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                    </div>
                    {user?.role === 'merchant' && (
                        <div className="bg-[#112240] p-4 rounded-xl border border-orange-500/20 flex items-center justify-between">
                            <span className="text-[10px] text-gray-500 font-black uppercase tracking-tighter">{t('emergency_threshold')}</span>
                            <div className="flex items-center gap-2 text-red-500">
                                <AlertCircle size={16} />
                                <span className="font-bold">{products.filter(p => p.quantity <= (p.alertLevel || 5)).length}</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Responsive Product List */}
                <div className="bg-[#112240] rounded-[2rem] md:rounded-3xl border border-blue-900/30 shadow-2xl overflow-hidden">
                    {/* Desktop Table Header (Hidden on Mobile) */}
                    <table className="w-full text-left hidden md:table">
                        <thead className="bg-[#0A192F]/50 border-b border-blue-900/20">
                            <tr className="text-[10px] text-gray-500 uppercase font-black tracking-widest">
                                <th className="px-6 py-5">{t('product_th')}</th>
                                <th className="px-6 py-5">{t('action_price_th')}</th>
                                <th className="px-6 py-5">{t('stock_th')}</th>
                                {!isReadOnly && <th className="px-6 py-5 text-right">{t('actions_th')}</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-blue-900/10">
                            {filteredProducts.map((product) => (
                                <tr key={product.id} className="hover:bg-white/5 transition-colors group">
                                    <td className="px-6 py-5">
                                        <p className="font-bold text-white group-hover:text-[#FF8C00] transition-colors">{product.name}</p>
                                        <div className="flex items-center gap-2 mt-1">
                                            <p className="text-[10px] text-gray-500 uppercase font-bold tracking-widest">REF-{product.id.substring(0, 6)}</p>
                                            <span className="text-[8px] bg-blue-500/10 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/10 uppercase font-black">
                                                {product.branchId ? (branches.find(b => b.id === product.branchId)?.name || t('branch_badge')) : t('headquarters_badge')}
                                            </span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-5">
                                        <p className="text-xl font-black text-white">{product.price.toFixed(2)}$</p>
                                    </td>
                                    <td className="px-6 py-5">
                                        <div className="flex items-center gap-3">
                                            <div
                                                className="flex flex-col cursor-pointer group/stock"
                                                onClick={() => {
                                                    setSelectedProductForDetails({ id: product.id, name: product.name });
                                                    setIsDetailsModalOpen(true);
                                                }}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <span className={`text-xl font-black ${product.type === 'service' ? 'text-blue-400' : (product.quantity <= (product.alertLevel || 5) ? 'text-red-500 animate-pulse' : 'text-green-500')}`}>
                                                        {product.type === 'service' ? '∞' : product.quantity}
                                                    </span>
                                                    {product.type === 'article' && product.quantity <= (product.alertLevel || 5) && (
                                                        <AlertTriangle size={14} className="text-red-500 animate-bounce" />
                                                    )}
                                                    <div className="opacity-0 group-hover/stock:opacity-100 transition-opacity">
                                                        <TrendingUp size={14} className="text-[#FF8C00]" />
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-1 text-[9px] font-black uppercase text-gray-500 tracking-widest mt-0.5">
                                                    <Box size={10} className="text-[#FF8C00]/50" />
                                                    {product.unite || t('unit_piece')}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-5 text-right">
                                        {!isReadOnly && (
                                            <div className="flex justify-end gap-2">
                                                <button onClick={() => editProduct(product)} className="p-2 hover:bg-blue-500/10 text-blue-400 rounded-lg transition-all" title={t('edit')}>
                                                    <Edit2 size={16} />
                                                </button>
                                                {product.type === 'article' && (
                                                    <button
                                                        onClick={() => {
                                                            setSelectedProductForShipment(product);
                                                            setIsShipmentModalOpen(true);
                                                        }}
                                                        className="p-2 hover:bg-purple-500/10 text-purple-400 rounded-lg transition-all"
                                                        title="Expédier / Consignation"
                                                    >
                                                        <Truck size={16} />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleDeleteProduct(product.id)}
                                                    className="p-2 hover:bg-red-600 hover:text-white text-red-500 rounded-lg transition-all border border-transparent hover:border-red-600"
                                                    title={t('delete')}
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    {/* Mobile Card Layout (Visible on Small Screens) */}
                    <div className="md:hidden divide-y divide-blue-900/10">
                        {filteredProducts.map((product) => (
                            <div key={product.id} className="p-6 space-y-4">
                                <div className="flex justify-between items-start">
                                    <div className="flex-1">
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className="text-[8px] bg-blue-500/10 text-blue-400 px-1.5 py-0.5 rounded border border-blue-500/10 uppercase font-black">
                                                {product.branchId ? (branches.find(b => b.id === product.branchId)?.name || t('branch_badge')) : t('headquarters_badge')}
                                            </span>
                                            <p className="text-[9px] text-gray-500 uppercase font-black tracking-widest">REF-{product.id.substring(0, 6)}</p>
                                        </div>
                                        <p className="font-black text-white text-lg leading-tight italic uppercase tracking-tighter">{product.name}</p>
                                    </div>
                                    <p className="text-2xl font-black text-[#FF8C00] tracking-tighter italic">{product.price.toFixed(2)}$</p>
                                </div>

                                <div
                                    className="flex items-center justify-between bg-[#0A192F]/50 p-4 rounded-2xl border border-blue-900/20 active:bg-white/5 transition-colors"
                                    onClick={() => {
                                        setSelectedProductForDetails({ id: product.id, name: product.name });
                                        setIsDetailsModalOpen(true);
                                    }}
                                >
                                    <div className="flex flex-col">
                                        <span className="text-[9px] text-gray-500 uppercase font-black tracking-widest mb-1">{t('stock_th')}</span>
                                        <div className="flex items-center gap-2">
                                            <span className={`text-2xl font-black ${product.type === 'service' ? 'text-blue-400' : (product.quantity <= (product.alertLevel || 5) ? 'text-red-500 animate-pulse' : 'text-green-500')}`}>
                                                {product.type === 'service' ? '∞' : product.quantity}
                                            </span>
                                            <span className="text-[9px] font-black uppercase text-gray-500 tracking-widest mt-1">
                                                {product.unite || t('unit_piece')}
                                            </span>
                                            <TrendingUp size={14} className="text-[#FF8C00] ml-1" />
                                        </div>
                                    </div>

                                    {!isReadOnly && (
                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => editProduct(product)}
                                                className="bg-blue-500/10 p-3 rounded-xl border border-blue-500/20 text-blue-400 active:scale-90 transition-transform"
                                            >
                                                <Edit2 size={18} />
                                            </button>
                                            {product.type === 'article' && (
                                                <button
                                                    onClick={() => {
                                                        setSelectedProductForShipment(product);
                                                        setIsShipmentModalOpen(true);
                                                    }}
                                                    className="bg-purple-500/10 p-3 rounded-xl border border-purple-500/20 text-purple-400 active:scale-90 transition-transform"
                                                >
                                                    <Truck size={18} />
                                                </button>
                                            )}
                                            <button
                                                onClick={() => handleDeleteProduct(product.id)}
                                                className="bg-red-500/10 p-3 rounded-xl border border-red-500/20 text-red-500 active:scale-90 transition-transform"
                                            >
                                                <Trash2 size={18} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                                {product.type === 'article' && product.quantity <= (product.alertLevel || 5) && (
                                    <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 p-3 rounded-xl">
                                        <AlertTriangle size={14} className="text-red-500" />
                                        <span className="text-[10px] text-red-500 font-black uppercase">{t('imminent_rupture')}</span>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Empty State */}
                    {filteredProducts.length === 0 && (
                        <div className="py-20 flex flex-col items-center text-gray-500 gap-4">
                            <Package size={48} className="opacity-10" />
                            <p className="italic text-sm uppercase font-black tracking-widest">{t('empty_inventory')}</p>
                        </div>
                    )}
                </div>
            </main>

            {/* Add/Edit Modal */}
            {isAddModalOpen && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0A192F]/90 backdrop-blur-md">
                    <div className="bg-[#112240] w-full max-w-md rounded-3xl border border-blue-900/30 shadow-2xl overflow-hidden p-8 max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-8">
                            <h2 className="text-xl font-black text-white italic">{editingProduct ? t('edit_product') : t('new_product')}</h2>
                            <button onClick={() => setIsAddModalOpen(false)} className="text-gray-500 hover:text-white"><Plus className="rotate-45" /></button>
                        </div>
                        <form onSubmit={handleSaveProduct} className="space-y-6">
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{t('destination_branch')}</label>
                                <select
                                    required
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold appearance-none cursor-pointer"
                                    value={formData.branchId}
                                    onChange={e => setFormData({ ...formData, branchId: e.target.value })}
                                >
                                    <option value="">{t('main_office')}</option>
                                    {branches.map(b => (
                                        <option key={b.id} value={b.id}>{b.name}</option>
                                    ))}
                                </select>
                            </div>

                            {formData.type === 'article' && (
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-4 block">Type de Stock (OHADA)</label>
                                    <div className="grid grid-cols-2 gap-2 bg-[#0A192F] rounded-xl p-1 border border-blue-900/10">
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, stockCategory: 'marchandise' })}
                                            className={`py-3 rounded-lg text-[10px] font-black transition-all ${formData.stockCategory === 'marchandise' ? 'bg-[#FF8C00] text-white' : 'text-gray-500 hover:text-white'}`}
                                        >
                                            MARCHANDISE (31/701)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, stockCategory: 'produit_fini' })}
                                            className={`py-3 rounded-lg text-[10px] font-black transition-all ${formData.stockCategory === 'produit_fini' ? 'bg-green-600 text-white' : 'text-gray-500 hover:text-white'}`}
                                        >
                                            PRODUIT FINI (36/702)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, stockCategory: 'matiere_premiere' })}
                                            className={`py-3 rounded-lg text-[10px] font-black transition-all ${formData.stockCategory === 'matiere_premiere' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-white'}`}
                                        >
                                            MATIÈRE PREMIÈRE (311/707)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, stockCategory: 'emballage' })}
                                            className={`py-3 rounded-lg text-[10px] font-black transition-all ${formData.stockCategory === 'emballage' ? 'bg-purple-600 text-white' : 'text-gray-500 hover:text-white'}`}
                                        >
                                            EMBALLAGE (33/386)
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-4 block">{t('product_type')}</label>
                                <div className="flex bg-[#0A192F] rounded-xl p-1 border border-blue-900/10">
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, type: 'article', unite: 'Pièce' })}
                                        className={`flex-1 py-3 rounded-lg text-[10px] font-black transition-all ${formData.type === 'article' ? 'bg-[#FF8C00] text-white' : 'text-gray-500 hover:text-white'}`}
                                    >
                                        {t('physical_article')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFormData({ ...formData, type: 'service', unite: 'Heure' })}
                                        className={`flex-1 py-3 rounded-lg text-[10px] font-black transition-all ${formData.type === 'service' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-white'}`}
                                    >
                                        {t('service_labor')}
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{formData.type === 'service' ? t('service_name') : t('product_name')}</label>
                                <input
                                    required
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold"
                                    value={formData.name}
                                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Code-barres / EAN (Facultatif)</label>
                                <input
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold placeholder:text-gray-700"
                                    placeholder="Ex: 690123456789"
                                    value={formData.barcode}
                                    onChange={e => setFormData({ ...formData, barcode: e.target.value })}
                                />

                                {isSupermarket && (
                                    <div className="mt-4">
                                        <label className="block text-[10px] font-black text-emerald-400/70 uppercase tracking-widest mb-2">Rayon (Aisle)</label>
                                        <input
                                            className="w-full bg-[#0A192F] border border-emerald-500/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-emerald-500 outline-none font-bold placeholder:text-gray-700"
                                            placeholder="Ex: Rayon 3 — Boissons, Épicerie..."
                                            value={formData.aisle}
                                            onChange={e => setFormData({ ...formData, aisle: e.target.value })}
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">
                                        {formData.type === 'service' ? t('service_cost') : t('unit_purchase_price')}
                                    </label>
                                    <input
                                        type="number" step="0.01" required
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold"
                                        value={formData.purchasePrice}
                                        onChange={e => setFormData({ ...formData, purchasePrice: e.target.value })}
                                        placeholder="0.00"
                                    />
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{t('logistic_fees')}</label>
                                    <input
                                        type="number" step="0.01" disabled={formData.type === 'service'}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold disabled:opacity-30"
                                        value={formData.transportFees}
                                        onChange={e => setFormData({ ...formData, transportFees: e.target.value })}
                                        placeholder={formData.type === 'service' ? t('not_applicable') : t('optional')}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{t('initial_stock')}</label>
                                    <div className="flex gap-2">
                                        <input
                                            type="number" required={formData.type === 'article'} disabled={formData.type === 'service'}
                                            placeholder={formData.type === 'service' ? "∞" : "Stock"}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold disabled:opacity-30"
                                            value={formData.type === 'service' ? "" : formData.quantity}
                                            onChange={e => {
                                                const val = e.target.value;
                                                setFormData(prev => ({
                                                    ...prev,
                                                    quantity: val,
                                                    initialQuantity: prev.initialQuantity || val
                                                }));
                                            }}
                                        />
                                        {formData.type === 'article' && (
                                            <input
                                                type="number" required
                                                placeholder="Initial"
                                                className="w-24 bg-[#0A192F]/30 border border-blue-900/30 rounded-xl px-2 py-3 text-gray-400 focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold text-center"
                                                value={formData.initialQuantity}
                                                onChange={e => setFormData({ ...formData, initialQuantity: e.target.value })}
                                                title={t('initial_quantity_hint')}
                                            />
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{t('selling_price_label')}</label>
                                    <input
                                        type="number" step="0.01" required
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold"
                                        value={formData.price}
                                        onChange={e => setFormData({ ...formData, price: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{t('measurement_unit')}</label>
                                    <select
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold appearance-none cursor-pointer"
                                        value={formData.unite}
                                        onChange={e => setFormData({ ...formData, unite: e.target.value })}
                                    >
                                        {formData.type === 'service' ? (
                                            <>
                                                <option value="Heure">{t('unit_hour')}</option>
                                                <option value="Forfait">{t('unit_package_fee')}</option>
                                                <option value="Séance">{t('unit_session')}</option>
                                                <option value="Unité">{t('unit_unit')}</option>
                                            </>
                                        ) : (
                                            <>
                                                <option value="Carton">{t('unit_carton')}</option>
                                                <option value="Bidon">{t('unit_can')}</option>
                                                <option value="Sac">{t('unit_bag')}</option>
                                                <option value="Pièce">{t('unit_piece')}</option>
                                                <option value="Kilogramme">{t('unit_kg')}</option>
                                            </>
                                        )}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">{t('alert_threshold')}</label>
                                    <input
                                        type="number" required disabled={formData.type === 'service'}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-red-500 outline-none font-bold disabled:opacity-30"
                                        value={formData.type === 'service' ? "0" : formData.alertLevel}
                                        onChange={e => setFormData({ ...formData, alertLevel: e.target.value })}
                                    />
                                </div>
                            </div>

                            <button type="submit" className="w-full bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 rounded-2xl shadow-lg mt-4 transition-all active:scale-95 uppercase tracking-widest text-sm">
                                {editingProduct ? t('update_btn') : t('add_product_btn')}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Shipment Modal */}
            {isShipmentModalOpen && selectedProductForShipment && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#0A192F]/95 backdrop-blur-xl">
                    <div className="bg-[#112240] w-full max-w-sm rounded-[2.5rem] border border-blue-900/30 shadow-2xl overflow-hidden p-8 animate-in zoom-in-95 duration-200">
                        <div className="flex justify-between items-center mb-8">
                            <div>
                                <h2 className="text-xl font-black text-white italic">Expédier / Consignation</h2>
                                <p className="text-[10px] font-black text-purple-400 uppercase tracking-widest">{selectedProductForShipment.name}</p>
                            </div>
                            <button onClick={() => setIsShipmentModalOpen(false)} className="text-gray-500 hover:text-white"><XIcon size={20} /></button>
                        </div>

                        <form onSubmit={async (e) => {
                            e.preventDefault();
                            if (!user) return;
                            setIsShipping(true);
                            try {
                                await shipToConsignment(
                                    user.uid,
                                    selectedProductForShipment.id,
                                    parseInt(shipmentData.quantity),
                                    shipmentData.destination
                                );
                                await loadProducts(user.uid);
                                setIsShipmentModalOpen(false);
                                setShipmentData({ quantity: "", destination: "" });
                            } catch (err: any) {
                                alert(err.message || "Erreur lors de l'expédition");
                            } finally {
                                setIsShipping(false);
                            }
                        }} className="space-y-6">
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Quantité à Expédier</label>
                                <input
                                    type="number" required
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-purple-500 outline-none font-bold"
                                    value={shipmentData.quantity}
                                    onChange={e => setShipmentData({ ...shipmentData, quantity: e.target.value })}
                                    max={selectedProductForShipment.quantity}
                                />
                                <p className="text-[10px] text-gray-500 mt-2 italic">Max disponible: {selectedProductForShipment.quantity}</p>
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Nature de l'Expédition</label>
                                <div className="flex bg-[#0A192F] rounded-xl p-1 border border-blue-900/10 mb-4">
                                    <button
                                        type="button"
                                        onClick={() => setShipmentData({ ...shipmentData, destination: shipmentData.destination.replace(' (CONSIGNATION)', '') })}
                                        className={`flex-1 py-3 rounded-lg text-[10px] font-black transition-all ${!shipmentData.destination.includes('CONSIGNATION') ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-white'}`}
                                    >
                                        LOGISTIQUE (381-386)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (!shipmentData.destination.includes('CONSIGNATION')) {
                                                setShipmentData({ ...shipmentData, destination: shipmentData.destination + ' (CONSIGNATION)' });
                                            }
                                        }}
                                        className={`flex-1 py-3 rounded-lg text-[10px] font-black transition-all ${shipmentData.destination.includes('CONSIGNATION') ? 'bg-purple-600 text-white' : 'text-gray-500 hover:text-white'}`}
                                    >
                                        CONSIGNATION (387)
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Destination (Client / Point de Vente)</label>
                                <input
                                    required
                                    placeholder="Ex: Boutique Goma, Client Kivu..."
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-purple-500 outline-none font-bold"
                                    value={shipmentData.destination}
                                    onChange={e => setShipmentData({ ...shipmentData, destination: e.target.value })}
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={isShipping}
                                className="w-full bg-purple-600 hover:bg-purple-700 text-white font-black py-4 rounded-2xl shadow-lg mt-4 transition-all active:scale-95 uppercase tracking-widest text-xs flex items-center justify-center gap-2"
                            >
                                {isShipping ? <Loader2 className="animate-spin" /> : <Truck size={18} />}
                                Confirmer l'Expédition (38)
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Stock Details Modal */}
            {isDetailsModalOpen && selectedProductForDetails && (
                <StockDetailsModal
                    isOpen={isDetailsModalOpen}
                    productId={selectedProductForDetails.id}
                    productName={selectedProductForDetails.name}
                    type="product"
                    onClose={() => setIsDetailsModalOpen(false)}
                />
            )}
        </div>
    );
}

