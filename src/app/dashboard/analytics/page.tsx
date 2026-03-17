'use client';

import React, { useState, useEffect } from 'react';
import {
    collection,
    query,
    where,
    onSnapshot,
    orderBy
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    LineChart,
    Line,
    PieChart,
    Pie,
    Cell
} from 'recharts';
import {
    TrendingUp,
    PieChart as PieIcon,
    BarChart3,
    Calendar,
    Download
} from 'lucide-react';
import { motion } from 'framer-motion';

const COLORS = ['#0f2a66', '#f59b2a', '#10b981', '#ef4444', '#f59e0b'];

import { useTranslation } from "@/lib/i18n-context";

export default function AnalyticsPage() {
    const { t } = useTranslation();
    const { tenantData } = useAuth();
    const [transactions, setTransactions] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!tenantData?.id) return;

        const q = query(
            collection(db, 'transactions'),
            where('tenantId', '==', tenantData.id),
            orderBy('date', 'asc')
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const docs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            setTransactions(docs);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [tenantData?.id]);

    // Aggregate data for charts
    const chartData = transactions.reduce((acc: any[], t) => {
        const existing = acc.find(item => item.date === t.date);
        if (existing) {
            if (t.type === 'income') existing.revenus += t.amount;
            else existing.depenses += t.amount;
        } else {
            acc.push({
                date: t.date,
                revenus: t.type === 'income' ? t.amount : 0,
                depenses: t.type === 'expense' ? t.amount : 0
            });
        }
        return acc;
    }, []);

    const categoryData = transactions.reduce((acc: any[], t) => {
        const cat = t.category || 'Autre';
        const existing = acc.find(item => item.name === cat);
        if (existing) existing.value += t.amount;
        else acc.push({ name: cat, value: t.amount });
        return acc;
    }, []);

    return (
        <div className="space-y-8 animate-in fade-in duration-700">
            {/* Header section */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-primary">{t('business_analytics_title')}</h1>
                    <p className="text-text-muted text-sm">{t('business_analytics_desc')}</p>
                </div>
                <button className="btn btn-outline flex items-center gap-2">
                    <Download size={18} />
                    {t('export_pdf')}
                </button>
            </div>

            {/* Main stats layout */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Revenue vs Expenses Chart */}
                <div className="bg-white p-8 rounded-3xl shadow-sm border border-border">
                    <div className="flex items-center justify-between mb-8">
                        <h2 className="text-lg font-bold text-primary flex items-center gap-2">
                            <TrendingUp size={20} className="text-secondary" />
                            {t('revenue_vs_expenses')}
                        </h2>
                    </div>
                    <div className="h-80 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                                <Tooltip
                                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }}
                                />
                                <Bar dataKey="revenus" fill="#0f2a66" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="depenses" fill="#f59b2a" radius={[4, 4, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Category Breakdown */}
                <div className="bg-white p-8 rounded-3xl shadow-sm border border-border">
                    <h2 className="text-lg font-bold text-primary mb-8 flex items-center gap-2">
                        <PieIcon size={20} className="text-secondary" />
                        {t('category_breakdown')}
                    </h2>
                    <div className="h-80 w-full flex items-center">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={categoryData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={60}
                                    outerRadius={100}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    {categoryData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="space-y-2">
                            {categoryData.map((cat, i) => (
                                <div key={i} className="flex items-center gap-2 text-sm">
                                    <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }}></div>
                                    <span className="font-medium text-text-main truncate w-24">{cat.name}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Trend Line */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="bg-white p-6 rounded-3xl shadow-sm border border-border lg:col-span-2"
                >
                    <div className="flex items-center gap-2 mb-6">
                        <BarChart3 size={20} className="text-secondary" />
                        <h3 className="font-bold text-primary text-lg">Tendance du Flux de Trésorerie</h3>
                    </div>
                    <div className="h-80 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={chartData}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                                <Tooltip />
                                <Line
                                    type="monotone"
                                    dataKey="revenus"
                                    stroke="#0f2a66"
                                    strokeWidth={3}
                                    dot={{ r: 4, fill: '#0f2a66' }}
                                    activeDot={{ r: 6 }}
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </motion.div>
            </div>
        </div>
    );
}
