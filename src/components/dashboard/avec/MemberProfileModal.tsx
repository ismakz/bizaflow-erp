import React, { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs, doc, setDoc, getDoc } from 'firebase/firestore';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { X, User, Phone, TrendingUp, Calendar, MessageCircle, Loader2, KeyRound, CheckCircle2 } from 'lucide-react';
import { AvecMember } from './ManageMembersModal';
import { AvecLoan, secondaryAuth } from '@/lib/firebase';

interface MemberProfileModalProps {
    isOpen: boolean;
    onClose: () => void;
    member: AvecMember | null;
    groupId: string;
    sharePrice: number;
    merchantId: string;
}

export default function MemberProfileModal({ isOpen, onClose, member, groupId, sharePrice, merchantId }: MemberProfileModalProps) {
    const [isLoading, setIsLoading] = useState(true);
    const [totalShares, setTotalShares] = useState(0);
    const [loans, setLoans] = useState<AvecLoan[]>([]);
    const [isGeneratingAccess, setIsGeneratingAccess] = useState(false);
    const [hasAccess, setHasAccess] = useState(false);
    const [accessMessage, setAccessMessage] = useState('');
    const [password, setPassword] = useState('');

    useEffect(() => {
        if (!isOpen || !member || !groupId) return;

        const fetchMemberData = async () => {
            setIsLoading(true);
            try {
                // 1. Fetch Shares
                const sharesQ = query(
                    collection(db, 'avec_share_purchases'),
                    where('groupId', '==', groupId),
                    where('memberId', '==', member.id)
                );
                const sharesSnap = await getDocs(sharesQ);
                let sharesSum = 0;
                sharesSnap.forEach(doc => {
                    sharesSum += (doc.data().numberOfShares || 0);
                });
                setTotalShares(sharesSum);

                // 2. Fetch Loans
                const loansQ = query(
                    collection(db, 'avec_loans'),
                    where('groupId', '==', groupId),
                    where('memberId', '==', member.id)
                );
                const loansSnap = await getDocs(loansQ);
                const memberLoans = loansSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as AvecLoan));
                setLoans(memberLoans);

                // 3. Check Access
                if (member.phone) {
                    const cleanPhone = member.phone.replace(/\+/g, '').replace(/\s/g, '');
                    const pseudoEmail = `${cleanPhone}@avec.bizaflow.com`;
                    const userDoc = await getDoc(doc(db, 'users', pseudoEmail));
                    if (userDoc.exists()) {
                        setHasAccess(true);
                    }
                }

            } catch (error) {
                console.error("Error fetching member details:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchMemberData();
    }, [isOpen, member, groupId]);

    if (!isOpen || !member) return null;

    const totalSavings = totalShares * sharePrice;
    const activeLoans = loans.filter((l: AvecLoan) => l.status === 'active' || l.status === 'defaulted');
    const repaidLoans = loans.filter((l: AvecLoan) => l.status === 'repaid');
    
    // Calculate total active debt
    const activeDebt = activeLoans.reduce((sum: number, loan: AvecLoan) => sum + loan.remainingAmount, 0);

    const generateWhatsAppReport = () => {
        const joinDate = member.joinedAt ? new Date(member.joinedAt.seconds * 1000).toLocaleDateString('fr-FR') : 'N/A';
        const reportText = `*Bonjour ${member.name}, voici votre situation AVEC :*\n\n` +
            `📅 Date d'adhésion : ${joinDate}\n` +
            `💰 Épargne Totale : $${totalSavings.toFixed(2)} (${totalShares} part(s))\n` +
            (activeDebt > 0 ? `🛑 Crédit en cours (Restant à payer) : $${activeDebt.toFixed(2)}\n` : `✅ Aucun crédit en cours.\n`) +
            `📈 Crédits remboursés : ${repaidLoans.length}\n` +
            `🤝 Assiduité : Parfaite (Session en cours)\n\n` +
            `_Généré par Bizaflow ERP_`;

        const encodedText = encodeURIComponent(reportText);
        let phone = member.phone;
        
        // Basic phone formatting (ensure it starts with country code, assuming Congolese as default for demo if none provided, though it should be required)
        if (phone && !phone.startsWith('+')) {
            // Very naive fallback, ideally phone should already have +243
            if (phone.startsWith('0')) phone = '+243' + phone.substring(1);
            else phone = '+' + phone;
        }

        const whatsappUrl = `https://wa.me/${phone?.replace(/\+/g, '').replace(/\s/g, '')}?text=${encodedText}`;
        window.open(whatsappUrl, '_blank');
    };

    const handleGenerateAccess = async () => {
        if (!member?.phone) {
            setAccessMessage("Le membre doit avoir un numéro de téléphone.");
            return;
        }
        
        if (!password || password.length < 6) {
             setAccessMessage("Veuillez saisir un mot de passe d'au moins 6 caractères pour le membre.");
             return;
        }

        setIsGeneratingAccess(true);
        setAccessMessage('');

        try {
            const cleanPhone = member.phone.replace(/\+/g, '').replace(/\s/g, '');
            const pseudoEmail = `${cleanPhone}@avec.bizaflow.com`;

            // Check if user already exists
            const memberPseudoRef = doc(db, 'users', pseudoEmail);
            const docSnap = await getDoc(memberPseudoRef);
            if (docSnap.exists()) {
                setHasAccess(true);
                setAccessMessage("L'accès existe déjà. Le membre peut se connecter.");
                setIsGeneratingAccess(false);
                return;
            }

            // Create user silently using secondary App
            let newUid = "";
            try {
                const userCredential = await createUserWithEmailAndPassword(secondaryAuth, pseudoEmail, password);
                newUid = userCredential.user.uid;
            } catch (authError: any) {
                if (authError.code === 'auth/email-already-in-use') {
                    setAccessMessage("Ce numéro de téléphone est déjà utilisé pour un compte.");
                    setIsGeneratingAccess(false);
                    return;
                }
                throw authError; // bubble up
            }

            // Save to the actual auth UID document
            const memberUserRef = doc(db, 'users', newUid);
            await setDoc(memberUserRef, {
                uid: newUid, 
                email: pseudoEmail,
                name: member.name,
                phone: member.phone,
                role: 'member',
                businessType: 'avec_member',
                groupId: groupId,
                merchantId: merchantId,
                status: 'actif',
                createdAt: new Date()
            });
            
            // Also keep the pseudoEmail lookup document for backward compatibility or simple lookup
            await setDoc(memberPseudoRef, {
                uid: newUid,
                isAlias: true
            });

            setHasAccess(true);
            setAccessMessage(''); 
            setPassword('');

        } catch (error: any) {
            console.error("Error generating access:", error);
            if (error.code === 'auth/email-already-in-use') {
                 setAccessMessage("Un compte existe déjà avec ce numéro de téléphone.");
            } else {
                 setAccessMessage("Erreur lors de la génération de l'accès.");
            }
        } finally {
            setIsGeneratingAccess(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-[#1C212E] w-full max-w-lg rounded-2xl border border-blue-900/40 shadow-2xl animate-in fade-in zoom-in duration-200 overflow-hidden flex flex-col max-h-[90vh]">
                <div className="flex items-center justify-between p-6 border-b border-blue-900/40 bg-gradient-to-r from-[#1C212E] to-[#131720]">
                    <h2 className="text-xl font-bold text-white flex items-center gap-3">
                        <User className="w-6 h-6 text-blue-400" />
                        Détails du Membre
                    </h2>
                    <button 
                        onClick={onClose} 
                        className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto space-y-6">
                    {/* Header Info */}
                    <div className="flex items-start justify-between">
                        <div>
                            <h3 className="text-2xl font-black text-white">{member.name}</h3>
                            <div className="flex items-center gap-3 mt-2 text-gray-400 text-sm">
                                <span className="flex items-center gap-1">
                                    <Phone className="w-4 h-4 text-blue-400" /> 
                                    {member.phone || "Non renseigné"}
                                </span>
                                <span className="flex items-center gap-1">
                                    <Calendar className="w-4 h-4 text-gray-500" />
                                    Adhésion: {member.joinedAt ? new Date(member.joinedAt.seconds * 1000).toLocaleDateString() : 'N/A'}
                                </span>
                            </div>
                        </div>
                        <div className="w-14 h-14 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-400 font-bold text-2xl border border-blue-500/20">
                            {member.name.charAt(0).toUpperCase()}
                        </div>
                    </div>

                    {isLoading ? (
                        <div className="flex justify-center py-10">
                            <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {/* KPI Grid */}
                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-[#131720] border border-blue-900/40 p-4 rounded-xl">
                                    <p className="text-xs text-gray-500 font-bold uppercase mb-1">Épargne Totale</p>
                                    <div className="flex items-end gap-2">
                                        <h4 className="text-2xl font-black text-white">${totalSavings.toFixed(2)}</h4>
                                        <span className="text-xs text-blue-400 font-medium mb-1">({totalShares} part{totalShares > 1 ? 's' : ''})</span>
                                    </div>
                                </div>
                                <div className="bg-[#131720] border border-red-900/40 p-4 rounded-xl">
                                    <p className="text-xs text-red-500/70 font-bold uppercase mb-1">Crédit Actif (Restant)</p>
                                    <div className="flex items-end gap-2">
                                        <h4 className="text-2xl font-black text-red-400">${activeDebt.toFixed(2)}</h4>
                                    </div>
                                </div>
                            </div>

                            {/* Loan History Summary */}
                            <div className="bg-[#131720] border border-blue-900/30 p-4 rounded-xl space-y-3">
                                <h4 className="text-sm font-bold text-gray-300 uppercase tracking-widest border-b border-blue-900/30 pb-2 flex items-center gap-2">
                                    <TrendingUp className="w-4 h-4 text-[#F59E0B]" />
                                    Historique de Crédit
                                </h4>
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-gray-400">Crédits en cours :</span>
                                    <span className="font-bold text-white bg-blue-500/10 px-2 py-0.5 rounded text-xs">{activeLoans.length}</span>
                                </div>
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-gray-400">Crédits remboursés :</span>
                                    <span className="font-bold text-green-400 bg-green-500/10 px-2 py-0.5 rounded text-xs">{repaidLoans.length}</span>
                                </div>
                            </div>

                            {/* Attendance Mock */}
                            <div className="bg-[#131720] border border-blue-900/30 p-4 rounded-xl">
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-gray-400">Assiduité (Réunions) :</span>
                                    <span className="font-bold text-green-400">100% (Parfaite)</span>
                                </div>
                            </div>

                            {/* Actions */}
                            <div className="pt-4 flex flex-col gap-3 border-t border-blue-900/30">
                                <div className="flex gap-3 mt-2">
                                    <button 
                                        onClick={generateWhatsAppReport}
                                        disabled={!member.phone}
                                        className="flex-1 bg-green-500 hover:bg-green-600 text-white font-bold py-3 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <MessageCircle className="w-5 h-5" />
                                        Bilan WhatsApp
                                    </button>
                                </div>
                                
                                <div className="bg-[#131720] border border-blue-900/40 p-4 rounded-xl mt-4">
                                    <h4 className="text-sm font-bold text-gray-300 mb-3 flex items-center gap-2">
                                        <KeyRound className="w-4 h-4 text-blue-400" />
                                        Accès au compte personnel
                                    </h4>
                                    
                                    {!hasAccess ? (
                                        <div className="flex flex-col gap-3">
                                            <input
                                                type="text"
                                                placeholder="Mot de passe temporaire (ex: 123456)"
                                                value={password}
                                                onChange={(e) => setPassword(e.target.value)}
                                                className="w-full bg-[#1C212E] border border-blue-900/50 rounded-lg p-3 text-white focus:border-blue-400 outline-none"
                                            />
                                            <button 
                                                onClick={handleGenerateAccess}
                                                disabled={!member.phone || isGeneratingAccess || password.length < 6}
                                                className={`w-full font-bold py-3 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed bg-blue-600 hover:bg-blue-500 text-white`}
                                            >
                                                {isGeneratingAccess ? <Loader2 className="w-5 h-5 animate-spin" /> : <KeyRound className="w-5 h-5" />}
                                                Créer l'accès membre
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col gap-3">
                                            <div className="flex items-center gap-2 text-green-400 bg-green-500/10 p-3 rounded-lg border border-green-500/20 text-sm font-bold">
                                                <CheckCircle2 className="w-5 h-5" />
                                                Accès créé avec succès
                                            </div>
                                            <button 
                                                onClick={() => {
                                                    const cleanPhone = member.phone.replace(/\+/g, '').replace(/\s/g, '');
                                                    const pseudoEmail = `${cleanPhone}@avec.bizaflow.com`;
                                                    const msg = `*Bonjour ${member.name},*\nVoici vos accès personnels à Bizaflow pour suivre votre épargne AVEC en temps réel :\n\n📞 Numéro : ${member.phone}\n🔑 Mot de passe : ${password || '(Votre mot de passe secret)'}\n\n🌐 Connectez-vous ici : https://bizaflow.com/login (utiliser l'email: ${pseudoEmail})`;
                                                    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
                                                }}
                                                className="w-full bg-[#25D366] hover:bg-[#20BE5A] text-white font-bold py-3 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2"
                                            >
                                                <MessageCircle className="w-5 h-5" />
                                                Partager accès WhatsApp
                                            </button>
                                        </div>
                                    )}
                                </div>
                                
                                {accessMessage && (
                                    <div className="bg-blue-900/20 border border-blue-500/30 text-blue-200 p-3 rounded-lg text-sm text-center whitespace-pre-line">
                                        {accessMessage}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
