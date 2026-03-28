import React, { useState, useEffect } from 'react';
import { UserProfile, db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { PiggyBank, Calendar, Wallet, Building2, ChevronRight, TrendingUp, AlertCircle } from 'lucide-react';

interface MemberDashboardProps {
    user: UserProfile;
}

export default function MemberDashboard({ user }: MemberDashboardProps) {
    const [isLoading, setIsLoading] = useState(true);
    const [groupData, setGroupData] = useState<any>(null);
    const [stats, setStats] = useState({
        totalShares: 0,
        activeDebt: 0,
        repaidLoans: 0
    });

    useEffect(() => {
        const fetchMemberData = async () => {
            if (!user.groupId) return;

            try {
                // 1. Fetch Group Data
                const groupDoc = await getDoc(doc(db, 'avec_groups', user.groupId));
                if (groupDoc.exists()) {
                    setGroupData({ id: groupDoc.id, ...groupDoc.data() });
                }

                // 2. We need the member's specific ID in the subcollection, but wait, 
                // share purchases and loans are stored with memberId (which is the document ID in the subcollection).
                // But the member logged in with their phone-pseudo-email, so user.uid is their auth UID.
                // How do we link the Auth user to the `avec_groups/{groupId}/members/{memberId}` document?
                // When we created the access in MemberProfileModal, we didn't store the `memberId` in the `users` document!
                // Wait, in MemberProfileModal (`src/components/dashboard/avec/MemberProfileModal.tsx`), we only stored:
                // `uid: pseudoEmail, email: pseudoEmail, name: member.name, phone: member.phone, role: 'member', ...`
                // Oh no, we need to match by phone number to find their `memberId` in the subcollection, OR we should have saved `memberId: member.id` in their user profile!
                // For now, let's fetch the member subcollection and find the one that matches user.phone.
                
                let actualMemberId = null;
                const membersRef = collection(db, `avec_groups/${user.groupId}/members`);
                const membersSnap = await getDocs(query(membersRef, where('phone', '==', user.phone)));
                
                if (!membersSnap.empty) {
                    actualMemberId = membersSnap.docs[0].id;
                }

                if (actualMemberId) {
                    // Fetch Shares
                    const sharesQ = query(
                        collection(db, 'avec_share_purchases'),
                        where('groupId', '==', user.groupId),
                        where('memberId', '==', actualMemberId)
                    );
                    const sharesSnap = await getDocs(sharesQ);
                    let sharesSum = 0;
                    sharesSnap.forEach(d => { sharesSum += (d.data().numberOfShares || 0); });

                    // Fetch Loans
                    const loansQ = query(
                        collection(db, 'avec_loans'),
                        where('groupId', '==', user.groupId),
                        where('memberId', '==', actualMemberId)
                    );
                    const loansSnap = await getDocs(loansQ);
                    
                    let actDebt = 0;
                    let repLoans = 0;
                    
                    loansSnap.forEach(d => {
                        const l = d.data();
                        if (l.status === 'active' || l.status === 'defaulted') {
                            actDebt += l.remainingAmount;
                        } else if (l.status === 'repaid') {
                            repLoans++;
                        }
                    });

                    setStats({
                        totalShares: sharesSum,
                        activeDebt: actDebt,
                        repaidLoans: repLoans
                    });
                }


            } catch (error) {
                console.error("Error fetching member dashboard data:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchMemberData();
    }, [user]);

    if (isLoading) {
        return (
            <div className="flex-1 flex items-center justify-center p-6">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-blue-500"></div>
            </div>
        );
    }

    if (!groupData) {
        return (
            <div className="flex-1 p-6 md:p-8 flex items-center justify-center">
                <div className="text-center bg-[#1C212E] p-8 rounded-2xl border border-blue-900/30 max-w-sm">
                    <AlertCircle className="w-12 h-12 text-yellow-500 mx-auto mb-4" />
                    <h2 className="text-xl font-bold text-white mb-2">Groupe Introuvable</h2>
                    <p className="text-gray-400 text-sm">Votre compte n'est lié à aucun groupe AVEC actif. Veuillez contacter votre commerçant.</p>
                </div>
            </div>
        );
    }

    const sharePrice = groupData.sharePrice || 5;
    const personalSavings = stats.totalShares * sharePrice;
    
    return (
        <div className="flex-1 p-4 md:p-8 max-w-lg mx-auto w-full">
            {/* Header */}
            <div className="mb-6">
                <h1 className="text-2xl font-black text-white capitalize">Bonjour, {user.name}</h1>
                <p className="text-blue-400 text-sm font-medium flex items-center gap-1 mt-1">
                    <Building2 className="w-4 h-4" /> Membre du groupe: {groupData.name}
                </p>
            </div>

            <div className="space-y-4">
                {/* Personal Savings - Hero Card */}
                <div className="bg-gradient-to-br from-blue-600 to-blue-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-white opacity-5 rounded-bl-full pointer-events-none"></div>
                    <p className="text-blue-100 font-medium text-sm mb-1 flex items-center gap-2">
                        <PiggyBank className="w-4 h-4" /> Ma Tirelire Personnelle
                    </p>
                    <div className="flex items-end gap-2 mb-4">
                        <h2 className="text-4xl font-black text-white">${personalSavings.toFixed(2)}</h2>
                        <span className="text-blue-200 font-medium pb-1">({stats.totalShares} parts)</span>
                    </div>
                </div>

                {/* Debt Card */}
                {stats.activeDebt > 0 && (
                    <div className="bg-gradient-to-r from-red-500/10 to-[#131720] border border-red-500/20 rounded-2xl p-5 flex items-center justify-between">
                        <div>
                            <p className="text-red-400 font-semibold text-xs mb-1 uppercase tracking-wider">Crédit en cours (Restant)</p>
                            <h3 className="text-xl font-black text-white">${stats.activeDebt.toFixed(2)}</h3>
                        </div>
                        <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center">
                            <Wallet className="w-6 h-6 text-red-500" />
                        </div>
                    </div>
                )}

                {/* Grid Stats */}
                <div className="grid grid-cols-2 gap-4">
                    <div className="bg-[#1C212E] border border-blue-900/30 rounded-2xl p-4">
                        <Calendar className="w-5 h-5 text-green-500 mb-2" />
                        <p className="text-gray-400 text-xs font-medium mb-0.5">Assiduité</p>
                        <p className="text-lg font-bold text-white">100%</p>
                    </div>
                    <div className="bg-[#1C212E] border border-blue-900/30 rounded-2xl p-4">
                        <TrendingUp className="w-5 h-5 text-[#F59E0B] mb-2" />
                        <p className="text-gray-400 text-xs font-medium mb-0.5">Crédits Remboursés</p>
                        <p className="text-lg font-bold text-white">{stats.repaidLoans}</p>
                    </div>
                </div>

                {/* Group Treasury section */}
                <div className="bg-[#1C212E] border border-blue-900/30 rounded-2xl p-5 mt-6">
                    <h3 className="text-gray-300 font-bold mb-4 flex items-center gap-2 text-sm uppercase tracking-wide">
                        Transparence du Groupe
                    </h3>
                    
                    <div className="space-y-3">
                        <div className="flex justify-between items-center bg-[#131720] p-3 rounded-xl border border-gray-800">
                            <span className="text-gray-400 text-sm">Caisse Globale (Épargne)</span>
                            <span className="text-white font-bold">${groupData.totalSavings?.toFixed(2) || '0.00'}</span>
                        </div>
                        <div className="flex justify-between items-center bg-[#131720] p-3 rounded-xl border border-gray-800">
                            <span className="text-gray-400 text-sm">Fonds Social</span>
                            <span className="text-white font-bold">
                                ${(groupData.totalSocialFund ?? groupData.socialFund ?? 0).toFixed(2)}
                            </span>
                        </div>
                        <div className="flex justify-between items-center bg-[#131720] p-3 rounded-xl border border-gray-800">
                            <span className="text-gray-400 text-sm">Valeur d'une part</span>
                            <span className="text-blue-400 font-bold">${sharePrice.toFixed(2)}</span>
                        </div>
                    </div>
                </div>

            </div>
        </div>
    );
}
