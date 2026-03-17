'use client';

import React, { useState, useEffect } from 'react';
import {
    collection,
    query,
    where,
    onSnapshot,
    addDoc,
    serverTimestamp,
    deleteDoc,
    doc
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import {
    Plus,
    Wrench,
    Trash2,
    Tag,
    Clock,
    LayoutGrid,
    List
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n-context';

export default function ServicesPage() {
    const { t } = useTranslation();
    const { tenantData } = useAuth();
    const [services, setServices] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

    const [newService, setNewService] = useState({
        name: '',
        price: '',
        duration: '',
        description: '',
        category: t('general')
    });

    useEffect(() => {
        if (!tenantData?.id) return;

        const q = query(
            collection(db, 'services'),
            where('tenantId', '==', tenantData.id)
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const docs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            setServices(docs);
            setLoading(false);
        });

        return () => unsubscribe();
    }, [tenantData?.id]);

    const handleAddService = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tenantData?.id) return;

        try {
            await addDoc(collection(db, 'services'), {
                ...newService,
                price: parseFloat(newService.price),
                tenantId: tenantData.id,
                createdAt: serverTimestamp()
            });
            setIsModalOpen(false);
            setNewService({ name: '', price: '', duration: '', description: '', category: t('general') });
        } catch (error) {
            console.error("Error adding service:", error);
        }
    };

    const handleDeleteService = async (id: string) => {
        if (confirm(t('delete_service_confirm'))) {
            await deleteDoc(doc(db, 'services', id));
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-primary">{t('services_mgmt_title')}</h1>
                    <p className="text-text-muted text-sm">{t('services_mgmt_desc')}</p>
                </div>
                <div className="flex gap-2">
                    <div className="bg-gray-100 p-1 rounded-xl hidden sm:flex">
                        <button
                            onClick={() => setViewMode('grid')}
                            className={cn("p-2 rounded-lg", viewMode === 'grid' ? "bg-white shadow-sm text-primary" : "text-text-muted")}
                        ><LayoutGrid size={18} /></button>
                        <button
                            onClick={() => setViewMode('list')}
                            className={cn("p-2 rounded-lg", viewMode === 'list' ? "bg-white shadow-sm text-primary" : "text-text-muted")}
                        ><List size={18} /></button>
                    </div>
                    <button
                        onClick={() => setIsModalOpen(true)}
                        className="btn btn-primary flex items-center gap-2"
                    >
                        <Plus size={18} />
                        {t('new_service_btn')}
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="py-20 flex justify-center flex-col items-center gap-2">
                    <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-sm text-text-muted font-medium">{t('loading_services')}</p>
                </div>
            ) : services.length === 0 ? (
                <div className="py-20 text-center bg-white rounded-2xl border border-dashed border-border">
                    <Wrench className="mx-auto text-text-muted mb-4" size={48} />
                    <p className="text-text-muted">{t('no_service_found')}</p>
                </div>
            ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {services.map((s, index) => (
                        <motion.div
                            key={s.id}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: index * 0.05 }}
                            className="bg-white p-6 rounded-2xl shadow-sm border border-border group"
                        >
                            <div className="flex justify-between items-start mb-4">
                                <div className="w-12 h-12 bg-orange-50 text-secondary rounded-xl flex items-center justify-center">
                                    <Wrench size={24} />
                                </div>
                                <button
                                    onClick={() => handleDeleteService(s.id)}
                                    className="p-2 text-red-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                    <Trash2 size={18} />
                                </button>
                            </div>
                            <h3 className="font-bold text-primary mb-1">{s.name}</h3>
                            <p className="text-xs text-text-muted mb-4 line-clamp-2">{s.description || t('no_description')}</p>

                            <div className="flex items-center justify-between pt-4 border-t border-gray-50">
                                <div className="flex flex-col">
                                    <p className="text-[10px] uppercase font-bold text-text-muted">{t('price')}</p>
                                    <p className="font-black text-primary">{s.price?.toLocaleString()} XAF</p>
                                </div>
                                <div className="flex items-center gap-1.5 px-2 py-1 bg-gray-50 rounded-lg text-xs font-semibold text-text-muted">
                                    <Clock size={12} /> {s.duration || 'N/A'}
                                </div>
                            </div>
                        </motion.div>
                    ))}
                </div>
            ) : (
                <div className="bg-white rounded-2xl shadow-sm border border-border overflow-hidden">
                    <table className="w-full text-left">
                        <thead className="bg-gray-50 border-b border-border">
                            <tr>
                                <th className="px-6 py-4 text-xs font-bold uppercase text-text-muted">{t('service_th')}</th>
                                <th className="px-6 py-4 text-xs font-bold uppercase text-text-muted">{t('category_th')}</th>
                                <th className="px-6 py-4 text-xs font-bold uppercase text-text-muted">{t('duration_th')}</th>
                                <th className="px-6 py-4 text-xs font-bold uppercase text-text-muted text-right">{t('price_th')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {services.map((s) => (
                                <tr key={s.id} className="hover:bg-gray-50">
                                    <td className="px-6 py-4 font-bold text-primary">{s.name}</td>
                                    <td className="px-6 py-4 text-sm text-text-muted">{s.category}</td>
                                    <td className="px-6 py-4 text-sm text-text-muted">{s.duration}</td>
                                    <td className="px-6 py-4 font-black text-right text-primary">{s.price?.toLocaleString()} XAF</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Modal Nouveau Service */}
            <AnimatePresence>
                {isModalOpen && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={() => setIsModalOpen(false)}
                            className="absolute inset-0 bg-primary/20 backdrop-blur-sm"
                        />
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl p-8"
                        >
                            <h2 className="text-xl font-bold text-primary mb-6">{t('new_service_title')}</h2>
                            <form onSubmit={handleAddService} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="sm:col-span-2">
                                    <label className="block text-sm font-semibold mb-1">{t('service_name_label')}</label>
                                    <input
                                        type="text" required
                                        value={newService.name}
                                        onChange={(e) => setNewService({ ...newService, name: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder="Ex: Entretien Automobile"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold mb-1">{t('price_xaf_label')}</label>
                                    <input
                                        type="number" required
                                        value={newService.price}
                                        onChange={(e) => setNewService({ ...newService, price: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder="0"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-semibold mb-1">{t('estimated_duration_label')}</label>
                                    <input
                                        type="text"
                                        value={newService.duration}
                                        onChange={(e) => setNewService({ ...newService, duration: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10"
                                        placeholder="Ex: 1h 30min"
                                    />
                                </div>
                                <div className="sm:col-span-2">
                                    <label className="block text-sm font-semibold mb-1">{t('description')}</label>
                                    <textarea
                                        value={newService.description}
                                        onChange={(e) => setNewService({ ...newService, description: e.target.value })}
                                        className="w-full px-4 py-2 bg-gray-50 border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/10 h-24"
                                        placeholder={t('service_details_placeholder')}
                                    />
                                </div>

                                <div className="sm:col-span-2 flex gap-3 mt-4">
                                    <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 btn btn-outline">{t('cancel')}</button>
                                    <button type="submit" className="flex-1 btn btn-primary">{t('create_service_btn')}</button>
                                </div>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
}
