'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { Suspense } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import { useTheme } from '@/lib/theme-context';

function LoginContent() {
    const { t } = useTranslation();
    const { appearance } = useTheme();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [loading, setLoading] = useState(false);
    const [resetLoading, setResetLoading] = useState(false);
    const router = useRouter();
    const searchParams = useSearchParams();
    const businessName = searchParams.get('m') || searchParams.get('business') || 'BIZAFLOW ERP';

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        setSuccessMessage('');

        try {
            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const uid = userCredential.user.uid;

            // Immediately fetch profile for redirection
            const userDoc = await getDoc(doc(db, 'users', uid));
            if (userDoc.exists()) {
                const profile = userDoc.data();
                if (
                    profile.role?.toLowerCase() === 'staff'
                    && profile.microfinanceRole === 'mf_member_portal'
                    && profile.mfPortalMemberId
                    && profile.merchantId
                ) {
                    router.push('/dashboard/microfinance/member');
                    return;
                }
                // Redirect based on role and businessType
                if (profile.businessType === 'school') {
                    const roleArg = profile.role?.toLowerCase() || '';
                    if (roleArg === 'surveillant' || roleArg === 'gardien de sécurité') {
                        router.push('/dashboard/school/scanner');
                    } else if (roleArg === 'enseignant' || roleArg === 'titulaire' || roleArg === 'préfet des études' || roleArg === 'coordinateur') {
                        router.push('/dashboard/school/bulletins');
                    } else if (roleArg === 'comptable' || roleArg === 'secrétaire') {
                        router.push('/dashboard/school/frais-scolaires');
                    } else {
                        router.push('/dashboard');
                    }
                } else {
                    if (profile.role?.toLowerCase() === 'staff' || (profile.role?.toLowerCase() === 'agent' && profile.merchantId)) {
                        router.push('/dashboard/sales');
                    } else {
                        router.push('/dashboard');
                    }
                }
            } else {
                router.push('/dashboard');
            }
        } catch (err: any) {
            console.error("Login Error:", err.code, err.message);
            if (err.code === 'auth/network-request-failed') {
                try {
                    await signOut(auth);
                } catch(e) {}
                setError("Erreur réseau (Firebase). Tentative de nettoyage du cache... Veuillez vérifier votre connexion internet et réessayer.");
            } else if (err.code === 'auth/unauthorized-domain') {
                setError("ERREUR DOMAINE : Ce domaine n'est pas autorisé dans Firebase. Allez dans Console Firebase > Auth > Paramètres > Domaines autorisés.");
            } else if (err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
                setError("Email ou mot de passe incorrect.");
            } else {
                setError("Problème de connexion. Veuillez vérifier votre connexion internet.");
            }
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async () => {
        if (!email) {
            setError("Veuillez saisir votre email pour réinitialiser le mot de passe.");
            return;
        }

        setResetLoading(true);
        setError('');
        setSuccessMessage('');

        try {
            await sendPasswordResetEmail(auth, email);
            setSuccessMessage("Email de réinitialisation envoyé ! Vérifiez votre boîte de réception.");
        } catch (err: any) {
            console.error(err);
            if (err.code === 'auth/user-not-found') {
                setError("Aucun utilisateur trouvé avec cet email.");
            } else {
                setError("Erreur lors de l'envoi de l'email de réinitialisation.");
            }
        } finally {
            setResetLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#0f2a66] to-[#0b0f1a] px-4 py-10 sm:px-6">
            <div className="flex w-full max-w-[960px] flex-col items-stretch justify-center gap-0 lg:flex-row lg:items-center lg:gap-5 xl:gap-6">
                <div className="mx-auto w-full max-w-md shrink-0 lg:mx-0">
                    <div className="w-full bg-white rounded-3xl shadow-2xl p-10">
                        <div className="text-center mb-10">
                            <div className="flex justify-center mb-10 transform hover:scale-105 transition-all duration-300">
                                <Link href="/">
                                    <img
                                        src={appearance.branding?.frontendLogo || "/logo_final_complet.png"}
                                        alt="Logo"
                                        style={{
                                            height: appearance.branding?.frontendLogoHeight ? `${appearance.branding.frontendLogoHeight}px` : '60px',
                                            width: appearance.branding?.frontendLogoWidth ? `${appearance.branding.frontendLogoWidth}px` : 'auto'
                                        }}
                                        className="object-contain"
                                    />
                                </Link>
                            </div>

                            <div className="w-fit h-fit px-6 py-1 bg-[#14B8A6]/10 rounded-full flex items-center justify-center text-[#14B8A6] font-bold text-[10px] mx-auto mb-2 tracking-widest uppercase border border-[#14B8A6]/20">
                                {businessName}
                            </div>
                            <p className="text-[#F59E0B] font-black text-[10px] tracking-[0.3em] uppercase mb-4 animate-pulse">GROW TOGETHER</p>
                            <h1 className="text-xl font-bold text-black uppercase tracking-tighter">Espace Personnel</h1>
                            <p className="text-gray-400 text-[9px] font-bold uppercase tracking-widest mt-1 italic">Plateforme de Gestion Officielle</p>
                        </div>

                        {error && (
                            <div className="bg-red-50 text-red-600 p-4 rounded-xl text-sm mb-6 border border-red-100">
                                {error}
                            </div>
                        )}

                        {successMessage && (
                            <div className="bg-green-50 text-green-600 p-4 rounded-xl text-sm mb-6 border border-green-100 font-bold">
                                {successMessage}
                            </div>
                        )}

                        <form onSubmit={handleLogin} className="space-y-6">
                            <div>
                                <label className="block text-sm font-semibold mb-2 text-text-main">{t('email')}</label>
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="w-full px-4 py-3 rounded-xl border border-gray-400 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all text-black font-extrabold bg-white"
                                    style={{ color: 'black' }}
                                    placeholder="votre@email.com"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-semibold mb-2 text-text-main">{t('password')}</label>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full px-4 py-3 rounded-xl border border-gray-400 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all text-black font-extrabold bg-white"
                                    style={{ color: 'black' }}
                                    placeholder="••••••••"
                                    required
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={loading}
                                className={cn(
                                    "w-full btn btn-primary py-3.5 text-lg",
                                    loading && "opacity-70 cursor-not-allowed"
                                )}
                            >
                                {loading ? t('loading') : t('connect')}
                            </button>
                        </form>

                        <div className="mt-4 text-center">
                            <button
                                onClick={handleResetPassword}
                                disabled={resetLoading}
                                className="text-xs text-primary font-bold hover:underline disabled:opacity-50"
                            >
                                {resetLoading ? t('loading') : t('forgot_password')}
                            </button>
                        </div>

                        <div className="mt-8 text-center text-sm text-text-muted">
                            {t('no_account')}{' '}
                            <Link href="/register" className="text-primary font-bold hover:underline">
                                {t('register')}
                            </Link>
                        </div>
                    </div>
                </div>

                <div className="hidden min-w-0 flex-1 self-center lg:block">
                    <div className="relative w-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-xl">
                        <div className="relative aspect-[16/10] w-full max-h-[min(48vh,380px)] xl:aspect-[3/2] xl:max-h-[min(50vh,420px)]">
                            <Image
                                src="/login-bizaflow-header.png"
                                alt="Bizaflow — en-tête officiel"
                                fill
                                className="object-contain object-center p-2"
                                sizes="(min-width: 1024px) 420px, 0"
                                priority
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-[#0A192F]">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#14B8A6]"></div>
            </div>
        }>
            <LoginContent />
        </Suspense>
    );
}
