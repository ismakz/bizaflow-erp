"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import {
    db,
    Product,
    Sale,
    fetchOperatingExpenses,
    addOperatingExpense,
    OperatingExpense,
    fetchCostStructure,
    CostStructure,
    fetchAssets,
    addAsset,
    Asset,
    ProductionObjective,
    addProductionObjective,
    fetchProductionObjectives,
    ProductionRecord,
    JournalEntry,
    fetchJournalEntries
} from "@/lib/firebase";
import { collection, query, where, onSnapshot, orderBy, limit } from "firebase/firestore";
import { generateIndustrialPDF, shareOnWhatsApp } from "@/lib/report-utils";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    Cell,
    LineChart,
    Line
} from "recharts";
import {
    Calculator,
    TrendingUp,
    AlertTriangle,
    ShieldCheck,
    Info,
    Target,
    Zap,
    Users,
    Home,
    Plus,
    FileText,
    DollarSign,
    Loader2,
    HardDrive,
    ArrowRight,
    TrendingDown,
    CheckCircle2,
    Tag,
    BarChart3,
    PieChart,
    Activity,
    X
} from "lucide-react";
import { useRouter } from "next/navigation";

export default function AnalyticAccountingPage() {
    const { profile: user, isAbonnementActif } = useAuth();
    const router = useRouter();

    const [products, setProducts] = useState<Product[]>([]);
    const [sales, setSales] = useState<Sale[]>([]);
    const [operatingExpenses, setOperatingExpenses] = useState<OperatingExpense[]>([]);
    const [assets, setAssets] = useState<Asset[]>([]);
    const [costStructures, setCostStructures] = useState<Record<string, CostStructure>>({});

    const [loading, setLoading] = useState(true);
    const [showExpenseModal, setShowExpenseModal] = useState(false);
    const [showAssetModal, setShowAssetModal] = useState(false);
    const [showObjectiveModal, setShowObjectiveModal] = useState(false);
    const [objectives, setObjectives] = useState<ProductionObjective[]>([]);
    const [productions, setProductions] = useState<ProductionRecord[]>([]);
    const [industrialCharges, setIndustrialCharges] = useState<any[]>([]);
    const [industrialRevenue, setIndustrialRevenue] = useState<any[]>([]);
    const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
    const [auditFilterMonth, setAuditFilterMonth] = useState(new Date().toISOString().slice(0, 7));

    // Form states
    const [expenseForm, setExpenseForm] = useState({
        description: "",
        category: "other" as OperatingExpense['category'],
        amount: 0,
        month: new Date().toISOString().slice(0, 7)
    });

    const [assetForm, setAssetForm] = useState({
        name: "",
        purchaseValue: 0,
        durationMonths: 60,
        purchaseDate: new Date().toISOString().split('T')[0]
    });

    const [objectiveForm, setObjectiveForm] = useState({
        month: new Date().toISOString().slice(0, 7),
        targetSales: 0,
        targetProduction: 0
    });

    useEffect(() => {
        if (!user) return;

        if (user.role === 'merchant' && user.businessType !== 'production' && user.businessType !== 'business') {
            router.push("/dashboard/accounting");
            return;
        }

        const qProducts = query(collection(db, "products"), where("merchantId", "==", user.uid));
        const qSales = query(collection(db, "sales"), where("merchantId", "==", user.uid));

        const unsubProducts = onSnapshot(qProducts, async (snap) => {
            const prods = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
            setProducts(prods);

            const structures: Record<string, CostStructure> = {};
            for (const p of prods) {
                if (p.id) {
                    const cs = await fetchCostStructure(p.id);
                    if (cs) structures[p.id] = cs;
                }
            }
            setCostStructures(structures);
        });

        const unsubSales = onSnapshot(qSales, (snap) => {
            setSales(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any)));
        });

        const qProdRecords = query(collection(db, "productions"), where("merchantId", "==", user.uid));
        const unsubProdRecords = onSnapshot(qProdRecords, (snap) => {
            setProductions(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ProductionRecord)));
        });

        const loadData = async () => {
            const exp = await fetchOperatingExpenses(user.uid);
            const asts = await fetchAssets(user.uid);
            const objs = await fetchProductionObjectives(user.uid);
            setOperatingExpenses(exp);
            setAssets(asts);
            setObjectives(objs);

            // Fetch industrial flows for audit
            const qCharges = query(collection(db, "industrial_charges"), where("merchantId", "==", user.uid), orderBy("timestamp", "desc"));
            const qRevenue = query(collection(db, "industrial_revenue"), where("merchantId", "==", user.uid), orderBy("timestamp", "desc"));

            onSnapshot(qCharges, (snap) => setIndustrialCharges(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));
            onSnapshot(qRevenue, (snap) => setIndustrialRevenue(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))));

            const qJournal = query(collection(db, "journal_comptable"), where("merchantId", "==", user.uid));
            const unsubJournal = onSnapshot(qJournal, (snap) => {
                const allEntries = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as JournalEntry));
                const filtered = allEntries.filter(e => {
                    const date = e.timestamp?.seconds ? new Date(e.timestamp.seconds * 1000) : new Date();
                    const entryMonth = e.month || date.toISOString().slice(0, 7);
                    return entryMonth === auditFilterMonth;
                });
                setJournalEntries(filtered);
            });

            setLoading(false);
        };

        loadData();

        return () => {
            unsubProducts();
            unsubSales();
        };
    }, [user, router, auditFilterMonth]);

    const handleAddExpense = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        try {
            await addOperatingExpense({ ...expenseForm, merchantId: user.uid });
            setOperatingExpenses(await fetchOperatingExpenses(user.uid));
            setShowExpenseModal(false);
            setExpenseForm({ description: "", category: "other", amount: 0, month: new Date().toISOString().slice(0, 7) });
        } catch (err) { console.error(err); alert("Erreur charge."); }
    };

    const handleAddAsset = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        try {
            await addAsset({ ...assetForm, merchantId: user.uid });
            setAssets(await fetchAssets(user.uid));
            setShowAssetModal(false);
            setAssetForm({ name: "", purchaseValue: 0, durationMonths: 60, purchaseDate: new Date().toISOString().split('T')[0] });
        } catch (err) { console.error(err); alert("Erreur immobilisation."); }
    };

    const handleAddObjective = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        try {
            await addProductionObjective({ ...objectiveForm, merchantId: user.uid });
            setObjectives(await fetchProductionObjectives(user.uid));
            setShowObjectiveModal(false);
        } catch (err) { console.error(err); alert("Erreur objectif."); }
    };

    if (!user || (user.businessType !== 'production' && user.businessType !== 'business')) return null;
    if (!isAbonnementActif) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[70vh] space-y-8 animate-in fade-in duration-700 p-6 bg-[#081221]">
                <div className="p-10 bg-[#14B8A6]/10 rounded-[3rem] border border-[#14B8A6]/20 shadow-2xl relative overflow-hidden group">
                    <div className="absolute inset-0 bg-[#14B8A6]/5 animate-pulse"></div>
                    <Zap size={80} className="text-[#14B8A6] relative z-10" />
                </div>
                <div className="text-center space-y-4 max-w-md">
                    <h2 className="text-4xl font-black text-white uppercase tracking-tighter">Module Souscription</h2>
                    <p className="text-gray-400 font-bold uppercase tracking-widest text-[10px] leading-loose">
                        L'accès aux outils de comptabilité {user.businessType === 'production' ? 'industrielle' : 'analytique'} est réservé aux abonnés actifs.<br />
                        Veuillez activer votre compte pour débloquer l'analyse de rentabilité.
                    </p>
                </div>
                <button
                    onClick={() => router.push('/dashboard/subscription')}
                    className="bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black px-12 py-5 rounded-3xl transition-all transform active:scale-95 shadow-[0_20px_50px_rgba(20,184,166,0.3)] uppercase tracking-widest text-sm"
                >
                    Activer mon abonnement
                </button>
            </div>
        );
    }

    if (loading) return (<div className="flex h-screen items-center justify-center"> <Loader2 className="animate-spin text-[#14B8A6]" size={48} /> </div>);

    const currentMonth = new Date().toISOString().slice(0, 7);

    // --- CALCULS BASÉS SUR LE JOURNAL DE BORD ---
    const grossRevenue = journalEntries.reduce((acc, e) => {
        return acc + e.lines.filter(l => l.accountCode.startsWith('7')).reduce((s, l) => s + l.credit, 0);
    }, 0);

    const totalCosts = journalEntries.reduce((acc, e) => {
        return acc + e.lines.filter(l => l.accountCode.startsWith('6')).reduce((s, l) => s + l.debit, 0);
    }, 0);

    const netProfit = grossRevenue - totalCosts;
    const profitPercentage = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;

    // Split costs for detail
    const totalVariableCosts = journalEntries.filter(e => e.type === 'production' || e.type === 'sale').reduce((acc, e) => {
        return acc + e.lines.filter(l => l.accountCode.startsWith('6')).reduce((s, l) => s + l.debit, 0);
    }, 0);
    const totalFixedCosts = journalEntries.filter(e => e.type === 'expense').reduce((acc, e) => {
        return acc + e.lines.filter(l => l.accountCode.startsWith('6')).reduce((s, l) => s + l.debit, 0);
    }, 0);

    const monthlyAmortization = assets.reduce((sum, a) => sum + (a.purchaseValue / a.durationMonths), 0);
    const monthlyExpensesAmount = operatingExpenses.filter(e => e.month === auditFilterMonth).reduce((sum, e) => sum + (e.amount || 0), 0);

    // 3. Automated Ventilation Logic (Production Volume)
    const totalProductionVolume = productions.filter(p => {
        const date = p.timestamp?.seconds ? new Date(p.timestamp.seconds * 1000) : new Date();
        return date.toISOString().slice(0, 7) === auditFilterMonth;
    }).reduce((sum, p) => sum + (p.productQtyProduced || 0), 0);

    const fixedCostUnitVentilation = totalProductionVolume > 0 ? (totalFixedCosts + monthlyAmortization) / totalProductionVolume : 0;

    // 4. Advanced Analysis per Product
    const productStats = products.map(p => {
        const cs = costStructures[p.id!];
        let variableUnitCOGS = 0;
        if (cs) {
            const totalBatchVariable = cs.totalUnitCost * cs.batchQuantity;
            variableUnitCOGS = cs.batchQuantity > 0 ? totalBatchVariable / cs.batchQuantity : totalBatchVariable;
        }

        const totalUnitCOGS = variableUnitCOGS + fixedCostUnitVentilation;
        const netMarginUnit = p.price - totalUnitCOGS;

        const pSales = sales.filter(s => s.items?.some(item => item.productId === p.id) || s.productId === p.id);
        const totalQtySold = pSales.reduce((sum, s) => {
            const item = s.items?.find(i => i.productId === p.id);
            return sum + (item?.quantity || s.quantity || 0);
        }, 0);

        const totalProductProfit = netMarginUnit * totalQtySold;
        const totalProductRevenue = p.price * totalQtySold;
        const totalProductVariableCosts = variableUnitCOGS * totalQtySold;

        return {
            ...p,
            variableUnitCOGS: variableUnitCOGS, // Added to fix lint error at line 547
            totalUnitCOGS,
            fixedCostUnitVentilation,
            netMarginUnit,
            totalQtySold,
            totalProductProfit,
            totalProductRevenue,
            totalProductVariableCosts,
            isProfitable: netMarginUnit > 0
        };
    }).sort((a, b) => b.totalProductProfit - a.totalProductProfit);

    // 5. Waste Analysis
    const totalWasteWeight = productions.reduce((sum, p) => sum + (p.wasteWeight || 0), 0);
    const totalWasteCost = productions.reduce((sum, p) => sum + (p.wasteCost || 0), 0);

    // 7. Performance Chart Data
    const currentObjective = objectives.find(o => o.month === currentMonth);
    const performanceData = [
        { name: 'Production', actual: totalProductionVolume, target: currentObjective?.targetProduction || 0 },
        { name: 'Ventes ($)', actual: grossRevenue, target: currentObjective?.targetSales || 0 }
    ];

    return (
        <div className="p-6 space-y-8 animate-in fade-in duration-700">
            {/* Header */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div className="flex items-center gap-4">
                    <div className="p-4 bg-[#14B8A6]/10 rounded-2xl border border-[#14B8A6]/20">
                        <Zap size={32} className="text-[#14B8A6]" />
                    </div>
                    <div>
                        <h1 className="text-3xl font-black text-white uppercase tracking-tighter">
                            {user?.businessName || 'ENTREPRISE'} : {user.businessType === 'production' ? 'COMPTABILITÉ INDUSTRIELLE' : 'COMPTABILITÉ ANALYTIQUE'}
                        </h1>
                        <p className="text-gray-400 font-medium italic">Rapport Lunaire de Performance - {currentMonth}</p>
                    </div>
                </div>

                <div className="flex gap-4">
                    <button
                        onClick={() => setShowObjectiveModal(true)}
                        className="bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black py-4 px-6 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-teal-900/20 uppercase tracking-widest text-[10px]"
                    >
                        <Target size={18} />
                        Fixer Objectifs
                    </button>
                    <button
                        onClick={() => setShowAssetModal(true)}
                        className="bg-blue-600 hover:bg-blue-700 text-white font-black py-4 px-6 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-blue-900/20 uppercase tracking-widest text-[10px]"
                    >
                        <HardDrive size={18} />
                        Immobilisations
                    </button>
                    <button
                        onClick={() => {
                            const pdf = generateIndustrialPDF({
                                merchantName: user.businessName || 'BIZAFLOW MERCHANT',
                                month: currentMonth,
                                grossRevenue,
                                totalCosts,
                                netProfit,
                                profitPercentage,
                                wasteWeight: totalWasteWeight,
                                wasteCost: totalWasteCost,
                                performanceData
                            });
                            pdf.save(`Rapport_Performance_${currentMonth}.pdf`);

                            const summary = `*RAPPORT ${user.businessName?.toUpperCase() || 'BIZAFLOW'} - ${currentMonth}*\n\n` +
                                `💰 Rev. Brut: ${grossRevenue.toFixed(2)}$\n` +
                                `📉 Coûts: ${totalCosts.toFixed(2)}$\n` +
                                `✅ Résultat Net (Classe 13): ${netProfit.toFixed(2)}$ (${profitPercentage.toFixed(1)}%)\n` +
                                `🗑️ Déchets: ${totalWasteWeight.toFixed(2)}kg (${totalWasteCost.toFixed(2)}$)\n\n` +
                                `📊 Prod: ${((totalProductionVolume / (currentObjective?.targetProduction || 1)) * 100).toFixed(1)}% de l'objectif.`;

                            shareOnWhatsApp(user.phone || '', summary);
                        }}
                        className="bg-green-600 hover:bg-green-700 text-white font-black py-4 px-6 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-green-900/20 uppercase tracking-widest text-[10px]"
                    >
                        <FileText size={18} />
                        Rapport WhatsApp
                    </button>
                    <button
                        onClick={() => setShowExpenseModal(true)}
                        className="bg-[#FF8C00] hover:bg-[#E67E00] text-white font-black py-4 px-6 rounded-2xl flex items-center gap-3 transition-all transform active:scale-95 shadow-xl shadow-orange-900/20 uppercase tracking-widest text-[10px]"
                    >
                        <Plus size={18} />
                        Loyer / Salaires
                    </button>
                </div>
            </div>

            {/* Performance Visualization */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 bg-[#112240] rounded-[3rem] p-8 border border-blue-900/30 shadow-2xl h-[400px]">
                    <div className="flex justify-between items-center mb-6">
                        <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                            <BarChart3 size={18} className="text-blue-400" />
                            Performance vs Objectifs ({currentMonth})
                        </h3>
                    </div>
                    <ResponsiveContainer width="100%" height="85%">
                        <BarChart data={performanceData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                            <XAxis dataKey="name" stroke="#64748B" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                            <YAxis stroke="#64748B" fontSize={10} fontWeight="bold" tickLine={false} axisLine={false} />
                            <Tooltip
                                contentStyle={{ backgroundColor: '#0A192F', border: '1px solid #1E293B', borderRadius: '12px' }}
                                itemStyle={{ fontWeight: 'bold', textTransform: 'uppercase', fontSize: '10px' }}
                            />
                            <Legend wrapperStyle={{ paddingTop: '20px', fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase' }} />
                            <Bar dataKey="target" name="Objectif" fill="#1E293B" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="actual" name="Réel" radius={[4, 4, 0, 0]}>
                                {performanceData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={entry.actual >= entry.target ? '#14B8A6' : '#F43F5E'} />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>

                <div className="bg-[#112240] rounded-[3rem] p-8 border border-blue-900/30 shadow-2xl flex flex-col justify-between">
                    <div>
                        <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2 mb-8">
                            <AlertTriangle size={18} className="text-red-400" />
                            Module Déchets & Pertes
                        </h3>
                        <div className="bg-[#0A192F] p-6 rounded-2xl border border-red-500/20">
                            <div className="flex justify-between items-center mb-1">
                                <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Pertes Déchets</span>
                                <span className="text-sm font-black text-red-500">-{totalWasteCost.toFixed(2)}$</span>
                            </div>
                            <div className="flex items-baseline gap-2">
                                <span className="text-xl font-black text-white">{totalWasteWeight.toFixed(2)}</span>
                                <span className="text-[10px] font-bold text-gray-500 uppercase">KG Perdus</span>
                            </div>
                            <p className="text-[9px] text-red-400 mt-2 font-black uppercase tracking-tighter italic">
                                Taux de perte: {grossRevenue > 0 ? ((totalWasteCost / grossRevenue) * 100).toFixed(2) : 0}% du revenu brut
                            </p>
                        </div>
                    </div>
                    <div className="mt-8 p-4 bg-red-500/5 rounded-2xl border border-red-500/10 italic">
                        <p className="text-[9px] text-gray-400 leading-relaxed">
                            Le coût financier du déchet est calculé automatiquement sur la base du coût unitaire moyen de la recette.
                        </p>
                    </div>
                </div>
            </div>

            {/* RAPPORT DE RENTABILITÉ GLOBAL */}
            <div className="bg-[#112240] rounded-[3rem] border border-blue-900/30 overflow-hidden shadow-2xl relative">
                <div className="absolute top-0 right-0 p-8 opacity-5">
                    <PieChart size={120} className="text-white" />
                </div>

                <div className="p-10">
                    <div className="flex items-center justify-between mb-10">
                        <div className="flex items-center gap-3">
                            <div className="w-2 h-8 bg-[#14B8A6] rounded-full"></div>
                            <h2 className="text-2xl font-black text-white uppercase tracking-tighter">Rapport de Rentabilité Global</h2>
                        </div>
                        <button
                            onClick={() => router.push("/dashboard/accounting/audit")}
                            className="bg-white/5 hover:bg-white/10 text-white font-black py-2 px-4 rounded-xl flex items-center gap-2 transition-all border border-white/10 uppercase tracking-widest text-[9px]"
                        >
                            <FileText size={14} />
                            VOIR LES ÉCRITURES (JOURNAL)
                        </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                        {/* Revenu Brut */}
                        <div className="space-y-4">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Revenu Brut (Ventes)</p>
                            <p className="text-5xl font-black text-white tabular-nums">{grossRevenue.toLocaleString()}$</p>
                            <div className="h-2 bg-[#0A192F] rounded-full overflow-hidden">
                                <div className="h-full bg-blue-500 w-full"></div>
                            </div>
                        </div>

                        {/* Coûts Totaux */}
                        <div className="space-y-4">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Coûts Totaux (Variable + Fixe)</p>
                            <p className="text-5xl font-black text-red-400 tabular-nums">{totalCosts.toLocaleString()}$</p>
                            <div className="h-2 bg-[#0A192F] rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-red-500 transition-all duration-1000"
                                    style={{ width: `${Math.min(100, (totalCosts / (grossRevenue || 1)) * 100)}%` }}
                                ></div>
                            </div>
                            <div className="flex justify-between text-[9px] font-black text-gray-400 uppercase tracking-tighter italic">
                                <span>Mat. & Prod: {(totalVariableCosts).toFixed(2)}$</span>
                                <span>Str: {totalFixedCosts.toFixed(2)}$</span>
                            </div>
                        </div>

                        {/* Résultat Net (Classe 13) */}
                        <div className="space-y-4 p-6 bg-white/5 rounded-3xl border border-white/5 relative overflow-hidden">
                            <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest relative z-10">Résultat Net (Classe 13)</p>
                            <p className={`text-5xl font-black tabular-nums relative z-10 ${netProfit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                                {netProfit.toLocaleString()}$
                            </p>
                            <div className="flex items-center gap-2 relative z-10">
                                <Activity size={14} className={netProfit >= 0 ? 'text-green-500' : 'text-red-500'} />
                                <p className={`text-[10px] font-black uppercase tracking-widest ${netProfit >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                                    {netProfit >= 0 ? `Profit de ${profitPercentage.toFixed(1)}%` : `Déficit de ${Math.abs(profitPercentage).toFixed(1)}%`}
                                </p>
                            </div>
                            {/* Simple Visual Chart (Mini Gauge) */}
                            <div className="absolute bottom-0 left-0 w-full h-1 bg-gray-800">
                                <div
                                    className={`h-full transition-all duration-1000 ${netProfit >= 0 ? 'bg-green-500' : 'bg-red-500'}`}
                                    style={{ width: `${Math.min(100, Math.abs(profitPercentage))}%` }}
                                ></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Smart Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Amortissement Mensuel</p>
                    <p className="text-3xl font-black text-blue-400">{monthlyAmortization.toFixed(2)}$</p>
                    <p className="text-[9px] text-gray-400 mt-2 italic">Charge calculée sur {assets.length} machines</p>
                </div>

                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Ventilation par Unité</p>
                    <p className="text-3xl font-black text-[#FF8C00]">{fixedCostUnitVentilation.toFixed(2)}$</p>
                    <p className="text-[9px] text-gray-400 mt-2 italic">Charges fixes absorbées par unité produite</p>
                </div>

                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Production Totale</p>
                    <p className="text-3xl font-black text-white">{totalProductionVolume} <span className="text-sm">u</span></p>
                    <p className="text-[9px] text-gray-400 mt-2 font-bold uppercase tracking-widest">Base de ventilation</p>
                </div>

                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-2">Charges Fixes Saisies</p>
                    <p className="text-3xl font-black text-white">{monthlyExpensesAmount.toFixed(2)}$</p>
                    <p className="text-[9px] text-gray-400 mt-2 font-bold uppercase tracking-widest">Loyer, Salaires, Énergie</p>
                </div>
            </div>

            {/* Radical Table with Profitability Badges */}
            <div className="bg-[#112240] rounded-[3rem] border border-blue-900/20 overflow-hidden shadow-2xl">
                <div className="p-8 border-b border-blue-900/10 flex items-center justify-between bg-blue-900/5">
                    <h2 className="text-lg font-black uppercase tracking-tighter text-white flex items-center gap-3">
                        <TrendingUp className="text-[#14B8A6]" size={20} />
                        Rentabilité Détaillée par Produit
                    </h2>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="text-[10px] text-gray-500 uppercase font-black tracking-[0.2em] border-b border-blue-900/10 bg-[#0A192F]/40">
                                <th className="px-8 py-5">Produit Fini</th>
                                <th className="px-8 py-5">Prix Vente</th>
                                <th className="px-8 py-5">Coût Tot. (Venti.)</th>
                                <th className="px-8 py-5">Marge Totale</th>
                                <th className="px-8 py-5 text-right">Statut Final</th>
                            </tr>
                        </thead>
                        <tbody>
                            {productStats.map((p) => (
                                <tr key={p.id} className="border-b border-blue-900/5 hover:bg-white/5 transition-all group">
                                    <td className="px-8 py-6">
                                        <p className="font-black text-white uppercase tracking-tight">{p.name}</p>
                                        <div className="flex gap-2 mt-2">
                                            <span className="text-[8px] bg-blue-900/30 text-blue-400 px-2 py-0.5 rounded-full font-black uppercase">Var: {p.variableUnitCOGS.toFixed(2)}$</span>
                                            <span className="text-[8px] bg-orange-900/30 text-orange-400 px-2 py-0.5 rounded-full font-black uppercase">Fix: {p.fixedCostUnitVentilation.toFixed(2)}$</span>
                                        </div>
                                    </td>
                                    <td className="px-8 py-6 text-sm font-bold text-gray-300">{p.price.toFixed(2)}$</td>
                                    <td className="px-8 py-6 text-sm font-black text-white">{p.totalUnitCOGS.toFixed(2)}$</td>
                                    <td className="px-8 py-6">
                                        <p className={`text-sm font-black ${p.totalProductProfit > 0 ? 'text-green-400' : 'text-red-400'}`}>
                                            {p.totalProductProfit.toFixed(2)}$
                                        </p>
                                        <p className="text-[8px] text-gray-500 font-bold uppercase tracking-widest mt-1">Sur {p.totalQtySold} unités</p>
                                    </td>
                                    <td className="px-8 py-6 text-right">
                                        <div className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border ${p.isProfitable ? 'bg-green-500/10 border-green-500/20 text-green-400' : 'bg-red-500/10 border-red-500/20 text-red-400'}`}>
                                            {p.isProfitable ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                                            <span className="text-[10px] font-black uppercase tracking-widest">
                                                {p.isProfitable ? 'Rentable' : 'À Perte'}
                                            </span>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Asset Modal */}
            {showAssetModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
                    <div className="bg-[#112240] w-full max-w-lg rounded-3xl border border-blue-900/30 p-8 shadow-2xl relative animate-in zoom-in duration-300">
                        <h2 className="text-2xl font-black text-white uppercase tracking-tighter mb-6 flex items-center gap-3 text-blue-400">
                            <Plus size={24} />
                            Ajouter une Machine
                        </h2>

                        <form onSubmit={handleAddAsset} className="space-y-4">
                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Désignation</label>
                                <input type="text" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white" placeholder="Machine Premidis" value={assetForm.name} onChange={e => setAssetForm({ ...assetForm, name: e.target.value })} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Valeur d'Achat ($)</label>
                                    <input type="number" step="0.01" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white" value={assetForm.purchaseValue} onChange={e => setAssetForm({ ...assetForm, purchaseValue: parseFloat(e.target.value) })} />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Durée de vie (ans)</label>
                                    <input type="number" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white" value={Math.floor(assetForm.durationMonths / 12)} onChange={e => setAssetForm({ ...assetForm, durationMonths: parseInt(e.target.value) * 12 })} />
                                </div>
                            </div>
                            <button type="submit" className="w-full bg-blue-600 text-white font-black py-4 rounded-2xl uppercase tracking-widest text-xs mt-4">Sauvegarder</button>
                            <button type="button" onClick={() => setShowAssetModal(false)} className="w-full text-gray-500 font-bold uppercase text-[10px] mt-2">Fermer</button>
                        </form>
                    </div>
                </div>
            )}

            {/* Expense Modal */}
            {showExpenseModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
                    <div className="bg-[#112240] w-full max-w-lg rounded-3xl border border-blue-900/30 p-8 shadow-2xl relative animate-in zoom-in duration-300">
                        <h2 className="text-2xl font-black text-white uppercase tracking-tighter mb-6 text-[#FF8C00]">Saisie des Charges Fixes</h2>
                        <form onSubmit={handleAddExpense} className="space-y-4">
                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Description (Loyer, Salaires...)</label>
                                <input type="text" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white" placeholder="Loyer Usine PREMIDIS" value={expenseForm.description} onChange={e => setExpenseForm({ ...expenseForm, description: e.target.value })} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Catégorie</label>
                                    <select className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white" value={expenseForm.category} onChange={e => setExpenseForm({ ...expenseForm, category: e.target.value as any })}><option value="rent">Loyer</option><option value="salaries">Salaires</option><option value="energy">Énergie</option><option value="other">Autre</option></select>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Montant ($)</label>
                                    <input type="number" step="0.01" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white" value={expenseForm.amount} onChange={e => setExpenseForm({ ...expenseForm, amount: parseFloat(e.target.value) })} />
                                </div>
                            </div>
                            <div className="p-4 bg-[#FF8C00]/5 rounded-2xl border border-[#FF8C00]/10 flex items-center gap-3">
                                <Info size={16} className="text-[#FF8C00]" />
                                <p className="text-[10px] text-gray-400 font-medium">Ce montant sera ventilé automatiquement sur la production.</p>
                            </div>
                            <button type="submit" className="w-full bg-[#FF8C00] text-white font-black py-4 rounded-2xl uppercase tracking-widest text-xs mt-4">Enregistrer la Charge</button>
                            <button type="button" onClick={() => setShowExpenseModal(false)} className="w-full text-gray-500 font-bold uppercase text-[10px] mt-2">Annuler</button>
                        </form>
                    </div>
                </div>
            )}

            {/* Objective Modal */}
            {showObjectiveModal && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-4">
                    <div className="bg-[#112240] w-full max-w-sm rounded-[2.5rem] border border-blue-900/30 p-8 shadow-2xl relative animate-in slide-in-from-bottom-10 duration-500">
                        <div className="w-16 h-1 bg-gray-800 rounded-full mx-auto mb-8"></div>
                        <h2 className="text-2xl font-black text-white uppercase tracking-tighter mb-8 text-center flex items-center justify-center gap-3">
                            <Target className="text-[#14B8A6]" size={28} />
                            Objectifs Période
                        </h2>
                        <form onSubmit={handleAddObjective} className="space-y-6">
                            <div>
                                <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Mois de l'Objectif</label>
                                <input type="month" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white font-black" value={objectiveForm.month} onChange={e => setObjectiveForm({ ...objectiveForm, month: e.target.value })} />
                            </div>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Objectif Chiffre d'Affaire ($)</label>
                                    <input type="number" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white font-black text-center text-xl" value={objectiveForm.targetSales} onChange={e => setObjectiveForm({ ...objectiveForm, targetSales: parseFloat(e.target.value) })} />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Cible Production (u)</label>
                                    <input type="number" required className="w-full bg-[#0A192F] border border-blue-900/50 rounded-xl p-4 text-white font-black text-center" value={objectiveForm.targetProduction} onChange={e => setObjectiveForm({ ...objectiveForm, targetProduction: parseFloat(e.target.value) })} />
                                </div>
                            </div>
                            <button type="submit" className="w-full bg-[#14B8A6] text-white font-black py-5 rounded-2xl uppercase tracking-widest text-xs mt-4 shadow-xl shadow-teal-900/20">Valider les Objectifs</button>
                            <button type="button" onClick={() => setShowObjectiveModal(false)} className="w-full text-gray-500 font-bold uppercase text-[10px] mt-2">Fermer</button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
