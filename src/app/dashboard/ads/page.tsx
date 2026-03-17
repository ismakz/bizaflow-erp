'use client';

import { useState, useEffect } from 'react';
import { db, storage } from '@/lib/firebase';
import { doc, setDoc, onSnapshot, collection } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useAuth } from '@/lib/auth-context';
import { Image as ImageIcon, Video, Plus, Trash2, Save, ExternalLink, Loader2, Upload, MapPin, Star, StarOff, Type } from 'lucide-react';
import { useTranslation } from "@/lib/i18n-context";
import { compressImage } from '@/lib/image-utils';
import { getCurrentLocation } from '@/lib/geo-utils';

export default function ContentManager() {
    const { t } = useTranslation();
    const { profile } = useAuth();
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [gallery, setGallery] = useState<any[]>([]);
    const [uploading, setUploading] = useState<string | null>(null);
    const [progress, setProgress] = useState(0);
    const [uploadStatus, setUploadStatus] = useState<string>("Upload en cours...");
    const [merchants, setMerchants] = useState<any[]>([]);
    
    // Hero Data
    const [heroData, setHeroData] = useState({
        title: "Simplifiez votre commerce, multipliez vos profits.",
        subtitle: "La première plateforme de gestion intelligente adaptée au marché africain.",
        bg_image: ""
    });

    useEffect(() => {
        const unsubMarketing = onSnapshot(doc(db, "settings", "marketing"), (doc) => {
            if (doc.exists()) {
                const data = doc.data();
                setGallery(data.page_accueil_media || data.gallery || data.ads || []);
                if (data.hero) {
                    setHeroData(prev => ({ ...prev, ...data.hero }));
                }
            }
            setLoading(false);
        });

        const unsubMerchants = onSnapshot(collection(db, "users"), (snap) => {
            const activeMerchants = snap.docs
                .map(d => ({ id: d.id, ...d.data() }))
                .filter((m: any) => m.role === 'merchant' && m.status === 'ABONNEMENT ACTIF');
            setMerchants(activeMerchants);
        });

        return () => {
            unsubMarketing();
            unsubMerchants();
        };
    }, []);

    const handleSave = async () => {
        if (profile?.role?.toUpperCase() !== 'CEO') return;
        setSaving(true);
        try {
            console.log("Saving marketing settings to Firestore...");
            const cleanGallery = gallery.map(item => ({
                ...item,
                lien_externe: item.type === 'image' ? "" : (item.lien_externe || "")
            }));

            const marketingRef = doc(db, "settings", "marketing");
            await setDoc(marketingRef, {
                page_accueil_media: cleanGallery,
                hero: heroData,
                updatedAt: new Date(),
            }, { merge: true });
            
            console.log("Settings saved successfully.");
            alert("Contenu mis à jour avec succès.");
        } catch (err: any) {
            console.error("🚨 FIRESTORE SAVE ERROR:", err);
            alert("Erreur lors de l'enregistrement: " + err.message);
        } finally {
            setSaving(false);
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, id: string) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            console.log(`Starting upload for gallery item ${id}: ${file.name}`);
            setUploading(id);
            setUploadStatus("Initialisation...");
            setProgress(0);

            let coords = null;
            try {
                coords = await getCurrentLocation();
            } catch (geoErr) {
                console.warn("Geolocation failed, continuing without it.");
            }

            let uploadBlob: Blob | File = file;
            const isImage = file.type.startsWith('image/');
            const folder = isImage ? 'galerie/photos' : 'galerie/videos';

            if (isImage) {
                setUploadStatus("Compression...");
                try {
                    uploadBlob = await compressImage(file);
                    console.log(`Image compressed: ${file.size} -> ${uploadBlob.size}`);
                } catch (compressErr) {
                    console.error("Compression failed:", compressErr);
                }
            }

            setUploadStatus("Envoi vers Firebase...");
            const fileName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-0.]/g, '_')}`;
            const storageRef = ref(storage, `${folder}/${fileName}`);
            
            console.log(`Uploading to: ${storageRef.fullPath}`);
            const uploadTask = uploadBytesResumable(storageRef, uploadBlob);

            uploadTask.on('state_changed', 
                (snapshot) => {
                    const p = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                    setProgress(p);
                    setUploadStatus(`Upload: ${Math.round(p)}%`);
                }, 
                (error) => {
                    console.error("🚨 FIREBASE UPLOAD ERROR:", error);
                    let msg = "Erreur d'upload: " + error.message;
                    if (error.code === 'storage/unauthorized') msg += " (Vérifiez les règles Firebase)";
                    if (error.message.includes('CORS')) msg += " (Configurez le fichier CORS.json via gsutil)";
                    alert(msg);
                    setUploading(null);
                }, 
                async () => {
                    setUploadStatus("Finalisation...");
                    try {
                        const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
                        console.log("Upload complete. URL:", downloadURL);
                        
                        setGallery(prev => prev.map(item => item.id === id ? {
                            ...item,
                            url_media: downloadURL,
                            type: isImage ? 'image' : 'video',
                            location: coords ? {
                                lat: coords.latitude,
                                lng: coords.longitude,
                                capturedAt: new Date()
                            } : item.location
                        } : item));

                        setUploading(null);
                        setProgress(0);
                        setUploadStatus("");
                    } catch (urlErr: any) {
                        console.error("Error getting download URL:", urlErr);
                        alert("Erreur lors de la récupération du lien: " + urlErr.message);
                        setUploading(null);
                    }
                }
            );
        } catch (err: any) {
            console.error("Critical error in handleFileUpload:", err);
            alert("Erreur critique: " + err.message);
            setUploading(null);
        }
    };

    const handleHeroUpload = async (file: File) => {
        try {
            console.log(`Starting Hero background upload: ${file.name}`);
            setUploading('hero_bg');
            setUploadStatus("Initialisation...");
            setProgress(0);

            let uploadBlob: Blob | File = file;
            setUploadStatus("Compression...");
            try {
                uploadBlob = await compressImage(file);
                console.log(`Hero image compressed: ${file.size} -> ${uploadBlob.size}`);
            } catch (compressErr) {
                console.error("Compression failed:", compressErr);
            }

            setUploadStatus("Envoi...");
            const fileName = `${Date.now()}_hero_${file.name.replace(/[^a-zA-Z0-0.]/g, '_')}`;
            const storageRef = ref(storage, `hero/${fileName}`);
            
            console.log(`Uploading Hero to: ${storageRef.fullPath}`);
            const uploadTask = uploadBytesResumable(storageRef, uploadBlob);

            uploadTask.on('state_changed', 
                (snapshot) => {
                    const p = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                    setProgress(p);
                    setUploadStatus(`Upload Hero: ${Math.round(p)}%`);
                }, 
                (error) => {
                    console.error("🚨 FIREBASE HERO UPLOAD ERROR:", error);
                    alert("Erreur upload Hero: " + error.message + " (Check CORS/Rules)");
                    setUploading(null);
                }, 
                async () => {
                    setUploadStatus("Finalisation...");
                    try {
                        const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
                        console.log("Hero upload complete. URL:", downloadURL);
                        
                        setHeroData(prev => ({ ...prev, bg_image: downloadURL }));
                        setUploading(null);
                        setProgress(0);
                        setUploadStatus("");
                    } catch (urlErr: any) {
                        console.error("Error getting Hero download URL:", urlErr);
                        alert("Erreur lors de la récupération du lien Hero: " + urlErr.message);
                        setUploading(null);
                    }
                }
            );
        } catch (err: any) {
            console.error("Critical error in handleHeroUpload:", err);
            alert("Erreur critique: " + err.message);
            setUploading(null);
        }
    };

    const addItem = () => {
        setGallery([{ id: Date.now().toString(), url_media: "", titre: "", description: "", lien_externe: "", type: "image", merchantId: "", featured: false }, ...gallery]);
    };

    const removeItem = (id: string) => {
        setGallery(gallery.filter(a => a.id !== id));
    };

    const updateItem = (id: string, field: string, value: any) => {
        setGallery(gallery.map(a => a.id === id ? { ...a, [field]: value } : a));
    };

    if (profile?.role?.toUpperCase() !== 'CEO') {
        return <div className="p-10 text-center text-red-500 font-bold uppercase tracking-widest italic">Accès non autorisé au CEO uniquement.</div>;
    }

    if (loading) return (
        <div className="h-[60vh] flex items-center justify-center">
            <Loader2 className="animate-spin text-[#14B8A6]" size={40} />
        </div>
    );

    return (
        <div className="space-y-12 pb-24 max-w-6xl mx-auto px-4">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <h1 className="text-4xl font-black text-white uppercase tracking-tighter italic">Gestion du Contenu</h1>
                    <p className="text-gray-500 text-xs font-bold uppercase tracking-widest mt-2 opacity-70">Personnalisez votre Landing Page et mettez en avant vos succès.</p>
                </div>
                <button
                    onClick={handleSave}
                    disabled={saving}
                    className="w-full md:w-auto bg-[#14B8A6] text-white px-10 py-5 rounded-2xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-3 hover:scale-105 transition-all shadow-2xl shadow-[#14B8A6]/20 disabled:opacity-50"
                >
                    {saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                    Enregistrer les modifications
                </button>
            </div>

            {/* --- SECTION 1: HERO SETTINGS --- */}
            <div className="space-y-6">
                <div className="flex items-center gap-4">
                    <div className="h-1 w-12 bg-[#14B8A6] rounded-full"></div>
                    <h2 className="text-xl font-black text-white uppercase tracking-widest italic">1. Configuration du Hero</h2>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    {/* Hero Background Photo */}
                    <div className="lg:col-span-1">
                        <div className="bg-[#112240] rounded-[2.5rem] border border-white/5 overflow-hidden shadow-2xl relative aspect-square group">
                            <div className="absolute inset-0 bg-black/40 flex items-center justify-center overflow-hidden">
                                {heroData.bg_image ? (
                                    <img src={heroData.bg_image} className="w-full h-full object-cover" alt="Hero Background" />
                                ) : (
                                    <div className="text-center p-6 opacity-30">
                                        <ImageIcon className="mx-auto text-gray-500 mb-2" size={40} />
                                        <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">Aucune image de fond</p>
                                    </div>
                                )}
                                
                                {uploading === 'hero_bg' && (
                                    <div className="absolute inset-0 bg-[#0A192F]/90 backdrop-blur-sm flex flex-col items-center justify-center p-8 z-20">
                                        <Loader2 className="animate-spin text-[#14B8A6] mb-6" size={32} />
                                        <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden mb-4">
                                            <div className="bg-[#14B8A6] h-full transition-all duration-300" style={{ width: `${progress}%` }} />
                                        </div>
                                        <p className="text-[11px] text-white font-black uppercase tracking-[0.2em]">{uploadStatus}</p>
                                    </div>
                                )}
                            </div>

                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-all flex flex-col justify-end p-8">
                                <label className="cursor-pointer bg-white text-black px-6 py-3 rounded-xl font-black uppercase tracking-widest text-[10px] text-center hover:scale-105 transition-all">
                                    Changer le fond
                                    <input type="file" className="hidden" accept="image/*" onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        handleHeroUpload(file);
                                    }} />
                                </label>
                            </div>
                            
                            <div className="absolute top-6 left-6">
                                <span className="bg-[#14B8A6] text-white px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-widest">Image de fond</span>
                            </div>
                        </div>
                    </div>

                    {/* Hero Texts */}
                    <div className="lg:col-span-2 bg-[#112240] rounded-[2.5rem] p-10 border border-white/5 space-y-8 flex flex-col justify-center">
                        <div className="space-y-4">
                            <label className="text-[10px] text-gray-500 font-black uppercase tracking-[0.3em] flex items-center gap-2">
                                <Type size={12} className="text-[#14B8A6]" />
                                Titre principal
                            </label>
                            <input
                                type="text"
                                className="w-full bg-black/20 border border-white/10 rounded-2xl p-6 text-lg text-white font-black uppercase tracking-tight italic outline-none focus:border-[#14B8A6] transition-all"
                                value={heroData.title}
                                onChange={(e) => setHeroData({...heroData, title: e.target.value})}
                                placeholder="Entrez le titre accrocheur..."
                            />
                        </div>
                        <div className="space-y-4">
                            <label className="text-[10px] text-gray-500 font-black uppercase tracking-[0.3em] flex items-center gap-2">
                                <Type size={12} className="text-[#14B8A6]" />
                                Sous-titre descriptif
                            </label>
                            <textarea
                                className="w-full bg-black/20 border border-white/10 rounded-2xl p-6 text-sm text-gray-300 font-bold outline-none focus:border-[#14B8A6] h-32 resize-none transition-all leading-relaxed"
                                value={heroData.subtitle}
                                onChange={(e) => setHeroData({...heroData, subtitle: e.target.value})}
                                placeholder="Décrivez votre service en quelques lignes..."
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* --- SECTION 2: PARTNER GALLERY --- */}
            <div className="space-y-8 pt-6">
                <div className="flex justify-between items-center">
                    <div className="flex items-center gap-4">
                        <div className="h-1 w-12 bg-orange-500 rounded-full"></div>
                        <h2 className="text-xl font-black text-white uppercase tracking-widest italic">2. Galerie & Succès</h2>
                    </div>
                    <button
                        onClick={addItem}
                        className="bg-white/5 hover:bg-[#14B8A6]/10 text-white hover:text-[#14B8A6] px-6 py-3 rounded-xl font-black uppercase tracking-widest text-[10px] border border-white/5 hover:border-[#14B8A6]/30 transition-all flex items-center gap-2"
                    >
                        <Plus size={14} />
                        Ajouter un média
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {/* Add Item Card Placeholder */}
                    <button
                        onClick={addItem}
                        className="bg-dashed border-4 border-dashed border-white/5 rounded-[2.5rem] flex flex-col items-center justify-center p-12 hover:border-[#14B8A6]/30 hover:bg-[#14B8A6]/5 transition-all group min-h-[500px]"
                    >
                        <div className="w-16 h-16 rounded-3xl bg-white/5 flex items-center justify-center text-white group-hover:bg-[#14B8A6] group-hover:scale-110 transition-all duration-500 shadow-xl">
                            <Plus size={32} />
                        </div>
                        <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mt-6 group-hover:text-white transition-colors italic">Nouveau succés partenaire</p>
                    </button>

                    {gallery.map((item) => (
                        <div key={item.id} className="bg-[#112240] rounded-[2.5rem] border border-white/5 overflow-hidden shadow-2xl relative group flex flex-col">
                            <div className="aspect-video bg-black/40 relative flex items-center justify-center overflow-hidden">
                                {item.url_media || item.lien_externe ? (
                                    item.type === 'video' ? (
                                        <div className="w-full h-full bg-black flex items-center justify-center text-center p-6">
                                            {item.lien_externe ? (
                                                <div className="space-y-2">
                                                    <Video className="mx-auto text-orange-400 opacity-50" size={32} />
                                                    <div className="text-[9px] text-gray-500 font-black uppercase tracking-widest">Vidéo Externe (YouTube/Vimeo)</div>
                                                    <div className="text-[8px] text-gray-700 font-mono truncate max-w-[200px] mx-auto opacity-50">{item.lien_externe}</div>
                                                </div>
                                            ) : (
                                                <video src={item.url_media} className="w-full h-full object-cover" controls />
                                            )}
                                        </div>
                                    ) : (
                                        <img src={item.url_media} className="w-full h-full object-cover" alt="" />
                                    )
                                ) : (
                                    <div className="text-center p-6 opacity-30">
                                        <Upload className="mx-auto text-gray-500 mb-2" size={40} />
                                        <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest">En attente de fichier</p>
                                    </div>
                                )}

                                {uploading === item.id && (
                                    <div className="absolute inset-0 bg-[#0A192F]/90 backdrop-blur-sm flex flex-col items-center justify-center p-8 z-20">
                                        <Loader2 className="animate-spin text-[#14B8A6] mb-6" size={32} />
                                        <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden mb-4">
                                            <div className="bg-[#14B8A6] h-full transition-all duration-300 shadow-[0_0_15px_rgba(20,184,166,0.5)]" style={{ width: `${progress}%` }} />
                                        </div>
                                        <p className="text-[11px] text-white font-black uppercase tracking-[0.2em]">{uploadStatus}</p>
                                    </div>
                                )}

                                <div className="absolute top-6 right-6 z-10 flex gap-2">
                                    <button 
                                        onClick={() => updateItem(item.id, 'featured', !item.featured)}
                                        className={`w-10 h-10 rounded-xl backdrop-blur-md flex items-center justify-center transition-all ${item.featured ? 'bg-[#F59E0B] text-white shadow-lg' : 'bg-white/10 text-white/50 hover:bg-white/20'}`}
                                        title={item.featured ? "Mis en avant" : "Mettre en avant"}
                                    >
                                        {item.featured ? <Star size={18} fill="currentColor" /> : <Star size={18} />}
                                    </button>
                                </div>
                            </div>

                            <div className="p-8 space-y-6 flex-1 bg-gradient-to-b from-transparent to-black/20">
                                <div className="flex gap-4 p-1.5 bg-black/40 rounded-2xl border border-white/5">
                                    <button
                                        onClick={() => updateItem(item.id, 'type', 'image')}
                                        className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${item.type === 'image' ? 'bg-[#14B8A6] text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}
                                    >
                                        Image
                                    </button>
                                    <button
                                        onClick={() => updateItem(item.id, 'type', 'video')}
                                        className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${item.type === 'video' ? 'bg-orange-500 text-white shadow-lg' : 'text-gray-500 hover:text-white'}`}
                                    >
                                        Vidéo
                                    </button>
                                </div>

                                <div className="space-y-4">
                                    <select
                                        className="w-full bg-black/20 border border-white/10 rounded-xl p-4 text-xs text-white font-bold outline-none focus:border-[#14B8A6] appearance-none"
                                        value={item.merchantId || ""}
                                        onChange={(e) => updateItem(item.id, 'merchantId', e.target.value)}
                                    >
                                        <option value="">-- Commerçant associé --</option>
                                        {merchants.map(m => (
                                            <option key={m.id} value={m.id}>{m.businessName || m.name} ({m.city})</option>
                                        ))}
                                    </select>
                                </div>

                                <div className="space-y-4">
                                    <div className="space-y-1">
                                        <label className="text-[9px] text-gray-500 font-black uppercase tracking-widest ml-1">Titre de la carte</label>
                                        <input
                                            type="text"
                                            placeholder="Ex: Boutique Ma Campagne"
                                            className="w-full bg-black/20 border border-white/5 rounded-xl p-4 text-xs text-white font-bold uppercase tracking-tight focus:border-[#14B8A6] outline-none transition-all"
                                            value={item.titre || ""}
                                            onChange={(e) => updateItem(item.id, 'titre', e.target.value)}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[9px] text-gray-500 font-black uppercase tracking-widest ml-1">Témoignage court</label>
                                        <textarea
                                            placeholder="Une ligne percutante sur le succès..."
                                            className="w-full bg-black/20 border border-white/5 rounded-xl p-4 text-xs text-white opacity-70 focus:border-[#14B8A6] outline-none h-24 resize-none transition-all"
                                            value={item.description || ""}
                                            onChange={(e) => updateItem(item.id, 'description', e.target.value)}
                                        />
                                    </div>
                                    {item.type === 'video' && (
                                        <div className="space-y-1">
                                            <label className="text-[9px] text-orange-500/70 font-black uppercase tracking-widest ml-1">Lien de la vidéo</label>
                                            <input
                                                type="text"
                                                placeholder="Lien YouTube ou Vimeo"
                                                className="w-full bg-black/30 border border-orange-500/20 rounded-xl p-4 text-[10px] text-orange-200 outline-none focus:border-orange-500/50"
                                                value={item.lien_externe || ""}
                                                onChange={(e) => updateItem(item.id, 'lien_externe', e.target.value)}
                                            />
                                        </div>
                                    )}
                                </div>

                                <div className="flex justify-between items-center gap-4 pt-4 border-t border-white/5">
                                    <label className={`flex-1 flex items-center justify-center gap-3 cursor-pointer py-4 rounded-xl border-2 border-dashed transition-all ${item.type === 'image' ? 'border-[#14B8A6]/30 bg-[#14B8A6]/5 text-[#14B8A6] hover:bg-[#14B8A6]/10' : 'border-white/5 bg-white/5 text-gray-500'}`}>
                                        <Upload size={18} />
                                        <span className="text-[10px] font-black uppercase tracking-widest">Fichier</span>
                                        <input type="file" className="hidden" accept={item.type === 'image' ? "image/*" : "video/mp4"} onChange={(e) => handleFileUpload(e, item.id)} />
                                    </label>
                                    <button onClick={() => removeItem(item.id)} className="p-4 text-red-400/50 hover:text-red-400 hover:bg-red-400/10 rounded-xl transition-all border border-transparent hover:border-red-400/20">
                                        <Trash2 size={18} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );

}
