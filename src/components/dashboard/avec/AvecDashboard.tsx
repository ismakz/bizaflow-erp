"use client";

import React, { useState, useEffect } from "react";
import { UserProfile, AvecGroup, AvecLoan, db } from "@/lib/firebase";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import CreateGroupModal from "./CreateGroupModal";
import ManageMembersModal from "./ManageMembersModal";
import BuySharesModal from "./BuySharesModal";
import { 
    PiggyBank, 
    TrendingUp, 
    Users, 
    Activity, 
    PlusCircle, 
    ArrowUpRight, 
    ArrowDownRight,
    Search,
    Clock,
    CheckCircle2,
    AlertCircle,
    ArrowRight
} from "lucide-react";

interface AvecDashboardProps {
    user: UserProfile;
}

export default function AvecDashboard({ user }: AvecDashboardProps) {
    const [group, setGroup] = useState<AvecGroup | null>(null);
    const [loans, setLoans] = useState<AvecLoan[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isManageMembersOpen, setIsManageMembersOpen] = useState(false);
    const [isBuySharesOpen, setIsBuySharesOpen] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        const fetchAvecData = async () => {
            setIsLoading(true);
            try {
                // Fetch the AVEC group belonging to this merchant/user
                const groupQ = query(collection(db, "avec_groups"), where("merchantId", "==", user.uid));
                const groupSnap = await getDocs(groupQ);
                
                if (!groupSnap.empty) {
                    setGroup({ id: groupSnap.docs[0].id, ...groupSnap.docs[0].data() } as AvecGroup);
                    
                    // Fetch loans for this group
                    const loansQ = query(
                        collection(db, "avec_loans"), 
                        where("groupId", "==", groupSnap.docs[0].id)
                    );
                    const loansSnap = await getDocs(loansQ);
                    const fetchedLoans = loansSnap.docs.map(doc => ({ 
                        id: doc.id, 
                        ...doc.data() 
                    } as AvecLoan));
                    setLoans(fetchedLoans);
                } else {
                    setGroup(null);
                }
            } catch (err: any) {
                console.error("Error fetching AVEC data:", err);
                if (err.message && err.message.includes("permission-denied")) {
                    setError("Accès refusé. Les règles Firestore empêchent la lecture des données AVEC. Veuillez mettre à jour les règles.");
                } else {
                    setError("Une erreur s'est produite lors du chargement des données. Veuillez réessayer.");
                }
            } finally {
                setIsLoading(false);
            }
        };

        fetchAvecData();
    }, [user.uid, refreshKey]);

    if (isLoading) {
        return (
            <div className="flex justify-center items-center h-64">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#F59E0B]"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[50vh] text-center space-y-6">
                <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-4 border border-red-500/20">
                    <AlertCircle className="w-10 h-10 text-red-500" />
                </div>
                <h1 className="text-2xl font-bold text-white">Erreur de chargement</h1>
                <p className="text-red-400 max-w-md bg-red-500/10 p-4 rounded-lg border border-red-500/20">
                    {error}
                </p>
                <div className="text-gray-400 text-sm mt-4 text-left bg-[#1C212E] p-4 rounded-lg border border-blue-900/30 max-w-lg">
                    <p className="font-semibold text-white mb-2">Diagnostic :</p>
                    <ul className="list-disc pl-5 space-y-1">
                        <li>Avez-vous bien déployé vos règles via <code>firebase deploy --only firestore:rules</code> ?</li>
                        <li>Essayez d&apos;assouplir temporairement les permissions des collections <code>avec_*</code> dans Firebase.</li>
                    </ul>
                </div>
            </div>
        );
    }

    // If no group exists yet, show welcome screen
    if (!group) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6 animate-in fade-in zoom-in duration-500">
                <div className="w-24 h-24 bg-[#F59E0B]/10 rounded-full flex items-center justify-center mb-4">
                    <PiggyBank className="w-12 h-12 text-[#F59E0B]" />
                </div>
                <h1 className="text-3xl font-bold text-white">Bienvenue dans le module AVEC</h1>
                <p className="text-gray-400 max-w-md">
                    Vous avez débloqué le module Caisse AVEC ! Il semble que vous n'ayez pas encore créé de groupe d'épargne.
                </p>
                <button 
                    type="button"
                    onClick={() => setIsCreateModalOpen(true)}
                    className="bg-[#F59E0B] hover:bg-[#F59E0B]/90 text-black px-8 py-3 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg shadow-[#F59E0B]/20 flex items-center gap-2 mt-4"
                >
                    <PlusCircle className="w-5 h-5" /> Configurer mon premier groupe
                </button>

                <CreateGroupModal 
                    isOpen={isCreateModalOpen} 
                    onClose={() => setIsCreateModalOpen(false)} 
                    merchantId={user.uid}
                    onGroupCreated={() => {
                        setIsCreateModalOpen(false);
                        setRefreshKey(prev => prev + 1);
                    }}
                />
            </div>
        );
    }

    // Calculating summary figures
    const totalSavings = group.totalSavings || 0;
    const totalSocialFund = group.totalSocialFund || 0;
    const activeLoans = loans.filter(l => l.status === 'active');
    const totalLoanedAmount = activeLoans.reduce((sum, loan) => sum + loan.amount, 0);

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-white flex items-center gap-2">
                        <PiggyBank className="w-6 h-6 text-[#F59E0B]" />
                        Caisse AVEC
                    </h1>
                    <p className="text-gray-400 text-sm">
                        {group?.name ? `Groupe : ${group.name}` : "Gérez l'épargne et les crédits de votre association"}
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button 
                        onClick={() => setIsManageMembersOpen(true)}
                        className="bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 border border-blue-600/50 px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 text-sm"
                    >
                        <Users className="w-4 h-4" /> Gérer les membres
                    </button>
                    <button 
                        onClick={() => setIsBuySharesOpen(true)}
                        className="bg-[#F59E0B] text-black hover:bg-[#F59E0B]/90 px-4 py-2 rounded-lg font-bold transition-all transform hover:scale-105 shadow-lg shadow-[#F59E0B]/20 flex items-center gap-2 text-sm"
                    >
                        <PlusCircle className="w-4 h-4" /> Acheter des Parts
                    </button>
                </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Epargne Totale */}
                <div className="bg-[#1C212E] border border-blue-900/30 p-5 rounded-xl hover:border-blue-500/50 transition-colors relative overflow-hidden group">
                    <div className="absolute -right-6 -top-6 w-24 h-24 bg-[#F59E0B]/10 rounded-full blur-xl group-hover:bg-[#F59E0B]/20 transition-all"></div>
                    <div className="flex items-center gap-4 relative z-10">
                        <div className="p-3 bg-gradient-to-br from-[#F59E0B]/20 to-[#F59E0B]/5 rounded-lg border border-[#F59E0B]/20">
                            <PiggyBank className="w-6 h-6 text-[#F59E0B]" />
                        </div>
                        <div>
                            <p className="text-sm text-gray-400 font-medium">Épargne Totale</p>
                            <h3 className="text-2xl font-bold text-white">
                                {totalSavings.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}
                            </h3>
                        </div>
                    </div>
                </div>

                {/* Fonds Social */}
                <div className="bg-[#1C212E] border border-blue-900/30 p-5 rounded-xl hover:border-green-500/50 transition-colors relative overflow-hidden group">
                     <div className="absolute -right-6 -top-6 w-24 h-24 bg-green-500/10 rounded-full blur-xl group-hover:bg-green-500/20 transition-all"></div>
                    <div className="flex items-center gap-4 relative z-10">
                        <div className="p-3 bg-gradient-to-br from-green-500/20 to-green-500/5 rounded-lg border border-green-500/20">
                            <Activity className="w-6 h-6 text-green-400" />
                        </div>
                        <div>
                            <p className="text-sm text-gray-400 font-medium">Fonds Social</p>
                            <h3 className="text-2xl font-bold text-white">
                                {totalSocialFund.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}
                            </h3>
                        </div>
                    </div>
                </div>

                {/* Crédits Actifs */}
                <div className="bg-[#1C212E] border border-blue-900/30 p-5 rounded-xl hover:border-purple-500/50 transition-colors relative overflow-hidden group">
                     <div className="absolute -right-6 -top-6 w-24 h-24 bg-purple-500/10 rounded-full blur-xl group-hover:bg-purple-500/20 transition-all"></div>
                    <div className="flex items-center gap-4 relative z-10">
                        <div className="p-3 bg-gradient-to-br from-purple-500/20 to-purple-500/5 rounded-lg border border-purple-500/20">
                            <TrendingUp className="w-6 h-6 text-purple-400" />
                        </div>
                        <div>
                            <p className="text-sm text-gray-400 font-medium">Crédits en cours</p>
                            <h3 className="text-2xl font-bold text-white">
                                {totalLoanedAmount.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}
                            </h3>
                        </div>
                    </div>
                </div>

                {/* Valeur de la Part (Example logic based on group, default 5) */}
                <div className="bg-[#1C212E] border border-blue-900/30 p-5 rounded-xl hover:border-blue-500/50 transition-colors">
                    <div className="flex items-center gap-4">
                        <div className="p-3 bg-gradient-to-br from-blue-500/20 to-blue-500/5 rounded-lg border border-blue-500/20">
                            <div className="w-6 h-6 flex items-center justify-center font-bold text-blue-400">$</div>
                        </div>
                        <div>
                            <p className="text-sm text-gray-400 font-medium">Valeur d'une part</p>
                            <h3 className="text-2xl font-bold text-white">
                                {((group?.sharePrice) || 5).toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}
                            </h3>
                        </div>
                    </div>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Remboursements & Crédits (Takes 2 columns on large screens) */}
                <div className="lg:col-span-2 bg-[#1C212E] border border-blue-900/30 rounded-xl p-6">
                    <div className="flex items-center justify-between mb-6">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <TrendingUp className="w-5 h-5 text-gray-400" /> État des Remboursements
                        </h2>
                        <button className="text-sm text-[#F59E0B] hover:underline font-medium">
                            Nouveau Crédit
                        </button>
                    </div>

                    {loans.length === 0 ? (
                        <div className="text-center py-10 bg-[#131720] rounded-lg border border-dashed border-gray-700">
                            <p className="text-gray-400">Aucun crédit actif pour le moment.</p>
                            <button className="mt-3 text-[#F59E0B] text-sm hover:underline">Accorder un crédit</button>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left text-gray-400">
                                <thead className="text-xs text-gray-300 uppercase bg-[#131720] border-b border-blue-900/30">
                                    <tr>
                                        <th scope="col" className="px-4 py-3 rounded-tl-lg">Membre</th>
                                        <th scope="col" className="px-4 py-3">Montant + Intérêt</th>
                                        <th scope="col" className="px-4 py-3">Restant</th>
                                        <th scope="col" className="px-4 py-3">Échéance</th>
                                        <th scope="col" className="px-4 py-3 rounded-tr-lg">Statut</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loans.map((loan) => (
                                        <tr key={loan.id} className="border-b border-blue-900/10 hover:bg-[#131720]/50 transition-colors">
                                            <td className="px-4 py-3 font-medium text-white">{loan.memberName}</td>
                                            <td className="px-4 py-3">{loan.totalToRepay.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}</td>
                                            <td className="px-4 py-3 font-semibold text-[#F59E0B]">
                                                {loan.remainingAmount.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}
                                            </td>
                                            <td className="px-4 py-3">
                                                {/* Formatting timestamp logic here. Assuming expectedRepaymentDate is a string or timestamp */}
                                                {loan.expectedRepaymentDate ? new Date(loan.expectedRepaymentDate.seconds ? loan.expectedRepaymentDate.toMillis() : loan.expectedRepaymentDate).toLocaleDateString('fr-FR') : 'N/A'}
                                            </td>
                                            <td className="px-4 py-3">
                                                {loan.status === 'active' && <span className="flex items-center gap-1 text-yellow-500 bg-yellow-500/10 px-2 py-1 rounded-full text-xs w-fit"><Clock className="w-3 h-3"/> Actif</span>}
                                                {loan.status === 'repaid' && <span className="flex items-center gap-1 text-green-500 bg-green-500/10 px-2 py-1 rounded-full text-xs w-fit"><CheckCircle2 className="w-3 h-3"/> Remboursé</span>}
                                                {loan.status === 'defaulted' && <span className="flex items-center gap-1 text-red-500 bg-red-500/10 px-2 py-1 rounded-full text-xs w-fit"><AlertCircle className="w-3 h-3"/> En Défaut</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Réunion / Session Widget */}
                <div className="bg-gradient-to-b from-[#1C212E] to-[#131720] border border-blue-900/30 rounded-xl p-6 relative overflow-hidden">
                    {/* Decorative pattern */}
                    <div className="absolute top-0 right-0 w-32 h-32 bg-[url('/pattern.svg')] opacity-5 pointer-events-none"></div>

                    <h2 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                         <Activity className="w-5 h-5 text-gray-400" /> Session Actuelle
                    </h2>
                    
                    <div className="text-center py-6 bg-blue-900/10 rounded-lg border border-blue-500/20 mb-6">
                        <p className="text-gray-400 font-medium mb-1">Séance Hebd.</p>
                        <p className="text-xl font-bold text-white">Semaine Actuelle</p>
                        <div className="inline-block mt-2 px-3 py-1 bg-green-500/20 text-green-400 text-xs font-bold rounded-full">
                            EN COURS
                        </div>
                    </div>

                    <div className="space-y-3">
                        <button className="w-full bg-[#1C212E] hover:bg-white/5 border border-blue-900/30 text-white p-3 rounded-lg flex items-center justify-between transition-colors">
                            <span className="flex items-center gap-2"><ArrowDownRight className="w-4 h-4 text-green-500"/> Encaisser Fonds Social</span>
                            <ArrowRight className="w-4 h-4 text-gray-500" />
                        </button>
                        <button className="w-full bg-[#1C212E] hover:bg-white/5 border border-blue-900/30 text-white p-3 rounded-lg flex items-center justify-between transition-colors">
                            <span className="flex items-center gap-2"><ArrowUpRight className="w-4 h-4 text-red-500"/> Enregistrer Amende</span>
                            <ArrowRight className="w-4 h-4 text-gray-500" />
                        </button>
                    </div>

                    <button className="w-full mt-6 bg-red-500/10 hover:bg-red-500/20 text-red-400 font-medium p-3 rounded-lg border border-red-500/20 transition-colors">
                        Clôturer la séance
                    </button>
                </div>

            </div>

            {/* Modals */}
            {group && (
                <>
                    <ManageMembersModal 
                        isOpen={isManageMembersOpen}
                        onClose={() => setIsManageMembersOpen(false)}
                        groupId={group.id}
                        merchantId={user.uid}
                    />
                    
                    <BuySharesModal 
                        isOpen={isBuySharesOpen}
                        onClose={() => setIsBuySharesOpen(false)}
                        groupId={group.id}
                        merchantId={user.uid}
                        sharePrice={group.sharePrice || 5}
                    />
                </>
            )}
        </div>
    );
}
