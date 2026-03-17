"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { ShieldAlert, CreditCard, ChevronRight, Loader2, CheckCircle, GraduationCap } from "lucide-react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useTranslation } from "@/lib/i18n-context";

export default function SchoolSubscription() {
    const { profile: user } = useAuth();
    const { t } = useTranslation();
    const [selectedDuration, setSelectedDuration] = useState<1 | 3 | 6 | 12>(1);
    const [isProcessing, setIsProcessing] = useState(false);
    const [successMsg, setSuccessMsg] = useState("");

    if (!user) return null;

    const handlePayment = async () => {
        setIsProcessing(true);
        setSuccessMsg("");
        try {
            await addDoc(collection(db, "payment_requests"), {
                userId: user.uid,
                businessName: user.businessName || user.name || "École sans nom",
                amount: selectedDuration * 50,
                durationMonths: selectedDuration,
                status: 'pending',
                businessType: 'school',
                timestamp: serverTimestamp()
            });
            
            setSuccessMsg("Demande envoyée. Veuillez contacter l'administration Bizaflow pour valider votre paiement.");
        } catch (error: any) {
            console.error(error);
            alert(error.message || "Erreur lors de l'envoi de la demande");
        } finally {
            setIsProcessing(false);
        }
    };

    const options = [
        { months: 1, price: 50, label: 'Mensuel' },
        { months: 3, price: 150, label: 'Trimestriel', discount: 'Idéal' },
        { months: 6, price: 300, label: 'Semestriel' },
        { months: 12, price: 600, label: 'Annuel', discount: 'Tranquillité absolue' }
    ];

    return (
        <div className="flex flex-col items-center justify-center min-h-[70vh] animate-in fade-in duration-700">
            <div className="bg-[#112240] border border-red-500/20 rounded-[2rem] p-8 max-w-2xl w-full text-center relative overflow-hidden shadow-2xl shadow-red-900/10">
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-red-500 to-orange-500"></div>
                
                <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-6 border border-red-500/20">
                    <ShieldAlert size={40} className="text-red-500" />
                </div>

                <h2 className="text-3xl font-black text-white mb-2 tracking-tight">Accès Suspendu (Licence École)</h2>
                <p className="text-gray-400 font-medium mb-10 max-w-md mx-auto">
                    Votre abonnement scolaire est expiré ou inactif. Renouvelez-le pour continuer à gérer vos élèves, percevoir les paiements et suivre vos effectifs.
                </p>

                {successMsg ? (
                    <div className="bg-green-500/10 border border-green-500/30 text-green-400 p-6 rounded-2xl flex flex-col items-center justify-center gap-4 animate-in zoom-in text-center">
                        <CheckCircle size={40} />
                        <p className="font-bold text-lg leading-snug">{successMsg}</p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
                            {options.map(opt => (
                                <div 
                                    key={opt.months}
                                    onClick={() => !isProcessing && setSelectedDuration(opt.months as any)}
                                    className={`relative p-5 rounded-2xl border-2 cursor-pointer transition-all ${selectedDuration === opt.months ? 'border-[#F59E0B] bg-[#F59E0B]/10' : 'border-blue-900/30 bg-[#0A192F] hover:border-blue-700/50'}`}
                                >
                                    {opt.discount && (
                                        <div className="absolute -top-3 right-4 bg-[#F59E0B] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-widest">
                                            {opt.discount}
                                        </div>
                                    )}
                                    <div className="flex justify-between items-center mb-2">
                                        <span className={`font-black text-lg ${selectedDuration === opt.months ? 'text-[#F59E0B]' : 'text-gray-300'}`}>{opt.label}</span>
                                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedDuration === opt.months ? 'border-[#F59E0B]' : 'border-gray-500'}`}>
                                            {selectedDuration === opt.months && <div className="w-2.5 h-2.5 bg-[#F59E0B] rounded-full"></div>}
                                        </div>
                                    </div>
                                    <div className="text-left">
                                        <span className="text-3xl font-black text-white">${opt.price}</span>
                                    </div>
                                    {opt.months > 1 && <p className="text-left text-xs text-gray-500 mt-2 font-medium">soit $50 / mois</p>}
                                </div>
                            ))}
                        </div>

                        <button 
                            onClick={handlePayment}
                            disabled={isProcessing}
                            className={`w-full py-5 rounded-xl text-white font-black text-lg uppercase tracking-widest flex items-center justify-center gap-3 transition-all ${isProcessing ? 'bg-gray-600 cursor-not-allowed' : 'bg-[#14B8A6] hover:bg-[#0D9488] shadow-[0_10px_30px_rgba(20,184,166,0.3)] hover:shadow-none translate-y-0 active:translate-y-1'}`}
                        >
                            {isProcessing ? <Loader2 className="animate-spin" size={24} /> : <CreditCard size={24} />}
                            {isProcessing ? "Activation en cours..." : `Payer \$${selectedDuration * 50} maintenant`}
                        </button>
                    </>
                )}
            </div>
            
            <div className="mt-8 text-center text-gray-600">
                <GraduationCap size={40} className="mx-auto mb-2 opacity-20" />
                <p className="text-[10px] uppercase font-black tracking-widest">Bizaflow Education Dashboard</p>
            </div>
        </div>
    );
}
