"use client";

import { useEffect, useState } from "react";
import { db, UserProfile, rechargeUserWallet } from "@/lib/firebase";
import { doc, collection, query, where, getDocs, updateDoc } from "firebase/firestore";
import GenerateInvite from "@/components/dashboard/GenerateInvite";
import { Users, Search, ShieldCheck, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n-context";

export default function AgentsPage() {
    const { profile: user, loading: authLoading } = useAuth();
    const router = useRouter();
    const { t } = useTranslation();
    const [loading, setLoading] = useState(true);
    const [agents, setAgents] = useState<UserProfile[]>([]);
    const [searchQuery, setSearchQuery] = useState("");

    const fetchAgents = async (profile: UserProfile) => {
        let q;
        const role = profile.role?.toLowerCase();
        if (role === "ceo") {
            q = query(collection(db, "users"), where("role", "==", "agent"));
        } else if (role === "director") {
            q = query(collection(db, "users"), where("role", "==", "agent"), where("city", "==", profile.assignedCity));
        } else {
            return;
        }
        const snap = await getDocs(q);
        setAgents(snap.docs.map(d => d.data() as UserProfile));
    };

    useEffect(() => {
        if (!authLoading) {
            if (!user || (user.role?.toLowerCase() !== 'ceo' && user.role?.toLowerCase() !== 'director')) {
                router.push("/dashboard");
                return;
            }
            fetchAgents(user).then(() => setLoading(false));
        }
    }, [user, authLoading, router]);

    const handleRecharge = async (uid: string, name: string) => {
        const amount = prompt(`${t('confirm')} ${name} ($):`, "10.00");
        if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) return;

        try {
            await rechargeUserWallet(uid, parseFloat(amount));
            alert(t('success'));
            if (user) await fetchAgents(user);
        } catch (err) {
            console.error("Recharge error:", err);
            alert(t('error'));
        }
    };

    const handleActivateAgent = async (uid: string, name: string) => {
        if (confirm(`${t('confirm')} ${name} ?`)) {
            try {
                const docRef = doc(db, "users", uid);
                await updateDoc(docRef, {
                    isApproved: true,
                    status: 'actif'
                });
                alert(t('success'));
                if (user) await fetchAgents(user);
            } catch (err) {
                console.error("Activation error:", err);
                alert(t('error'));
            }
        }
    };

    if (authLoading || loading) {
        return (
            <div className="flex h-64 items-center justify-center">
                <Loader2 className="animate-spin text-[#14B8A6]" size={40} />
            </div>
        );
    }

    if (!user) return null;

    const filteredAgents = agents.filter(a =>
        a.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.city?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.agentCode?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div className="space-y-8 animate-in fade-in duration-700 px-4 md:px-0">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold">{t('manage_agents')}</h1>
                    <p className="text-gray-400 mt-1">
                        {user.role?.toUpperCase() === 'CEO' ? t('national_agents_list') : `${t('city_agents_list')} ${user.assignedCity}`}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2 space-y-6">
                    {/* Search Bar */}
                    <div className="bg-[#112240] p-4 rounded-xl border border-blue-900/30 flex items-center gap-4">
                        <Search className="text-gray-500" size={20} />
                        <input
                            type="text"
                            placeholder={t('search_agent_placeholder')}
                            className="bg-transparent border-none outline-none flex-1 text-white"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>

                    {/* Agents Table/Grid */}
                    <div className="bg-[#112240] rounded-xl border border-blue-900/30 overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-[#0A192F] border-b border-blue-900/30">
                                <tr>
                                    <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t('agent_th')}</th>
                                    <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t('city_th')}</th>
                                    <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t('code_th')}</th>
                                    <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider">{t('wallet_th')}</th>
                                    <th className="p-4 text-xs font-bold text-gray-500 uppercase tracking-wider text-right">{t('status_th')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredAgents.map(agent => (
                                    <tr key={agent.uid} className="border-b border-blue-900/10 hover:bg-blue-900/5 transition-colors">
                                        <td className="p-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 bg-blue-500/10 rounded-full flex items-center justify-center text-blue-400 font-bold">
                                                    {agent.name?.charAt(0)}
                                                </div>
                                                <div>
                                                    <p className="text-sm font-bold">{agent.name}</p>
                                                    <p className="text-[10px] text-gray-500">{agent.email}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="p-4">
                                            <span className="text-sm text-gray-300">{agent.city}</span>
                                        </td>
                                        <td className="p-4">
                                            <span className="text-[10px] md:text-xs font-mono text-[#FF8C00] font-bold">{agent.agentCode}</span>
                                        </td>
                                        <td className="p-4">
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-black text-green-500">{(agent.solde_actuel || agent.balance || 0).toFixed(2)}$</span>
                                                {user.role?.toUpperCase() === 'CEO' && (
                                                    <button
                                                        onClick={() => handleRecharge(agent.uid, agent.name || "")}
                                                        className="p-1.5 bg-green-500/10 text-green-500 rounded hover:bg-green-500 hover:text-white transition-all border border-green-500/20"
                                                        title="Recharger"
                                                    >
                                                        <ShieldCheck size={14} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                        <td className="p-4 text-right">
                                            {agent.isApproved ? (
                                                <span className="px-2 py-0.5 bg-green-500/10 text-green-500 rounded text-[10px] font-bold uppercase border border-green-500/20">{t('active_status')}</span>
                                            ) : (
                                                <button
                                                    onClick={() => handleActivateAgent(agent.uid, agent.name || "")}
                                                    className="px-3 py-1 bg-[#FF8C00] text-white rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-[#E67E00] transition-all shadow-lg active:scale-95"
                                                >
                                                    {t('activate_agent_btn')}
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {filteredAgents.length === 0 && (
                            <div className="p-10 text-center text-gray-500">
                                {t('no_agent_found')}
                            </div>
                        )}
                    </div>
                </div>

                <div>
                    <GenerateInvite />
                </div>
            </div>
        </div>
    );
}
