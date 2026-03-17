"use client";

import { useState, useEffect, useRef } from "react";
import { db, storage } from "@/lib/firebase";
import { collection, query, where, getDocs, addDoc, serverTimestamp, orderBy, updateDoc, doc as docRef } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { Users, Plus, Edit, Search, GraduationCap, Printer, QrCode } from "lucide-react";
import { QRCodeSVG } from 'qrcode.react';
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";

export default function StudentsPage() {
    const { profile: user, employerName } = useAuth();
    const [students, setStudents] = useState<any[]>([]);
    const [classes, setClasses] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [printingStudent, setPrintingStudent] = useState<any | null>(null);
    
    const [formData, setFormData] = useState({
        name: "",
        classId: "",
        contact: "",
        totalFees: "",
        initialPayment: "",
        sexe: "",
        lieuNaissance: "",
        dateNaissance: ""
    });
    const [isSaving, setIsSaving] = useState(false);
    const [photoFile, setPhotoFile] = useState<File | null>(null);
    const [photoPreview, setPhotoPreview] = useState<string | null>(null);
    const [photoUploading, setPhotoUploading] = useState<Record<string, number>>({});
    const [toast, setToast] = useState<{ title: string; msg?: string; color: "success" | "error" } | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const [cameraActive, setCameraActive] = useState(false);
    const [cameraError, setCameraError] = useState<string>("");

    useEffect(() => {
        if (user && user.businessType === 'school') {
            fetchStudents();
            fetchClasses();
        }
    }, [user]);

    const fetchClasses = async () => {
        try {
            const schoolId = (user as any)?.schoolId || user?.uid;
            const q = query(
                collection(db, "school_classes"),
                where("schoolId", "==", schoolId),
                orderBy("name", "asc")
            );
            const snap = await getDocs(q);
            setClasses(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (e) {
            console.error(e);
        }
    };

    const fetchStudents = async () => {
        setLoading(true);
        try {
            const schoolId = (user as any)?.schoolId || user?.uid;
            const q = query(
                collection(db, "students"), 
                where("schoolId", "==", schoolId)
            );
            const snap = await getDocs(q);
            setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleAddStudent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name || !formData.classId) return;
        setIsSaving(true);
        try {
            const schoolId = (user as any)?.schoolId || user?.uid;
            const selectedClass = classes.find(c => c.id === formData.classId);
            const className = selectedClass?.name || "";
            const totalFees = parseFloat(formData.totalFees || "0") || 0;
            const initialPayment = parseFloat(formData.initialPayment || "0") || 0;
            const amountPaid = Math.max(0, Math.min(totalFees, initialPayment));
            const amountRemaining = Math.max(0, totalFees - amountPaid);

            const payload: any = {
                schoolId,
                name: formData.name,
                classId: formData.classId,
                className,
                contact: formData.contact,
                sexe: formData.sexe || "",
                lieuNaissance: formData.lieuNaissance || "",
                dateNaissance: formData.dateNaissance || "",
                totalFees,
                amountPaid,
                amountRemaining,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };

            const created = await addDoc(collection(db, "students"), payload);

            // Create accounting transaction automatically if paid at enrollment
            if (amountPaid > 0) {
                try {
                    await addDoc(collection(db, "transactions"), {
                        schoolId,
                        studentId: created.id,
                        studentName: payload.name,
                        className,
                        amountPaid,
                        totalDue: totalFees,
                        balance: amountRemaining,
                        category: "Inscription",
                        timestamp: serverTimestamp(),
                        createdAt: serverTimestamp()
                    });
                } catch (txErr) {
                    // Do not block enrollment; accountant can still see student record
                    console.error("Failed to create enrollment transaction:", txErr);
                }
            }

            // Immediate UI feedback: close modal + optimistic insert
            const optimisticStudent = {
                id: created.id,
                ...payload,
                className,
                photoUrl: photoPreview || null, // Base64 preview until upload confirms
            };
            setStudents(prev => [optimisticStudent, ...prev]);

            setIsAddModalOpen(false);
            setFormData({
                name: "",
                classId: "",
                contact: "",
                totalFees: "",
                initialPayment: "",
                sexe: "",
                lieuNaissance: "",
                dateNaissance: ""
            });
            setPhotoFile(null);
            setPhotoPreview(null);

            setToast({ title: "Enregistré", msg: "Élève ajouté. Photo en cours d’envoi…", color: "success" });
            setTimeout(() => setToast(null), 2500);

            // Background upload (non-blocking)
            if (photoFile) {
                void uploadStudentPhotoInBackground({
                    schoolId,
                    studentId: created.id,
                    file: photoFile,
                    onProgress: (pct) => setPhotoUploading(prev => ({ ...prev, [created.id]: pct })),
                    onComplete: (url) => {
                        setPhotoUploading(prev => {
                            const next = { ...prev };
                            delete next[created.id];
                            return next;
                        });
                        setStudents(prev => prev.map(s => (s.id === created.id ? { ...s, photoUrl: url } : s)));
                    },
                    onError: () => {
                        setPhotoUploading(prev => {
                            const next = { ...prev };
                            delete next[created.id];
                            return next;
                        });
                    }
                });
            }
        } catch (error) {
            console.error(error);
            setToast({ title: "Erreur", msg: "Impossible d’enregistrer l’élève.", color: "error" });
            setTimeout(() => setToast(null), 3000);
        } finally {
            setIsSaving(false);
        }
    };

    const handlePrintClick = (student: any) => {
        setPrintingStudent(student);
        setTimeout(() => {
            window.print();
            setPrintingStudent(null);
        }, 500); // Small delay to let QR render before print dialogue opens
    };

    const onPickPhoto = (file: File | null) => {
        setPhotoFile(file);
        if (!file) {
            setPhotoPreview(null);
            return;
        }
        // Base64 preview for instant UI (even before upload completes)
        const reader = new FileReader();
        reader.onload = () => setPhotoPreview(String(reader.result || ""));
        reader.onerror = () => setPhotoPreview(null);
        reader.readAsDataURL(file);
    };

    const stopCamera = () => {
        try {
            streamRef.current?.getTracks?.().forEach(t => t.stop());
        } catch { }
        streamRef.current = null;
        setCameraActive(false);
    };

    const startCamera = async () => {
        setCameraError("");
        try {
            stopCamera();
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
                audio: false
            });
            streamRef.current = stream;
            setCameraActive(true);
            // attach stream after state update tick
            setTimeout(() => {
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.play().catch(() => { });
                }
            }, 0);
        } catch (err: any) {
            console.error("Camera start failed:", err);
            setCameraError(err?.name === "NotAllowedError"
                ? "Permission caméra refusée. Autorisez l'accès à la caméra puis réessayez."
                : err?.name === "NotFoundError"
                    ? "Aucune caméra détectée sur cet appareil."
                    : "Impossible d'activer la caméra.");
            stopCamera();
        }
    };

    const captureFromCamera = async () => {
        if (!videoRef.current) return;
        try {
            const video = videoRef.current;
            const w = video.videoWidth || 640;
            const h = video.videoHeight || 640;
            const size = Math.min(w, h);
            const sx = Math.max(0, Math.floor((w - size) / 2));
            const sy = Math.max(0, Math.floor((h - size) / 2));

            const canvas = document.createElement("canvas");
            canvas.width = 640;
            canvas.height = 640;
            const ctx = canvas.getContext("2d");
            if (!ctx) return;
            ctx.drawImage(video, sx, sy, size, size, 0, 0, 640, 640);

            const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
            if (!blob) throw new Error("Capture failed");
            const file = new File([blob], `student_photo_${Date.now()}.jpg`, { type: "image/jpeg" });
            onPickPhoto(file);
            stopCamera();
        } catch (err) {
            console.error("Capture failed:", err);
            setCameraError("Impossible de capturer la photo.");
        }
    };

    useEffect(() => {
        if (!isAddModalOpen) {
            stopCamera();
            setCameraError("");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAddModalOpen]);

    if (!user || user.businessType !== 'school') return null;

    const filteredStudents = students.filter(s => 
        (s.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
        (s.className || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {toast && (
                <div className={`fixed top-20 right-6 z-[200] px-6 py-4 rounded-2xl shadow-2xl border border-white/10 animate-in slide-in-from-right-8 duration-300 ${toast.color === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'}`}>
                    <p className="font-black text-sm uppercase tracking-tight">{toast.title}</p>
                    {toast.msg && <p className="text-[10px] font-bold opacity-90 uppercase tracking-widest mt-1">{toast.msg}</p>}
                </div>
            )}
            {/* Standard View - Hidden when printing */}
            <div className="print:hidden space-y-6">
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-white flex items-center gap-3">
                            <Users className="text-blue-400" />
                            Gestion Scolaire
                        </h1>
                        <p className="text-gray-400 text-sm">Gérez vos effectifs, ajoutez des élèves et imprimez des cartes QR.</p>
                    </div>
                    <button 
                        onClick={() => setIsAddModalOpen(true)}
                        className="bg-[#14B8A6] hover:bg-[#0D9488] shadow-lg shadow-teal-500/20 text-white font-black py-3 px-6 rounded-xl flex items-center gap-2 transition-all uppercase tracking-widest text-xs"
                    >
                        <Plus size={18} /> Nouvel Élève
                    </button>
                </div>

                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl">
                    <div className="flex items-center gap-3 mb-6 bg-[#0A192F] p-4 rounded-2xl border border-blue-900/30">
                        <Search className="text-gray-500" />
                        <input 
                            type="text"
                            placeholder="Rechercher un élève, une classe..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="bg-transparent border-none text-white outline-none w-full font-medium"
                        />
                    </div>

                    {loading ? (
                        <div className="text-center py-10 text-blue-500 font-black animate-pulse">Synchronisation...</div>
                    ) : filteredStudents.length === 0 ? (
                        <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
                            <GraduationCap size={48} className="mx-auto text-blue-500/30 mb-4" />
                            <p className="text-gray-400 font-bold">Aucun élève enregistré.</p>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="text-[10px] uppercase text-gray-500 tracking-widest border-b border-blue-900/30">
                                        <th className="pb-4 px-4 font-black">Identité</th>
                                        <th className="pb-4 px-4 font-black">Classe</th>
                                        <th className="pb-4 px-4 font-black">Frais Restants</th>
                                        <th className="pb-4 px-4 font-black text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredStudents.map(student => (
                                        <tr key={student.id} className="border-b border-blue-900/10 hover:bg-white/5 transition-colors group">
                                            <td className="py-4 px-4">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 bg-blue-500/10 rounded-full flex items-center justify-center text-blue-400 font-black shrink-0 border border-blue-500/20">
                                                        {student.name.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div>
                                                        <p className="font-bold text-white uppercase tracking-tight flex items-center gap-2">
                                                            {student.name}
                                                            {photoUploading[student.id] !== undefined && (
                                                                <span className="text-[9px] font-black uppercase tracking-widest text-[#FF8C00]">
                                                                    Upload {Math.round(photoUploading[student.id])}%
                                                                </span>
                                                            )}
                                                        </p>
                                                        {photoUploading[student.id] !== undefined && (
                                                            <div className="mt-1 h-1 w-32 bg-blue-900/20 rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full bg-[#FF8C00]"
                                                                    style={{ width: `${Math.max(2, Math.min(100, photoUploading[student.id]))}%` }}
                                                                />
                                                            </div>
                                                        )}
                                                        <p className="text-[10px] text-gray-400 uppercase tracking-widest">ID: {student.id.substring(0,6)}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-4 px-4">
                                                <span className="bg-blue-500/10 text-blue-400 border border-blue-500/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest whitespace-nowrap">
                                                    {student.className}
                                                </span>
                                            </td>
                                            <td className="py-4 px-4">
                                                <span className={`font-black ${student.amountRemaining > 0 ? 'text-red-400' : 'text-green-400'}`}>
                                                    {student.amountRemaining}$
                                                </span>
                                            </td>
                                            <td className="py-4 px-4 text-right">
                                                <div className="flex items-center justify-end gap-2 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <button 
                                                        onClick={() => handlePrintClick(student)}
                                                        className="bg-[#112240] hover:bg-gray-100 text-gray-400 hover:text-gray-900 border border-gray-600 hover:border-transparent px-3 py-2 rounded-lg text-[10px] font-black flex items-center gap-2 uppercase tracking-widest transition-all"
                                                        title="Imprimer Carte QR"
                                                    >
                                                        <Printer size={14} /> Carte
                                                    </button>
                                                    <button className="bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 p-2 rounded-lg transition-all border border-transparent hover:border-blue-500/30">
                                                        <Edit size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Add Student Modal */}
                {isAddModalOpen && (
                    <div className="fixed inset-0 bg-[#0A192F]/90 backdrop-blur-md flex items-center justify-center z-50 p-4">
                        <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-500/30 w-full max-w-md shadow-2xl animate-in zoom-in-95">
                            <div className="flex items-center gap-3 mb-6">
                                <div className="bg-teal-500/20 p-2 rounded-xl text-teal-400"><Plus size={24} /></div>
                                <h2 className="text-xl font-black text-white uppercase tracking-tight">Inscription</h2>
                            </div>
                            <form onSubmit={handleAddStudent} className="space-y-5">
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Photo de l'élève (optionnel)</label>
                                    <div className="flex items-center gap-4">
                                        <div className="w-16 h-16 rounded-2xl overflow-hidden bg-[#0A192F] border border-blue-900/30 flex items-center justify-center shrink-0">
                                            {photoPreview ? (
                                                <img src={photoPreview} alt="Aperçu" className="w-full h-full object-cover" />
                                            ) : (
                                                <span className="text-[8px] text-gray-500 font-black uppercase text-center px-2">Aperçu</span>
                                            )}
                                        </div>
                                        <div className="flex-1 flex flex-col gap-3">
                                            <div className="flex items-center gap-3">
                                                <input
                                                    type="file"
                                                    accept="image/*"
                                                    onChange={(e) => onPickPhoto(e.target.files?.[0] || null)}
                                                    className="block w-full text-[10px] font-black uppercase tracking-widest text-gray-400 file:mr-4 file:py-3 file:px-4 file:rounded-xl file:border-0 file:text-[10px] file:font-black file:bg-blue-500/10 file:text-blue-300 hover:file:bg-blue-500/20"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => (cameraActive ? stopCamera() : startCamera())}
                                                    className="shrink-0 bg-[#FF8C00] hover:bg-[#E67E00] text-white px-4 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-orange-900/20 active:scale-95"
                                                >
                                                    {cameraActive ? "Fermer" : "Prendre une photo"}
                                                </button>
                                            </div>
                                            {cameraError && (
                                                <div className="text-[10px] font-black text-red-400 uppercase tracking-widest">
                                                    {cameraError}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <p className="text-[10px] text-gray-500 mt-2">
                                        L'image sera compressée automatiquement avant l'envoi.
                                    </p>

                                    {cameraActive && (
                                        <div className="mt-4 bg-[#0A192F] border border-blue-900/30 rounded-2xl p-4">
                                            <div className="flex flex-col items-center gap-4">
                                                <div className="w-56 h-56 rounded-2xl overflow-hidden border border-blue-900/30 bg-black">
                                                    <video
                                                        ref={videoRef}
                                                        className="w-full h-full object-cover"
                                                        playsInline
                                                        muted
                                                        autoPlay
                                                    />
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={captureFromCamera}
                                                    className="bg-teal-600 hover:bg-teal-500 text-white px-6 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-teal-900/20 active:scale-95"
                                                >
                                                    Capturer
                                                </button>
                                                <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest text-center">
                                                    Astuce: placez le visage au centre, puis “Capturer”.
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Nom Complet de l'Élève</label>
                                    <input 
                                        type="text" 
                                        required 
                                        value={formData.name} 
                                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        placeholder="Ex: John Doe"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Classe</label>
                                    <select
                                        required
                                        value={formData.classId}
                                        onChange={(e) => setFormData({ ...formData, classId: e.target.value })}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                    >
                                        <option value="">Sélectionner une classe...</option>
                                        {classes.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.name}
                                            </option>
                                        ))}
                                    </select>
                                    {classes.length === 0 && (
                                        <p className="text-[10px] text-gray-500 mt-2">
                                            Aucune classe trouvée. Ajoutez d’abord des classes dans <b>Dossiers & Bulletins</b>.
                                        </p>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Frais à payer ($)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            required
                                            value={formData.totalFees}
                                            onChange={(e) => setFormData({ ...formData, totalFees: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                            placeholder="Ex: 500"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Paiement initial ($)</label>
                                        <input
                                            type="number"
                                            min="0"
                                            value={formData.initialPayment}
                                            onChange={(e) => setFormData({ ...formData, initialPayment: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                            placeholder="Ex: 50"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Sexe</label>
                                        <select
                                            required
                                            value={formData.sexe}
                                            onChange={(e) => setFormData({ ...formData, sexe: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        >
                                            <option value="">Choisir...</option>
                                            <option value="M">M</option>
                                            <option value="F">F</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Date de Naissance</label>
                                        <input
                                            type="date"
                                            value={formData.dateNaissance}
                                            onChange={(e) => setFormData({ ...formData, dateNaissance: e.target.value })}
                                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Lieu de Naissance</label>
                                    <input
                                        type="text"
                                        value={formData.lieuNaissance}
                                        onChange={(e) => setFormData({ ...formData, lieuNaissance: e.target.value })}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        placeholder="Ex: Goma"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Contact Tuteur (Optionnel)</label>
                                    <input 
                                        type="text" 
                                        value={formData.contact} 
                                        onChange={(e) => setFormData({...formData, contact: e.target.value})}
                                        className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B] transition-colors font-medium"
                                        placeholder="+243..."
                                    />
                                </div>
                                
                                <div className="flex gap-4 mt-8 pt-4 border-t border-blue-900/30">
                                    <button 
                                        type="button" 
                                        onClick={() => setIsAddModalOpen(false)}
                                        className="flex-1 bg-transparent border border-blue-900/50 text-gray-400 text-xs tracking-widest uppercase font-black py-4 rounded-xl hover:bg-white/5 transition-all"
                                    >
                                        Annuler
                                    </button>
                                    <button 
                                        type="submit" 
                                        disabled={isSaving}
                                        className="flex-1 bg-[#14B8A6] hover:bg-[#0D9488] shadow-lg shadow-teal-500/20 text-white text-xs tracking-widest uppercase font-black py-4 rounded-xl disabled:opacity-50 flex justify-center items-center"
                                    >
                                        {isSaving ? "Chargement..." : "Valider"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </div>

            {/* Printable ID Card View - Only visible during print */}
            {printingStudent && (
                <div className="hidden print:block fixed inset-0 bg-white z-[9999]">
                    <style jsx global>{`
                        @page {
                            size: A4 portrait;
                            margin: 8mm;
                        }
                        @media print {
                            html, body {
                                -webkit-print-color-adjust: exact;
                                print-color-adjust: exact;
                                background: white !important;
                            }
                            .print-sheet {
                                width: 210mm;
                                min-height: 297mm;
                                padding: 0;
                                margin: 0;
                            }
                            .print-grid {
                                display: grid;
                                grid-template-columns: repeat(2, 86mm);
                                grid-auto-rows: 54mm;
                                gap: 4mm 6mm;
                                justify-content: space-between;
                                align-content: start;
                            }
                            .print-card {
                                width: 86mm;
                                height: 54mm;
                                border: 0.35mm solid #000;
                                box-sizing: border-box;
                                overflow: hidden;
                                position: relative;
                                background: #f7f7f7;
                                font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Arial;
                            }
                            .page-break {
                                page-break-after: always;
                                break-after: page;
                            }
                        }
                    `}</style>

                    {(() => {
                        const province = toProvinceLabel((user as any)?.province || (user as any)?.assignedProvince || "");
                        const schoolName = (employerName || (user as any)?.businessName || (user as any)?.name || "ÉTABLISSEMENT").toString().toUpperCase();
                        const principalName = ((user as any)?.name || "................................").toString();
                        const s = printingStudent;
                        const nameParts = splitStudentName(s?.name || "");
                        const sexe = (s?.sexe || s?.gender || "").toString();
                        const lieuNaiss = (s?.lieuNaissance || s?.birthPlace || "").toString();
                        const dateNaiss = (s?.dateNaissance || s?.birthDate || "").toString();

                        const cards = Array.from({ length: 8 }).map((_, idx) => (idx === 0 ? s : null));

                        return (
                            <>
                                {/* RECTO SHEET */}
                                <div className="print-sheet page-break">
                                    <div className="print-grid">
                                        {cards.map((st, idx) => (
                                            <div key={`recto-${idx}`} className="print-card">
                                                {st ? (
                                                    <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
                                                        {/* Header row */}
                                                        <div style={{ padding: "2mm 2.5mm 1mm 2.5mm", borderBottom: "0.25mm solid #000", background: "#fff" }}>
                                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2mm" }}>
                                                                <img
                                                                    src="/drc-coat.png"
                                                                    alt="Coat"
                                                                    style={{ width: "10mm", height: "10mm", objectFit: "contain" }}
                                                                    onError={(e) => { (e.currentTarget as any).style.display = "none"; }}
                                                                />
                                                                <div style={{ flex: 1, textAlign: "center", lineHeight: 1.05 }}>
                                                                    <div style={{ fontSize: "2.2mm", fontWeight: 900, letterSpacing: "0.25mm" }}>RÉPUBLIQUE DÉMOCRATIQUE DU CONGO</div>
                                                                    <div style={{ fontSize: "2.0mm", fontWeight: 800 }}>Ministère de l'EPST</div>
                                                                </div>
                                                                <img
                                                                    src="/drc-flag.png"
                                                                    alt="Flag"
                                                                    style={{ width: "10mm", height: "10mm", objectFit: "contain" }}
                                                                    onError={(e) => { (e.currentTarget as any).style.display = "none"; }}
                                                                />
                                                            </div>
                                                            <div style={{ marginTop: "0.8mm", fontSize: "2.0mm", fontWeight: 800, textAlign: "center" }}>
                                                                {province || "Province ................................"}
                                                            </div>
                                                        </div>

                                                        {/* School name + legalese */}
                                                        <div style={{ padding: "1.8mm 2.5mm 0mm 2.5mm", background: "#fff" }}>
                                                            <div style={{ fontSize: "4.0mm", fontWeight: 900, letterSpacing: "0.2mm", textAlign: "center" }}>
                                                                {schoolName}
                                                            </div>
                                                            <div style={{ marginTop: "1mm", fontSize: "1.75mm", fontWeight: 700, textAlign: "justify" }}>
                                                                <span style={{ fontWeight: 900 }}>LAISSEZ PASSER :</span> Les autorités civiles et militaires sont priées d'apporter toute leur assistance au porteur de la présente.
                                                            </div>
                                                        </div>

                                                        {/* Footer band */}
                                                        <div style={{ marginTop: "auto", padding: "1.5mm 2.5mm", borderTop: "0.25mm solid #000", background: "#fff" }}>
                                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                                                <div style={{ fontSize: "1.8mm", fontWeight: 900 }}>SMART ID</div>
                                                                <div style={{ fontSize: "1.8mm", fontWeight: 800 }}>ÉLÈVE</div>
                                                                <div style={{ fontSize: "1.8mm", fontWeight: 900 }}>{String(st.id).slice(0, 10).toUpperCase()}</div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : null}
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* VERSO SHEET */}
                                <div className="print-sheet">
                                    <div className="print-grid">
                                        {cards.map((st, idx) => (
                                            <div key={`verso-${idx}`} className="print-card" style={{ background: "#fff" }}>
                                                {st ? (
                                                    <div style={{ height: "100%", display: "flex", flexDirection: "column", padding: "2.5mm" }}>
                                                        {/* Top line */}
                                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2mm" }}>
                                                            <div style={{ fontSize: "2.2mm", fontWeight: 900, letterSpacing: "0.2mm" }}>IDENTIFICATION</div>
                                                            <div style={{ fontSize: "2.0mm", fontWeight: 800 }}>{(st.className || "").toString().toUpperCase()}</div>
                                                        </div>
                                                        <div style={{ height: "0.25mm", background: "#000", margin: "1.2mm 0 1.6mm 0" }} />

                                                        <div style={{ display: "flex", gap: "2.5mm", flex: 1 }}>
                                                            {/* Fields */}
                                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                                <Field label="Nom" value={nameParts.nom} />
                                                                <Field label="Post-nom" value={nameParts.postnom} />
                                                                <Field label="Prénom" value={nameParts.prenom} />
                                                                <Field label="Sexe" value={sexe || "—"} />
                                                                <Field label="Lieu & Date de naissance" value={(lieuNaiss || "—") + (dateNaiss ? `, ${dateNaiss}` : "")} />
                                                            </div>

                                                            {/* Photo + QR */}
                                                            <div style={{ width: "23mm", display: "flex", flexDirection: "column", alignItems: "center", gap: "1.8mm" }}>
                                                                <div style={{ width: "23mm", height: "26mm", border: "0.25mm solid #000", background: "#f0f0f0", overflow: "hidden" }}>
                                                                    {st.photoUrl ? (
                                                                        <img src={st.photoUrl} alt="Photo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                                    ) : (
                                                                        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.7mm", fontWeight: 800, color: "#333", textAlign: "center", padding: "1mm" }}>
                                                                            PHOTO
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                <div style={{ width: "18mm", height: "18mm", border: "0.25mm solid #000", padding: "0.8mm", boxSizing: "border-box" }}>
                                                                    <QRCodeSVG value={String(st.id)} size={64} level="H" includeMargin={false} />
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Signature */}
                                                        <div style={{ marginTop: "1.6mm", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "2mm" }}>
                                                            <div style={{ fontSize: "1.8mm", fontWeight: 900 }}>
                                                                Le Chef d'Établissement
                                                                <div style={{ marginTop: "1.8mm", height: "0.25mm", width: "34mm", background: "#000" }} />
                                                                <div style={{ marginTop: "0.8mm", fontSize: "1.8mm", fontWeight: 800 }}>{principalName}</div>
                                                            </div>
                                                            <div style={{ fontSize: "1.7mm", fontWeight: 800, textAlign: "right" }}>
                                                                ID: {String(st.id).slice(0, 10).toUpperCase()}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : null}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        );
                    })()}
                </div>
            )}
        </div>
    );
}

function Field({ label, value }: { label: string; value: string }) {
    return (
        <div style={{ marginBottom: "1.2mm" }}>
            <div style={{ fontSize: "1.7mm", fontWeight: 900, letterSpacing: "0.15mm" }}>{label.toUpperCase()}</div>
            <div style={{ fontSize: "2.2mm", fontWeight: 800, borderBottom: "0.2mm solid #000", paddingBottom: "0.4mm", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {value || "—"}
            </div>
        </div>
    );
}

function toProvinceLabel(v: string) {
    const s = (v || "").toString().trim();
    if (!s) return "";
    if (s.toLowerCase().startsWith("province")) return s;
    return `Province du ${s}`;
}

function splitStudentName(full: string): { nom: string; postnom: string; prenom: string } {
    const parts = (full || "").toString().trim().split(/\s+/).filter(Boolean);
    // Conservative split for DRC-style naming; unknown parts stay blank
    const nom = parts[0] || "";
    const postnom = parts.length >= 3 ? parts[1] : (parts.length === 2 ? parts[1] : "");
    const prenom = parts.length >= 3 ? parts.slice(2).join(" ") : "";
    return { nom: nom.toUpperCase(), postnom: postnom.toUpperCase(), prenom: prenom.toUpperCase() };
}

async function compressImage(
    file: File,
    opts: { maxSize: number; quality: number }
): Promise<Blob> {
    const { maxSize, quality } = opts;

    const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = dataUrl;
    });

    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, w, h);

    const out: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    return out || file;
}

async function uploadStudentPhotoInBackground(args: {
    schoolId: string;
    studentId: string;
    file: File;
    onProgress: (pct: number) => void;
    onComplete: (url: string) => void;
    onError: (err: any) => void;
}) {
    const { schoolId, studentId, file, onProgress, onComplete, onError } = args;
    try {
        const compressed = await compressImage(file, { maxSize: 400, quality: 0.5 });
        const path = `students_photos/${schoolId}/${studentId}`;
        const storageRef = ref(storage, path);
        const task = uploadBytesResumable(storageRef, compressed, { contentType: (compressed as any).type || "image/jpeg" });

        await new Promise<void>((resolve, reject) => {
            task.on(
                "state_changed",
                (snap) => {
                    const pct = snap.totalBytes ? (snap.bytesTransferred / snap.totalBytes) * 100 : 0;
                    onProgress(pct);
                },
                (err) => reject(err),
                () => resolve()
            );
        });

        const url = await getDownloadURL(storageRef);
        await updateDoc(docRef(db, "students", studentId), {
            photoUrl: url,
            updatedAt: serverTimestamp()
        });
        onComplete(url);
    } catch (err) {
        console.error("Background photo upload failed:", err);
        onError(err);
    }
}

