"use client";

import { useState } from "react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Send, UserPlus, CheckCircle, Loader2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp, query, where, getDocs } from "firebase/firestore";
import Link from "next/link";

export default function ContactAgentPage() {
    const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
    const [formData, setFormData] = useState({
        name: "",
        email: "",
        city: "",
        phone: "",
        reason: ""
    });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setStatus('loading');
        try {
            // 1. Save Application
            const applicationRef = await addDoc(collection(db, "agent_applications"), {
                ...formData,
                status: "pending",
                createdAt: serverTimestamp()
            });

            // 2. Routing Logic: Find City Director(s)
            const directorsQuery = query(
                collection(db, "users"),
                where("role", "==", "director"),
                where("assignedCity", "==", formData.city)
            );
            const directorsSnap = await getDocs(directorsQuery);
            const directorIds = directorsSnap.docs.map(doc => doc.id);

            // 3. Create Notifications for CEO and Directors
            const notifications = [
                {
                    userId: "CEO", // Special tag for CEO notifications
                    type: "new_agent_application",
                    title: "Nouvelle Candidature Agent",
                    message: `${formData.name} souhaite devenir agent à ${formData.city}.`,
                    applicationId: applicationRef.id,
                    data: formData,
                    read: false,
                    createdAt: serverTimestamp()
                },
                ...directorIds.map(dId => ({
                    userId: dId,
                    type: "new_agent_application",
                    title: "Nouvelle Candidature Agent",
                    message: `${formData.name} souhaite rejoindre votre équipe à ${formData.city}.`,
                    applicationId: applicationRef.id,
                    data: formData,
                    read: false,
                    createdAt: serverTimestamp()
                }))
            ];

            // 4. Batch Save Notifications (or sequential for simplicity given the small count)
            for (const notif of notifications) {
                await addDoc(collection(db, "notifications"), notif);
            }

            setStatus('success');
        } catch (error: any) {
            console.error("Erreur détaillée de soumission candidature:", error);
            if (error.code === 'permission-denied') {
                console.error("Problème de permissions de règles Firestore (Rules) ! La collection 'agent_applications' ou 'notifications' rejette l'écriture publique.");
            }
            setStatus('error');
        }
    };

    return (
        <main className="min-h-screen bg-[#0A192F]">
            <Navbar />

            <section className="pt-40 pb-24 px-6">
                <div className="max-w-3xl mx-auto bg-[#112240] rounded-[3rem] border border-blue-900/30 p-10 md:p-16 shadow-2xl relative overflow-hidden">
                    <div className="absolute top-0 right-0 p-12 opacity-10">
                        <UserPlus size={120} className="text-blue-500" />
                    </div>

                    {status === 'success' ? (
                        <div className="text-center py-12 animate-in fade-in zoom-in duration-500">
                            <div className="w-24 h-24 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-8 border border-green-500/30">
                                <CheckCircle size={48} className="text-green-500" />
                            </div>
                            <h2 className="text-4xl font-black text-white mb-4 uppercase tracking-tighter">Candidature Envoyée !</h2>
                            <p className="text-gray-400 font-bold mb-10 max-w-sm mx-auto leading-relaxed">
                                Le Directeur de votre ville et le CEO Bizaflow étudient actuellement votre candidature. Vous recevrez une réponse très prochainement.
                            </p>
                            <Link href="/" className="inline-block bg-blue-500 text-white px-10 py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl hover:scale-105 transition-all">
                                Retour à l'accueil
                            </Link>
                        </div>
                    ) : (
                        <>
                            <div className="mb-12 relative z-10">
                                <h1 className="text-4xl md:text-5xl font-black text-white uppercase tracking-tighter italic mb-4">
                                    Devenir <span className="text-[#14B8A6]">Partenaire Agent</span>
                                </h1>
                                <p className="text-gray-400 font-bold text-lg leading-relaxed">
                                    Rejoignez l'élite des facilitateurs BIZAFLOW. Les candidatures sont soumises à une validation rigoureuse par nos Directeurs.
                                </p>
                            </div>

                            <form onSubmit={handleSubmit} className="space-y-6 relative z-10">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-[0.2em] px-2">Nom Complet</label>
                                        <input
                                            type="text" required
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:border-[#14B8A6] transition-colors"
                                            placeholder="John Doe"
                                            value={formData.name}
                                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-[0.2em] px-2">Email Professionnel</label>
                                        <input
                                            type="email" required
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:border-[#14B8A6] transition-colors"
                                            placeholder="john@example.com"
                                            value={formData.email}
                                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-[0.2em] px-2">Ville de Résidence</label>
                                        <input
                                            type="text" required
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:border-[#14B8A6] transition-colors"
                                            placeholder="Goma, Kinshasa..."
                                            value={formData.city}
                                            onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-black uppercase text-gray-500 tracking-[0.2em] px-2">Téléphone (WhatsApp)</label>
                                        <input
                                            type="tel" required
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:border-[#14B8A6] transition-colors"
                                            placeholder="+243..."
                                            value={formData.phone}
                                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-[10px] font-black uppercase text-gray-500 tracking-[0.2em] px-2">Pourquoi voulez-vous devenir agent BIZAFLOW ?</label>
                                    <textarea
                                        required rows={4}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-6 py-4 text-white font-bold outline-none focus:border-[#14B8A6] transition-colors resize-none"
                                        placeholder="Décrivez votre expérience et votre motivation..."
                                        value={formData.reason}
                                        onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                                    ></textarea>
                                </div>

                                <button
                                    type="submit"
                                    disabled={status === 'loading'}
                                    className="w-full bg-[#14B8A6] hover:bg-[#0D9488] text-white font-black py-5 rounded-2xl transition-all shadow-xl hover:shadow-[#14B8A6]/30 flex items-center justify-center gap-3 active:scale-[0.98] disabled:opacity-50"
                                >
                                    {status === 'loading' ? <Loader2 className="animate-spin" /> : <Send size={20} />}
                                    Envoyer ma candidature
                                </button>

                                {status === 'error' && (
                                    <p className="text-red-500 text-xs font-black text-center uppercase tracking-widest mt-4">
                                        Une erreur est survenue. Veuillez réessayer.
                                    </p>
                                )}
                            </form>
                        </>
                    )}
                </div>
            </section>

            <Footer />
        </main>
    );
}
