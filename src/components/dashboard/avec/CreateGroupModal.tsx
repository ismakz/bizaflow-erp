import React, { useState } from 'react';
import { db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { X, Save, AlertCircle } from 'lucide-react';

interface CreateGroupModalProps {
    isOpen: boolean;
    onClose: () => void;
    merchantId: string;
    onGroupCreated?: () => void;
}

export default function CreateGroupModal({ isOpen, onClose, merchantId, onGroupCreated }: CreateGroupModalProps) {
    const [name, setName] = useState('');
    const [sharePrice, setSharePrice] = useState<number | ''>('');
    const [interestRate, setInterestRate] = useState<number | ''>('');
    const [meetingFrequency, setMeetingFrequency] = useState<'Hebdomadaire' | 'Mensuelle'>('Hebdomadaire');
    const [casSocialPerSession, setCasSocialPerSession] = useState<number | ''>(0);
    
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!name || !sharePrice || !interestRate) {
            setError('Veuillez remplir tous les champs obligatoires.');
            return;
        }

        setIsLoading(true);

        try {
            await addDoc(collection(db, 'avec_groups'), {
                merchantId,
                name,
                sharePrice: Number(sharePrice),
                casSocialPerSession: Math.max(0, Number(casSocialPerSession) || 0),
                interestRate: Number(interestRate) / 100, // store as decimal
                meetingFrequency,
                totalSocialFund: 0,
                totalSavings: 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });

            onClose();
            if (onGroupCreated) {
                onGroupCreated();
            }
        } catch (err: any) {
            console.error('Error creating group:', err);
            setError(err.message || "Une erreur s'est produite lors de la création du groupe.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-[#1C212E] w-full max-w-md rounded-2xl border border-blue-900/40 shadow-2xl animate-in fade-in zoom-in duration-200">
                <div className="flex items-center justify-between p-6 border-b border-blue-900/40">
                    <h2 className="text-xl font-bold text-white">Créer un groupe AVEC</h2>
                    <button 
                        type="button"
                        onClick={onClose} 
                        className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-6">
                    {error && (
                        <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-lg text-sm flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <p>{error}</p>
                        </div>
                    )}

                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-1">Nom du groupe *</label>
                            <input 
                                type="text" 
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                                placeholder="Ex: Solidarité Bizaflow"
                                required
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Valeur d'une part ($) *</label>
                                <input 
                                    type="number" 
                                    min="1"
                                    step="0.01"
                                    value={sharePrice}
                                    onChange={(e) => setSharePrice(e.target.value ? Number(e.target.value) : '')}
                                    className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                                    placeholder="Ex: 5"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Taux d'intérêt (%) *</label>
                                <input 
                                    type="number" 
                                    min="0"
                                    step="0.1"
                                    value={interestRate}
                                    onChange={(e) => setInterestRate(e.target.value ? Number(e.target.value) : '')}
                                    className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                                    placeholder="Ex: 5 ou 10"
                                    required
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-1">
                                Cotisation cas social ($ / membre / achat)
                            </label>
                            <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={casSocialPerSession}
                                onChange={(e) =>
                                    setCasSocialPerSession(e.target.value === "" ? "" : Number(e.target.value))
                                }
                                className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                                placeholder="0 = désactivé"
                            />
                            <p className="text-[11px] text-gray-500 mt-1">
                                Ajoutée au fonds social à chaque achat de parts (séance).
                            </p>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-1">Fréquence des réunions *</label>
                            <select 
                                value={meetingFrequency}
                                onChange={(e) => setMeetingFrequency(e.target.value as 'Hebdomadaire' | 'Mensuelle')}
                                className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                            >
                                <option value="Hebdomadaire">Hebdomadaire</option>
                                <option value="Mensuelle">Mensuelle</option>
                            </select>
                        </div>
                    </div>

                    <div className="flex gap-3 pt-2">
                        <button 
                            type="button" 
                            onClick={onClose}
                            className="flex-1 px-4 py-3 rounded-lg font-medium text-gray-400 bg-[#131720] hover:bg-white/5 hover:text-white transition-colors border border-blue-900/30"
                        >
                            Annuler
                        </button>
                        <button 
                            type="submit" 
                            disabled={isLoading}
                            className="flex-1 px-4 py-3 rounded-lg font-bold text-black bg-[#F59E0B] hover:bg-[#F59E0B]/90 transition-colors shadow-lg shadow-[#F59E0B]/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <div className="w-5 h-5 border-2 border-black/30 border-t-black rounded-full animate-spin"></div>
                            ) : (
                                <>
                                    <Save className="w-4 h-4" />
                                    Créer
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
