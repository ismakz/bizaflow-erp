"use client";

import { useEffect, useState } from "react";
import { db, AGENT_COMMISSION, SUBSCRIPTION_UNIT_PRICE } from "@/lib/firebase";
import { collection, query, where, getDocs, Timestamp } from "firebase/firestore";
import { Table, Calendar, Users, TrendingUp, Loader2 } from "lucide-react";

interface WeeklyStat {
    agentId: string;
    agentName: string;
    branchesCount: number;
    totalCommission: number;
}

interface WeeklyReportProps {
    cityFilter?: string;
}

export default function WeeklyReport({ cityFilter }: WeeklyReportProps) {
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState<WeeklyStat[]>([]);

    useEffect(() => {
        const fetchWeeklyStats = async () => {
            setLoading(true);
            try {
                // 1. Get date 7 days ago
                const lastWeek = new Date();
                lastWeek.setDate(lastWeek.getDate() - 7);
                const lastWeekTimestamp = Timestamp.fromDate(lastWeek);

                // 2. Fetch payments from last 7 days
                const paymentsRef = collection(db, "subscription_payments");
                let q = query(paymentsRef, where("timestamp", ">=", lastWeekTimestamp));

                if (cityFilter) {
                    q = query(paymentsRef, where("timestamp", ">=", lastWeekTimestamp), where("city", "==", cityFilter));
                }

                const querySnapshot = await getDocs(q);

                const agentGroups: Record<string, { branchesCount: number; totalAmount: number }> = {};

                querySnapshot.forEach((doc) => {
                    const data = doc.data();
                    const agentId = data.agentId || "Direct";
                    const amount = data.amount || 0;

                    if (!agentGroups[agentId]) {
                        agentGroups[agentId] = { branchesCount: 0, totalAmount: 0 };
                    }

                    // numUnits = amount / 2.0
                    const numUnits = Math.round(amount / SUBSCRIPTION_UNIT_PRICE);
                    const branches = Math.max(0, numUnits - 1); // Extra branches excluding HQ

                    agentGroups[agentId].branchesCount += branches;
                    agentGroups[agentId].totalAmount += amount;
                });

                // 3. Fetch Agent Names and Build Result
                const weeklyStats: WeeklyStat[] = [];
                for (const [agentId, data] of Object.entries(agentGroups)) {
                    let agentName = "Vente Directe / CEO";

                    if (agentId !== "Direct") {
                        try {
                            const agentSnap = await getDocs(query(collection(db, "users"), where("uid", "==", agentId)));
                            if (!agentSnap.empty) {
                                const agentData = agentSnap.docs[0].data();
                                agentName = agentData.name || agentData.businessName || agentId;
                            }
                        } catch (err) {
                            console.warn(`Could not fetch name for agent ${agentId}`);
                        }
                    }

                    // Total commission for this agent: numUnits total * $0.10
                    const totalUnits = Math.round(data.totalAmount / SUBSCRIPTION_UNIT_PRICE);
                    const totalCommission = totalUnits * AGENT_COMMISSION;

                    weeklyStats.push({
                        agentId,
                        agentName,
                        branchesCount: data.branchesCount,
                        totalCommission
                    });
                }

                setStats(weeklyStats.sort((a, b) => b.totalCommission - a.totalCommission));
            } catch (error) {
                console.error("Error fetching weekly report:", error);
            } finally {
                setLoading(false);
            }
        };

        fetchWeeklyStats();
    }, []);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="animate-spin text-[#14B8A6]" size={32} />
            </div>
        );
    }

    return (
        <div className="bg-[#112240] rounded-[2.5rem] border border-blue-900/30 overflow-hidden shadow-2xl mt-8">
            <div className="p-8 border-b border-blue-900/10 flex items-center justify-between bg-blue-900/5">
                <div className="flex items-center gap-4">
                    <div className="p-3 bg-orange-500/10 rounded-2xl">
                        <Calendar className="text-[#FF8C00]" size={24} />
                    </div>
                    <div>
                        <h2 className="text-xl font-black uppercase tracking-tighter italic text-white">Rapport Hebdomadaire</h2>
                        <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mt-1">
                            Performances des agents (7 derniers jours)
                        </p>
                    </div>
                </div>
                <Users size={24} className="text-blue-900/20" />
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="text-[10px] text-gray-500 uppercase font-black tracking-[0.2em] border-b border-blue-900/10 bg-[#0A192F]/40">
                            <th className="px-8 py-5">Nom de l&apos;Agent</th>
                            <th className="px-8 py-5 text-center">Succursales Activées</th>
                            <th className="px-8 py-5 text-right">Commissions Générées</th>
                        </tr>
                    </thead>
                    <tbody>
                        {stats.map((stat) => (
                            <tr key={stat.agentId} className="border-b border-blue-900/5 hover:bg-white/5 transition-all group">
                                <td className="px-8 py-6">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center text-[10px] font-black text-blue-400">
                                            {stat.agentName.substring(0, 2).toUpperCase()}
                                        </div>
                                        <span className="font-black text-white group-hover:text-[#FF8C00] transition-colors uppercase italic tracking-tight">
                                            {stat.agentName}
                                        </span>
                                    </div>
                                </td>
                                <td className="px-8 py-6 text-center">
                                    <span className="bg-[#0A192F] px-4 py-1.5 rounded-full border border-blue-900/30 text-xs font-black text-blue-400">
                                        {stat.branchesCount}
                                    </span>
                                </td>
                                <td className="px-8 py-6 text-right">
                                    <div className="flex items-center justify-end gap-2">
                                        <TrendingUp size={14} className="text-[#14B8A6]" />
                                        <span className="text-lg font-black text-[#14B8A6]">{stat.totalCommission.toFixed(2)}$</span>
                                    </div>
                                </td>
                            </tr>
                        ))}
                        {stats.length === 0 && (
                            <tr>
                                <td colSpan={3} className="py-20 text-center">
                                    <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">Aucune activité cette semaine</p>
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
