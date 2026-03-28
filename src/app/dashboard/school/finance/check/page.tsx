"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { ScanLine, Loader2, RefreshCw, DollarSign, Wallet, ArrowLeft } from "lucide-react";

type ResultState = "idle" | "loading" | "paid" | "debt";

type FinanceResult = {
    studentId: string;
    name: string;
    className?: string;
    photoURL?: string;
    totalFees: number;
    totalPaid: number;
    remaining: number;
};

function playCashRegisterSound() {
    try {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const playTone = (freq: number, start: number, duration: number, gain = 0.2) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.connect(g);
            g.connect(ctx.destination);
            osc.frequency.value = freq;
            osc.type = "sine";
            g.gain.setValueAtTime(gain, start);
            g.gain.exponentialRampToValueAtTime(0.01, start + duration);
            osc.start(start);
            osc.stop(start + duration);
        };
        playTone(880, 0, 0.08);
        playTone(1100, 0.06, 0.08);
        playTone(1320, 0.12, 0.12);
    } catch {
        // ignore
    }
}

function playLowBuzzSound() {
    try {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.connect(g);
        g.connect(ctx.destination);
        osc.frequency.value = 120;
        osc.type = "sawtooth";
        g.gain.setValueAtTime(0.12, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.4);
    } catch {
        // ignore
    }
}

export default function FinanceCheckPage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [resultState, setResultState] = useState<ResultState>("idle");
    const [result, setResult] = useState<FinanceResult | null>(null);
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

    const handleScan = useRef<(id: string) => Promise<void>>(async () => {});
    handleScan.current = async (studentId: string) => {
        setResultState("loading");
        setResult(null);
        try {
            const studentRef = doc(db, "students", studentId);
            const studentSnap = await getDoc(studentRef);
            if (!studentSnap.exists()) {
                setResultState("idle");
                return;
            }
            const data = studentSnap.data() as any;
            if (data.schoolId !== schoolId) {
                setResultState("idle");
                return;
            }

            const totalFees = Number(data.totalFees) ?? 0;
            let totalPaid = 0;

            try {
                const paymentsSnap = await getDocs(
                    collection(db, "students", studentId, "payments")
                );
                if (!paymentsSnap.empty) {
                    totalPaid = paymentsSnap.docs.reduce(
                        (sum, d) => sum + Number((d.data() as any).amount ?? 0),
                        0
                    );
                }
            } catch {
                // no payments subcollection
            }

            if (totalPaid === 0) {
                try {
                    const txSnap = await getDocs(
                        query(
                            collection(db, "school_transactions"),
                            where("schoolId", "==", schoolId),
                            where("studentId", "==", studentId)
                        )
                    );
                    totalPaid = txSnap.docs.reduce(
                        (sum, d) => sum + Number((d.data() as any).amount ?? 0),
                        0
                    );
                } catch {
                    // fallback to denormalized field
                }
                if (totalPaid === 0) {
                    totalPaid = Number(data.amountPaid ?? 0);
                }
            }

            const remaining = Math.max(0, totalFees - totalPaid);
            const financeResult: FinanceResult = {
                studentId,
                name: data.name ?? "Élève",
                className: data.className,
                photoURL: data.photoURL ?? data.photoUrl,
                totalFees,
                totalPaid,
                remaining,
            };
            setResult(financeResult);

            if (remaining <= 0) {
                setResultState("paid");
                playCashRegisterSound();
            } else {
                setResultState("debt");
                playLowBuzzSound();
            }
        } catch (e) {
            console.error(e);
            setResultState("idle");
        }
    };

    const startScanner = useCallback(async (cameraIndex: number) => {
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

        const html5Qr = new Html5Qrcode("qr-reader-finance-check");
        scannerRef.current = html5Qr;

        try {
            await html5Qr.start(
                cameraId,
                { fps: 10, qrbox: { width: 260, height: 260 } },
                (decodedText) => {
                    const now = Date.now();
                    if (
                        decodedText === lastScanRef.current.id &&
                        now - lastScanRef.current.time < 3000
                    ) {
                        return;
                    }
                    lastScanRef.current = { id: decodedText, time: now };
                    handleScan.current(decodedText);
                },
                () => {}
            );
            setIsScannerActive(true);
        } catch (e: any) {
            setCameraError(e?.message || "Impossible de démarrer la caméra.");
            setIsScannerActive(false);
        }
    }, [schoolId]);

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
        <div className="min-h-screen bg-[#0A192F] text-white flex flex-col">
            <header className="shrink-0 border-b border-amber-500/20 bg-[#0A192F]/90 backdrop-blur px-4 py-3 flex items-center justify-between gap-4">
                <Link
                    href="/dashboard/school"
                    className="flex items-center gap-2 text-amber-400 hover:text-amber-300 font-bold text-sm uppercase tracking-widest transition-colors"
                >
                    <ArrowLeft className="w-5 h-5" />
                    Retour
                </Link>
                <h1 className="text-lg font-black text-white uppercase tracking-tight flex items-center gap-2">
                    <DollarSign className="text-amber-500 w-6 h-6" />
                    Contrôle financier
                </h1>
                <div className="w-20" />
            </header>

            <div className="flex-1 flex flex-col lg:flex-row min-h-0">
                {/* Full-screen scanner - left */}
                <div className="flex-1 flex flex-col min-h-[320px] lg:min-h-0 p-4 lg:p-6 border-b lg:border-b-0 lg:border-r border-amber-500/20">
                    <p className="text-amber-400/90 font-black text-sm uppercase tracking-widest mb-4 flex items-center gap-2">
                        <ScanLine className="w-5 h-5" />
                        Scannez la carte élève
                    </p>
                    <div ref={containerRef} className="relative flex-1 flex flex-col min-h-0 rounded-2xl overflow-hidden bg-[#112240] border-2 border-amber-500/30 shadow-[0_0_24px_rgba(245,158,11,0.1)]">
                        <div
                            id="qr-reader-finance-check"
                            className="w-full flex-1 min-h-[280px] [&>div]:!bg-transparent [&_video]:rounded-xl [&_video]:object-cover"
                        />
                        {resultState === "loading" && (
                            <div className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-sm flex items-center justify-center z-10 rounded-2xl">
                                <Loader2 className="w-12 h-12 animate-spin text-amber-400" />
                            </div>
                        )}
                        {cameraError && (
                            <p className="p-4 text-red-400 text-sm font-bold">{cameraError}</p>
                        )}
                        <button
                            type="button"
                            onClick={switchCamera}
                            disabled={cameras.length <= 1}
                            className="m-4 flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 transition-all font-black text-xs uppercase tracking-widest disabled:opacity-50"
                        >
                            <RefreshCw className="w-5 h-5" />
                            Changer de caméra
                        </button>
                    </div>
                </div>

                {/* Result card - right */}
                <div className="w-full lg:w-[420px] shrink-0 flex flex-col bg-[#112240] border-t lg:border-t-0 border-amber-500/20 p-6">
                    <p className="text-amber-400/90 font-black text-sm uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Wallet className="w-5 h-5" />
                        Résultat
                    </p>

                    {resultState === "idle" && (
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 py-12">
                            <DollarSign className="w-20 h-20 mb-4 opacity-50" />
                            <p className="text-sm font-bold text-center">
                                Scannez une carte pour afficher le statut de paiement.
                            </p>
                        </div>
                    )}

                    <AnimatePresence mode="wait">
                        {resultState === "paid" && result && (
                            <motion.div
                                key="paid"
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0 }}
                                className="flex-1 flex flex-col"
                            >
                                <div className="rounded-2xl border-2 border-emerald-500/50 bg-emerald-500/10 p-6 shadow-[0_0_32px_rgba(16,185,129,0.15)]">
                                    <div className="text-center mb-6">
                                        <div className="inline-block px-8 py-4 rounded-2xl bg-emerald-500 text-white font-black text-2xl uppercase tracking-[0.2em] shadow-lg">
                                            EN RÈGLE
                                        </div>
                                    </div>
                                    <p className="text-center text-slate-300 font-bold text-lg mb-1">
                                        Solde: 0$
                                    </p>
                                    <div className="flex items-center justify-center gap-4 mt-6 pt-6 border-t border-emerald-500/20">
                                        <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-amber-500/40 bg-amber-500/10 flex items-center justify-center shrink-0">
                                            {result.photoURL ? (
                                                <img
                                                    src={result.photoURL}
                                                    alt=""
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <span className="text-2xl font-black text-amber-600">
                                                    {(result.name || "?").charAt(0).toUpperCase()}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-left min-w-0">
                                            <p className="font-black text-white uppercase truncate">
                                                {result.name}
                                            </p>
                                            <p className="text-slate-400 text-sm uppercase">
                                                {result.className || "—"}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        )}

                        {resultState === "debt" && result && (
                            <motion.div
                                key="debt"
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0 }}
                                className="flex-1 flex flex-col"
                            >
                                <div className="rounded-2xl border-2 border-red-500/50 bg-red-500/10 p-6 shadow-[0_0_32px_rgba(239,68,68,0.15)]">
                                    <div className="text-center mb-6">
                                        <div className="inline-block px-8 py-4 rounded-2xl bg-red-500 text-white font-black text-2xl uppercase tracking-[0.2em] shadow-lg finance-check-flash">
                                            INSOLVABLE
                                        </div>
                                    </div>
                                    <p className="text-center text-red-200 font-bold text-lg mb-1">
                                        Reste à payer: {result.remaining}$
                                    </p>
                                    <div className="flex items-center justify-center gap-4 mt-6 pt-6 border-t border-red-500/20">
                                        <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-amber-500/40 bg-amber-500/10 flex items-center justify-center shrink-0">
                                            {result.photoURL ? (
                                                <img
                                                    src={result.photoURL}
                                                    alt=""
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <span className="text-2xl font-black text-amber-600">
                                                    {(result.name || "?").charAt(0).toUpperCase()}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-left min-w-0">
                                            <p className="font-black text-white uppercase truncate">
                                                {result.name}
                                            </p>
                                            <p className="text-slate-400 text-sm uppercase">
                                                {result.className || "—"}
                                            </p>
                                        </div>
                                    </div>
                                    <Link
                                        href={`/dashboard/school/frais-scolaires?studentId=${result.studentId}`}
                                        className="mt-6 w-full flex items-center justify-center gap-2 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest transition-all"
                                    >
                                        <Wallet className="w-5 h-5" />
                                        Encaisser
                                    </Link>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>

            <style jsx global>{`
                #qr-reader-finance-check {
                    border: none !important;
                    background: transparent !important;
                }
                #qr-reader-finance-check__scan_region {
                    background: transparent !important;
                }
                #qr-reader-finance-check video {
                    border-radius: 1rem;
                }
                #qr-reader-finance-check__dashboard_section_csr {
                    display: none;
                }
                @keyframes finance-check-flash {
                    0%, 100% { opacity: 1; box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6); }
                    50% { opacity: 0.9; box-shadow: 0 0 24px 8px rgba(239, 68, 68, 0.4); }
                }
                .finance-check-flash {
                    animation: finance-check-flash 1s ease-in-out infinite;
                }
            `}</style>
        </div>
    );
}
