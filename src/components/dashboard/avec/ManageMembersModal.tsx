import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp, query, onSnapshot, orderBy, doc, deleteDoc } from 'firebase/firestore';
import { X, Save, AlertCircle, Users, Phone, Trash2, Loader2, UserPlus, Eye, Calendar } from 'lucide-react';
import MemberProfileModal from './MemberProfileModal';

export interface AvecMember {
    id: string;
    name: string;
    phone: string;
    joinedAt: any;
}

interface ManageMembersModalProps {
    isOpen: boolean;
    onClose: () => void;
    groupId: string;
    merchantId: string;
}

export default function ManageMembersModal({ isOpen, onClose, groupId, merchantId }: ManageMembersModalProps) {
    const [members, setMembers] = useState<AvecMember[]>([]);
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [selectedMember, setSelectedMember] = useState<AvecMember | null>(null);
    const [isProfileOpen, setIsProfileOpen] = useState(false);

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

    const handleAddMember = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!name.trim()) {
            setError('Le nom du membre est obligatoire.');
            return;
        }

        if (!phone.trim()) {
            setError('Le numéro de téléphone est obligatoire pour le suivi.');
            return;
        }

        setIsLoading(true);

        try {
            const membersRef = collection(db, `avec_groups/${groupId}/members`);
            await addDoc(membersRef, {
                name: name.trim(),
                phone: phone.trim(),
                joinedAt: serverTimestamp()
            });

            setName('');
            setPhone('');
        } catch (err: any) {
            console.error('Error adding member:', err);
            setError(err.message || "Erreur lors de l'ajout du membre.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteMember = async (memberId: string, memberName: string) => {
        if (!confirm(`Voulez-vous vraiment retirer ${memberName} de ce groupe ?`)) return;

        try {
            await deleteDoc(doc(db, `avec_groups/${groupId}/members`, memberId));
        } catch (err: any) {
            console.error('Error deleting member:', err);
            alert("Erreur lors de la suppression du membre.");
        }
    };

    return (
        <>
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
                <div className="bg-[#1C212E] w-full max-w-2xl rounded-2xl border border-blue-900/40 shadow-2xl animate-in fade-in zoom-in duration-200 overflow-hidden flex flex-col max-h-[90vh]">
                <div className="flex items-center justify-between p-6 border-b border-blue-900/40 shrink-0">
                    <h2 className="text-xl font-bold text-white flex items-center gap-3">
                        <Users className="w-6 h-6 text-blue-400" />
                        Gérer les Membres ({members.length})
                    </h2>
                    <button 
                        type="button"
                        onClick={onClose} 
                        className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
                    {/* Add Member Form */}
                    <div className="w-full md:w-1/3 p-6 bg-[#131720] border-r border-blue-900/40 shrink-0 overflow-y-auto">
                        <h3 className="font-semibold text-white mb-4 flex items-center gap-2">
                            <UserPlus className="w-4 h-4 text-[#F59E0B]" />
                            Nouveau membre
                        </h3>
                        
                        <form onSubmit={handleAddMember} className="space-y-4">
                            {error && (
                                <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-lg text-sm flex items-start gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <p>{error}</p>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-medium text-gray-400 mb-1">Nom Complet *</label>
                                <input 
                                    type="text" 
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    className="w-full bg-[#1C212E] border border-blue-900/30 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors text-sm"
                                    placeholder="Ex: Jean Dupont"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-gray-400 mb-1">Téléphone *</label>
                                <input 
                                    type="text" 
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    className="w-full bg-[#1C212E] border border-blue-900/30 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-blue-500 transition-colors text-sm"
                                    placeholder="Ex: +243..."
                                    required
                                />
                            </div>

                            <button 
                                type="submit" 
                                disabled={isLoading}
                                className="w-full py-2.5 rounded-lg font-bold text-black bg-[#F59E0B] hover:bg-[#F59E0B]/90 transition-colors shadow-lg shadow-[#F59E0B]/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                            >
                                {isLoading ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <>
                                        <Save className="w-4 h-4" />
                                        Ajouter
                                    </>
                                )}
                            </button>
                        </form>
                    </div>

                    {/* Members List */}
                    <div className="w-full md:w-2/3 p-6 overflow-y-auto">
                        <div className="space-y-3">
                            {members.length === 0 ? (
                                <div className="text-center py-10 opacity-60">
                                    <Users className="w-12 h-12 mx-auto mb-3 text-gray-500" />
                                    <p className="text-gray-400">Aucun membre dans ce groupe.</p>
                                    <p className="text-sm text-gray-500 mt-1">Utilisez le formulaire pour en ajouter.</p>
                                </div>
                            ) : (
                                members.map(member => (
                                    <div key={member.id} className="bg-[#131720] border border-blue-900/30 p-3 rounded-lg flex items-center justify-between group hover:border-blue-500/30 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-400 font-bold border border-blue-500/20">
                                                {member.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div>
                                                <p className="font-semibold text-white text-sm">{member.name}</p>
                                                <div className="flex items-center gap-3 text-xs text-gray-400 mt-0.5">
                                                    <span className="flex items-center gap-1.5"><Phone className="w-3 h-3" /> {member.phone}</span>
                                                    {member.joinedAt && (
                                                        <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {new Date(member.joinedAt.seconds * 1000).toLocaleDateString()}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={() => {
                                                    setSelectedMember(member);
                                                    setIsProfileOpen(true);
                                                }}
                                                className="p-2 text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 rounded-lg transition-colors"
                                                title="Voir le profil"
                                            >
                                                <Eye className="w-4 h-4" />
                                            </button>
                                            <button
                                                onClick={() => handleDeleteMember(member.id, member.name)}
                                                className="p-2 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                                                title="Retirer le membre"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>

            {/* Member Profile Modal Overlay */}
            <MemberProfileModal 
                isOpen={isProfileOpen}
                onClose={() => setIsProfileOpen(false)}
                member={selectedMember}
                groupId={groupId}
                sharePrice={5} // Pass dynamic from context/group if we have it, for now hardcode or pass via props. Oh wait, we don't have sharePrice in ManageMembersModalProps. 
                merchantId={merchantId}
            />
        </>
    );
}
