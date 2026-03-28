"use client";

import { useEffect, useRef, useState } from "react";
import { db, storage } from "@/lib/firebase";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { useAuth } from "@/lib/auth-context";
import { processImageForUpload } from "@/lib/processImageForUpload";
import Link from "next/link";
import { ArrowLeft, Palette, Save, Upload, Loader2, Check, GraduationCap } from "lucide-react";

const DEFAULT_PRIMARY = "#0A192F";
const DEFAULT_SECONDARY = "#F59E0B";

export default function SchoolBrandingPage() {
    const { profile: user } = useAuth();
    const [logoURL, setLogoURL] = useState<string | null>(null);
    const [primaryColor, setPrimaryColor] = useState(DEFAULT_PRIMARY);
    const [secondaryColor, setSecondaryColor] = useState(DEFAULT_SECONDARY);
    const [saving, setSaving] = useState(false);
    const [logoUploading, setLogoUploading] = useState(false);
    const [logoUploadSuccess, setLogoUploadSuccess] = useState(false);
    const [loading, setLoading] = useState(true);
    const logoInputRef = useRef<HTMLInputElement>(null);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const isSchool =
        user?.businessType === "school" ||
        ["admin_ecole", "enseignant", "titulaire"].includes(((user?.role as string) || "").toLowerCase());

    useEffect(() => {
        if (!schoolId || !isSchool) return;
        (async () => {
            try {
                const snap = await getDoc(doc(db, "schools", schoolId));
                if (snap.exists()) {
                    const d = snap.data() as any;
                    setLogoURL(d.logoURL ?? d.logoUrl ?? null);
                    setPrimaryColor(d.primaryColor ?? DEFAULT_PRIMARY);
                    setSecondaryColor(d.secondaryColor ?? DEFAULT_SECONDARY);
                }
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        })();
    }, [schoolId, isSchool]);

    const handleSave = async () => {
        if (!schoolId) return;
        setSaving(true);
        try {
            await setDoc(
                doc(db, "schools", schoolId),
                {
                    logoURL: logoURL ?? null,
                    primaryColor,
                    secondaryColor,
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
        } catch (e) {
            console.error(e);
        } finally {
            setSaving(false);
        }
    };

    const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !schoolId || !storage) return;
        setLogoUploading(true);
        setLogoUploadSuccess(false);
        if (logoInputRef.current) logoInputRef.current.value = "";
        let blobUrl: string | null = null;
        try {
            const compressed = await processImageForUpload(file);
            blobUrl = URL.createObjectURL(compressed);
            setLogoURL(blobUrl);
            const path = `school_logos/${schoolId}/logo.jpg`;
            const ref = storageRef(storage, path);
            await uploadBytes(ref, compressed, { contentType: "image/jpeg" });
            const url = await getDownloadURL(ref);
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            setLogoURL(url);
            await setDoc(doc(db, "schools", schoolId), { logoURL: url, updatedAt: serverTimestamp() }, { merge: true });
            setLogoUploadSuccess(true);
            setTimeout(() => setLogoUploadSuccess(false), 2200);
        } catch (err) {
            console.error(err);
            if (blobUrl) URL.revokeObjectURL(blobUrl);
        } finally {
            setLogoUploading(false);
        }
    };

    if (!user || !isSchool) return null;

    return (
        <div className="space-y-8 animate-in fade-in duration-300">
            <div className="flex items-center gap-4">
                <Link
                    href="/dashboard/school"
                    className="flex items-center gap-2 text-amber-400 hover:text-amber-300 font-bold text-sm uppercase tracking-widest transition-colors"
                >
                    <ArrowLeft className="w-5 h-5" />
                    Retour
                </Link>
            </div>
            <div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Palette className="text-amber-500 w-8 h-8" />
                    Marque de l&apos;école
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Logo et couleurs utilisés sur les cartes élèves et le contrôle financier.
                </p>
            </div>

            {loading ? (
                <div className="flex items-center justify-center py-20">
                    <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
                </div>
            ) : (
                <div className="bg-[#112240]/70 backdrop-blur border border-amber-500/20 rounded-2xl p-6 md:p-8 shadow-xl max-w-2xl">
                    <div className="space-y-8">
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-3">
                                Logo
                            </label>
                            <div className="flex flex-col sm:flex-row items-start gap-4">
                                <div
                                    className="w-32 h-20 rounded-xl border-2 border-amber-500/30 flex items-center justify-center overflow-hidden shrink-0"
                                    style={{ backgroundColor: primaryColor }}
                                >
                                    {logoURL ? (
                                        <img src={logoURL} alt="Logo" className="max-h-full w-auto object-contain" />
                                    ) : (
                                        <GraduationCap className="w-10 h-10 text-amber-500/70" />
                                    )}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <input
                                        ref={logoInputRef}
                                        type="file"
                                        accept="image/*"
                                        onChange={handleLogoUpload}
                                        className="hidden"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => logoInputRef.current?.click()}
                                        disabled={logoUploading}
                                        className="flex items-center justify-center gap-2 rounded-xl py-3 px-5 border border-amber-500/30 bg-amber-500/10 text-amber-300 font-bold text-sm hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                                    >
                                        {logoUploadSuccess ? (
                                            <>
                                                <Check className="w-5 h-5 text-emerald-400" />
                                                <span className="text-emerald-400">Enregistré</span>
                                            </>
                                        ) : logoUploading ? (
                                            <>
                                                <Loader2 className="w-5 h-5 animate-spin" />
                                                Téléchargement…
                                            </>
                                        ) : (
                                            <>
                                                <Upload className="w-5 h-5" />
                                                Changer le logo
                                            </>
                                        )}
                                    </button>
                                    <p className="text-[10px] text-slate-500 mt-2">
                                        Affiché sur les cartes élèves. Prévisualisation sur{" "}
                                        <Link href="/dashboard/school/students/cards" className="text-amber-400 hover:underline">
                                            Générer Cartes QR
                                        </Link>
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-2">
                                Couleur principale
                            </label>
                            <div className="flex items-center gap-3">
                                <input
                                    type="color"
                                    value={primaryColor}
                                    onChange={(e) => setPrimaryColor(e.target.value)}
                                    className="w-12 h-12 rounded-xl border border-slate-600 cursor-pointer bg-transparent"
                                />
                                <input
                                    type="text"
                                    value={primaryColor}
                                    onChange={(e) => setPrimaryColor(e.target.value || DEFAULT_PRIMARY)}
                                    className="flex-1 bg-[#0A192F] border border-slate-600 rounded-xl px-4 py-3 text-white font-mono text-sm"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-2">
                                Couleur secondaire (accents)
                            </label>
                            <div className="flex items-center gap-3">
                                <input
                                    type="color"
                                    value={secondaryColor}
                                    onChange={(e) => setSecondaryColor(e.target.value)}
                                    className="w-12 h-12 rounded-xl border border-slate-600 cursor-pointer bg-transparent"
                                />
                                <input
                                    type="text"
                                    value={secondaryColor}
                                    onChange={(e) => setSecondaryColor(e.target.value || DEFAULT_SECONDARY)}
                                    className="flex-1 bg-[#0A192F] border border-slate-600 rounded-xl px-4 py-3 text-white font-mono text-sm"
                                />
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className="w-full flex items-center justify-center gap-2 rounded-xl py-4 bg-amber-500 hover:bg-amber-600 text-slate-900 font-black text-sm transition-colors disabled:opacity-50"
                        >
                            {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                            Enregistrer les changements
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
