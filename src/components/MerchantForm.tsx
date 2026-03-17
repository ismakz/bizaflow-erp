"use client";

import { useState } from "react";
import { db, auth } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";

export default function MerchantForm() {
    const [businessName, setBusinessName] = useState("");
    const [ownerName, setOwnerName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [businessType, setBusinessType] = useState<'standard' | 'production'>('standard');
    const [location, setLocation] = useState({ lat: 0, lng: 0 });
    const [loading, setLoading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [gpsLoading, setGpsLoading] = useState(false);
    const [gpsError, setGpsError] = useState("");

    // Automatically fetch GPS when form loads
    const fetchGps = () => {
        setGpsLoading(true);
        setGpsError("");
        if ("geolocation" in navigator) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    setLocation({
                        lat: position.coords.latitude,
                        lng: position.coords.longitude
                    });
                    setGpsLoading(false);
                },
                (error) => {
                    console.error("GPS Error:", error);
                    setGpsError("Impossible de récupérer la position GPS.");
                    setGpsLoading(false);
                }
            );
        } else {
            setGpsError("La géolocalisation n'est pas supportée par votre navigateur.");
            setGpsLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setSuccess(false);

        try {
            const currentAgent = auth.currentUser;
            if (!currentAgent) throw new Error("Agent non authentifié");

            // HARD DEBUG: Physical verification of Agent UID
            alert("DEBUG - Agent UID détecté : " + currentAgent.uid);

            await addDoc(collection(db, "users"), {
                businessName,
                name: ownerName,
                email,
                phone,
                location,
                // FORCED STABILIZATION: Ensuring dual-attribution for visibility
                recruitedBy: currentAgent.uid,
                agentId: currentAgent.uid,
                role: 'merchant',
                businessType,
                isApproved: false,
                status: 'EN ATTENTE',
                subscriptionStatus: 'unpaid',
                paymentStatus: 'none',
                createdAt: serverTimestamp(),
            });

            setSuccess(true);
            setBusinessName("");
            setOwnerName("");
            setEmail("");
            setPhone("");
        } catch (err: any) {
            console.error("Error adding merchant:", err);
            alert("Erreur lors de l'enregistrement : " + err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="bg-[#112240] p-6 rounded-xl border border-blue-900/30 shadow-lg max-w-2xl">
            <h2 className="text-xl font-bold mb-6 text-[#14B8A6]">Enregistrer un nouveau Commerçant</h2>

            {success && (
                <div className="bg-green-500/20 border border-green-500 text-green-200 p-4 rounded-lg mb-6">
                    Commerçant enregistré avec succès !
                </div>
            )}

            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-400 mb-1">Nom du Commerce</label>
                    <input
                        type="text"
                        required
                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-lg p-3 text-white focus:border-[#FF8C00] outline-none"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Boutique Jean"
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Nom du Propriétaire</label>
                    <input
                        type="text"
                        required
                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-lg p-3 text-white focus:border-[#FF8C00] outline-none"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-400 mb-1">Téléphone</label>
                    <input
                        type="tel"
                        required
                        className="w-full bg-[#0A192F] border border-blue-900/50 rounded-lg p-3 text-white focus:border-[#FF8C00] outline-none"
                        value={phone}
                    />
                </div>

                <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-400 mb-2">Type d'Entreprise</label>
                    <div className="grid grid-cols-2 gap-4">
                        <button
                            type="button"
                            onClick={() => setBusinessType('standard')}
                            className={`p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-2 ${businessType === 'standard'
                                    ? "border-[#FF8C00] bg-[#FF8C00]/10 text-white"
                                    : "border-blue-900/30 bg-[#0A192F] text-gray-500 hover:border-blue-500/50"
                                }`}
                        >
                            <span className="font-bold text-sm">Boutique Standard</span>
                            <span className="text-[10px] opacity-60">Vente de détail classique</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setBusinessType('production')}
                            className={`p-4 rounded-xl border-2 transition-all flex flex-col items-center gap-2 ${businessType === 'production'
                                    ? "border-[#14B8A6] bg-[#14B8A6]/10 text-white"
                                    : "border-blue-900/30 bg-[#0A192F] text-gray-500 hover:border-blue-500/50"
                                }`}
                        >
                            <span className="font-bold text-sm">Usine / Production</span>
                            <span className="text-[10px] opacity-60">Transformation & Matières 1ères</span>
                        </button>
                    </div>
                </div>

                <div className="md:col-span-2 p-4 bg-[#0A192F] border border-blue-900/30 rounded-lg flex items-center justify-between">
                    <div>
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1">Localisation GPS</p>
                        <p className="text-sm font-mono">
                            {location.lat !== 0 ? `📍 ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}` :
                                gpsLoading ? "Recherche de position..." :
                                    gpsError ? <span className="text-red-400">{gpsError}</span> :
                                        "Position non récupérée"}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={fetchGps}
                        className="text-[10px] font-black uppercase text-blue-400 hover:text-blue-300 underline"
                    >
                        {location.lat !== 0 ? "Actualiser" : "Réessayer"}
                    </button>
                </div>

                <div className="md:col-span-2 flex justify-end mt-4">
                    <button
                        type="submit"
                        disabled={loading}
                        className="bg-[#14B8A6] hover:bg-[#0D9488] text-white font-bold py-3 px-8 rounded-lg transition-all disabled:opacity-50"
                    >
                        {loading ? "Enregistrement..." : "Valider l'enregistrement"}
                    </button>
                </div>
            </form>
        </div>
    );
}
