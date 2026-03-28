import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp, query, onSnapshot, orderBy, doc, runTransaction } from 'firebase/firestore';
import { X, Save, AlertCircle, ShoppingCart, Loader2, PiggyBank, ReceiptText } from 'lucide-react';
import { AvecMember } from './ManageMembersModal';

interface BuySharesModalProps {
    isOpen: boolean;
    onClose: () => void;
    groupId: string;
    merchantId: string;
    sharePrice: number;
    /** Cotisation cas social obligatoire par transaction d’achat (versée au fonds social) */
    casSocialPerSession?: number;
    onSuccess?: (message: string) => void;
}

export default function BuySharesModal({
    isOpen,
    onClose,
    groupId,
    merchantId,
    sharePrice,
    casSocialPerSession = 0,
    onSuccess,
}: BuySharesModalProps) {
    const [members, setMembers] = useState<AvecMember[]>([]);
    const [selectedMember, setSelectedMember] = useState('');
    const [numberOfShares, setNumberOfShares] = useState<number | ''>('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!isOpen || !groupId) return;

        const membersRef = collection(db, `avec_groups/${groupId}/members`);
        const q = query(membersRef, orderBy('name', 'asc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const fetchedMembers = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            } as AvecMember));
            setMembers(fetchedMembers);
        });

        return () => unsubscribe();
    }, [isOpen, groupId]);

    if (!isOpen) return null;

    const sharesSubtotal = (Number(numberOfShares) || 0) * sharePrice;
    const socialAmount = casSocialPerSession > 0 ? casSocialPerSession : 0;
    const totalAmount = sharesSubtotal + socialAmount;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!selectedMember || !numberOfShares || numberOfShares <= 0) {
            setError('Veuillez sélectionner un membre et un nombre valide de parts.');
            return;
        }

        setIsLoading(true);

        const memberData = members.find(m => m.id === selectedMember);
        
        try {
            await runTransaction(db, async (transaction) => {
                const groupRef = doc(db, 'avec_groups', groupId);
                const groupDoc = await transaction.get(groupRef);
                
                if (!groupDoc.exists()) {
                    throw new Error("Le groupe n'existe pas.");
                }

                const currentGroupData = groupDoc.data();
                const newTotalSavings = (currentGroupData.totalSavings || 0) + sharesSubtotal;
                const newSocial =
                    (Number(currentGroupData.totalSocialFund) || 0) + socialAmount;

                transaction.update(groupRef, {
                    totalSavings: newTotalSavings,
                    totalSocialFund: newSocial,
                    updatedAt: serverTimestamp(),
                });

                const purchaseRef = doc(collection(db, "avec_share_purchases"));
                transaction.set(purchaseRef, {
                    groupId,
                    merchantId,
                    memberId: selectedMember,
                    memberName: memberData?.name || "Inconnu",
                    numberOfShares: Number(numberOfShares),
                    sharePriceAtPurchase: sharePrice,
                    amountPaid: sharesSubtotal,
                    socialContributionAmount: socialAmount,
                    totalPaid: totalAmount,
                    timestamp: serverTimestamp(),
                });
            });

            setSelectedMember("");
            setNumberOfShares("");
            onSuccess?.(
                socialAmount > 0
                    ? `Achat enregistré (parts + cas social ${socialAmount.toFixed(2)} $).`
                    : "Achat de parts enregistré avec succès."
            );
            onClose();

        } catch (err: any) {
            console.error('Error buying shares:', err);
            setError(err.message || "Erreur lors de l'enregistrement de l'achat.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 interactive-saas">
            <div className="glass-card w-full max-w-md rounded-2xl border border-white/10 shadow-2xl animate-in fade-in zoom-in duration-200 overflow-hidden flex flex-col">
                <div className="flex items-center justify-between p-6 border-b border-blue-900/40 bg-gradient-to-r from-[#1C212E] to-[#1C212E]">
                    <h2 className="text-xl font-bold text-white flex items-center gap-3">
                        <ShoppingCart className="w-6 h-6 text-[#F59E0B]" />
                        Acheter des Parts
                    </h2>
                    <button 
                        type="button"
                        onClick={onClose} 
                        className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6">
                    <form onSubmit={handleSubmit} className="space-y-6">
                        {error && (
                            <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-lg text-sm flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                <p>{error}</p>
                            </div>
                        )}

                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Membre *</label>
                                <select
                                    value={selectedMember}
                                    onChange={(e) => setSelectedMember(e.target.value)}
                                    className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors"
                                    required
                                >
                                    <option value="" disabled>-- Sélectionner un membre --</option>
                                    {members.map(m => (
                                        <option key={m.id} value={m.id}>{m.name}</option>
                                    ))}
                                </select>
                                {members.length === 0 && (
                                    <p className="text-xs text-red-400 mt-2">Aucun membre disponible. Ajoutez d'abord des membres.</p>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1">Nombre de parts *</label>
                                    <input 
                                        type="number" 
                                        min="1"
                                        step="1"
                                        value={numberOfShares}
                                        onChange={(e) => setNumberOfShares(e.target.value ? Number(e.target.value) : '')}
                                        className="w-full bg-[#131720] border border-blue-900/30 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors text-center text-lg font-bold"
                                        placeholder="0"
                                        required
                                    />
                                </div>
                                <div className="bg-blue-900/10 border border-blue-900/30 rounded-lg p-3 flex flex-col items-center justify-center">
                                    <p className="text-xs text-gray-500 uppercase font-bold tracking-widest mb-1">Prix Unitaire</p>
                                    <p className="text-lg font-bold text-blue-400">${sharePrice.toFixed(2)}</p>
                                </div>
                            </div>

                            {/* Résumé de l'opération */}
                            <div className="bg-[#131720] border-2 border-dashed border-[#F59E0B]/30 rounded-xl p-4 mt-6">
                                <div className="flex items-center gap-3 mb-3">
                                    <ReceiptText className="w-5 h-5 text-[#F59E0B]" />
                                    <h3 className="font-bold text-white">Résumé Transaction</h3>
                                </div>
                                <div className="flex justify-between items-center py-2 border-b border-white/5">
                                    <span className="text-sm text-gray-400">Total des parts :</span>
                                    <span className="text-sm font-bold text-white">{numberOfShares || 0} part(s)</span>
                                </div>
                                {socialAmount > 0 ? (
                                    <div className="flex justify-between items-center py-2 border-b border-white/5">
                                        <span className="text-sm text-emerald-400/90">Cas social (obligatoire)</span>
                                        <span className="text-sm font-bold text-emerald-300">
                                            ${socialAmount.toFixed(2)}
                                        </span>
                                    </div>
                                ) : null}
                                <div className="flex justify-between items-center py-3">
                                    <span className="text-sm text-gray-400 uppercase tracking-widest font-black">
                                        Total à payer
                                    </span>
                                    <span className="text-2xl font-black text-[#F59E0B]">${totalAmount.toFixed(2)}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex gap-3 pt-4">
                            <button 
                                type="button" 
                                onClick={onClose}
                                className="flex-1 px-4 py-3 rounded-xl font-bold text-gray-400 bg-white/5 hover:bg-white/10 hover:text-white transition-colors"
                            >
                                Annuler
                            </button>
                            <button 
                                type="submit" 
                                disabled={isLoading || members.length === 0}
                                className="flex-2 px-6 py-3 rounded-xl font-bold text-black bg-[#F59E0B] hover:bg-[#F59E0B]/90 transition-all shadow-lg shadow-[#F59E0B]/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transform active:scale-95"
                            >
                                {isLoading ? (
                                    <Loader2 className="w-5 h-5 animate-spin text-black" />
                                ) : (
                                    <>
                                        <Save className="w-5 h-5" />
                                        Valider
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
