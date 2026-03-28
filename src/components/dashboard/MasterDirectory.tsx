"use client";

import { useState, useEffect } from "react";
import { db, UserProfile, resetUserBalance, recordSubscriptionPayment, approveUserProfile, deleteUserProfile, rechargeUserWallet, getMerchantPlan, getPlanPrice } from "@/lib/firebase";
import { collection, onSnapshot, query, orderBy, where, doc, getDoc, updateDoc } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useTranslation } from "@/lib/i18n-context";
import {
    ChevronDown,
    ChevronRight,
    MapPin,
    User,
    Users,
    Search,
    Filter,
    ArrowRight,
    Wallet,
    ShoppingBag,
    Info,
    Check,
    CheckCircle2,
    Eye,
    ShieldCheck,
    Trash2,
    Tag
} from "lucide-react";


export default function MasterDirectory() {
    const { profile: currentUser } = useAuth();
    const { t } = useTranslation();
    const [loading, setLoading] = useState(true);
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [expandedCities, setExpandedCities] = useState<string[]>([]);
    const [searchQuery, setSearchQuery] = useState("");
    const [roleFilter, setRoleFilter] = useState("all");
    const [selectedProof, setSelectedProof] = useState<{ url: string; name: string; amount: number; uid: string } | null>(null);

    useEffect(() => {
        const q = query(collection(db, "users"), orderBy("createdAt", "desc"));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            setUsers(snapshot.docs.map(doc => doc.data() as UserProfile));
            setLoading(false);
        }, (err) => {
            console.error("Snapshot error:", err);
            setLoading(false);
        });

        return () => unsubscribe();
    }, []);


    const toggleCity = (city: string) => {
        setExpandedCities(prev =>
            prev.includes(city) ? prev.filter(c => c !== city) : [...prev, city]
        );
    };

    const handleResetBalance = async (uid: string, name: string) => {
        if (confirm(`${t('confirm')} ${name} ?`)) {
            try {
                await updateDoc(doc(db, "users", uid), {
                    solde_performance: 0
                });
                alert(t('success'));
            } catch (err) {
                console.error("Reset error:", err);
                alert(t('error'));
            }
        }
    };

    const handleApproveMerchant = async (uid: string, name: string) => {
        if (confirm(`${t('confirm')} ${name} ?`)) {
            try {
                await approveUserProfile(uid);
                alert(t('success'));
            } catch (err) {
                console.error("Approval error:", err);
                alert(t('error'));
            }
        }
    };

    const handleValidateSubscription = async (merchantId: string, name: string, amount: number) => {
        if (confirm(`${t('confirm')} ${name} ($${amount})?`)) {
            try {
                await recordSubscriptionPayment(merchantId, amount);
                alert(t('success'));
            } catch (err) {
                console.error("Subscription error:", err);
                alert(t('error'));
            }
        }
    };

    const handleDeleteUser = async (uid: string, name: string, role: string) => {
        if (confirm(`${t('action_required')} : ${name} (${role}) ?`)) {
            try {
                await deleteUserProfile(uid);
                alert(t('success'));
            } catch (err) {
                console.error("Delete error:", err);
                alert(t('error'));
            }
        }
    };

    const handleRecharge = async (uid: string, name: string) => {
        const amount = prompt(`Entrez le montant de la recharge pour ${name} ($):`, "10.00");
        if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) return;

        try {
            await rechargeUserWallet(uid, parseFloat(amount));
            alert(t('success'));
        } catch (err) {
            console.error("Recharge error:", err);
            alert(t('error'));
        }
    };


    const handleActivateAgent = async (uid: string, name: string) => {
        if (confirm(`${t('confirm')} ${name} ?`)) {
            try {
                await updateDoc(doc(db, "users", uid), {
                    isApproved: true,
                    status: 'actif'
                });
                alert(t('success'));
            } catch (err) {
                console.error("Activation error:", err);
                alert(t('error'));
            }
        }
    };

    if (loading) return <div className="text-gray-400 animate-pulse">{t('loading_master_directory')}</div>;

    // Optimized filtering
    const filteredUsers = users.filter(u => {
        // Hierarchical Security: Directors only see their city
        if (currentUser?.role === 'director' && u.city !== currentUser.assignedCity) {
            return false;
        }

        const matchesSearch =
            u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            u.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            u.agentCode?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            u.city?.toLowerCase().includes(searchQuery.toLowerCase());

        const matchesRole = roleFilter === "all" || u.role === roleFilter;

        return matchesSearch && matchesRole;
    });

    // Dynamic Cities Deduction
    const cityGroups = Array.from(new Set(users.map(u => u.city || u.assignedCity).filter(Boolean))).map(city => {
        // Hierarchical Security: Directors only see their assigned city
        if (currentUser?.role === 'director' && city !== currentUser.assignedCity) {
            return null;
        }

        const cityUsers = filteredUsers.filter(u => u.city === city || u.assignedCity === city);
        if (cityUsers.length === 0 && searchQuery !== "") return null;

        const cityDirector = users.find(u => u.role === 'director' && (u.city === city || u.assignedCity === city));
        const cityAgents = cityUsers.filter(u => u.role === 'agent');

        // Find the latest creation date in this city for sorting (using all users in city for stability)
        const allUsersInCity = users.filter(u => u.city === city || u.assignedCity === city);
        const latestTimestamp = Math.max(...allUsersInCity.map(u => u.createdAt?.toMillis ? u.createdAt.toMillis() : 0), 0);

        return { city, director: cityDirector, agents: cityAgents, total: cityUsers.length, latestTimestamp, country: cityDirector?.country || cityDirector?.assignedCountry };
    })
        .filter((group): group is any => group !== null)
        .sort((a, b) => b.latestTimestamp - a.latestTimestamp);

    return (
        <div className="space-y-6">
            {/* Search & Global Filter Bar */}
            <div className="flex flex-col md:flex-row items-center gap-4 bg-[#0A192F] p-4 rounded-xl border border-blue-900/30">
                <div className="relative flex-1 w-full">
                    <Search className="absolute left-3 top-2.5 text-gray-500" size={18} />
                    <input
                        type="text"
                        placeholder={t('search_directory_placeholder')}
                        className="w-full bg-[#112240] border border-blue-900/50 rounded-lg pl-10 pr-4 py-2 text-sm text-white focus:border-[#FF8C00] outline-none"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <div className="flex items-center gap-2 w-full md:w-auto">
                    <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="bg-[#112240] border border-blue-900/50 rounded-lg px-4 py-2 text-xs text-gray-300 outline-none focus:border-[#FF8C00]"
                    >
                        <option value="all">{t('all_roles')}</option>
                        <option value="director">{t('directors')}</option>
                        <option value="agent">{t('agents')}</option>
                    </select>
                    <button className="p-2 bg-[#112240] border border-blue-900/50 rounded-lg text-gray-400 hover:text-white transition-colors">
                        <Filter size={18} />
                    </button>
                </div>
            </div>

            {/* Hierarchical List */}
            <div className="space-y-4">
                {(cityGroups as any[]).map((group) => {
                    const { city, director, agents } = group;
                    const isExpanded = expandedCities.includes(city);

                    return (
                        <div key={city} className="bg-[#112240] rounded-xl border border-blue-900/30 overflow-hidden shadow-xl">
                            {/* City Header */}
                            <button
                                onClick={() => toggleCity(city)}
                                className="w-full flex items-center justify-between p-5 hover:bg-blue-900/10 transition-colors group"
                            >
                                <div className="flex items-center gap-4">
                                    <div className="p-3 bg-blue-500/10 rounded-xl group-hover:scale-110 transition-transform">
                                        <MapPin size={22} className="text-blue-400" />
                                    </div>
                                    <div className="text-left">
                                        <h3 className="text-xl font-bold text-white tracking-tight">{city}</h3>
                                        <p className="text-xs text-gray-400 font-medium">
                                            {director ? `${t('under_direction_of')} ${director.name}` : t('awaiting_director')} • {agents.length} {t('active_agents')}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-4">
                                    {director && (
                                        <div className="hidden md:flex flex-col items-end px-4 border-r border-blue-900/20">
                                            <p className="text-[10px] text-gray-500 uppercase font-black tracking-tighter">{t('city_budget')}</p>
                                            <p className="text-sm font-bold text-[#FF8C00]">{(director.solde_performance || 0).toFixed(2)}$</p>
                                        </div>
                                    )}
                                    {isExpanded ? <ChevronDown size={20} className="text-gray-500" /> : <ChevronRight size={20} className="text-gray-500" />}
                                </div>
                            </button>

                            {/* Expanded Content */}
                            {isExpanded && (
                                <div className="p-6 pt-0 border-t border-blue-900/10 bg-[#0A192F]/40">
                                    <div className="mt-6 space-y-6">
                                        {/* Director Detail Card */}
                                        {director && (
                                            <div className="bg-[#112240] p-5 rounded-2xl border border-blue-500/20 shadow-lg relative overflow-hidden group">
                                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-12 h-12 bg-blue-500/10 rounded-xl flex items-center justify-center border border-blue-500/20">
                                                            <User size={24} className="text-blue-400" />
                                                        </div>
                                                        <div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-black text-lg text-white">{director.name}</span>
                                                                <span className="bg-blue-500/20 text-blue-400 text-[9px] px-2 py-0.5 rounded-full font-black border border-blue-500/30">{t('master_director')}</span>
                                                            </div>
                                                            <p className="text-xs text-gray-500 font-medium">{director.email}</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-4">
                                                        <div className="bg-[#0A192F] px-4 py-2 rounded-xl border border-blue-900/30">
                                                            <p className="text-[9px] text-gray-500 uppercase font-bold">Agents</p>
                                                            <p className="text-lg font-bold text-white">{agents.length}</p>
                                                        </div>
                                                        <div className="bg-[#0A192F] px-4 py-2 rounded-xl border border-blue-900/30 flex items-center gap-4">
                                                            <div>
                                                                <p className="text-[9px] text-gray-500 uppercase font-bold">{t('balance_to_pay')}</p>
                                                                <p className="text-lg font-bold text-[#FF8C00]">{(director.solde_performance || 0).toFixed(2)}$</p>
                                                            </div>
                                                            {(director.solde_performance || 0) > 0 && (
                                                                <button
                                                                    onClick={() => handleResetBalance(director.uid, director.name || "")}
                                                                    className="bg-[#FF8C00]/10 text-[#FF8C00] px-3 py-1.5 rounded-lg text-[9px] font-black border border-[#FF8C00]/20 hover:bg-[#FF8C00] hover:text-white transition-all uppercase tracking-tighter"
                                                                >
                                                                    {t('validate_payment')}
                                                                </button>
                                                            )}
                                                            {currentUser?.role?.toUpperCase() === 'CEO' && (
                                                                <button
                                                                    onClick={() => handleDeleteUser(director.uid, director.name || "", "Directeur")}
                                                                    className="bg-red-500/10 text-red-500 p-2 rounded-lg border border-red-500/20 hover:bg-red-500 hover:text-white transition-all"
                                                                    title="Supprimer le Directeur"
                                                                >
                                                                    <Trash2 size={16} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Agents Grid */}
                                        <div className="space-y-3">
                                            <h4 className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] flex items-center gap-2 px-1">
                                                <ArrowRight size={12} className="text-[#FF8C00]" /> {t('agent_squads_title')}
                                            </h4>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {agents.length > 0 ? (
                                                    agents.map((agent: UserProfile) => {
                                                        const agentMerchants = users.filter(m => m.role === 'merchant' && (m.agentId === agent.uid || m.recruitedBy === agent.uid));
                                                        return (
                                                            <div key={agent.uid} className="bg-[#112240] p-4 rounded-xl border border-blue-900/20 hover:border-[#FF8C00]/40 hover:bg-blue-900/5 transition-all group flex flex-col gap-4 overflow-hidden relative">
                                                                <div className="flex items-center justify-between">
                                                                    <div className="flex items-center gap-3">
                                                                        <div className="w-10 h-10 bg-orange-500/10 rounded-lg flex items-center justify-center border border-orange-500/10 group-hover:bg-[#FF8C00]/20 transition-colors">
                                                                            <User size={18} className="text-[#FF8C00]" />
                                                                        </div>
                                                                        <div>
                                                                            <p className="text-sm font-bold text-gray-200 group-hover:text-white">{agent.name}</p>
                                                                            <div className="flex items-center gap-2 mt-0.5">
                                                                                <span className="text-[9px] bg-white/5 text-gray-500 px-1.5 py-0.5 rounded font-mono uppercase tracking-tighter">{agent.agentCode || "NO-CODE"}</span>
                                                                                <span className={`text-[9px] font-bold uppercase tracking-tighter ${agent.isApproved ? 'text-green-500/80' : 'text-orange-500/80 animate-pulse'}`}>
                                                                                    {agent.isApproved ? t('active_status') : t('pending_status')}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-right z-10">
                                                                        <div className="flex items-center justify-end gap-1.5">
                                                                            <ShoppingBag size={12} className="text-gray-500" />
                                                                            <span className="text-sm font-black text-white">{agentMerchants.length}</span>
                                                                        </div>
                                                                        <div className="flex items-center gap-2">
                                                                            <p className="text-[10px] font-black text-[#FF8C00]">{(agent.solde_performance || 0).toFixed(2)}$</p>
                                                                            <div className="flex items-center gap-2">
                                                                                {!agent.isApproved && (
                                                                                    <button
                                                                                        onClick={(e) => { e.stopPropagation(); handleActivateAgent(agent.uid, agent.name || ""); }}
                                                                                        className="bg-[#FF8C00] text-white px-2 py-1 rounded text-[8px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-[0_0_10px_rgba(255,140,0,0.3)]"
                                                                                    >
                                                                                        {t('activate')}
                                                                                    </button>
                                                                                )}
                                                                                {(agent.solde_performance || 0) > 0 && (
                                                                                    <button
                                                                                        onClick={(e) => { e.stopPropagation(); handleResetBalance(agent.uid, agent.name || ""); }}
                                                                                        className="bg-[#FF8C00]/20 p-1.5 rounded text-[#FF8C00] hover:bg-[#FF8C00] hover:text-white transition-all"
                                                                                        title="Valider le paiement"
                                                                                    >
                                                                                        <Check size={12} />
                                                                                    </button>
                                                                                )}
                                                                                {currentUser?.role?.toUpperCase() === 'CEO' && (
                                                                                    <button
                                                                                        onClick={(e) => { e.stopPropagation(); handleRecharge(agent.uid, agent.name || ""); }}
                                                                                        className="bg-green-500/20 p-1.5 rounded text-green-500 hover:bg-green-500 hover:text-white transition-all border border-green-500/20"
                                                                                        title="Recharger le Portefeuille"
                                                                                    >
                                                                                        <Wallet size={12} />
                                                                                    </button>
                                                                                )}
                                                                                {currentUser?.role?.toUpperCase() === 'CEO' && (
                                                                                    <button
                                                                                        onClick={(e) => { e.stopPropagation(); handleDeleteUser(agent.uid, agent.name || "", "Agent"); }}
                                                                                        className="bg-red-500/10 p-1.5 rounded text-red-500 hover:bg-red-500 hover:text-white border border-red-500/20 transition-all"
                                                                                        title="Supprimer l'Agent"
                                                                                    >
                                                                                        <Trash2 size={12} />
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                {/* Merchant List for this Agent (Mini nested view) */}
                                                                {agentMerchants.length > 0 ? (
                                                                    <div className="pt-3 border-t border-blue-900/10 space-y-2">
                                                                        {agentMerchants.map(merchant => (
                                                                            <div key={merchant.uid} className="flex items-center justify-between bg-[#0A192F]/50 p-2 rounded-lg border border-blue-900/20">
                                                                                <div className="flex items-center gap-2">
                                                                                    <div className={`w-2 h-2 rounded-full ${merchant.isApproved ? 'bg-green-500' : 'bg-red-500 animate-pulse'}`}></div>
                                                                                    <div className="flex flex-col">
                                                                                        <span className="text-[10px] text-gray-300 font-bold">{merchant.businessName || merchant.name}</span>
                                                                                        <div className="flex items-center gap-1.5">
                                                                                            <span className={`text-[8px] px-1.5 py-0.5 rounded font-black uppercase border ${(() => {
                                                                                                const p = getMerchantPlan(merchant);
                                                                                                if (p === "microfinance")  return "bg-amber-500/15 text-amber-400 border-amber-500/40";
                                                                                                if (p === "supermarket")   return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                                                                                                if (p === "industry")      return "bg-teal-500/10 text-teal-500 border-teal-500/20";
                                                                                                if (p === "business")      return "bg-orange-500/10 text-orange-500 border-orange-500/20";
                                                                                                if (p === "school")        return "bg-rose-500/10 text-rose-400 border-rose-500/20";
                                                                                                if (p === "avec")          return "bg-violet-500/10 text-violet-400 border-violet-500/20";
                                                                                                return "bg-blue-500/10 text-blue-400 border-blue-500/20";
                                                                                            })()}`}>
                                                                                                {getMerchantPlan(merchant)}
                                                                                            </span>
                                                                                        </div>
                                                                                    </div>
                                                                                    {!merchant.isApproved && (
                                                                                        <span className="text-[8px] bg-red-500/10 text-red-500 px-1.5 py-0.5 rounded border border-red-500/20 font-black uppercase">
                                                                                            {merchant.paymentStatus === 'pending' ? t('payment_to_verify') : t('pending_status')}
                                                                                        </span>
                                                                                    )}
                                                                                    {merchant.paymentProofUrl && !merchant.isApproved && (
                                                                                        <button
                                                                                            onClick={() => setSelectedProof({
                                                                                                url: merchant.paymentProofUrl || "",
                                                                                                name: merchant.businessName || merchant.name || "Inconnu",
                                                                                                amount: merchant.totalDue || getPlanPrice(getMerchantPlan(merchant)),
                                                                                                uid: merchant.uid
                                                                                            })}
                                                                                            className="p-1 hover:bg-white/10 rounded transition-colors text-blue-400"
                                                                                            title="Voir la preuve"
                                                                                        >
                                                                                            <Eye size={12} />
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                                <div className="flex flex-col items-end gap-1">
                                                                                    {/* Security Plan Detection */}
                                                                                    <p className="text-[8px] text-blue-400 font-bold uppercase tracking-tighter opacity-80">
                                                                                        Plan {getMerchantPlan(merchant).toUpperCase()} détecté
                                                                                    </p>

                                                                                    <div className="flex gap-2">
                                                                                        {!merchant.isApproved ? (
                                                                                            <div className="flex flex-col items-end gap-1">
                                                                                                <button
                                                                                                    onClick={() => {
                                                                                                        const expectedAmount = getPlanPrice(getMerchantPlan(merchant));
                                                                                                        if (merchant.paymentStatus === 'pending') {
                                                                                                            setSelectedProof({
                                                                                                                url: merchant.paymentProofUrl || "",
                                                                                                                name: merchant.businessName || merchant.name || "Inconnu",
                                                                                                                amount: merchant.totalDue || expectedAmount,
                                                                                                                uid: merchant.uid
                                                                                                            });
                                                                                                        } else {
                                                                                                            handleApproveMerchant(merchant.uid, merchant.businessName || merchant.name || "");
                                                                                                        }
                                                                                                    }}
                                                                                                    className={`text-[9px] px-2 py-1 rounded border transition-all uppercase font-black ${merchant.paymentStatus === 'pending' ? 'bg-green-500 text-white border-green-600 shadow-[0_0_15px_rgba(34,197,94,0.3)] hover:scale-105' : 'bg-[#FF8C00]/10 text-[#FF8C00] border-[#FF8C00]/20 hover:bg-[#FF8C00] hover:text-white'}`}
                                                                                                >
                                                                                                    {merchant.paymentStatus === 'pending' ? `Vérifier Paiement` : `Valider ($${getPlanPrice(getMerchantPlan(merchant)).toFixed(2)})`}
                                                                                                </button>
                                                                                                {/* Visual Alert for Pending */}
                                                                                                <span className="text-[10px] font-black text-red-500 animate-pulse bg-red-500/10 px-2 rounded-full border border-red-500/20">
                                                                                                    Dû: ${(merchant.totalDue || getPlanPrice(getMerchantPlan(merchant))).toFixed(2)}
                                                                                                </span>
                                                                                            </div>
                                                                                        ) : (
                                                                                            <button
                                                                                                onClick={() => handleValidateSubscription(merchant.uid, merchant.businessName || merchant.name || "", getPlanPrice(getMerchantPlan(merchant)))}
                                                                                                className="text-[9px] bg-blue-500/10 text-blue-400 px-2 py-1 rounded border border-blue-500/20 hover:bg-blue-500 hover:text-white transition-all uppercase font-black"
                                                                                            >
                                                                                                Valider ($${getPlanPrice(getMerchantPlan(merchant)).toFixed(2)})
                                                                                            </button>
                                                                                        )}
                                                                                    </div>
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                ) : (
                                                                    <div className="pt-2 border-t border-blue-900/10">
                                                                        <p className="text-[9px] text-red-400 opacity-40 font-mono italic">
                                                                            DEBUG : Aucun marchand lié à agentId ({agent.uid})
                                                                        </p>
                                                                    </div>
                                                                )}

                                                                <div className="absolute bottom-0 right-0 w-24 h-24 bg-[#FF8C00]/5 rounded-full blur-3xl -mr-10 -mb-10 pointer-events-none group-hover:bg-[#FF8C00]/10 transition-colors"></div>
                                                            </div>
                                                        );
                                                    })
                                                ) : (
                                                    <div className="col-span-full py-10 bg-blue-900/5 rounded-xl border border-dashed border-blue-900/20 flex flex-col items-center justify-center opacity-40">
                                                        <Users size={32} className="text-blue-400 mb-2" />
                                                        <p className="text-xs italic text-gray-400">{t('no_agent_assigned')}</p>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {cityGroups.length === 0 && (
                <div className="text-center py-20 bg-[#112240] rounded-2xl border border-dashed border-blue-900/30">
                    <Info size={40} className="mx-auto text-gray-600 mb-4" />
                    <p className="text-gray-400 font-medium">{t('no_result_found')} "{searchQuery}"</p>
                    <button
                        onClick={() => { setSearchQuery(""); setRoleFilter("all"); }}
                        className="mt-4 text-[#FF8C00] text-sm font-bold hover:underline"
                    >
                        {t('reset_filters')}
                    </button>
                </div>
            )}
            {/* Proof View Modal */}
            {selectedProof && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
                    <div className="bg-[#112240] w-full max-w-lg rounded-[2.5rem] border border-blue-900/30 overflow-hidden shadow-2xl animate-in zoom-in duration-300">
                        <div className="p-8 space-y-6">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-xl font-black text-white uppercase tracking-tighter">{t('payment_proof')}</h3>
                                    <p className="text-xs text-gray-400 font-medium mt-1">{selectedProof.name}</p>
                                </div>
                                <button
                                    onClick={() => setSelectedProof(null)}
                                    className="p-2 hover:bg-white/5 rounded-full transition-colors"
                                >
                                    <MapPin size={24} className="text-gray-500 rotate-45" /> {/* Using MapPin as close icon for now or just generic X if available */}
                                </button>
                            </div>

                            <div className="aspect-video bg-[#0A192F] rounded-2xl border-2 border-dashed border-blue-900/30 flex items-center justify-center overflow-hidden">
                                {selectedProof.url.startsWith('http') ? (
                                    <img src={selectedProof.url} alt="Preuve" className="w-full h-full object-contain" />
                                ) : (
                                    <div className="text-center p-6">
                                        <p className="text-2xl font-black text-[#FF8C00] mb-2 uppercase tracking-widest">{selectedProof.url}</p>
                                        <p className="text-[10px] text-gray-500 font-bold uppercase">{t('transaction_id_ref')}</p>
                                    </div>
                                )}
                            </div>

                            <div className="bg-blue-500/5 p-5 rounded-2xl border border-blue-500/10 flex items-center justify-between">
                                <div>
                                    <p className="text-[9px] text-blue-400 font-black uppercase tracking-widest">{t('amount_to_validate')}</p>
                                    <p className="text-2xl font-black text-white">{selectedProof.amount.toFixed(2)}$</p>
                                </div>
                                <ShieldCheck size={32} className="text-blue-400 opacity-20" />
                            </div>

                            <div className="flex flex-col gap-3">
                                <button
                                    onClick={async () => {
                                        const userRef = doc(db, "users", selectedProof.uid);
                                        await updateDoc(userRef, { totalDue: selectedProof.amount }); // Ensure Firestore has the amount we validate
                                        await handleApproveMerchant(selectedProof.uid, selectedProof.name);
                                        setSelectedProof(null);
                                    }}
                                    className="w-full bg-green-500 text-white font-black py-4 rounded-2xl hover:bg-green-600 transition-all flex items-center justify-center gap-2 uppercase text-xs tracking-widest shadow-lg"
                                >
                                    <CheckCircle2 size={18} />
                                    {t('confirm_and_activate')}
                                </button>
                                <button
                                    onClick={() => setSelectedProof(null)}
                                    className="w-full py-4 text-gray-500 font-black uppercase text-[10px] hover:text-white transition-colors"
                                >
                                    {t('close')}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
