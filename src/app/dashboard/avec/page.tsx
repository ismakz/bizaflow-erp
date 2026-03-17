"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp, doc, updateDoc } from "firebase/firestore";
import { PiggyBank, Lock, ArrowRight, ShieldCheck, CheckCircle2 } from "lucide-react";
import AvecDashboard from "@/components/dashboard/avec/AvecDashboard";

export default function AvecPage() {
    const { profile: user } = useAuth();
    const [isActivating, setIsActivating] = useState(false);
    const [activationRequested, setActivationRequested] = useState(false);

    // If the user hasn't loaded yet, show nothing
    if (!user) return null;

    // Check if the user has already requested activation locally
    const hasRequested = localStorage.getItem(`avec_activation_requested_${user.uid}`) === "true";

    // Component for the Paywall / Landing Page
    const renderPaywall = () => {
        return (
            <div className="flex flex-col items-center justify-center min-h-[80vh] px-4">
                <div className="max-w-xl w-full text-center space-y-6">
                    <div className="w-24 h-24 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-8 relative">
                        <PiggyBank className="w-12 h-12 text-[#F59E0B]" />
                        <div className="absolute -bottom-2 -right-2 bg-red-500 text-white p-1.5 rounded-full">
                            <Lock className="w-4 h-4" />
                        </div>
                    </div>

                    <h1 className="text-3xl font-bold bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">
                        Module Caisse AVEC
                    </h1>
                    
                    <p className="text-gray-400 text-lg">
                        Gérez facilement les cotisations, les achats de parts, le fonds social et les petits crédits hebdomadaires de votre Association Villageoise d'Épargne et de Crédit.
                    </p>

                    <div className="bg-[#1C212E] border border-blue-900/30 rounded-xl p-6 text-left space-y-4 my-8 mx-auto max-w-md shadow-2xl shadow-blue-900/10">
                        <h3 className="font-semibold text-white">Ce que comprend ce module :</h3>
                        <ul className="space-y-3">
                            <li className="flex items-center gap-3 text-sm text-gray-300">
                                <CheckCircle2 className="w-4 h-4 text-green-500" /> Gestion des réunions et achat de parts
                            </li>
                            <li className="flex items-center gap-3 text-sm text-gray-300">
                                <CheckCircle2 className="w-4 h-4 text-green-500" /> Suivi de l'épargne globale et fonds social
                            </li>
                            <li className="flex items-center gap-3 text-sm text-gray-300">
                                <CheckCircle2 className="w-4 h-4 text-green-500" /> Accord et suivi des micro-crédits internes
                            </li>
                            <li className="flex items-center gap-3 text-sm text-gray-300">
                                <CheckCircle2 className="w-4 h-4 text-green-500" /> Tableaux de bord financiers automatisés
                            </li>
                        </ul>

                        <div className="pt-4 mt-6 border-t border-blue-900/30 flex items-center justify-between">
                            <span className="text-sm text-gray-400">Coût d'activation unique</span>
                            <span className="text-xl font-bold text-white">5.00$</span>
                        </div>
                    </div>

                    {!activationRequested && !hasRequested ? (
                        <button
                            onClick={handleRequestActivation}
                            disabled={isActivating}
                            className="bg-[#F59E0B] hover:bg-[#F59E0B]/90 text-black px-8 py-3 rounded-lg font-semibold transition-all transform hover:scale-105 flex items-center gap-2 mx-auto disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isActivating ? "Envoi de la demande..." : "Activer le module AVEC (5$)"}
                            <ArrowRight className="w-5 h-5" />
                        </button>
                    ) : (
                        <button
                            disabled={true}
                            className="bg-blue-500/10 text-blue-400 px-8 py-3 rounded-lg font-semibold border border-blue-500/30 flex items-center gap-2 mx-auto cursor-not-allowed"
                        >
                            <ShieldCheck className="w-5 h-5" />
                            Demande envoyée... en attente de validation
                        </button>
                    )}
                </div>
            </div>
        );
    };

    const handleRequestActivation = async () => {
        setIsActivating(true);
        try {
            // 1. Create activation request
            await addDoc(collection(db, "avec_activation_requests"), {
                userId: user.uid,
                businessName: user.businessName || user.name || user.email,
                date: serverTimestamp(),
                status: 'pending'
            });

            // 2. Send notification to CEO
            await addDoc(collection(db, "notifications"), {
                userId: "CEO", // Target CEO
                type: "demande_activation_avec",
                title: "Nouvelle demande d'activation AVEC",
                message: `Nouvelle demande d'activation AVEC de ${user.businessName || user.name || user.email}.`,
                senderId: user.uid,
                senderName: user.name || user.email,
                read: false,
                timestamp: serverTimestamp(),
            });

            setActivationRequested(true);
            localStorage.setItem(`avec_activation_requested_${user.uid}`, "true");
        } catch (error) {
            console.error("Erreur lors de la demande d'activation:", error);
            alert("Une erreur est survenue lors de l'envoi de la demande. Veuillez réessayer.");
        } finally {
            setIsActivating(false);
        }
    };

    return (
        <div className="space-y-6">
            {!user.hasAvecPremium ? renderPaywall() : <AvecDashboard user={user} />}
        </div>
    );
}
