"use client";

import { useState, useRef, useEffect } from "react";
import { processImageForUpload } from "@/lib/processImageForUpload";
import { db, storage } from "@/lib/firebase";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { Edit, Loader2, Upload, User, Check } from "lucide-react";

export type StudentFormData = {
    name: string;
    className: string;
    contact: string;
    totalFees: number;
    matricule: string;
};

export type StudentForForm = {
    id: string;
    name?: string;
    className?: string;
    contact?: string;
    totalFees?: number;
    matricule?: string;
    photoURL?: string;
    photoUrl?: string;
};

type StudentFormProps = {
    student: StudentForForm;
    schoolId: string;
    classes: { id: string; name: string }[];
    onSave: (data: StudentFormData) => Promise<void>;
    onClose: () => void;
    onPhotoUpdated?: (studentId: string, photoURL: string) => void;
};

export function StudentForm({ student, schoolId, classes, onSave, onClose, onPhotoUpdated }: StudentFormProps) {
    const [formData, setFormData] = useState<StudentFormData>({
        name: student.name || "",
        className: student.className || "",
        contact: student.contact || "",
        totalFees: Number(student.totalFees) || 0,
        matricule: String(student.matricule || ""),
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isPhotoUploading, setIsPhotoUploading] = useState(false);
    const [photoUploadSuccess, setPhotoUploadSuccess] = useState(false);
    const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
    const [displayPhotoUrl, setDisplayPhotoUrl] = useState<string | null>(
        student.photoURL || student.photoUrl || null
    );
    const photoInputRef = useRef<HTMLInputElement>(null);
    const photoPreviewUrlRef = useRef<string | null>(null);

    useEffect(() => {
        setDisplayPhotoUrl(student.photoURL || student.photoUrl || null);
        setFormData({
            name: student.name || "",
            className: student.className || "",
            contact: student.contact || "",
            totalFees: Number(student.totalFees) || 0,
            matricule: String(student.matricule || ""),
        });
    }, [student.id, student.name, student.className, student.contact, student.totalFees, student.matricule, student.photoURL, student.photoUrl]);

    const handleClose = () => {
        if (photoPreviewUrlRef.current) {
            URL.revokeObjectURL(photoPreviewUrlRef.current);
            photoPreviewUrlRef.current = null;
        }
        setPhotoPreviewUrl(null);
        if (photoInputRef.current) photoInputRef.current.value = "";
        onClose();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!formData.name || !formData.className) return;
        setIsSaving(true);
        try {
            await onSave(formData);
            handleClose();
        } finally {
            setIsSaving(false);
        }
    };

    const currentClassExists = classes.some((c) => c.name === formData.className);

    const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !storage) return;
        const studentId = student.id;
        const path = `school_photos/${schoolId}/${studentId}.jpg`;
        setIsPhotoUploading(true);
        if (photoInputRef.current) photoInputRef.current.value = "";

        let compressed: File;
        try {
            compressed = await processImageForUpload(file);
            const previewUrl = URL.createObjectURL(compressed);
            photoPreviewUrlRef.current = previewUrl;
            setPhotoPreviewUrl(previewUrl);
        } catch (err) {
            console.error("Compression failed:", err);
            setIsPhotoUploading(false);
            return;
        }
        setIsPhotoUploading(false);

        (async () => {
            try {
                const storageRef = ref(storage, path);
                await uploadBytes(storageRef, compressed, { contentType: "image/jpeg" });
                const photoURL = await getDownloadURL(storageRef);
                await updateDoc(doc(db, "students", studentId), {
                    photoURL,
                    photoUrl: photoURL,
                    updatedAt: serverTimestamp(),
                });
                setDisplayPhotoUrl(photoURL);
                setPhotoPreviewUrl(null);
                if (photoPreviewUrlRef.current) {
                    URL.revokeObjectURL(photoPreviewUrlRef.current);
                    photoPreviewUrlRef.current = null;
                }
                onPhotoUpdated?.(studentId, photoURL);
                setPhotoUploadSuccess(true);
                setTimeout(() => setPhotoUploadSuccess(false), 2200);
            } catch (err) {
                console.error("Upload failed:", err);
            } finally {
                if (photoPreviewUrlRef.current) {
                    URL.revokeObjectURL(photoPreviewUrlRef.current);
                    photoPreviewUrlRef.current = null;
                }
                setPhotoPreviewUrl(null);
            }
        })();
    };

    const currentPhotoSrc = photoPreviewUrl || displayPhotoUrl;

    return (
        <div className="fixed inset-0 bg-[#0A192F]/90 backdrop-blur-md flex items-center justify-center z-50 p-4">
            <div className="bg-[#112240] p-8 rounded-[2rem] border border-amber-500/30 w-full max-w-md shadow-2xl animate-in zoom-in-95">
                <div className="flex items-center gap-3 mb-6">
                    <div className="bg-amber-500/20 p-2 rounded-xl text-amber-400">
                        <Edit size={24} />
                    </div>
                    <h2 className="text-xl font-black text-white uppercase tracking-tight">
                        Modifier l&apos;élève
                    </h2>
                </div>
                <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="flex flex-col items-center gap-3">
                        <div className="w-24 h-24 rounded-full border-2 border-amber-500/50 bg-amber-500/10 flex items-center justify-center overflow-hidden">
                            {currentPhotoSrc ? (
                                <img
                                    src={currentPhotoSrc}
                                    alt=""
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <User className="w-12 h-12 text-amber-400" />
                            )}
                        </div>
                        <input
                            ref={photoInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handlePhotoUpload}
                            className="hidden"
                            id="edit-student-photo"
                        />
                        <label
                            htmlFor="edit-student-photo"
                            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-xs uppercase tracking-widest cursor-pointer hover:bg-amber-500/30 transition-all disabled:opacity-50"
                        >
                            {photoUploadSuccess ? (
                                <>
                                    <Check size={16} className="text-emerald-400" />
                                    <span className="text-emerald-400">Enregistré</span>
                                </>
                            ) : isPhotoUploading ? (
                                <>
                                    <Loader2 size={16} className="animate-spin" />
                                    Compression…
                                </>
                            ) : (
                                <>
                                    <Upload size={16} />
                                    Photo élève
                                </>
                            )}
                        </label>
                    </div>

                    <div>
                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">
                            Nom Complet
                        </label>
                        <input
                            type="text"
                            required
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 font-medium"
                            placeholder="Ex: John Doe"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">
                                Classe
                            </label>
                            <select
                                required
                                value={formData.className}
                                onChange={(e) => setFormData({ ...formData, className: e.target.value })}
                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 font-medium appearance-none cursor-pointer"
                            >
                                <option value="">{classes.length ? "Choisir une classe" : "Aucune classe disponible"}</option>
                                {!currentClassExists && formData.className ? (
                                    <option value={formData.className}>{formData.className}</option>
                                ) : null}
                                {classes
                                    .slice()
                                    .sort((a, b) => a.name.localeCompare(b.name))
                                    .map((c) => (
                                        <option key={c.id} value={c.name}>
                                            {c.name}
                                        </option>
                                    ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">
                                Frais totaux ($)
                            </label>
                            <input
                                type="number"
                                min={0}
                                value={formData.totalFees}
                                onChange={(e) =>
                                    setFormData({ ...formData, totalFees: Number(e.target.value) })
                                }
                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 font-medium"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">
                            Matricule (portail parent)
                        </label>
                        <input
                            type="text"
                            value={formData.matricule}
                            onChange={(e) => setFormData({ ...formData, matricule: e.target.value })}
                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 font-medium uppercase"
                            placeholder="Ex : ECO-2024-001"
                        />
                        <p className="text-[10px] text-slate-500 mt-1.5 font-medium leading-relaxed">
                            Unique par élève. Utilisé sur <span className="text-amber-500/90">/parent/check</span> avec le
                            téléphone du tuteur.
                        </p>
                    </div>
                    <div>
                        <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">
                            Contact tuteur
                        </label>
                        <input
                            type="text"
                            value={formData.contact}
                            onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
                            className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 font-medium"
                            placeholder="+243..."
                        />
                    </div>

                    <div className="flex gap-4 mt-8 pt-4 border-t border-blue-900/30">
                        <button
                            type="button"
                            onClick={handleClose}
                            className="flex-1 bg-transparent border border-blue-900/50 text-gray-400 text-xs tracking-widest uppercase font-black py-4 rounded-xl hover:bg-white/5 transition-all"
                        >
                            Fermer
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-900 text-xs tracking-widest uppercase font-black py-4 rounded-xl disabled:opacity-50 flex justify-center items-center gap-2"
                        >
                            {isSaving ? <Loader2 size={16} className="animate-spin" /> : null}
                            ENREGISTRER
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
