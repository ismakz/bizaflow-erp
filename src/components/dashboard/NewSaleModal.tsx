"use client";

import { useState, useEffect } from "react";
import { recordNewSale, fetchMerchantProducts, Product, fetchStaff, fetchBranches, Staff, Branch, UserProfile } from "@/lib/firebase";
import { ShoppingBag, X, Minus, Plus, AlertCircle, Loader2, TrendingUp, User, MapPin } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";

interface NewSaleModalProps {
    merchantId: string;
    onClose: () => void;
    onSuccess: (saleData: any, alertMsg?: string) => void;
}

// Utility to remove undefined keys before sending to Firestore
const cleanData = (obj: any) => {
    return Object.fromEntries(
        Object.entries(obj).filter(([_, v]) => v !== undefined)
    );
};

export default function NewSaleModal({ merchantId, onClose, onSuccess }: NewSaleModalProps) {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);
    const [products, setProducts] = useState<Product[]>([]);

    // Cart state
    const [cart, setCart] = useState<any[]>([]);

    // Current draft item state
    const [selectedProductId, setSelectedProductId] = useState("");
    const [productName, setProductName] = useState("");
    const [quantity, setQuantity] = useState(1);
    const [price, setPrice] = useState("0");
    const [searchQuery, setSearchQuery] = useState("");
    const [saleType, setSaleType] = useState<'701' | '702' | '707'>('701');
    const [isFromConsignment, setIsFromConsignment] = useState(false);

    const [error, setError] = useState("");
    const [successMsg, setSuccessMsg] = useState("");

    // Staff & Branch selection
    const [staff, setStaff] = useState<Staff[]>([]);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [selectedStaffId, setSelectedStaffId] = useState("");
    const [selectedBranchId, setSelectedBranchId] = useState("");

    // Credit fields
    const [clientName, setClientName] = useState("Siège Social");
    const [paymentType, setPaymentType] = useState<'cash' | 'bank' | 'mobile_money' | 'credit'>('cash');
    const [amountPaid, setAmountPaid] = useState("0");
    const [promiseDate, setPromiseDate] = useState("");

    const selectedProduct = products.find(p => p.id === selectedProductId);

    useEffect(() => {
        const loadData = async () => {
            try {
                const [prods, sList, bList] = await Promise.all([
                    fetchMerchantProducts(merchantId),
                    fetchStaff(merchantId),
                    fetchBranches(merchantId)
                ]);

                // --- DEBUG LOGS FOR DATA FLOW ---
                console.log("=== DEBUG FLUX DE DONNÉES (VENTE) ===");
                console.log(`MerchantID utilisé pour la requête: ${merchantId}`);
                console.log(`Nombre total d'articles trouvés pour ce marchand : ${prods.length}`);
                if (prods.length === 0) {
                    console.error("⚠️ ERREUR : 0 articles récupérés. Vérifiez la casse de la collection Firestore (ex: 'products' vs 'Stocks') ou les règles de sécurité.");
                } else {
                    console.table(prods.map(p => ({
                        nom: p.name,
                        branchId: p.branchId || "AUCUN",
                        qtePhysique: p.quantity,
                        qteTransit: p.quantityInTransit || 0,
                        type: p.type
                    })));
                }
                console.log("=====================================");

                setProducts(prods);
                setStaff(sList);
                setBranches(bList);
            } catch (err) {
                console.error("Error loading sale data:", err);
            }
        };
        loadData();
    }, [merchantId]);

    // Auto-select staff and branch for current user (Security Enforcement)
    useEffect(() => {
        if (user) {
            // Default to 'all' for merchant if they don't have a specific branch
            setSelectedBranchId(user.role === 'merchant' && !user.branchId ? "all" : (user.branchId || ""));
            setSelectedStaffId(user.uid);
        }
    }, [user]);

    // Barcode Auto-Add Logic
    useEffect(() => {
        if (!searchQuery.trim()) return;

        const filtered = products.filter(p => {
            const inBranch = selectedBranchId === "all" || (p.branchId || "") === (selectedBranchId || "");
            return inBranch && (
                (p.barcode && p.barcode === searchQuery) ||
                (p.id === searchQuery)
            );
        });

        if (filtered.length === 1) {
            const p = filtered[0];
            const itemInCart = cart.find(item => item.productId === p.id);
            const isService = p.type === 'service';

            if (!isService && ((itemInCart?.quantity || 0) + 1 > p.quantity)) {
                return;
            }

            setCart(prev => {
                const existingIndex = prev.findIndex(item => item.productId === p.id);
                if (existingIndex > -1) {
                    const newCart = [...prev];
                    newCart[existingIndex].quantity += 1;
                    return newCart;
                } else {
                    return [...prev, {
                        productId: p.id,
                        productName: p.name,
                        quantity: 1,
                        price: p.price,
                        unite: p.unite || 'Unité'
                    }];
                }
            });

            setSearchQuery("");
            setProductName("");
            setSelectedProductId("");
            setPrice("0");
        }
    }, [searchQuery, products, selectedBranchId, cart]);

    const addToCart = () => {
        if (!productName || !price || quantity < 1) {
            setError("Veuillez sélectionner un produit et une quantité valide.");
            return;
        }

        const isService = selectedProduct?.type === 'service';

        const availableStock = (isFromConsignment && selectedProduct) ? (selectedProduct.quantityInTransit || 0) : (selectedProduct?.quantity || 0);

        if (!isService && selectedProduct && quantity > availableStock) {
            setError(`Stock ${isFromConsignment ? 'Transit' : 'Physique'} insuffisant. Il ne reste que ${availableStock} articles dans cette succursale.`);
            return;
        }

        const existingIndex = cart.findIndex(item => item.productId === selectedProductId && item.productId !== "");
        if (existingIndex > -1) {
            const newCart = [...cart];
            if (!isService && selectedProduct && (newCart[existingIndex].quantity + quantity) > availableStock) {
                setError(`Stock total ${isFromConsignment ? 'Transit' : 'Physique'} insuffisant pour ${productName}.`);
                return;
            }
            newCart[existingIndex].quantity += quantity;
            setCart(newCart);
        } else {
            setCart([...cart, {
                productId: selectedProductId || null,
                productName,
                quantity,
                price: parseFloat(price),
                unite: selectedProduct?.unite || 'Unité',
                saleType,
                isFromConsignment
            }]);
        }

        setSearchQuery("");
        setError("");
        // Focus search query again after adding to cart
        setTimeout(() => {
            const searchInput = document.getElementById("search-input");
            if (searchInput) searchInput.focus();
        }, 10);
    };

    const removeFromCart = (index: number) => {
        setCart(cart.filter((_, i) => i !== index));
    };

    const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (cart.length === 0) {
            setError("Votre panier est vide.");
            return;
        }
        if (!clientName) {
            setError("Veuillez saisir le nom du client.");
            return;
        }
        if (!selectedStaffId) {
            setError("Veuillez sélectionner l'employé effectuant la vente.");
            return;
        }

        setLoading(true);
        setError("");
        setSuccessMsg("");

        try {
            const paid = paymentType !== 'credit' ? cartTotal : parseFloat(amountPaid || "0");
            const remaining = cartTotal - paid;

            if (paymentType === 'credit' && !promiseDate) {
                throw new Error("Veuillez spécifier une date de rappel de paiement.");
            }

            const saleData: any = {
                merchantId,
                clientName,
                paymentMethod: paymentType,
                items: cart,
                total: cartTotal,
                amountPaid: paid,
                amountRemaining: Math.max(0, remaining),
                timestamp: { toDate: () => new Date() },
                invoiceNumber: "GENERATION...",
                branchId: selectedBranchId === "all" ? null : (selectedBranchId || user?.branchId || null),
                staffId: user?.uid || selectedStaffId || null,
                soldBy: user?.name || staff.find(s => s.id === selectedStaffId)?.name || "Administrateur"
            };

            if (user?.role === 'merchant' && !user.isApproved) {
                throw new Error("Votre compte n'est pas encore validé. Vente impossible.");
            }

            if (paymentType === 'credit' && promiseDate) {
                saleData.promiseDate = new Date(promiseDate);
            }

            const result = await recordNewSale(cleanData(saleData) as any) as { id: string, invoiceNumber: string };
            setSuccessMsg("Vente enregistrée avec succès !");
            setError("");

            saleData.id = result.id;
            saleData.invoiceNumber = result.invoiceNumber;

            setCart([]);
            setClientName("");
            setAmountPaid("0");
            setPromiseDate("");
            setPaymentType('cash');

            setTimeout(() => {
                onSuccess(saleData);
            }, 1000);
        } catch (err: any) {
            console.error("Sale error:", err);
            setError(err.message || "Erreur lors de l'enregistrement.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A192F]/80 backdrop-blur-sm">
            <div className="bg-[#112240] w-full max-w-lg rounded-[2.5rem] border border-blue-900/30 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                {/* Header - Fixed */}
                <div className="p-6 border-b border-blue-900/10 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-[#FF8C00]/10 rounded-2xl flex items-center justify-center border border-[#FF8C00]/20">
                            <ShoppingBag className="text-[#FF8C00]" size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-white tracking-tight">Nouvelle Vente</h2>
                            <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">Multi-Articles</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 hover:bg-white/5 text-gray-400 hover:text-white rounded-xl transition-all"
                    >
                        <X size={20} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
                    {/* Scrollable Body */}
                    <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-thin scrollbar-thumb-blue-900/20">
                        <div className="space-y-4">
                            {/* Client Info */}
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Nom du Client (Obligatoire)</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Nom complet du client"
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-[#FF8C00]/50 transition-all font-bold"
                                    value={clientName}
                                    onChange={(e) => setClientName(e.target.value)}
                                />
                            </div>

                            {/* Staff & Branch Selection */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-[0.2em] text-[#FF8C00] mb-2 block">Vendeur (Identification Automatique)</label>
                                    <div className="relative group">
                                        <select
                                            required
                                            disabled={true}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-[11px] focus:ring-2 focus:ring-[#FF8C00]/50 transition-all font-black appearance-none cursor-pointer pl-10 uppercase tracking-tighter disabled:opacity-50 grayscale"
                                            value={selectedStaffId || user?.uid}
                                            onChange={(e) => setSelectedStaffId(e.target.value)}
                                        >
                                            <option value={user?.uid}>{user?.name?.toUpperCase()} (IDENTIFIÉ)</option>
                                            {staff.filter(s => s.id !== user?.uid).map(s => (
                                                <option key={s.id} value={s.id}>{s.name} ({s.role})</option>
                                            ))}
                                        </select>
                                        <User className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-400 group-hover:text-[#FF8C00] transition-colors" size={16} />
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-400 mb-2 block">Lieu : Succursale / Siège</label>
                                    <div className="relative group">
                                        <select
                                            disabled={user?.role === 'agent'}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-[11px] focus:ring-2 focus:ring-[#FF8C00]/50 transition-all font-black appearance-none cursor-pointer pl-10 uppercase tracking-tighter disabled:opacity-50"
                                            value={selectedBranchId}
                                            onChange={(e) => {
                                                setSelectedBranchId(e.target.value);
                                                setCart([]); // Clear cart when branch changes to avoid mixed stock
                                            }}
                                        >
                                            {user?.role === 'merchant' && <option value="all">TOUTES LES SUCCURSALES (GLOBAL)</option>}
                                            <option value="">SIÈGE PRINCIPAL (CENTRAL)</option>
                                            {branches.filter(b => b.isApproved).map(b => (
                                                <option key={b.id} value={b.id}>{b.name}</option>
                                            ))}
                                        </select>
                                        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-blue-400 group-hover:text-[#FF8C00] transition-colors" size={16} />
                                    </div>
                                </div>
                            </div>

                            {/* Cart Items List */}
                            {cart.length > 0 && (
                                <div className="bg-[#0A192F] rounded-2xl border border-blue-900/20 overflow-hidden">
                                    <div className="p-2 bg-blue-900/10 border-b border-blue-900/20 flex justify-between items-center px-4">
                                        <span className="text-[9px] font-black text-gray-400 uppercase tracking-widest">Panier ({cart.length})</span>
                                        <span className="text-[9px] font-black text-[#FF8C00] uppercase tracking-widest">Somme: {cartTotal.toFixed(2)}$</span>
                                    </div>
                                    <div className="divide-y divide-blue-900/10">
                                        {cart.map((item, index) => (
                                            <div key={index} className="p-2 px-4 flex items-center justify-between group hover:bg-white/5 transition-colors">
                                                <div className="flex flex-col">
                                                    <span className="text-white text-[11px] font-bold leading-tight">{item.productName}</span>
                                                    <span className="text-gray-500 text-[9px] uppercase font-black">
                                                        {item.quantity} {item.unite || 'Pièce'} x {item.price.toFixed(2)}$ <span className="ml-1 text-[#FF8C00]/50">| {(item.quantity * item.price).toFixed(2)}$</span>
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => removeFromCart(index)}
                                                    className="p-1.5 text-red-500/30 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-all"
                                                >
                                                    <X size={12} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Item Selector Section */}
                            <div className="bg-blue-900/5 p-4 rounded-2xl border border-blue-900/10 space-y-4">
                                <div className="flex items-center justify-between">
                                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-500">Ajouter un Produit / Service</label>
                                    {selectedProduct && (
                                        <span className={`text-[10px] font-black ${selectedProduct.type === 'service' ? 'text-blue-400' : (
                                            (isFromConsignment ? (selectedProduct.quantityInTransit || 0) : selectedProduct.quantity) <= (selectedProduct.alertLevel || 5) ? 'text-red-500' : 'text-green-500'
                                        )}`}>
                                            {selectedProduct.type === 'service' ? 'Quantité illimitée' : `${isFromConsignment ? 'En Route' : 'Stock'}: ${isFromConsignment ? (selectedProduct.quantityInTransit || 0) : selectedProduct.quantity}`}
                                        </span>
                                    )}
                                </div>

                                <div className="space-y-3">
                                    <div className="relative">
                                        <input
                                            type="text"
                                            id="search-input"
                                            placeholder="Filtrer par nom ou code-barres..."
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs focus:ring-2 focus:ring-[#FF8C00] outline-none font-bold placeholder:text-gray-600 transition-all"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                        />
                                    </div>

                                    <div className="bg-[#0A192F] border border-blue-900/30 rounded-2xl overflow-hidden max-h-48 overflow-y-auto scrollbar-thin scrollbar-thumb-blue-900/20">
                                        {(products || [])
                                            .filter(p => {
                                                const inBranch = selectedBranchId === "all" || (p.branchId || "") === (selectedBranchId || "");
                                                // FORCING DISPLAY IF QUANTITY > 0 OR SERVICE
                                                const allowedStock = p.type === 'service' || p.quantity > 0 || (p.quantityInTransit || 0) > 0;
                                                const match = p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                                                    (p.barcode && p.barcode.includes(searchQuery));
                                                return inBranch && allowedStock && match;
                                            })
                                            .map(p => (
                                                <div
                                                    key={p.id}
                                                    onClick={() => {
                                                        setSelectedProductId(p.id);
                                                        setProductName(p.name);
                                                        setPrice(p.price.toString());
                                                        setError("");
                                                        // Focus quantity input when item is clicked
                                                        setTimeout(() => {
                                                            const qtyInput = document.getElementById("qty-input");
                                                            if (qtyInput) qtyInput.focus();
                                                        }, 10);
                                                    }}
                                                    className={`p-3 hover:bg-white/5 cursor-pointer border-b border-blue-900/10 last:border-0 flex justify-between items-center group transition-all ${selectedProductId === p.id ? 'bg-[#FF8C00]/10 border-l-2 border-l-[#FF8C00]' : ''}`}
                                                >
                                                    <div className="flex flex-col">
                                                        <span className={`text-[11px] font-black group-hover:text-[#FF8C00] transition-colors uppercase ${selectedProductId === p.id ? 'text-[#FF8C00]' : 'text-white'}`}>{p.name}</span>
                                                        <span className="text-[9px] text-gray-500 font-bold">
                                                            {p.barcode ? `CODE: ${p.barcode}` : `REF: ${p.id.substring(0, 6)}`}
                                                        </span>
                                                    </div>
                                                    <div className="text-right">
                                                        <p className="text-[#FF8C00] font-black text-xs">{p.price.toFixed(2)}$</p>
                                                        <p className={`text-[9px] font-bold ${p.type === 'service' ? 'text-blue-400' : (
                                                            (isFromConsignment ? (p.quantityInTransit || 0) : p.quantity) <= (p.alertLevel || 5) ? 'text-red-500' : 'text-green-500'
                                                        )}`}>
                                                            {p.type === 'service' ? 'SERVICE' : `${isFromConsignment ? 'Route' : 'Stock'}: ${isFromConsignment ? (p.quantityInTransit || 0) : p.quantity}`}
                                                        </p>
                                                    </div>
                                                </div>
                                            ))
                                        }
                                        {products.filter(p => {
                                            const inBranch = selectedBranchId === "all" || (p.branchId || "") === (selectedBranchId || "");
                                            // FORCING DISPLAY IF QUANTITY > 0 OR SERVICE (As per user request to debug data flow)
                                            const allowedStock = p.type === 'service' || p.quantity > 0 || (p.quantityInTransit || 0) > 0;
                                            return inBranch && allowedStock && (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || (p.barcode && p.barcode.includes(searchQuery)));
                                        }).length === 0 && (
                                                <div className="p-8 text-center text-red-500 text-[10px] font-black italic uppercase tracking-widest bg-red-500/5">
                                                    Cette succursale n'a pas encore de stock disponible.
                                                </div>
                                            )}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className={`relative bg-[#0A192F] border rounded-xl overflow-hidden transition-all ${selectedProduct && selectedProduct.type !== 'service' && quantity > selectedProduct.quantity ? 'border-red-500 ring-1 ring-red-500/50' : 'border-blue-900/30'}`}>
                                        <label className="absolute left-3 top-1 text-[8px] font-black text-gray-500 uppercase tracking-widest">Quantité</label>
                                        <input
                                            type="number"
                                            id="qty-input"
                                            autoFocus
                                            inputMode="decimal"
                                            className="w-full bg-transparent px-4 pb-2 pt-4 font-black text-white text-sm outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                            value={quantity || ""}
                                            onChange={(e) => setQuantity(parseFloat(e.target.value) || 0)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    addToCart();
                                                }
                                            }}
                                            placeholder="Ex: 50"
                                        />
                                    </div>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            placeholder="Prix"
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs font-black focus:outline-none focus:ring-2 focus:ring-[#FF8C00]/50"
                                            value={price}
                                            onChange={(e) => setPrice(e.target.value)}
                                        />
                                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-gray-500">$</span>
                                    </div>
                                </div>

                                {selectedProductId && (
                                    <div className="flex justify-between items-center px-2 py-1 bg-white/5 rounded-lg border border-white/5 animate-in fade-in slide-in-from-top-1">
                                        <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Sous-total Article</span>
                                        <span className="text-sm font-black text-[#FF8C00]">{(quantity * parseFloat(price || "0")).toFixed(2)}$</span>
                                    </div>
                                )}

                                {/* NEW: Sale Type & Consignment */}
                                {selectedProductId && (
                                    <div className="space-y-3 pt-2 border-t border-blue-900/10">
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setSaleType('701')}
                                                className={`flex-1 py-2 rounded-lg text-[9px] font-black transition-all border ${saleType === '701' ? 'bg-[#FF8C00] border-[#FF8C00] text-white' : 'border-blue-900/30 text-gray-500'}`}
                                            >
                                                NÉGOCE (701)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSaleType('702')}
                                                className={`flex-1 py-2 rounded-lg text-[9px] font-black transition-all border ${saleType === '702' ? 'bg-green-600 border-green-600 text-white' : 'border-blue-900/30 text-gray-500'}`}
                                            >
                                                PROD. FINI (702)
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSaleType('707')}
                                                className={`flex-1 py-2 rounded-lg text-[9px] font-black transition-all border ${saleType === '707' ? 'bg-blue-600 border-blue-600 text-white' : 'border-blue-900/30 text-gray-500'}`}
                                            >
                                                MAT. PREMIÈRE (707)
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setIsFromConsignment(!isFromConsignment)}
                                            className={`w-full py-2 rounded-lg text-[9px] font-black transition-all border flex items-center justify-center gap-2 ${isFromConsignment ? 'bg-purple-600 border-purple-600 text-white' : 'border-blue-900/30 text-gray-500'}`}
                                        >
                                            <TrendingUp size={12} />
                                            VENTE DE CONSIGNATION (COMPTE 387)
                                        </button>
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={addToCart}
                                    disabled={selectedProduct && selectedProduct.type !== 'service' && quantity > selectedProduct.quantity}
                                    className="w-full flex items-center justify-center gap-2 py-3 bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-600/20 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all active:scale-95 disabled:opacity-30 disabled:grayscale disabled:cursor-not-allowed"
                                >
                                    <Plus size={14} /> {selectedProduct && selectedProduct.type !== 'service' && quantity > selectedProduct.quantity ? 'Stock Insuffisant' : 'Ajouter au panier'}
                                </button>
                            </div>

                            {/* Payment Type */}
                            <div>
                                <div className="flex bg-[#0A192F] rounded-xl p-1 border border-blue-900/10 mt-6 gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setPaymentType('cash')}
                                        className={`flex-1 py-3 rounded-lg text-[9px] font-black transition-all ${paymentType === 'cash' ? 'bg-[#FF8C00] text-white' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
                                    >
                                        ESPÈCES
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentType('mobile_money')}
                                        className={`flex-1 py-3 rounded-lg text-[9px] font-black transition-all ${paymentType === 'mobile_money' ? 'bg-blue-400 text-white' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
                                    >
                                        MOBILE MONEY
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentType('bank')}
                                        className={`flex-1 py-3 rounded-lg text-[9px] font-black transition-all ${paymentType === 'bank' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
                                    >
                                        BANQUE
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPaymentType('credit')}
                                        className={`flex-1 py-3 rounded-lg text-[9px] font-black transition-all ${paymentType === 'credit' ? 'bg-red-600 text-white' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
                                    >
                                        CRÉDIT
                                    </button>
                                </div>
                            </div>

                            {paymentType === 'credit' && (
                                <div className="space-y-4 animate-in slide-in-from-top-2 duration-300">
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Montant Versé ($)</label>
                                            <input
                                                type="number"
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs focus:ring-2 focus:ring-red-500/50 transition-all font-bold"
                                                value={amountPaid}
                                                onChange={(e) => setAmountPaid(e.target.value)}
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2 block">Date de rappel</label>
                                            <input
                                                type="date"
                                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white text-xs focus:ring-2 focus:ring-red-500/50 transition-all font-bold"
                                                value={promiseDate}
                                                onChange={(e) => setPromiseDate(e.target.value)}
                                            />
                                        </div>
                                    </div>
                                    <div className="bg-red-500/5 border border-red-500/10 p-3 rounded-xl flex justify-between items-center px-4">
                                        <span className="text-[10px] font-black text-red-500 uppercase tracking-widest">Reste à Payer :</span>
                                        <span className="text-lg font-black text-red-500">{(cartTotal - parseFloat(amountPaid || "0")).toFixed(2)}$</span>
                                    </div>
                                </div>
                            )}
                        </div>

                        {error && (
                            <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-xl flex items-center gap-3">
                                <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                                <p className="text-red-500 text-[10px] font-bold">{error}</p>
                            </div>
                        )}

                        {successMsg && (
                            <div className="bg-green-500/10 border border-green-500/20 p-4 rounded-xl flex items-center gap-3">
                                <p className="text-green-500 text-[10px] font-black">{successMsg}</p>
                            </div>
                        )}
                    </div>

                    {/* Fixed Footer */}
                    <div className="p-6 border-t border-blue-900/10 bg-[#112240] shrink-0">
                        <div className="flex justify-between items-center mb-6">
                            <span className="text-gray-500 font-black uppercase text-[10px] tracking-widest opacity-70">Total à Payer</span>
                            <div className="flex items-baseline gap-1">
                                <span className="text-sm font-black text-[#FF8C00]">$</span>
                                <span className="text-4xl font-black text-white tracking-tighter">
                                    {cartTotal.toFixed(2)}
                                </span>
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading || !!successMsg || cart.length === 0 || (user?.role === 'merchant' && !user.isApproved) || (user?.role === 'merchant' && user.subscriptionStatus !== 'active')}
                            className="w-full bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 rounded-2xl transition-all transform active:scale-95 shadow-lg flex items-center justify-center gap-3 disabled:opacity-50"
                        >
                            {loading ? <Loader2 className="animate-spin" /> : <ShoppingBag size={20} />}
                            Confirmer l'encaissement ({cart.length} articles)
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
