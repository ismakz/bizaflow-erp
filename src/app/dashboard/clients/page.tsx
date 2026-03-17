'use client';

import React, { useState, useEffect } from 'react';
import {
    collection,
    query,
    where,
    onSnapshot,
    addDoc,
    serverTimestamp
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import {
    Plus,
    Search,
    UserPlus,
    MoreHorizontal,
    Mail,
    Phone,
    Filter
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

import { useTranslation } from "@/lib/i18n-context";

export default function ClientsPage() {
    const { t } = useTranslation();
    const { tenantData } = useAuth();
    const [clients, setClients] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);

    // New Client Form State
    const [newClient, setNewClient] = useState({
        name: '',
        email: '',
        phone: '',
        city: '',
        address: ''
    });

    useEffect(() => {
        if (!tenantData?.id) return;

        const q = query(
            collection(db, 'clients'),
            where('tenantId', '==', tenantData.id)
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const docs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            setClients(docs);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [tenantData?.id]);

    const handleAddClient = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tenantData?.id) return;

        try {
            await addDoc(collection(db, 'clients'), {
                ...newClient,
                tenantId: tenantData.id,
                createdAt: serverTimestamp()
            });
            setIsModalOpen(false);
            setNewClient({ name: '', email: '', phone: '', city: '', address: '' });
        } catch (error) {
            console.error("Error adding client:", error);
        }
    };

    const filteredClients = clients.filter(c =>
        c.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.phone?.includes(searchTerm)
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-primary">{t('client_management_title')}</h1>
                    <p className="text-text-muted text-sm">{t('client_management_desc')}</p>
                </div>
                <button
                    onClick={() => setIsModalOpen(true)}
                    className="btn btn-primary flex items-center gap-2"
                >
                    <UserPlus size={18} />
                    {t('add_client_btn')}
                </button>
            </div>

            <div className="bg-white p-4 rounded-2xl shadow-sm border border-border flex flex-col md:flex-row gap-4 items-center">
                <div className="relative flex-1 w-full">
                    <input
                        type="text"
                        placeholder={t('search_client_placeholder')}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/10"
                    />
                    <Search className="absolute left-3 top-3 text-text-muted" size={18} />
                </div>
                <button className="btn btn-outline flex items-center gap-2 w-full md:w-auto">
                    <Filter size={18} />
                    {t('filters')}
                </button>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-border overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead>
                            <tr className="bg-gray-50 border-b border-border">
                                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-text-muted">{t('client_th')}</th>
                                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-text-muted">{t('contact_th')}</th>
                                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-text-muted">{t('city')}</th>
                                <th className="px-6 py-4 text-xs font-bold uppercase tracking-wider text-text-muted">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={4} className="px-6 py-10 text-center">
                                        <div className="flex justify-center flex-col items-center gap-2">
                                            <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                                            <p className="text-sm text-text-muted">{t('loading_clients')}</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : filteredClients.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="px-6 py-10 text-center text-text-muted text-sm">
                                        {t('no_client_found')}
                                    </td>
                                </tr>
                            ) : (
                                filteredClients.map((client) => (
                                    <tr key={client.id} className="hover:bg-gray-50 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-full bg-primary/5 text-primary flex items-center justify-center font-bold">
                                                    {client.name?.charAt(0)}
                                                </div>
                                                <p className="font-semibold text-primary">{client.name}</p>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-sm">
                                            <div className="flex flex-col gap-1">
                                                <span className="flex items-center gap-1.5 text-text-muted">
                                                    <Mail size={14} /> {client.email}
                                                </span>
                                                <span className="flex items-center gap-1.5 text-text-muted">
                                                    <Phone size={14} /> {client.phone}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-text-muted">
                                            {client.city}
                                        </td>
                                        <td className="px-6 py-4">
                                            <button className="p-2 hover:bg-gray-100 rounded-lg text-text-muted">
                                                <MoreHorizontal size={20} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal Ajout Client */}
            <AnimatePresence>
                {isModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setIsModalOpen(false)}
                            className="absolute inset-0 bg-primary/20 backdrop-blur-sm"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl p-8 overflow-hidden"
                        >
                            <h2 className="text-xl font-bold text-primary mb-6">{t('new_client_title')}</h2>
                            <form onSubmit={handleAddClient} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="sm:col-span-2">
                                    <label className="block text-sm font-semibold mb-1">{t('full_name')}</label>
                                    <input
                                        type="text"
                                        required
                                        value={newClient.name}
                                        onChange={(e) => setNewClient({ ...newClient, name: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder={t('full_name_placeholder')}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold mb-1">Email</label>
                                    <input
                                        type="email"
                                        value={newClient.email}
                                        onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder={t('email_placeholder')}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold mb-1">{t('phone')}</label>
                                    <input
                                        type="tel"
                                        value={newClient.phone}
                                        onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder="+237 ..."
                                    />
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="block text-sm font-semibold mb-1">{t('city')}</label>
                                    <input
                                        type="text"
                                        value={newClient.city}
                                        onChange={(e) => setNewClient({ ...newClient, city: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder="Douala, Yaoundé..."
                                    />
                                </div>

                                <div className="sm:col-span-2 mt-4 flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setIsModalOpen(false)}
                                        className="flex-1 btn btn-outline"
                                    >
                                        {t('cancel')}
                                    </button>
                                    <button
                                        type="submit"
                                        className="flex-1 btn btn-primary"
                                    >
                                        {t('save')}
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
