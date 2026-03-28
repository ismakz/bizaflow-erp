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
import { Store, Factory, GraduationCap, Users, Calculator, ShoppingCart, Landmark } from "lucide-react";
import { PLAN_PRICES } from "@/lib/firebase";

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
    const [businessType, setBusinessType] = useState<'standard' | 'business' | 'supermarket' | 'industry' | 'school' | 'avec' | 'microfinance'>('standard');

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
                    // Plan dérivé : 'production' map vers 'industry' pour la cohérence interne
                    const resolvedPlanKey = businessType === 'school'
                        ? 'school'
                        : businessType === 'avec'
                            ? 'avec'
                            : businessType === 'supermarket'
                                ? 'supermarket'
                                : businessType === 'microfinance'
                                    ? 'microfinance'
                                    : businessType === 'industry'
                                        ? 'industry'
                                        : businessType === 'business'
                                            ? 'business'
                                            : 'standard';

                    profileData.recruitedBy = resolvedAgentUid;
                    profileData.agentId = resolvedAgentUid;
                    profileData.code_parrain = rawRefId;
                    profileData.status = 'PAIEMENT REQUIS';
                    profileData.subscriptionStatus = 'unpaid';
                    profileData.branchCount = branchCount;
                    profileData.businessType = businessType;
                    // Nécessaire pour getMerchantPlan() et le calcul des commissions parrain
                    profileData.plan_type = resolvedPlanKey;
                    profileData.selectedPlan = resolvedPlanKey;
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
                                    <label className="block text-sm font-bold mb-3 text-gray-300 uppercase tracking-wider text-[11px]">
                                        Choisissez votre Pack
                                    </label>

                                    {/* Grille 7 plans */}
                                    <div className="grid grid-cols-1 gap-2">
                                        {([
                                            {
                                                type: 'standard',
                                                icon: <Calculator size={16} />,
                                                label: 'Standard',
                                                sub: 'Commerce de détail · boutique unique',
                                                price: PLAN_PRICES.standard,
                                                active: 'border-blue-400 bg-blue-400/10 text-blue-400',
                                                iconActive: 'text-blue-400',
                                            },
                                            {
                                                type: 'business',
                                                icon: <Store size={16} />,
                                                label: 'Business',
                                                sub: 'PME · import-export · vente en gros',
                                                price: PLAN_PRICES.business,
                                                active: 'border-teal-400 bg-teal-400/10 text-teal-300',
                                                iconActive: 'text-teal-400',
                                            },
                                            {
                                                type: 'supermarket',
                                                icon: <ShoppingCart size={16} />,
                                                label: 'Supermarket',
                                                sub: 'Supermarchés · grandes alimentations',
                                                price: PLAN_PRICES.supermarket,
                                                active: 'border-emerald-400 bg-emerald-400/10 text-emerald-300',
                                                iconActive: 'text-emerald-400',
                                            },
                                            {
                                                type: 'industry',
                                                icon: <Factory size={16} />,
                                                label: 'Industry',
                                                sub: 'Usines · production · matières premières',
                                                price: PLAN_PRICES.industry,
                                                active: 'border-purple-400 bg-purple-400/10 text-purple-300',
                                                iconActive: 'text-purple-400',
                                            },
                                            {
                                                type: 'school',
                                                icon: <GraduationCap size={16} />,
                                                label: 'École',
                                                sub: 'Établissements scolaires · ERP éducatif',
                                                price: PLAN_PRICES.school,
                                                active: 'border-amber-400 bg-amber-400/10 text-amber-300',
                                                iconActive: 'text-amber-400',
                                            },
                                            {
                                                type: 'avec',
                                                icon: <Users size={16} />,
                                                label: 'AVEC',
                                                sub: 'Coopératives · épargne & crédit solidaire',
                                                price: PLAN_PRICES.avec,
                                                active: 'border-green-400 bg-green-400/10 text-green-300',
                                                iconActive: 'text-green-400',
                                            },
                                            {
                                                type: 'microfinance',
                                                icon: <Landmark size={16} />,
                                                label: 'Microfinance',
                                                sub: 'IMF · banques communautaires · COBAC/BCC',
                                                price: PLAN_PRICES.microfinance,
                                                active: 'border-amber-400 bg-amber-900/30 text-amber-300',
                                                iconActive: 'text-amber-400',
                                                premium: true,
                                            },
                                        ] as const).map(opt => {
                                            const isSel = businessType === opt.type;
                                            return (
                                                <div
                                                    key={opt.type}
                                                    onClick={() => setBusinessType(opt.type as typeof businessType)}
                                                    className={`relative flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${
                                                        isSel
                                                            ? opt.active
                                                            : 'border-blue-900/50 bg-[#0A192F] text-gray-400 hover:border-blue-700/50'
                                                    }`}
                                                >
                                                                    {/* Badge ★ Elite pour Microfinance */}
                                                    {('premium' in opt && opt.premium) && (
                                                        <span className="absolute -top-2 right-3 bg-amber-900/80 border border-amber-500/50 text-amber-300 text-[7px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full">
                                                            ★ Elite
                                                        </span>
                                                    )}

                                                    {/* Icône */}
                                                    <span className={`shrink-0 p-1.5 rounded-lg ${isSel ? 'bg-white/10' : 'bg-slate-800'} ${isSel ? opt.iconActive : 'text-slate-500'}`}>
                                                        {opt.icon}
                                                    </span>

                                                    {/* Texte */}
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-[11px] font-black uppercase tracking-wide leading-tight">{opt.label}</p>
                                                        <p className="text-[9px] opacity-60 truncate leading-tight mt-0.5">{opt.sub}</p>
                                                    </div>

                                                    {/* Prix + commission */}
                                                    <div className="text-right shrink-0">
                                                        <p className={`text-[11px] font-black ${isSel ? '' : 'text-slate-600'}`}>
                                                            ${opt.price}<span className="text-[8px] opacity-60">/mois</span>
                                                        </p>
                                                        <p className="text-[8px] text-amber-500/70 font-semibold">
                                                            Commission : ${(opt.price * 0.05).toFixed(2)}
                                                        </p>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {/* Note commission parrainage */}
                                    <div className="mt-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-[9px] text-amber-300/80 font-semibold leading-relaxed">
                                        💰 <strong className="text-amber-300">Commission parrainage :</strong> l&apos;agent parrain reçoit{' '}
                                        <strong className="text-amber-300">5 %</strong> du premier paiement —{' '}
                                        et <strong className="text-amber-300">5 %</strong> au directeur de ville si désigné.
                                        Valable pour tous les 7 plans sans exception.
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
