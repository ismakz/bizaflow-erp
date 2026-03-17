"use client";

import { useState, useEffect, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, orderBy, Timestamp } from "firebase/firestore";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { Loader2, AlertCircle, Filter } from "lucide-react";

interface SalesPieChartProps {
    merchantId: string;
}

const COLORS = ['#F59E0B', '#3B82F6', '#10B981', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316'];

export default function SalesPieChart({ merchantId }: SalesPieChartProps) {
    const [period, setPeriod] = useState<number>(30); // 1, 7, 30
    const [data, setData] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        const fetchSales = async () => {
            setLoading(true);
            setError("");
            try {
                const now = new Date();
                const startDate = new Date();
                startDate.setDate(now.getDate() - (period === 1 ? 0 : period));
                if (period === 1) startDate.setHours(0, 0, 0, 0);
                else startDate.setHours(0, 0, 0, 0);

                const startTimestamp = Timestamp.fromDate(startDate);

                const salesQuery = query(
                    collection(db, "sales"),
                    where("merchantId", "==", merchantId),
                    where("timestamp", ">=", startTimestamp),
                    orderBy("timestamp", "desc")
                );

                const snap = await getDocs(salesQuery);
                const aggregation: { [key: string]: number } = {};

                snap.docs.forEach(doc => {
                    const sale = doc.data();
                    if (sale.items && Array.isArray(sale.items)) {
                        sale.items.forEach((item: any) => {
                            const name = item.productName || "Inconnu";
                            aggregation[name] = (aggregation[name] || 0) + (item.quantity || 0);
                        });
                    } else if (sale.productName) {
                        const name = sale.productName;
                        const qty = sale.quantity || 0;
                        aggregation[name] = (aggregation[name] || 0) + qty;
                    }
                });

                const chartData = Object.entries(aggregation)
                    .sort((a, b) => b[1] - a[1])
                    .map(([name, value]) => ({ name, value }));

                setData(chartData);
            } catch (err: any) {
                console.error("Error fetching pie chart data:", err);
                setError("Erreur lors de la récupération des données.");
            } finally {
                setLoading(false);
            }
        };

        if (merchantId) {
            fetchSales();
        }
    }, [merchantId, period]);

    const topProduct = useMemo(() => {
        if (data.length === 0) return null;
        return data[0].name;
    }, [data]);

    return (
        <div className="bg-[#112240] p-8 rounded-3xl border border-blue-500/10 shadow-xl flex flex-col h-full min-h-[400px]">
            <div className="flex items-center justify-between mb-8">
                <div>
                    <h3 className="text-white font-black text-sm uppercase tracking-widest flex items-center gap-2">
                        <Filter size={16} className="text-blue-400" />
                        Répartition des Ventes
                    </h3>
                    <p className="text-[10px] font-bold text-gray-500 uppercase tracking-widest mt-1">Par volume de produits</p>
                </div>

                <div className="flex bg-[#0A192F] p-1 rounded-xl border border-blue-900/20">
                    <button
                        onClick={() => setPeriod(1)}
                        className={`text-[9px] font-black px-3 py-1.5 rounded-lg transition-all ${period === 1 ? 'bg-blue-500 text-white' : 'text-gray-500 hover:text-white'}`}
                    >
                        JOUR
                    </button>
                    <button
                        onClick={() => setPeriod(7)}
                        className={`text-[9px] font-black px-3 py-1.5 rounded-lg transition-all ${period === 7 ? 'bg-blue-500 text-white' : 'text-gray-500 hover:text-white'}`}
                    >
                        7J
                    </button>
                    <button
                        onClick={() => setPeriod(30)}
                        className={`text-[9px] font-black px-3 py-1.5 rounded-lg transition-all ${period === 30 ? 'bg-blue-500 text-white' : 'text-gray-500 hover:text-white'}`}
                    >
                        30J
                    </button>
                </div>
            </div>

            <div className="flex-1 relative min-h-[250px] flex items-center justify-center">
                {loading ? (
                    <div className="flex flex-col items-center gap-4">
                        <Loader2 className="animate-spin text-blue-500" size={32} />
                        <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest">Calcul en cours...</span>
                    </div>
                ) : data.length === 0 ? (
                    <div className="flex flex-col items-center gap-4 text-center">
                        <AlertCircle className="text-gray-600" size={48} />
                        <div>
                            <p className="text-gray-400 font-black text-xs uppercase tracking-widest">Aucune donnée disponible</p>
                            <p className="text-[9px] text-gray-600 font-bold uppercase mt-1">Aucune vente enregistrée sur cette période</p>
                        </div>
                    </div>
                ) : (
                    <>
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={data}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={70}
                                    outerRadius={90}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    {data.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip
                                    contentStyle={{ backgroundColor: '#0A192F', border: '1px solid #1d4ed830', borderRadius: '12px', fontSize: '10px', fontWeight: 'bold' }}
                                    itemStyle={{ color: '#fff' }}
                                />
                                <Legend
                                    layout="horizontal"
                                    verticalAlign="bottom"
                                    align="center"
                                    wrapperStyle={{ fontSize: '9px', fontWeight: '900', textTransform: 'uppercase', paddingTop: '20px' }}
                                />
                            </PieChart>
                        </ResponsiveContainer>

                        {/* Center Text for Donut */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-8">
                            <span className="text-[8px] font-black text-gray-500 uppercase tracking-widest leading-none mb-1">Top Vente</span>
                            <span className="text-white font-black text-sm uppercase tracking-tighter text-center max-w-[120px] line-clamp-2 px-2">
                                {topProduct}
                            </span>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
