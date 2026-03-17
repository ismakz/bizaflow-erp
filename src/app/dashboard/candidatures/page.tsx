"use client";

import { useEffect, useState } from "react";
import { db, UserProfile } from "@/lib/firebase";
import { collection, query, where, onSnapshot, doc, updateDoc, addDoc, serverTimestamp } from "firebase/firestore";
import { Users, MapPin, CheckCircle, XCircle, Clock, Loader2, Mail, Phone, FileText } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n-context";

export default function CandidaturesPage() {
    const { profile: user, loading: authLoading } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [applications, setApplications] = useState<any[]>([]);

    useEffect(() => {
        if (!authLoading) {
            if (!user || (user.role?.toLowerCase() !== 'director' && user.role?.toLowerCase() !== 'ceo')) {
                router.push("/dashboard");
                return;
            }

            let q;
            if (user.role?.toLowerCase() === 'ceo') {
                q = query(collection(db, "agent_applications"), where("status", "==", "pending"));
            } else {
                q = query(
                    collection(db, "agent_applications"),
                    where("city", "==", user.assignedCity),
                    where("status", "==", "pending")
                );
            }

            const unsubscribe = onSnapshot(q, (snapshot) => {
                setApplications(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
                setLoading(false);
            });

            return () => unsubscribe();
        }
    }, [user, authLoading, router]);

    const handleApprove = async (app: any) => {
        if (!confirm(`Approuver la candidature de ${app.name} ?`)) return;

        try {
            // 1. Update Application status
            await updateDoc(doc(db, "agent_applications", app.id), {
                status: "approved",
                approvedAt: serverTimestamp(),
                approvedBy: user?.uid
            });

            // 2. Notify the CEO if approved by Director
            if (user?.role?.toLowerCase() === 'director') {
                await addDoc(collection(db, "notifications"), {
                    userId: "CEO",
                    type: "agent_approved_by_director",
                    title: "Agent Approuvé par Directeur",
                    message: `Le Directeur de ${app.city} a approuvé la candidature de ${app.name}.`,
                    createdAt: serverTimestamp(),
                    read: false
                });
            }

            alert("Candidature approuvée ! Vous pouvez maintenant créer le compte agent dans la section 'Gestion Agents'.");
            router.push("/dashboard/agents");
        } catch (error) {
            console.error(error);
            alert("Erreur lors de l'approbation.");
        }
    };

    const handleReject = async (app: any) => {
        if (!confirm(`Rejeter la candidature de ${app.name} ?`)) return;
        try {
            await updateDoc(doc(db, "agent_applications", app.id), {
                status: "rejected",
                rejectedAt: serverTimestamp(),
                rejectedBy: user?.uid
            });
        } catch (error) {
            console.error(error);
            alert("Erreur lors du rejet.");
        }
    };

    if (authLoading || loading) {
        return (
            <div className="flex h-64 items-center justify-center">
                <Loader2 className="animate-spin text-[#14B8A6]" size={40} />
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-700">
            <div className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold">Candidatures Agents</h1>
                    <p className="text-gray-400 mt-1">
                        {user?.role?.toLowerCase() === 'ceo' ? "Toutes les candidatures en attente" : `Candidatures pour la ville de ${user?.assignedCity}`}
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-6">
                {applications.map((app) => (
                    <div key={app.id} className="bg-[#112240] rounded-3xl border border-blue-900/30 p-8 shadow-xl hover:border-blue-500/30 transition-all group overflow-hidden relative">
                        <div className="absolute top-0 right-0 p-8 opacity-[0.03] group-hover:scale-110 transition-transform duration-700">
                            <Users size={120} />
                        </div>

                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative z-10">
                            <div className="space-y-4 flex-1">
                                <div className="flex items-center gap-4">
                                    <div className="w-16 h-16 bg-blue-500/10 rounded-2xl flex items-center justify-center text-blue-400 text-2xl font-black border border-blue-500/20">
                                        {app.name?.charAt(0)}
                                    </div>
                                    <div>
                                        <h2 className="text-2xl font-black text-white uppercase tracking-tighter italic">{app.name}</h2>
                                        <div className="flex items-center gap-4 mt-1">
                                            <div className="flex items-center gap-1.5 text-gray-500 text-xs font-bold uppercase tracking-widest">
                                                <MapPin size={12} className="text-blue-500" />
                                                {app.city}
                                            </div>
                                            <div className="flex items-center gap-1.5 text-gray-500 text-xs font-bold uppercase tracking-widest">
                                                <Clock size={12} className="text-orange-500" />
                                                {app.createdAt?.toDate ? app.createdAt.toDate().toLocaleDateString() : 'Date inconnue'}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="flex items-center gap-3 bg-[#0A192F] px-4 py-3 rounded-xl border border-blue-900/20">
                                        <Mail size={16} className="text-gray-500" />
                                        <span className="text-sm font-medium text-gray-300">{app.email}</span>
                                    </div>
                                    <div className="flex items-center gap-3 bg-[#0A192F] px-4 py-3 rounded-xl border border-blue-900/20">
                                        <Phone size={16} className="text-gray-500" />
                                        <span className="text-sm font-medium text-gray-300">{app.phone}</span>
                                    </div>
                                </div>

                                <div className="bg-[#0A192F]/50 p-6 rounded-2xl border border-blue-900/10 relative overflow-hidden group/motive">
                                    <div className="absolute top-4 right-4 opacity-10">
                                        <FileText size={24} />
                                    </div>
                                    <p className="text-[10px] font-black uppercase text-blue-500 mb-3 tracking-widest">Motivation</p>
                                    <p className="text-gray-400 leading-relaxed italic">"{app.reason}"</p>
                                </div>
                            </div>

                            <div className="flex flex-col gap-3 w-full md:w-auto">
                                <button
                                    onClick={() => handleApprove(app)}
                                    className="w-full bg-green-600 hover:bg-green-700 text-white font-black py-4 px-8 rounded-2xl transition-all shadow-lg shadow-green-900/20 flex items-center justify-center gap-3 active:scale-95 uppercase tracking-widest text-xs"
                                >
                                    <CheckCircle size={20} />
                                    Approuver l'Agent
                                </button>
                                <button
                                    onClick={() => handleReject(app)}
                                    className="w-full bg-red-600/10 hover:bg-red-600/20 text-red-500 font-bold py-4 px-8 rounded-2xl transition-all border border-red-500/20 flex items-center justify-center gap-3 active:scale-95 uppercase tracking-widest text-xs"
                                >
                                    <XCircle size={20} />
                                    Rejeter
                                </button>
                            </div>
                        </div>
                    </div>
                ))}

                {applications.length === 0 && (
                    <div className="bg-[#112240] rounded-3xl border border-blue-900/30 p-20 text-center">
                        <div className="w-20 h-20 bg-blue-900/10 rounded-full flex items-center justify-center mx-auto mb-6">
                            <Clock size={40} className="text-gray-600" />
                        </div>
                        <h2 className="text-xl font-black text-white uppercase tracking-tighter italic">Aucune candidature</h2>
                        <p className="text-gray-500 mt-2">Dès qu'une personne postule pour votre ville, elle apparaîtra ici.</p>
                    </div>
                )}
            </div>
        </div>
    );
}
