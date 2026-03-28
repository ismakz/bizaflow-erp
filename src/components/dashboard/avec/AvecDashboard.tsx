"use client";

import React, { useState, useEffect } from "react";
import { UserProfile, AvecGroup, AvecLoan, db } from "@/lib/firebase";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import CreateGroupModal from "./CreateGroupModal";
import ManageMembersModal from "./ManageMembersModal";
import BuySharesModal from "./BuySharesModal";
import GrantCreditModal from "./GrantCreditModal";
import RegisterFineModal from "./RegisterFineModal";
import SessionSettingsModal from "./SessionSettingsModal";
import CollectSocialFundModal from "./CollectSocialFundModal";
import CloseSessionModal from "./CloseSessionModal";
import {
    PiggyBank,
    TrendingUp,
    Users,
    Activity,
    PlusCircle,
    ArrowUpRight,
    ArrowDownRight,
    Clock,
    CheckCircle2,
    AlertCircle,
    ArrowRight,
    Settings,
} from "lucide-react";

function formatExpectedRepaymentDate(val: unknown): string {
    if (val == null) return "N/A";
    const v = val as { seconds?: number; toDate?: () => Date };
    if (typeof v.toDate === "function") {
        try {
            return v.toDate().toLocaleDateString("fr-FR");
        } catch {
            /* ignore */
        }
    }
    if (typeof v.seconds === "number") return new Date(v.seconds * 1000).toLocaleDateString("fr-FR");
    const d = new Date(val as string);
    return Number.isNaN(d.getTime()) ? "N/A" : d.toLocaleDateString("fr-FR");
}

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
    const [isGrantCreditOpen, setIsGrantCreditOpen] = useState(false);
    const [isFineModalOpen, setIsFineModalOpen] = useState(false);
    const [isSessionSettingsOpen, setIsSessionSettingsOpen] = useState(false);
    const [isCollectSocialOpen, setIsCollectSocialOpen] = useState(false);
    const [isCloseSessionOpen, setIsCloseSessionOpen] = useState(false);
    const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
    const [refreshKey, setRefreshKey] = useState(0);

    const showToast = (msg: string, ok = true) => {
        setToast({ msg, ok });
        window.setTimeout(() => setToast(null), 4200);
    };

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
                    {(group.casSocialPerSession ?? 0) > 0 ? (
                        <p className="text-emerald-400/90 text-xs font-bold mt-1">
                            Cas social actif : +{(group.casSocialPerSession ?? 0).toFixed(2)} $ par achat de parts
                        </p>
                    ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setIsSessionSettingsOpen(true)}
                        className="bg-slate-600/20 text-slate-300 hover:bg-slate-600/30 border border-white/10 px-3 py-2 rounded-xl font-bold transition-colors flex items-center gap-2 text-xs uppercase tracking-widest interactive-saas"
                        title="Prix de la part & cas social"
                    >
                        <Settings className="w-4 h-4" /> Séance
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsManageMembersOpen(true)}
                        className="bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 border border-blue-600/50 px-4 py-2 rounded-xl font-medium transition-colors flex items-center gap-2 text-sm interactive-saas"
                    >
                        <Users className="w-4 h-4" /> Gérer les membres
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsBuySharesOpen(true)}
                        className="bg-[#F59E0B] text-black hover:bg-[#F59E0B]/90 px-4 py-2 rounded-xl font-bold transition-all shadow-lg shadow-[#F59E0B]/20 flex items-center gap-2 text-sm interactive-saas"
                    >
                        <PlusCircle className="w-4 h-4" /> Acheter des Parts
                    </button>
                </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Epargne Totale */}
                <div className="glass-card p-5 rounded-xl hover:border-amber-500/30 transition-colors relative overflow-hidden group interactive-saas">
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
                <div className="glass-card p-5 rounded-xl hover:border-emerald-500/30 transition-colors relative overflow-hidden group interactive-saas">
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
                <div className="glass-card p-5 rounded-xl hover:border-purple-500/30 transition-colors relative overflow-hidden group interactive-saas">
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

                {/* Valeur de la Part */}
                <div className="glass-card p-5 rounded-xl hover:border-sky-500/30 transition-colors interactive-saas">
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
                <div className="lg:col-span-2 glass-card rounded-xl p-6 interactive-saas">
                    <div className="flex items-center justify-between mb-6">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <TrendingUp className="w-5 h-5 text-gray-400" /> État des Remboursements
                        </h2>
                        <button
                            type="button"
                            onClick={() => setIsGrantCreditOpen(true)}
                            className="text-sm text-[#F59E0B] hover:underline font-bold"
                        >
                            Nouveau crédit
                        </button>
                    </div>

                    {loans.length === 0 ? (
                        <div className="text-center py-10 bg-slate-900/30 rounded-xl border border-dashed border-white/10">
                            <p className="text-gray-400">Aucun crédit enregistré pour le moment.</p>
                            <button
                                type="button"
                                onClick={() => setIsGrantCreditOpen(true)}
                                className="mt-4 px-4 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm font-bold hover:bg-amber-500/30 transition-colors"
                            >
                                Accorder un crédit
                            </button>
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
                                            <td className="px-4 py-3">
                                                {(Number(loan.totalToRepay) || 0).toLocaleString("fr-FR", {
                                                    style: "currency",
                                                    currency: "USD",
                                                })}
                                            </td>
                                            <td className="px-4 py-3 font-semibold text-[#F59E0B]">
                                                {(Number(loan.remainingAmount) || 0).toLocaleString("fr-FR", {
                                                    style: "currency",
                                                    currency: "USD",
                                                })}
                                            </td>
                                            <td className="px-4 py-3">
                                                {formatExpectedRepaymentDate(loan.expectedRepaymentDate as unknown)}
                                            </td>
                                            <td className="px-4 py-3">
                                                {loan.status === 'active' && <span className="flex items-center gap-1 saas-led-success saas-led-success-bg px-2 py-1 rounded-full text-xs w-fit transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"><Clock className="w-3 h-3"/> Actif</span>}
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
                <div className="glass-card rounded-xl p-6 relative overflow-hidden interactive-saas">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-[url('/pattern.svg')] opacity-5 pointer-events-none" />

                    <div className="flex items-center justify-between gap-2 mb-6">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <Activity className="w-5 h-5 text-gray-400" /> Session actuelle
                        </h2>
                        <button
                            type="button"
                            onClick={() => setIsFineModalOpen(true)}
                            className="text-[10px] font-black uppercase tracking-widest text-red-300 bg-red-500/15 border border-red-500/30 px-2 py-1.5 rounded-lg hover:bg-red-500/25 shrink-0"
                        >
                            + Amende
                        </button>
                    </div>
                    
                    <div className="text-center py-6 bg-blue-900/10 rounded-lg border border-blue-500/20 mb-6">
                        <p className="text-gray-400 font-medium mb-1">Séance Hebd.</p>
                        <p className="text-xl font-bold text-white">Semaine Actuelle</p>
                        <div className="inline-block mt-2 px-3 py-1 bg-green-500/20 text-green-400 text-xs font-bold rounded-full">
                            EN COURS
                        </div>
                    </div>

                    <div className="space-y-3">
                        <button
                            type="button"
                            onClick={() => setIsCollectSocialOpen(true)}
                            className="w-full bg-[#1C212E] hover:bg-white/5 border border-blue-900/30 text-white p-3 rounded-lg flex items-center justify-between transition-colors"
                        >
                            <span className="flex items-center gap-2">
                                <ArrowDownRight className="w-4 h-4 text-green-500" /> Encaisser Fonds Social
                            </span>
                            <ArrowRight className="w-4 h-4 text-gray-500" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setIsFineModalOpen(true)}
                            className="w-full bg-slate-900/30 hover:bg-red-500/10 border border-white/10 text-white p-3 rounded-xl flex items-center justify-between transition-colors"
                        >
                            <span className="flex items-center gap-2 text-sm font-semibold">
                                <ArrowUpRight className="w-4 h-4 text-red-400" />
                                Enregistrer une amende
                            </span>
                            <ArrowRight className="w-4 h-4 text-gray-500" />
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => setIsCloseSessionOpen(true)}
                        className="w-full mt-6 bg-red-500/10 hover:bg-red-500/20 text-red-400 font-medium p-3 rounded-lg border border-red-500/20 transition-colors"
                    >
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
                        sharePrice={group.sharePrice || 5}
                    />

                    <BuySharesModal
                        isOpen={isBuySharesOpen}
                        onClose={() => setIsBuySharesOpen(false)}
                        groupId={group.id}
                        merchantId={user.uid}
                        sharePrice={group.sharePrice || 5}
                        casSocialPerSession={group.casSocialPerSession ?? 0}
                        onSuccess={(m) => {
                            showToast(m);
                            setRefreshKey((k) => k + 1);
                        }}
                    />

                    <GrantCreditModal
                        isOpen={isGrantCreditOpen}
                        onClose={() => setIsGrantCreditOpen(false)}
                        group={group}
                        merchantId={user.uid}
                        onSuccess={(m) => {
                            showToast(m);
                            setRefreshKey((k) => k + 1);
                        }}
                    />

                    <RegisterFineModal
                        isOpen={isFineModalOpen}
                        onClose={() => setIsFineModalOpen(false)}
                        group={group}
                        merchantId={user.uid}
                        onSuccess={(m) => {
                            showToast(m);
                            setRefreshKey((k) => k + 1);
                        }}
                    />

                    <SessionSettingsModal
                        isOpen={isSessionSettingsOpen}
                        onClose={() => setIsSessionSettingsOpen(false)}
                        group={group}
                        onSaved={() => setRefreshKey((k) => k + 1)}
                        onSuccess={(m) => showToast(m)}
                    />

                    <CollectSocialFundModal
                        isOpen={isCollectSocialOpen}
                        onClose={() => setIsCollectSocialOpen(false)}
                        group={group}
                        merchantId={user.uid}
                        onSuccess={(m) => {
                            showToast(m);
                            setRefreshKey((k) => k + 1);
                        }}
                    />

                    <CloseSessionModal
                        isOpen={isCloseSessionOpen}
                        onClose={() => setIsCloseSessionOpen(false)}
                        group={group}
                        merchantId={user.uid}
                        onSuccess={(m) => showToast(m)}
                    />
                </>
            )}

            {toast ? (
                <div
                    className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] max-w-md w-[calc(100%-2rem)] glass-card px-5 py-3 rounded-2xl border shadow-xl animate-in slide-in-from-bottom-4 duration-300 ${
                        toast.ok
                            ? "border-emerald-500/40 text-emerald-100"
                            : "border-amber-500/40 text-amber-100"
                    }`}
                    role="status"
                >
                    <p className="text-sm font-bold text-center">{toast.msg}</p>
                </div>
            ) : null}
        </div>
    );
}
