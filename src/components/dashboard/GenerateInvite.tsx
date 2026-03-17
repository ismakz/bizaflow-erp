"use client";

import { useState, useEffect } from "react";
import { generateInvitation, auth, db, UserProfile } from "@/lib/firebase";
import { LOCATIONS, COUNTRIES } from "@/lib/locations";
import { doc, getDoc, updateDoc, collection, query, where, getDocs, limit } from "firebase/firestore";
import { Copy, Check, Plus, UserPlus, ShieldAlert, Sparkles, MapPin, Globe } from "lucide-react";
import { useTranslation } from "@/lib/i18n-context";


export default function GenerateInvite() {
    const { t } = useTranslation();
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
    const [targetRole, setTargetRole] = useState<"director" | "agent" | "support">("agent");
    const [country, setCountry] = useState("RDC");
    const [province, setProvince] = useState("Nord-Kivu");
    const [city, setCity] = useState("Goma");
    const [generatedCode, setGeneratedCode] = useState("");
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);

    const PROVINCES = Object.keys(LOCATIONS[country] || {});
    const CITIES = LOCATIONS[country]?.[province] || [];

    useEffect(() => {
        const fetchProfile = async () => {
            if (auth.currentUser) {
                const docRef = doc(db, "users", auth.currentUser.uid);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    const profile = docSnap.data() as UserProfile;
                    setUserProfile(profile);
                    // Auto-set location for directors
                    if (profile.role === 'director') {
                        if (profile.assignedCountry) setCountry(profile.assignedCountry);
                        if (profile.assignedProvince) setProvince(profile.assignedProvince);
                        if (profile.assignedCity) setCity(profile.assignedCity);
                        setTargetRole("agent"); // Directors can only generate Agent codes
                    }
                }
            }
        };
        fetchProfile();
    }, []);

    const handleGenerate = async () => {
        setLoading(true);
        setGeneratedCode("");
        setCopied(false);

        try {
            if (!auth.currentUser) throw new Error("Non authentifié");

            const code = await generateInvitation(targetRole, city, province, country, auth.currentUser.uid);
            setGeneratedCode(code);

            // AUTO-ACTIVATION LOGIC for pending agents in this city
            if (targetRole === 'agent') {
                const pendingAgentsQuery = query(
                    collection(db, "users"),
                    where("role", "==", "agent"),
                    where("city", "==", city),
                    where("isApproved", "==", false),
                    limit(1)
                );
                const snap = await getDocs(pendingAgentsQuery);
                if (!snap.empty) {
                    const agentDoc = snap.docs[0];
                    await updateDoc(doc(db, "users", agentDoc.id), {
                        isApproved: true,
                        status: 'actif'
                    });

                }
            }
        } catch (err: any) {
            alert("Erreur: " + err.message);
        } finally {
            setLoading(false);
        }
    };

    const copyToClipboard = () => {
        navigator.clipboard.writeText(generatedCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    if (!userProfile) return null;

    const isCEO = userProfile.role?.toUpperCase() === 'CEO';
    const isDirector = userProfile.role === 'director';

    return (
        <div className="bg-[#112240] p-6 rounded-xl border border-blue-900/30 shadow-lg">
            <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-[#FF8C00]/10 rounded-lg">
                    <UserPlus className="text-[#FF8C00] w-6 h-6" />
                </div>
                <h2 className="text-xl font-bold text-white uppercase tracking-tighter">{t('generate_access')}</h2>
            </div>

            <div className="space-y-4">
                {/* Role Selection (CEO only) */}
                {isCEO && (
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-2">{t('account_type')}</label>
                        <div className="grid grid-cols-3 gap-2">
                            <button
                                onClick={() => setTargetRole("director")}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${targetRole === "director" ? "bg-[#FF8C00] text-white" : "bg-[#0A192F] text-gray-400 border border-blue-900/50"
                                    }`}
                            >
                                {t('directors')}
                            </button>
                            <button
                                onClick={() => setTargetRole("agent")}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${targetRole === "agent" ? "bg-[#FF8C00] text-white" : "bg-[#0A192F] text-gray-400 border border-blue-900/50"
                                    }`}
                            >
                                {t('agents')}
                            </button>
                            <button
                                onClick={() => setTargetRole("support")}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${targetRole === "support" ? "bg-[#14B8A6] text-white" : "bg-[#0A192F] text-gray-400 border border-blue-900/50"
                                    }`}
                            >
                                SAV
                            </button>
                        </div>
                    </div>
                )}

                {/* Role Selection for Director (Agent vs SAV) */}
                {isDirector && (
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-2">Type d'Accès</label>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={() => setTargetRole("agent")}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${targetRole === "agent" ? "bg-[#FF8C00] text-white" : "bg-[#0A192F] text-gray-400 border border-blue-900/50"
                                    }`}
                            >
                                {t('agents')}
                            </button>
                            <button
                                onClick={() => setTargetRole("support")}
                                className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${targetRole === "support" ? "bg-[#14B8A6] text-white" : "bg-[#0A192F] text-gray-400 border border-blue-900/50"
                                    }`}
                            >
                                Agent SAV
                            </button>
                        </div>
                    </div>
                )}

                {/* Location Selection */}
                <div className="grid grid-cols-1 gap-3">
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Pays</label>
                        {isCEO ? (
                            <select
                                className="w-full bg-[#0A192F] border border-blue-900 rounded-lg p-3 text-white focus:border-[#FF8C00] outline-none"
                                value={country}
                                onChange={(e) => {
                                    const newCountry = e.target.value;
                                    setCountry(newCountry);
                                    const newProvinces = Object.keys(LOCATIONS[newCountry] || {});
                                    setProvince(newProvinces[0] || "");
                                    setCity(LOCATIONS[newCountry]?.[newProvinces[0]]?.[0] || "");
                                }}
                            >
                                {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        ) : (
                            <div className="w-full bg-[#0A192F]/50 border border-blue-900/30 rounded-lg p-3 text-gray-300 font-bold flex items-center justify-between">
                                {country}
                                <MapPin size={16} className="text-[#FF8C00]" />
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Province / Département</label>
                        {isCEO ? (
                            <select
                                className="w-full bg-[#0A192F] border border-blue-900 rounded-lg p-3 text-white focus:border-[#FF8C00] outline-none"
                                value={province}
                                onChange={(e) => {
                                    const newProvince = e.target.value;
                                    setProvince(newProvince);
                                    setCity(LOCATIONS[country]?.[newProvince]?.[0] || "");
                                }}
                            >
                                {PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
                            </select>
                        ) : (
                            <div className="w-full bg-[#0A192F]/50 border border-blue-900/30 rounded-lg p-3 text-gray-300 font-bold flex items-center justify-between">
                                {province}
                                <MapPin size={16} className="text-[#FF8C00]" />
                            </div>
                        )}
                    </div>

                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Ville / Territoire</label>
                        {isCEO ? (
                            <select
                                className="w-full bg-[#0A192F] border border-blue-900 rounded-lg p-3 text-white focus:border-[#FF8C00] outline-none"
                                value={city}
                                onChange={(e) => setCity(e.target.value)}
                            >
                                {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        ) : (
                            <div className="w-full bg-[#0A192F]/50 border border-blue-900/30 rounded-lg p-3 text-gray-300 font-bold flex items-center justify-between">
                                {city}
                                <MapPin size={16} className="text-[#FF8C00]" />
                            </div>
                        )}
                    </div>
                </div>

                <button
                    onClick={handleGenerate}
                    disabled={loading}
                    className="w-full bg-[#FF8C00] hover:bg-[#E67E00] text-white font-bold py-3 rounded-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2 mt-2 shadow-lg"
                >
                    {loading ? t('generating') : `${t('generate_code')} ${targetRole.toUpperCase()}`}
                </button>

                {generatedCode && (
                    <div className="mt-6 p-4 bg-[#0A192F] rounded-lg border border-[#FF8C00]/30 animate-in fade-in slide-in-from-top-2 duration-300">
                        <p className="text-xs text-gray-400 uppercase tracking-widest mb-2 font-semibold">{t('unique_code_to_transmit')}</p>
                        <div className="flex items-center justify-between gap-4">
                            <span className="text-xl font-mono font-bold text-[#FF8C00] tracking-wider">
                                {generatedCode}
                            </span>
                            <button
                                onClick={copyToClipboard}
                                className="p-2 hover:bg-white/5 rounded-lg transition-colors text-gray-400 hover:text-white"
                                title={t('copy_code')}
                            >
                                {copied ? <Check className="text-green-500" size={20} /> : <Copy size={20} />}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <p className="mt-4 text-[10px] text-gray-500 italic">
                {isCEO ? t('invite_disclaimer_ceo') : t('invite_disclaimer_director')}
            </p>
        </div>
    );
}
