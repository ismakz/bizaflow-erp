"use client";

import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth, db, createUserProfile, isFirstUser, validateInviteCode, SystemSettings, getAgentUidByCode } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { LOCATIONS, COUNTRIES } from "@/lib/locations";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";
import { useTranslation } from "@/lib/i18n-context";
import LanguageSelector from "@/components/LanguageSelector";
import { useTheme } from "@/lib/theme-context";
import { getCurrentLocation } from "@/lib/geo-utils";
import { Store, Factory, GraduationCap, Users, Calculator } from "lucide-react";

function RegisterContent() {
    const router = useRouter();
    const { t } = useTranslation();
    const { appearance } = useTheme();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [name, setName] = useState("");
    const [inviteCode, setInviteCode] = useState("");
    const [referralId, setReferralId] = useState("");
    const [systemSettings, setSystemSettings] = useState<SystemSettings | null>(null);
    const [loading, setLoading] = useState(false);
    const [branchCount, setBranchCount] = useState(0);
    const [country, setCountry] = useState("RDC");
    const [province, setProvince] = useState("Nord-Kivu");
    const [city, setCity] = useState("Goma");
    const [authError, setAuthError] = useState<any>("");
    const [businessType, setBusinessType] = useState<'standard' | 'business' | 'industry' | 'school' | 'avec'>('standard');

    const PROVINCES = Object.keys(LOCATIONS[country] || {});
    const CITIES = LOCATIONS[country]?.[province] || [];

    const searchParams = useSearchParams();
    const refParam = searchParams.get("ref");
    const roleParam = searchParams.get("role");

    useEffect(() => {
        if (refParam) {
            setReferralId(refParam);
        }
    }, [refParam]);

    // Theme colors
    const bgColor = "bg-[#0A192F]";
    const accentColor = "bg-[#14B8A6]";
    const hoverAccent = "hover:bg-[#0D9488]";

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setAuthError("");
        setLoading(true);

        try {
            // Capture GPS Coordinates (Automatic)
            const coords = await getCurrentLocation();

            // 1. Role Attribution & Metadata Inheritance
            let role: any = 'agent';
            let finalCountry = country;
            let finalProvince = province;
            let finalCity = city;
            let supervisorId = null;

            const firstUser = await isFirstUser();

            // 2. Firebase Auth Creation
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            let profileData: any = {};
            
            const isAvecMember = email.toLowerCase().endsWith('@avec.bizaflow.com');

            if (isAvecMember) {
                 // AVEC Member Flow
                 const preCreatedDocRef = doc(db, 'users', email.toLowerCase());
                 const preCreatedDoc = await getDoc(preCreatedDocRef);
                 
                 if (!preCreatedDoc.exists()) {
                     throw new Error("Aucune invitation AVEC trouvée pour cet email.");
                 }
                 
                 const existingData = preCreatedDoc.data();
                 role = 'member';
                 profileData = {
                     ...existingData,
                     uid: user.uid, // Overwrite temp uid with actual Auth uid
                     email: email.toLowerCase(),
                     name: existingData.name || name,
                     role: 'member',
                     status: 'actif',
                     createdAt: new Date(),
                 };
                 
                 // Note: we don't need location or supervisor logic for members right now
            } else {
                // Standard Flow
                if (firstUser) {
                    role = 'CEO';
                    finalCountry = 'Global';
                    finalProvince = 'Global';
                    finalCity = 'Global';
                } else if (inviteCode) {
                    const inviteData = await validateInviteCode(inviteCode);
                    if (inviteData) {
                        role = inviteData.role;
                        finalCountry = inviteData.country || country;
                        finalProvince = inviteData.province || province;
                        finalCity = inviteData.city;
                        supervisorId = inviteData.supervisorId;
                    } else {
                        throw new Error("Code d'invitation invalide.");
                    }
                } else if (referralId) {
                    if (roleParam === 'agent') {
                        role = 'agent';
                        supervisorId = referralId; // For agents, recruitedBy/supervisorId will be referralId
                    } else {
                        role = 'merchant';
                        supervisorId = referralId; // For merchants, recruitedBy/agentId will be referralId
                    }
                } else {
                    throw new Error("UN LIEN DE PARRAINAGE EST OBLIGATOIRE POUR S'INSCRIRE.");
                }

                // 3. Automated Firestore Profile Creation (Standard)
                profileData = {
                    uid: user.uid,
                    email,
                    name,
                    role,
                    country: finalCountry,
                    province: finalProvince,
                    city: finalCity,
                    isApproved: role === 'CEO', // CEO is auto-approved
                    status: role === 'CEO' ? 'actif' : 'EN ATTENTE',
                    createdAt: new Date(),
                    // GPS Data
                    location: coords ? {
                        lat: coords.latitude,
                        lng: coords.longitude,
                        capturedAt: new Date()
                    } : null
                };

                if (role === 'CEO') {
                    profileData.canManageCities = true;
                } else if (role === 'director') {
                    profileData.assignedCountry = finalCountry;
                    profileData.assignedProvince = finalProvince;
                    profileData.assignedCity = finalCity;
                    profileData.managedBy = 'CEO_ID';
                } else if (role === 'agent') {
                    // REGISTRATION SAFETY FOR AGENTS VIA AFFILIATE LINK
                    if (referralId && roleParam === 'agent') {
                        const rawRefId = referralId;
                        const resolvedDirectorUid = await getAgentUidByCode(rawRefId); // In this context, ref is director

                        if (!resolvedDirectorUid) {
                            const errorMsg = "ERREUR : CODE DE PARRAINAGE INVALIDE OU SUPÉRIEUR INTROUVABLE.";
                            alert(errorMsg);
                            throw new Error(errorMsg);
                        }
                        profileData.supervisorId = resolvedDirectorUid;
                        profileData.recruitedBy = resolvedDirectorUid; 
                        profileData.status = 'EN ATTENTE'; // Director must approve
                        // Generate an agent code conditionally here if needed or leave empty until approved
                    } else {
                         profileData.supervisorId = supervisorId;
                         profileData.agentCode = inviteCode;
                    }
                } else if (role === 'merchant') {
                    // REGISTRATION SAFETY: Resolve agentCode to actual UID
                    const rawRefId = referralId;

                    const resolvedAgentUid = await getAgentUidByCode(rawRefId);

                    if (!resolvedAgentUid) {
                        const errorMsg = "ERREUR : CODE DE PARRAINAGE INVALIDE OU AGENT INTROUVABLE.";
                        alert(errorMsg);
                        throw new Error(errorMsg);
                    }

                    // FORCED STABILIZATION: Use resolved UID
                    profileData.recruitedBy = resolvedAgentUid;
                    profileData.agentId = resolvedAgentUid;
                    profileData.code_parrain = rawRefId;
                    profileData.status = 'PAIEMENT REQUIS';
                    profileData.subscriptionStatus = 'unpaid';
                    profileData.branchCount = branchCount;
                    profileData.businessType = businessType;
                }
            }

            await createUserProfile(user.uid, profileData);

            // 4. Intelligent Redirection
            // Full reload ensures Dashboard Auth observer picks up the new Firestore document immediately
            window.location.href = "/dashboard";
        } catch (err: any) {
            if (err.code === 'auth/email-already-in-use') {
                setAuthError(
                    <div className="flex flex-col items-center gap-4 text-center">
                        <p className="font-bold">Cet email existe déjà.</p>
                        <button
                            type="button"
                            onClick={() => router.push('/login')}
                            className="bg-[#14B8A6] hover:bg-[#0D9488] text-white px-6 py-2 rounded-xl font-black uppercase tracking-widest text-[10px] transition-all"
                        >
                            Se connecter ?
                        </button>
                    </div>
                );
            } else {
                setAuthError(err.message);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className={`min-h-screen flex items-center justify-center ${bgColor} text-white p-4`}>
            <div className="max-w-md w-full bg-[#112240] p-8 rounded-xl shadow-2xl border border-blue-900/50">
                <div className="flex justify-between items-center mb-6">
                    <h1 className="text-3xl font-bold text-[#14B8A6]">{t('register')}</h1>
                    <LanguageSelector />
                </div>
                <div className="flex justify-center mb-6 transform hover:scale-105 transition-all duration-300">
                    <img
                        src={appearance.branding?.frontendLogo || "/logo_final_complet.png"}
                        alt="Logo"
                        style={{
                            height: appearance.branding?.frontendLogoHeight ? `${appearance.branding.frontendLogoHeight}px` : '60px',
                            width: appearance.branding?.frontendLogoWidth ? `${appearance.branding.frontendLogoWidth}px` : 'auto'
                        }}
                        className="object-contain"
                    />
                </div>
                <p className="text-gray-400 text-center mb-8 italic text-[10px] uppercase tracking-[0.3em] opacity-60 font-black">
                    BIZAFLOW | {t('erp_system')}
                </p>

                {authError && (
                    <div className="bg-red-500/20 border border-red-500 text-red-200 p-3 rounded mb-6 text-sm">
                        {authError}
                    </div>
                )}

                <form onSubmit={handleRegister} className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium mb-1 text-gray-300">{t('full_name')}</label>
                        <input
                            type="text"
                            required
                            placeholder="John Doe"
                            className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium mb-1 text-gray-300">{t('email')} {email.toLowerCase().endsWith('@avec.bizaflow.com') && <span className="text-[10px] text-blue-400 font-bold ml-2">(Compte Membre AVEC détecté)</span>}</label>
                        <input
                            type="email"
                            required
                            placeholder="Ex: 24399... ou jean@example.com"
                            className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium mb-1 text-gray-300">{t('password')}</label>
                        <input
                            type="password"
                            required
                            placeholder="••••••••"
                            className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>

                    {!referralId && !email.toLowerCase().endsWith('@avec.bizaflow.com') ? (
                        <>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-300">{t('country')}</label>
                                    <select
                                        className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors"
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
                                </div>

                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-300">{t('province_dept')}</label>
                                    <select
                                        className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors"
                                        value={province}
                                        onChange={(e) => {
                                            const newProvince = e.target.value;
                                            setProvince(newProvince);
                                            setCity(LOCATIONS[country]?.[newProvince]?.[0] || "");
                                        }}
                                    >
                                        {PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-300">{t('city_territory')}</label>
                                    <select
                                        className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors"
                                        value={city}
                                        onChange={(e) => setCity(e.target.value)}
                                    >
                                        {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-sm font-medium mb-1 text-gray-300">{t('invitation_code')}</label>
                                    <input
                                        type="text"
                                        placeholder="Ex: DIR-GOMA-01 ou AGT-100"
                                        className="w-full bg-[#0A192F] border border-blue-900 rounded p-2.5 focus:border-[#14B8A6] outline-none transition-colors uppercase"
                                        value={inviteCode}
                                        onChange={(e) => setInviteCode(e.target.value)}
                                    />
                                    <p className="text-[10px] text-gray-500 mt-1 italic">
                                        {t('invitation_hint')}
                                    </p>
                                </div>
                            </div>
                        </>
                    ) : null}

                    {referralId && (
                        <div className="space-y-3 mt-4 mb-6">
                            {roleParam === 'agent' ? (
                                <div className="p-4 rounded-xl border border-blue-500/50 bg-blue-500/10 text-center">
                                    <h3 className="font-bold text-blue-400 mb-1">Création de Compte Agent</h3>
                                    <p className="text-xs text-blue-200">Vous postulez pour rejoindre l'équipe commerciale.</p>
                                </div>
                            ) : (
                                <>
                                    <label className="block text-sm font-medium mb-1 text-gray-300">Choisissez votre Pack</label>
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                        <div 
                                            onClick={() => setBusinessType('standard')}
                                            className={`relative p-4 rounded-xl border-2 cursor-pointer transition-all ${businessType === 'standard' ? 'border-blue-400 bg-blue-400/10 shadow-[0_0_15px_rgba(96,165,250,0.15)]' : 'border-blue-900/50 bg-[#0A192F] hover:border-blue-700/50'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-1">
                                                <Calculator size={18} className={businessType === 'standard' ? 'text-blue-400' : 'text-gray-400'} />
                                                <h3 className={`font-bold ${businessType === 'standard' ? 'text-blue-400' : 'text-gray-300'}`}>Standard</h3>
                                            </div>
                                            <p className="text-[10px] text-gray-500 leading-tight min-h-[30px]">Micro-vendeurs, Gestion de caisse</p>
                                        </div>
                                        <div 
                                            onClick={() => setBusinessType('business')}
                                            className={`relative p-4 rounded-xl border-2 cursor-pointer transition-all ${businessType === 'business' ? 'border-[#14B8A6] bg-[#14B8A6]/10 shadow-[0_0_15px_rgba(20,184,166,0.15)]' : 'border-blue-900/50 bg-[#0A192F] hover:border-blue-700/50'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-1">
                                                <Store size={18} className={businessType === 'business' ? 'text-[#14B8A6]' : 'text-gray-400'} />
                                                <h3 className={`font-bold ${businessType === 'business' ? 'text-[#14B8A6]' : 'text-gray-300'}`}>Business</h3>
                                            </div>
                                            <p className="text-[10px] text-gray-500 leading-tight min-h-[30px]">Boutiques, Magasins, Commerce général</p>
                                        </div>
                                        <div 
                                            onClick={() => setBusinessType('industry')}
                                            className={`relative p-4 rounded-xl border-2 cursor-pointer transition-all ${businessType === 'industry' ? 'border-purple-500 bg-purple-500/10 shadow-[0_0_15px_rgba(168,85,247,0.15)]' : 'border-blue-900/50 bg-[#0A192F] hover:border-blue-700/50'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-1">
                                                <Factory size={18} className={businessType === 'industry' ? 'text-purple-400' : 'text-gray-400'} />
                                                <h3 className={`font-bold ${businessType === 'industry' ? 'text-purple-400' : 'text-gray-300'}`}>Industry</h3>
                                            </div>
                                            <p className="text-[10px] text-gray-500 leading-tight min-h-[30px]">Unités de production, Transformation</p>
                                        </div>
                                        <div 
                                            onClick={() => setBusinessType('school')}
                                            className={`relative p-4 rounded-xl border-2 cursor-pointer transition-all ${businessType === 'school' ? 'border-[#F59E0B] bg-[#F59E0B]/10 shadow-[0_0_15px_rgba(245,158,11,0.15)]' : 'border-blue-900/50 bg-[#0A192F] hover:border-blue-700/50'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-1">
                                                <GraduationCap size={18} className={businessType === 'school' ? 'text-[#F59E0B]' : 'text-gray-400'} />
                                                <h3 className={`font-bold ${businessType === 'school' ? 'text-[#F59E0B]' : 'text-gray-300'}`}>Scolaire</h3>
                                            </div>
                                            <p className="text-[10px] text-gray-500 leading-tight min-h-[30px]">Écoles, 50$ / mois</p>
                                        </div>
                                        <div 
                                            onClick={() => setBusinessType('avec')}
                                            className={`relative p-4 rounded-xl border-2 cursor-pointer transition-all ${businessType === 'avec' ? 'border-green-500 bg-green-500/10 shadow-[0_0_15px_rgba(34,197,94,0.15)]' : 'border-blue-900/50 bg-[#0A192F] hover:border-blue-700/50'}`}
                                        >
                                            <div className="flex items-center gap-2 mb-1">
                                                <Users size={18} className={businessType === 'avec' ? 'text-green-500' : 'text-gray-400'} />
                                                <h3 className={`font-bold ${businessType === 'avec' ? 'text-green-500' : 'text-gray-300'}`}>AVEC</h3>
                                            </div>
                                            <p className="text-[10px] text-gray-500 leading-tight min-h-[30px]">Gestion des groupes d'épargne</p>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full ${accentColor} ${hoverAccent} text-white font-bold py-3 rounded-lg transition-all transform active:scale-[0.98] mt-4 disabled:opacity-50 shadow-lg`}
                    >
                        {loading ? t('creating_profile') : t('register')}
                    </button>
                </form>

                <div className="mt-6 text-center text-sm text-gray-400">
                    {t('have_account')}{" "}
                    <a href="/login" className="text-[#14B8A6] hover:underline font-medium">{t('connect')}</a>
                </div>
            </div>
        </div>
    );
}

export default function RegisterPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#0A192F]">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#FF8C00]"></div>
            </div>
        }>
            <RegisterContent />
        </Suspense>
    );
}
