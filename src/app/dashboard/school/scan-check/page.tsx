"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    addDoc,
    serverTimestamp,
    doc,
    getDoc,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
    ScanLine,
    Loader2,
    CheckCircle2,
    RefreshCw,
    Sparkles,
    DollarSign,
    UserCheck,
    Wallet,
} from "lucide-react";

type Mode = "pointage" | "finance";
type FinanceStudent = {
    id: string;
    name: string;
    className?: string;
    photoURL?: string;
    amountRemaining: number;
    amountPaid: number;
    totalFees: number;
};

function playSuccessBeep() {
    try {
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        oscillator.frequency.value = 800;
        oscillator.type = "sine";
        gainNode.gain.setValueAtTime(0.15, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.15);
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.15);
    } catch {
        // ignore
    }
}

export default function ScanCheckPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [mode, setMode] = useState<Mode>("pointage");
    const [scanLoading, setScanLoading] = useState(false);
    const [successOverlay, setSuccessOverlay] = useState(false);
    const [financeCard, setFinanceCard] = useState<FinanceStudent | null>(null);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
    const [currentCameraIndex, setCurrentCameraIndex] = useState(0);
    const [isScannerActive, setIsScannerActive] = useState(false);
    const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
    const lastScanRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });
    const containerRef = useRef<HTMLDivElement>(null);

    const schoolId = (user as any)?.schoolId || user?.uid;
    const isSchool =
        user?.businessType === "school" ||
        ["admin_ecole", "enseignant", "titulaire", "surveillant", "comptable", "secrétaire"].includes(
            ((user?.role as string) || "").toLowerCase()
        );

    const todayStr = useMemo(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }, []);

    const handleScanRef = useRef<(id: string) => Promise<void>>(async () => {});
    handleScanRef.current = async (studentId: string) => {
        setScanLoading(true);
        setFinanceCard(null);
        try {
            const studentRef = doc(db, "students", studentId);
            const studentSnap = await getDoc(studentRef);
            if (!studentSnap.exists()) {
                setScanLoading(false);
                return;
            }
            const data = studentSnap.data() as any;
            if (data.schoolId !== schoolId) {
                setScanLoading(false);
                return;
            }

            if (mode === "pointage") {
                await addDoc(collection(db, "attendance"), {
                    studentId,
                    date: todayStr,
                    timestamp: serverTimestamp(),
                    schoolId,
                    studentName: data.name ?? "",
                    className: data.className ?? "",
                    photoURL: data.photoURL ?? data.photoUrl ?? null,
                });
                playSuccessBeep();
                setSuccessOverlay(true);
                setTimeout(() => setSuccessOverlay(false), 1200);
            } else {
                const remaining = Number(data.amountRemaining ?? data.detteRestante ?? 0);
                const paid = Number(data.amountPaid ?? 0);
                const total = Number(data.totalFees ?? 0);
                setFinanceCard({
                    id: studentId,
                    name: data.name ?? "Élève",
                    className: data.className,
                    photoURL: data.photoURL ?? data.photoUrl,
                    amountRemaining: remaining,
                    amountPaid: paid,
                    totalFees: total,
                });
            }
        } catch (e) {
            console.error(e);
        } finally {
            setScanLoading(false);
        }
    };

    const startScanner = useCallback(
        async (cameraIndex: number) => {
            if (!containerRef.current) return;
            const { Html5Qrcode } = await import("html5-qrcode");
            const devices = await Html5Qrcode.getCameras();
            if (!devices?.length) {
                setCameraError("Aucune caméra détectée.");
                return;
            }
            setCameras(devices);
            setCameraError(null);
            const cameraId = devices[cameraIndex % devices.length].id;

            if (scannerRef.current) {
                try {
                    await scannerRef.current.stop();
                } catch {
                    // ignore
                }
                scannerRef.current.clear();
                scannerRef.current = null;
            }

            const html5Qr = new Html5Qrcode("qr-reader-scan-check");
            scannerRef.current = html5Qr;

            try {
                await html5Qr.start(
                    cameraId,
                    { fps: 10, qrbox: { width: 220, height: 220 } },
                    (decodedText) => {
                        const now = Date.now();
                        if (
                            decodedText === lastScanRef.current.id &&
                            now - lastScanRef.current.time < 3000
                        ) {
                            return;
                        }
                        lastScanRef.current = { id: decodedText, time: now };
                        handleScanRef.current(decodedText);
                    },
                    () => {}
                );
                setIsScannerActive(true);
            } catch (e: any) {
                setCameraError(e?.message || "Impossible de démarrer la caméra.");
                setIsScannerActive(false);
            }
        },
        [schoolId, todayStr]
    );

    const switchCamera = () => {
        if (cameras.length <= 1) return;
        const next = (currentCameraIndex + 1) % cameras.length;
        setCurrentCameraIndex(next);
        startScanner(next);
    };

    useEffect(() => {
        if (!user || !isSchool) return;
        startScanner(0);
        return () => {
            if (scannerRef.current) {
                scannerRef.current
                    .stop()
                    .then(() => scannerRef.current?.clear())
                    .catch(() => {});
                scannerRef.current = null;
            }
            setIsScannerActive(false);
        };
    }, [user, isSchool]);

    if (!user) return null;
    if (!isSchool) {
        router.replace("/dashboard");
        return null;
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                    <span>Dashboard</span>
                    <span className="opacity-50">/</span>
                    <span className="text-amber-400">Scan & Contrôle</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Sparkles className="text-amber-500" />
                    Scan Pointage / Finance
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Scannez une carte élève : pointage ou vérification des paiements
                </p>
            </div>

            {/* Large mode toggle */}
            <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-2 shadow-xl">
                <div className="flex rounded-xl bg-[#0A192F]/80 border border-blue-900/30 overflow-hidden">
                    <button
                        type="button"
                        onClick={() => { setMode("pointage"); setFinanceCard(null); }}
                        className={`flex-1 flex items-center justify-center gap-3 py-4 px-6 font-black text-sm uppercase tracking-widest transition-all ${
                            mode === "pointage"
                                ? "bg-teal-500/25 text-teal-300 border border-teal-500/40 shadow-inner"
                                : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
                        }`}
                    >
                        <UserCheck className="w-6 h-6" />
                        MODE POINTAGE
                    </button>
                    <button
                        type="button"
                        onClick={() => { setMode("finance"); setFinanceCard(null); }}
                        className={`flex-1 flex items-center justify-center gap-3 py-4 px-6 font-black text-sm uppercase tracking-widest transition-all ${
                            mode === "finance"
                                ? "bg-amber-500/25 text-amber-300 border border-amber-500/40 shadow-inner"
                                : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
                        }`}
                    >
                        <DollarSign className="w-6 h-6" />
                        MODE FINANCE
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                {/* Scanner */}
                <div className="lg:col-span-2">
                    <div
                        className={`bg-[#112240]/70 backdrop-blur border rounded-2xl p-6 shadow-xl transition-all duration-300 ${
                            isScannerActive
                                ? "border-amber-500/40 shadow-[0_0_28px_rgba(245,158,11,0.15)]"
                                : "border-blue-900/20"
                        }`}
                    >
                        <p className="text-white font-black text-lg mb-4 flex items-center gap-2">
                            <ScanLine className="text-amber-400 w-5 h-5" />
                            {mode === "pointage" ? "Scanner = Présent" : "Scanner = Vérif. paiement"}
                        </p>
                        <div ref={containerRef} className="relative">
                            <div
                                className={`relative rounded-2xl overflow-hidden bg-[#0A192F] transition-all duration-300 ${
                                    isScannerActive
                                        ? "ring-2 ring-amber-400/60 shadow-[0_0_24px_rgba(245,158,11,0.2)]"
                                        : "ring-2 ring-blue-900/30"
                                }`}
                            >
                                <div
                                    id="qr-reader-scan-check"
                                    className="w-full min-h-[280px] [&>div]:!bg-transparent [&_video]:rounded-xl"
                                />
                                {scanLoading && (
                                    <div className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-sm flex items-center justify-center z-10">
                                        <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
                                    </div>
                                )}
                                <AnimatePresence>
                                    {successOverlay && mode === "pointage" && (
                                        <motion.div
                                            initial={{ opacity: 0, scale: 0.8 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, scale: 1.1 }}
                                            className="absolute inset-0 flex items-center justify-center z-20 bg-emerald-500/20 rounded-2xl"
                                        >
                                            <motion.div
                                                initial={{ scale: 0 }}
                                                animate={{ scale: 1 }}
                                                transition={{ type: "spring", stiffness: 400, damping: 20 }}
                                                className="w-24 h-24 rounded-full bg-emerald-500/90 flex items-center justify-center shadow-[0_0_40px_rgba(16,185,129,0.5)]"
                                            >
                                                <CheckCircle2 className="w-14 h-14 text-white" />
                                            </motion.div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                            {cameraError && (
                                <p className="text-red-400 text-xs mt-2 font-bold">{cameraError}</p>
                            )}
                            <button
                                type="button"
                                onClick={switchCamera}
                                disabled={cameras.length <= 1}
                                className="mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#0A192F] border border-amber-500/30 text-amber-400 hover:bg-amber-500/10 transition-all font-black text-xs uppercase tracking-widest disabled:opacity-50"
                            >
                                <RefreshCw className="w-5 h-5" />
                                Changer de caméra
                            </button>
                        </div>
                    </div>
                </div>

                {/* Result: Finance card or placeholder */}
                <div className="lg:col-span-3">
                    <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-6 shadow-xl min-h-[320px] flex flex-col">
                        <p className="text-white font-black text-lg mb-4 flex items-center gap-2">
                            <Wallet className="text-amber-400 w-5 h-5" />
                            {mode === "pointage" ? "Résultat pointage" : "Fiche finance"}
                        </p>

                        {mode === "pointage" && (
                            <div className="flex-1 flex items-center justify-center text-slate-500">
                                <p className="text-sm">Scannez une carte pour enregistrer la présence.</p>
                            </div>
                        )}

                        {mode === "finance" && !financeCard && (
                            <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
                                <DollarSign className="w-14 h-14 mb-3 opacity-50" />
                                <p className="text-sm font-bold">Scannez une carte pour afficher le solde</p>
                            </div>
                        )}

                        {mode === "finance" && financeCard && (
                            <motion.div
                                initial={{ opacity: 0, y: 12 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="flex-1"
                            >
                                <div
                                    className={`rounded-2xl border-2 overflow-hidden ${
                                        financeCard.amountRemaining <= 0
                                            ? "bg-emerald-500/10 border-emerald-500/40"
                                            : "bg-red-500/10 border-red-500/40"
                                    }`}
                                >
                                    <div className="p-6 flex flex-col sm:flex-row gap-6">
                                        <div className="flex-shrink-0 flex justify-center sm:justify-start">
                                            <div className="w-28 h-28 rounded-2xl overflow-hidden border-2 border-amber-500/30 bg-amber-500/10 flex items-center justify-center">
                                                {financeCard.photoURL ? (
                                                    <img
                                                        src={financeCard.photoURL}
                                                        alt=""
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <span className="text-3xl font-black text-amber-600">
                                                        {(financeCard.name || "?").charAt(0).toUpperCase()}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="text-xl font-black text-white uppercase tracking-tight">
                                                {financeCard.name}
                                            </h3>
                                            <p className="text-slate-400 text-sm mt-1 uppercase tracking-widest">
                                                {financeCard.className || "—"}
                                            </p>
                                            <div className="mt-4">
                                                {financeCard.amountRemaining <= 0 ? (
                                                    <div className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-500/20 border border-emerald-500/30">
                                                        <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                                                        <span className="font-black text-emerald-300 uppercase tracking-widest">
                                                            Tout est payé
                                                        </span>
                                                    </div>
                                                ) : (
                                                    <div className="inline-flex flex-col gap-1">
                                                        <span className="text-[10px] font-black text-red-300 uppercase tracking-widest">
                                                            Montant restant dû
                                                        </span>
                                                        <span className="text-3xl font-black text-red-400">
                                                            {financeCard.amountRemaining} $
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                            <Link
                                                href={`/dashboard/school/frais-scolaires?studentId=${financeCard.id}`}
                                                className="mt-5 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-xs uppercase tracking-widest transition-all shadow-lg shadow-amber-500/20"
                                            >
                                                <Wallet className="w-4 h-4" />
                                                Encaisser
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </div>
                </div>
            </div>

            <style jsx global>{`
                #qr-reader-scan-check {
                    border: none !important;
                    background: transparent !important;
                }
                #qr-reader-scan-check__scan_region {
                    background: transparent !important;
                }
                #qr-reader-scan-check video {
                    border-radius: 1rem;
                }
                #qr-reader-scan-check__dashboard_section_csr {
                    display: none;
                }
            `}</style>
        </div>
    );
}
