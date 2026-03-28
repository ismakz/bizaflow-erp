"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { db, storage } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { serverTimestamp } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import jsPDF from "jspdf";
import { QRCodeCanvas } from "qrcode.react";
import { processImageForUpload } from "@/lib/processImageForUpload";
import { Download, IdCard, Loader2, Sparkles, Upload, Save, Palette, Check, GraduationCap } from "lucide-react";

const DEFAULT_PRIMARY = "#0A192F";
const DEFAULT_SECONDARY = "#F59E0B";

type SchoolBranding = {
    logoURL: string | null;
    primaryColor: string;
    secondaryColor: string;
};

function hexToRgb(hex: string): [number, number, number] {
    const h = hex.replace(/^#/, "");
    if (h.length === 3) {
        const r = parseInt(h[0] + h[0], 16);
        const g = parseInt(h[1] + h[1], 16);
        const b = parseInt(h[2] + h[2], 16);
        return [r, g, b];
    }
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return [r, g, b];
}

function getLuminance(hex: string): number {
    const [r, g, b] = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function getContrastColor(hex: string): "white" | "dark" {
    return getLuminance(hex) < 0.5 ? "white" : "dark";
}

type Student = {
    id: string;
    name?: string;
    className?: string;
    photoUrl?: string;
    photoURL?: string;
    schoolId?: string;
    paymentStatus?: string;
    amountPaid?: number;
    amountRemaining?: number;
    detteRestante?: number;
};

function resolveStudentPhoto(student: Student): string {
    return student.photoURL || student.photoUrl || "";
}

function isEnRegle(s: Student): boolean {
    if ((s as any).paymentStatus === "paid") return true;
    const paid = Number((s as any).amountPaid) || 0;
    const remaining = Number((s as any).amountRemaining ?? (s as any).detteRestante) ?? 0;
    return paid > 0 || remaining <= 0;
}

const CARD_W_MM = 85;
const CARD_H_MM = 54;
const CARDS_PER_PAGE = 10; // 2 columns x 5 rows (A4 portrait)

export default function StudentCardsPage() {
    const { profile: user, employerName } = useAuth();
    const router = useRouter();
    const [students, setStudents] = useState<Student[]>([]);
    const [selectedClass, setSelectedClass] = useState("");
    const [onlyPaid, setOnlyPaid] = useState(false);
    const [loading, setLoading] = useState(true);
    const [downloading, setDownloading] = useState(false);
    const [imageFailed, setImageFailed] = useState<Record<string, boolean>>({});
    const [schoolBranding, setSchoolBranding] = useState<SchoolBranding>({
        logoURL: null,
        primaryColor: DEFAULT_PRIMARY,
        secondaryColor: DEFAULT_SECONDARY,
    });
    const [brandingDraft, setBrandingDraft] = useState<SchoolBranding>({
        logoURL: null,
        primaryColor: DEFAULT_PRIMARY,
        secondaryColor: DEFAULT_SECONDARY,
    });
    const [brandingSaving, setBrandingSaving] = useState(false);
    const [logoUploading, setLogoUploading] = useState(false);
    const [logoUploadSuccess, setLogoUploadSuccess] = useState(false);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const qrCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
    const imageCacheRef = useRef<Record<string, string>>({});

    const schoolId = (user as any)?.schoolId || user?.uid;
    const roleLC = (((user?.role as string) || "").toLowerCase());
    const isSchool =
        user?.businessType === "school" ||
        ["admin_ecole", "comptable"].includes(roleLC);

    useEffect(() => {
        if (!user || !isSchool || !schoolId) return;
        const load = async () => {
            setLoading(true);
            try {
                const [studentsSnap, schoolSnap] = await Promise.all([
                    getDocs(query(collection(db, "students"), where("schoolId", "==", schoolId))),
                    getDoc(doc(db, "schools", schoolId)),
                ]);
                const data = studentsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as Student[];
                setStudents(data);
                const firstClass = data.find((s) => s.className)?.className || "";
                setSelectedClass((prev) => prev || firstClass);

                const schoolData = schoolSnap.exists() ? (schoolSnap.data() as any) : null;
                const branding: SchoolBranding = {
                    logoURL: schoolData?.logoURL ?? schoolData?.logoUrl ?? null,
                    primaryColor: schoolData?.primaryColor ?? DEFAULT_PRIMARY,
                    secondaryColor: schoolData?.secondaryColor ?? DEFAULT_SECONDARY,
                };
                setSchoolBranding(branding);
                setBrandingDraft(branding);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        };
        load();
    }, [user, isSchool, schoolId]);

    const saveBranding = async () => {
        if (!schoolId) return;
        setBrandingSaving(true);
        try {
            await setDoc(
                doc(db, "schools", schoolId),
                {
                    logoURL: brandingDraft.logoURL ?? null,
                    primaryColor: brandingDraft.primaryColor,
                    secondaryColor: brandingDraft.secondaryColor,
                    updatedAt: serverTimestamp(),
                },
                { merge: true }
            );
            setSchoolBranding({ ...brandingDraft });
        } catch (e) {
            console.error(e);
        } finally {
            setBrandingSaving(false);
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
            setBrandingDraft((prev) => ({ ...prev, logoURL: blobUrl }));
            setSchoolBranding((prev) => ({ ...prev, logoURL: blobUrl }));
            const path = `school_logos/${schoolId}/logo.jpg`;
            const ref = storageRef(storage, path);
            await uploadBytes(ref, compressed, { contentType: "image/jpeg" });
            const logoURL = await getDownloadURL(ref);
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            blobUrl = null;
            setBrandingDraft((prev) => ({ ...prev, logoURL }));
            await setDoc(
                doc(db, "schools", schoolId),
                { logoURL, updatedAt: serverTimestamp() },
                { merge: true }
            );
            setSchoolBranding((prev) => ({ ...prev, logoURL }));
            setLogoUploadSuccess(true);
            setTimeout(() => setLogoUploadSuccess(false), 2200);
        } catch (err) {
            console.error(err);
            if (blobUrl) URL.revokeObjectURL(blobUrl);
        } finally {
            setLogoUploading(false);
            if (logoInputRef.current) logoInputRef.current.value = "";
        }
    };

    const classOptions = useMemo(
        () => Array.from(new Set(students.map((s) => s.className).filter(Boolean))) as string[],
        [students]
    );

    const studentsInClass = useMemo(
        () => students.filter((s) => s.className === selectedClass),
        [students, selectedClass]
    );

    const studentsForPreview = useMemo(
        () =>
            onlyPaid
                ? studentsInClass.filter(isEnRegle)
                : studentsInClass,
        [studentsInClass, onlyPaid]
    );

    const studentsForPdf = useMemo(
        () =>
            onlyPaid
                ? studentsInClass.filter(isEnRegle)
                : studentsInClass,
        [studentsInClass, onlyPaid]
    );

    const loadImageAsDataUrl = async (url: string): Promise<string | null> => {
        if (!url) return null;
        if (imageCacheRef.current[url]) return imageCacheRef.current[url];
        try {
            const response = await fetch(url);
            const blob = await response.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
            imageCacheRef.current[url] = dataUrl;
            return dataUrl;
        } catch {
            return null;
        }
    };

    const drawCard = async (
        pdf: jsPDF,
        student: Student,
        x: number,
        y: number,
        schoolName: string,
        logoDataUrl: string | null,
        branding: SchoolBranding
    ) => {
        const photoUrl = resolveStudentPhoto(student);
        const photoDataUrl = photoUrl ? await loadImageAsDataUrl(photoUrl) : null;
        const qrCanvas = qrCanvasRefs.current[student.id];
        const qrDataUrl = qrCanvas?.toDataURL("image/png") || null;

        const [pR, pG, pB] = hexToRgb(branding.primaryColor);
        const [sR, sG, sB] = hexToRgb(branding.secondaryColor);
        const useLightText = getContrastColor(branding.primaryColor) === "white";
        const textColor = useLightText ? [255, 255, 255] : [15, 23, 42];
        const accentColor = useLightText ? [sR, sG, sB] : [sR, sG, sB];

        pdf.setFillColor(pR, pG, pB);
        pdf.roundedRect(x, y, CARD_W_MM, CARD_H_MM, 2, 2, "F");
        pdf.setDrawColor(sR, sG, sB);
        pdf.setLineWidth(0.6);
        pdf.roundedRect(x, y, CARD_W_MM, CARD_H_MM, 2, 2, "S");

        const headerH = 16;
        const logoW = CARD_W_MM * 0.2;
        const logoH = 12;
        pdf.setFillColor(pR, pG, pB);
        pdf.roundedRect(x + 1.5, y + 1.5, CARD_W_MM - 3, headerH, 1.3, 1.3, "F");

        if (logoDataUrl) {
            try {
                pdf.addImage(logoDataUrl, "PNG", x + 2, y + 2, logoW, logoH);
            } catch {
                pdf.setTextColor(textColor[0], textColor[1], textColor[2]);
                pdf.setFont("helvetica", "bold");
                pdf.setFontSize(7);
                pdf.text(schoolName.toUpperCase(), x + CARD_W_MM / 2, y + 9.5, { align: "center" });
            }
        } else {
            pdf.setTextColor(textColor[0], textColor[1], textColor[2]);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(7);
            pdf.text(schoolName.toUpperCase(), x + CARD_W_MM / 2, y + 9.5, { align: "center" });
        }

        const photoX = x + 4;
        const photoY = y + 20;
        const photoW = 22;
        const photoH = 22;
        pdf.setFillColor(pR + 15, pG + 20, pB + 30);
        pdf.roundedRect(photoX, photoY, photoW, photoH, 2.2, 2.2, "F");

        if (photoDataUrl) {
            try {
                pdf.addImage(photoDataUrl, "JPEG", photoX, photoY, photoW, photoH);
            } catch {
                // ignore
            }
        } else {
            pdf.setFillColor(sR, sG, sB);
            const r = photoW / 2;
            pdf.roundedRect(photoX, photoY, photoW, photoH, r, r, "F");
            pdf.setDrawColor(sR + 40, sG + 40, Math.min(255, sB + 80));
            pdf.setLineWidth(0.2);
            pdf.roundedRect(photoX, photoY, photoW, photoH, r, r, "S");
            const initial = (student.name || "?").charAt(0).toUpperCase();
            pdf.setTextColor(useLightText ? 15 : 255, useLightText ? 23 : 255, useLightText ? 42 : 255);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(10);
            pdf.text(initial, photoX + photoW / 2, photoY + photoH / 2 + 1.2, { align: "center" });
        }

        pdf.setTextColor(textColor[0], textColor[1], textColor[2]);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(10);
        const name = (student.name || "ÉLÈVE").toUpperCase();
        pdf.text(name, x + 30, y + 27, { maxWidth: 34 });

        pdf.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
        pdf.setFontSize(8.5);
        pdf.text(`Classe: ${student.className || "—"}`, x + 30, y + 35);

        if (qrDataUrl) {
            pdf.setFillColor(255, 255, 255);
            pdf.roundedRect(x + CARD_W_MM - 22, y + 19, 17.5, 17.5, 1.4, 1.4, "F");
            try {
                pdf.addImage(qrDataUrl, "PNG", x + CARD_W_MM - 21, y + 20, 14.5, 14.5);
            } catch {
                // ignore
            }
        }

        pdf.setDrawColor(sR, sG, sB);
        pdf.setLineWidth(0.15);
        pdf.line(x + 4, y + CARD_H_MM - 7, x + CARD_W_MM - 4, y + CARD_H_MM - 7);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(5.5);
        pdf.setTextColor(160, 170, 180);
        pdf.text("Powered by BIZAFLOW", x + CARD_W_MM / 2, y + CARD_H_MM - 2.8, { align: "center" });
    };

    const handleDownloadClassCards = async () => {
        if (!studentsForPdf.length) return;
        setDownloading(true);
        try {
            const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
            const schoolName = employerName || (user as any)?.businessName || "Établissement";
            const logoDataUrl = schoolBranding.logoURL
                ? await loadImageAsDataUrl(schoolBranding.logoURL)
                : null;

            const pageW = pdf.internal.pageSize.getWidth();
            const pageH = pdf.internal.pageSize.getHeight();
            const cols = 2;
            const rows = 5;
            const marginX = 8;
            const marginY = 7.5;
            const gapX = (pageW - marginX * 2 - cols * CARD_W_MM) / (cols - 1);
            const gapY = (pageH - marginY * 2 - rows * CARD_H_MM) / (rows - 1);

            for (let i = 0; i < studentsForPdf.length; i++) {
                if (i > 0 && i % CARDS_PER_PAGE === 0) pdf.addPage();
                const localIndex = i % CARDS_PER_PAGE;
                const col = localIndex % cols;
                const row = Math.floor(localIndex / cols);
                const x = marginX + col * (CARD_W_MM + gapX);
                const y = marginY + row * (CARD_H_MM + gapY);
                await drawCard(pdf, studentsForPdf[i], x, y, schoolName, logoDataUrl, schoolBranding);
            }

            pdf.save(`cartes_eleves_${selectedClass.replace(/\s+/g, "_")}.pdf`);
        } catch (e) {
            console.error(e);
        } finally {
            setDownloading(false);
        }
    };

    if (!user) return null;
    if (!isSchool) {
        router.replace("/dashboard");
        return null;
    }

    const previewBranding = brandingDraft;
    const previewContrast = getContrastColor(previewBranding.primaryColor);
    const previewTextClass = previewContrast === "white" ? "text-white" : "text-slate-900";

    return (
        <div className="flex flex-col lg:flex-row gap-6 animate-in fade-in duration-500">
            <div className="flex-1 min-w-0 space-y-6">
            <div className="flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                    <span>Dashboard</span>
                    <span className="opacity-50">/</span>
                    <span className="text-slate-400">Élèves</span>
                    <span className="opacity-50">/</span>
                    <span className="text-amber-400">Cartes</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Sparkles className="text-amber-500" />
                    Générateur de cartes élèves
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Sélectionnez une classe, prévisualisez, puis téléchargez la planche PDF.
                </p>
            </div>

            <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-5 md:p-6 shadow-xl">
                <div className="flex flex-col gap-4">
                    <div className="flex flex-col md:flex-row md:items-end gap-4 md:gap-6">
                        <div className="min-w-[240px]">
                            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-[0.28em] mb-2">
                                Classe
                            </label>
                            <select
                                value={selectedClass}
                                onChange={(e) => setSelectedClass(e.target.value)}
                                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-amber-500/40 transition-colors font-bold"
                            >
                                <option value="">Choisir une classe</option>
                                {classOptions.map((cls) => (
                                    <option key={cls} value={cls}>
                                        {cls}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <label className="flex items-center gap-3 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={onlyPaid}
                                onChange={(e) => setOnlyPaid(e.target.checked)}
                                className="w-4 h-4 rounded border-amber-500/50 bg-[#0A192F] text-amber-500 focus:ring-amber-500/30"
                            />
                            <span className="text-sm font-bold text-slate-300">Uniquement élèves en règle</span>
                        </label>

                        <button
                            onClick={handleDownloadClassCards}
                            disabled={!selectedClass || !studentsForPdf.length || downloading}
                            className="h-[50px] px-5 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 font-black uppercase tracking-widest text-xs inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                            Download All Cards for this Class
                        </button>
                    </div>
                    {onlyPaid && studentsInClass.some((s) => !isEnRegle(s)) && (
                        <p className="text-[10px] text-slate-500">
                            {studentsInClass.filter((s) => !isEnRegle(s)).length} élève(s) non en règle exclus de l&apos;aperçu et du PDF.
                        </p>
                    )}
                </div>
            </div>

            <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-5 md:p-6 shadow-xl">
                <div className="flex items-center gap-2 mb-5">
                    <IdCard className="text-amber-400 w-5 h-5" />
                    <h2 className="text-white font-black text-lg">Aperçu des cartes</h2>
                </div>

                {loading ? (
                    <div className="py-12 flex items-center justify-center text-slate-400">
                        <Loader2 className="w-8 h-8 animate-spin" />
                    </div>
                ) : !selectedClass ? (
                    <p className="text-slate-400 text-sm">Sélectionnez une classe pour afficher les cartes.</p>
                ) : studentsForPreview.length === 0 ? (
                    <p className="text-slate-400 text-sm">
                        {onlyPaid ? "Aucun élève en règle dans cette classe." : "Aucun élève trouvé dans cette classe."}
                    </p>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                        {studentsForPreview.map((student) => {
                            const insolvable = !onlyPaid && !isEnRegle(student);
                            return (
                                <div
                                    key={student.id}
                                    className={`relative rounded-[14px] p-3 shadow-lg ${
                                        insolvable
                                            ? "border-2 border-red-500/60"
                                            : "border"
                                    }`}
                                    style={{
                                        backgroundColor: previewBranding.primaryColor,
                                        borderColor: insolvable ? undefined : previewBranding.secondaryColor,
                                    }}
                                >
                                    {insolvable && (
                                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                                            <span className="text-red-500/80 font-black text-lg uppercase tracking-[0.3em] rotate-[-12deg] select-none">
                                                Insolvable
                                            </span>
                                        </div>
                                    )}
                                    <div
                                        className="rounded-xl px-2 py-2 flex items-center min-h-[52px]"
                                        style={{ backgroundColor: previewBranding.primaryColor }}
                                    >
                                        {previewBranding.logoURL ? (
                                            <div className="w-[20%] min-w-[60px] flex items-center justify-start shrink-0">
                                                <img
                                                    src={previewBranding.logoURL}
                                                    alt=""
                                                    className="max-h-11 w-auto object-contain object-left"
                                                />
                                            </div>
                                        ) : null}
                                        <div className={previewBranding.logoURL ? "flex-1 flex items-center justify-center" : "flex-1 flex items-center justify-center gap-1.5"}>
                                            {previewBranding.logoURL ? null : (
                                                <span className={`flex items-center justify-center gap-1.5 ${previewTextClass}`}>
                                                    <GraduationCap className="w-6 h-6 opacity-90" />
                                                    <p className="text-[10px] uppercase tracking-widest font-black">
                                                        {(employerName || (user as any)?.businessName || "Établissement").toUpperCase()}
                                                    </p>
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="mt-3 flex gap-3">
                                        <div
                                            className="w-[64px] h-[64px] rounded-full overflow-hidden border-2 flex items-center justify-center shrink-0"
                                            style={{
                                                borderColor: previewBranding.secondaryColor,
                                                backgroundColor: `${previewBranding.secondaryColor}20`,
                                            }}
                                        >
                                            {resolveStudentPhoto(student) && !imageFailed[student.id] ? (
                                                <img
                                                    src={resolveStudentPhoto(student)}
                                                    alt=""
                                                    className="w-full h-full object-cover"
                                                    onError={() => setImageFailed((prev) => ({ ...prev, [student.id]: true }))}
                                                />
                                            ) : (
                                                <span
                                                    className="font-black text-xl"
                                                    style={{ color: previewBranding.secondaryColor }}
                                                >
                                                    {(student.name || "?").charAt(0).toUpperCase()}
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex-1 min-w-0">
                                            <p className={`${previewTextClass} font-black text-sm uppercase leading-tight line-clamp-2`}>
                                                {student.name || "Élève"}
                                            </p>
                                            <p
                                                className="font-bold text-xs mt-1"
                                                style={{ color: previewBranding.secondaryColor }}
                                            >
                                                {student.className || "—"}
                                            </p>
                                        </div>

                                        <div className="bg-white p-1.5 rounded-md border border-slate-200 shrink-0">
                                            <QRCodeCanvas
                                                value={student.id}
                                                size={62}
                                                level="H"
                                                includeMargin={false}
                                                ref={(node) => {
                                                    qrCanvasRefs.current[student.id] = node as HTMLCanvasElement | null;
                                                }}
                                            />
                                        </div>
                                    </div>

                                    <div
                                        className="mt-3 border-t pt-1.5 text-center"
                                        style={{ borderColor: `${previewBranding.secondaryColor}40` }}
                                    >
                                        <p className="text-[9px] text-slate-500 uppercase tracking-wider">
                                            Powered by BIZAFLOW
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
            </div>

            <aside className="w-full lg:w-80 shrink-0">
                <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-5 shadow-xl sticky top-6">
                    <div className="flex items-center gap-2 mb-4">
                        <Palette className="text-amber-400 w-5 h-5" />
                        <h2 className="text-white font-black text-lg">Marque de l&apos;école</h2>
                    </div>
                    <p className="text-slate-400 text-xs mb-4">
                        Personnalisez les couleurs et le logo. L&apos;aperçu se met à jour en direct.
                    </p>

                    <div className="space-y-4">
                        <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                Couleur principale
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="color"
                                    value={brandingDraft.primaryColor}
                                    onChange={(e) =>
                                        setBrandingDraft((prev) => ({ ...prev, primaryColor: e.target.value }))
                                    }
                                    className="w-10 h-10 rounded-lg border border-slate-600 cursor-pointer bg-transparent"
                                />
                                <input
                                    type="text"
                                    value={brandingDraft.primaryColor}
                                    onChange={(e) =>
                                        setBrandingDraft((prev) => ({ ...prev, primaryColor: e.target.value || DEFAULT_PRIMARY }))
                                    }
                                    className="flex-1 bg-[#0A192F] border border-slate-600 rounded-lg px-3 py-2 text-white text-sm font-mono"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                Couleur secondaire (accents)
                            </label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="color"
                                    value={brandingDraft.secondaryColor}
                                    onChange={(e) =>
                                        setBrandingDraft((prev) => ({ ...prev, secondaryColor: e.target.value }))
                                    }
                                    className="w-10 h-10 rounded-lg border border-slate-600 cursor-pointer bg-transparent"
                                />
                                <input
                                    type="text"
                                    value={brandingDraft.secondaryColor}
                                    onChange={(e) =>
                                        setBrandingDraft((prev) => ({ ...prev, secondaryColor: e.target.value || DEFAULT_SECONDARY }))
                                    }
                                    className="flex-1 bg-[#0A192F] border border-slate-600 rounded-lg px-3 py-2 text-white text-sm font-mono"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                Logo de l&apos;école
                            </label>
                            <input
                                ref={logoInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleLogoUpload}
                            />
                            {brandingDraft.logoURL ? (
                                <div className="mb-2 rounded-lg overflow-hidden border border-slate-600 bg-[#0A192F] p-2">
                                    <img
                                        src={brandingDraft.logoURL}
                                        alt="Logo"
                                        className="max-h-16 w-full object-contain"
                                    />
                                </div>
                            ) : null}
                            <button
                                type="button"
                                onClick={() => logoInputRef.current?.click()}
                                disabled={logoUploading}
                                className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 border border-amber-500/30 bg-amber-500/10 text-amber-300 font-bold text-sm hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                            >
                                {logoUploadSuccess ? (
                                    <>
                                        <Check className="w-4 h-4 text-emerald-400" />
                                        <span className="text-emerald-400">Enregistré</span>
                                    </>
                                ) : logoUploading ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        Téléchargement…
                                    </>
                                ) : (
                                    <>
                                        <Upload className="w-4 h-4" />
                                        Changer le logo
                                    </>
                                )}
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={saveBranding}
                            disabled={brandingSaving}
                            className="w-full flex items-center justify-center gap-2 rounded-xl py-3 bg-amber-500 hover:bg-amber-600 text-slate-900 font-black text-sm transition-colors disabled:opacity-50"
                        >
                            {brandingSaving ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Save className="w-4 h-4" />
                            )}
                            Enregistrer les changements
                        </button>
                    </div>
                </div>
            </aside>
        </div>
    );
}

