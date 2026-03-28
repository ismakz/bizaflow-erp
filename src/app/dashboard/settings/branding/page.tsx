'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Palette, Upload, Loader2, ArrowLeft } from 'lucide-react';
import { db, storage } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { isMerchantInstitutionOwnerRole } from '@/lib/microfinance-rbac';
import { compressImage } from '@/lib/image-utils';

export default function InstitutionBrandingPage() {
    const { user, profile, loading } = useAuth();
    const [primary, setPrimary] = useState('#14b8a6');
    const [accent, setAccent] = useState('#0d9488');
    const [logoPreview, setLogoPreview] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);

    const canEdit = user && isMerchantInstitutionOwnerRole(profile?.role);

    useEffect(() => {
        if (!profile) return;
        if (profile.merchantBrandPrimaryColor) setPrimary(profile.merchantBrandPrimaryColor);
        if (profile.merchantBrandAccentColor) setAccent(profile.merchantBrandAccentColor);
        const u = profile.mfInstitutionLogoUrl || profile.businessLogo;
        setLogoPreview(u ?? null);
    }, [profile]);

    const onPickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f || !user || !canEdit) return;
        setUploading(true);
        setMsg(null);
        try {
            const blob = await compressImage(f, 800, 800, 0.85);
            const path = `merchant_branding/${user.uid}/logo_${Date.now()}.jpg`;
            const r = ref(storage, path);
            await uploadBytes(r, blob, { contentType: 'image/jpeg' });
            const url = await getDownloadURL(r);
            await updateDoc(doc(db, 'users', user.uid), {
                mfInstitutionLogoUrl: url,
                businessLogo: url,
                updatedAt: serverTimestamp(),
            });
            setLogoPreview(url);
            setMsg('Logo enregistré. Il apparaîtra sur les reçus et PDF microfinance.');
        } catch (er) {
            setMsg(er instanceof Error ? er.message : 'Échec upload logo');
        } finally {
            setUploading(false);
        }
    };

    const onSaveColors = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !canEdit) return;
        setSaving(true);
        setMsg(null);
        try {
            await updateDoc(doc(db, 'users', user.uid), {
                merchantBrandPrimaryColor: primary,
                merchantBrandAccentColor: accent,
                updatedAt: serverTimestamp(),
            });
            if (typeof document !== 'undefined') {
                document.documentElement.style.setProperty('--merchant-primary', primary);
                document.documentElement.style.setProperty('--merchant-accent', accent);
            }
            setMsg('Couleurs enregistrées.');
        } catch (er) {
            setMsg(er instanceof Error ? er.message : 'Erreur');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-[40vh] flex items-center justify-center text-slate-400">
                <Loader2 className="w-8 h-8 animate-spin" />
            </div>
        );
    }

    if (!canEdit) {
        return (
            <div className="p-8 max-w-lg mx-auto text-center text-slate-400">
                <p className="text-white font-semibold mb-2">Réservé au propriétaire d&apos;établissement</p>
                <Link href="/dashboard" className="text-emerald-400 text-sm">
                    Retour
                </Link>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto p-6 space-y-8 text-slate-100">
            <div className="flex items-center gap-3">
                <Link
                    href="/dashboard"
                    className="p-2 rounded-xl border border-white/10 hover:bg-white/5 text-slate-400"
                >
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <div>
                    <h1 className="text-xl font-bold text-white flex items-center gap-2">
                        <Palette className="w-6 h-6 text-emerald-400" />
                        Branding institution
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Logo sur reçus / PDF et couleurs appliquées au dashboard (variables CSS).
                    </p>
                </div>
            </div>

            {msg && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                    {msg}
                </div>
            )}

            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-300">Logo (reçus & rapports)</h2>
                <div className="flex flex-wrap items-center gap-6">
                    <div className="h-24 w-40 rounded-xl bg-slate-900 border border-white/10 flex items-center justify-center overflow-hidden">
                        {logoPreview ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={logoPreview} alt="Logo" className="max-h-full max-w-full object-contain" />
                        ) : (
                            <span className="text-xs text-slate-600">Aucun logo</span>
                        )}
                    </div>
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-200 text-sm cursor-pointer hover:bg-emerald-600/30">
                        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        Téléverser
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => void onPickLogo(e)} />
                    </label>
                </div>
            </section>

            <form onSubmit={(e) => void onSaveColors(e)} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-5">
                <h2 className="text-sm font-semibold text-slate-300">Couleurs primaires</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="text-xs text-slate-500 block mb-2">Primaire</label>
                        <div className="flex items-center gap-3">
                            <input
                                type="color"
                                value={primary}
                                onChange={(e) => setPrimary(e.target.value)}
                                className="h-10 w-14 rounded-lg cursor-pointer bg-transparent border border-white/10"
                            />
                            <input
                                value={primary}
                                onChange={(e) => setPrimary(e.target.value)}
                                className="flex-1 rounded-lg bg-slate-950 border border-white/10 px-3 py-2 text-sm font-mono"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="text-xs text-slate-500 block mb-2">Accent</label>
                        <div className="flex items-center gap-3">
                            <input
                                type="color"
                                value={accent}
                                onChange={(e) => setAccent(e.target.value)}
                                className="h-10 w-14 rounded-lg cursor-pointer bg-transparent border border-white/10"
                            />
                            <input
                                value={accent}
                                onChange={(e) => setAccent(e.target.value)}
                                className="flex-1 rounded-lg bg-slate-950 border border-white/10 px-3 py-2 text-sm font-mono"
                            />
                        </div>
                    </div>
                </div>
                <p className="text-xs text-slate-600">
                    Aperçu : barre ci-dessous utilise <code className="text-slate-400">--merchant-primary</code>
                </p>
                <div
                    className="h-2 rounded-full"
                    style={{ background: `linear-gradient(90deg, ${primary}, ${accent})` }}
                />
                <button
                    type="submit"
                    disabled={saving}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold disabled:opacity-50"
                >
                    {saving ? 'Enregistrement…' : 'Enregistrer les couleurs'}
                </button>
            </form>
        </div>
    );
}
