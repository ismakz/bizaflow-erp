"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { db } from "@/lib/firebase";
import {
    collection,
    addDoc,
    serverTimestamp,
    doc,
    getDoc,
    query,
    where,
    onSnapshot,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import {
    buildTeacherPedagogicalScopeKeys,
    getSchoolId,
    isClassScopedTeacher,
    studentInTeacherClassScope,
    type SchoolClassPedagogy,
} from "@/lib/school-logic";
import { useTeacherScope } from "@/hooks/useTeacherScope";
import { useSchoolPedagogyForTeacherScope } from "@/hooks/useSchoolPedagogyForTeacherScope";
import { motion, AnimatePresence } from "framer-motion";
import {
    ScanLine,
    Users,
    Loader2,
    CheckCircle2,
    RefreshCw,
    Sparkles,
    User,
} from "lucide-react";

type AttendanceRow = {
    id: string;
    studentId: string;
    studentName: string;
    className: string;
    photoURL?: string;
    timestamp: Date;
    date: string;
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

export default function PresencePage() {
    const { profile: user } = useAuth();
    const router = useRouter();
    const [attendanceList, setAttendanceList] = useState<AttendanceRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [scanLoading, setScanLoading] = useState(false);
    const [successOverlay, setSuccessOverlay] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
    const [currentCameraIndex, setCurrentCameraIndex] = useState(0);
    const [isScannerActive, setIsScannerActive] = useState(false);
    const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
    const lastScanRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });
    const containerRef = useRef<HTMLDivElement>(null);

    const schoolId = user ? getSchoolId(user) : "";
    const isSchool =
        user?.businessType === "school" ||
        ["admin_ecole", "enseignant", "titulaire", "surveillant"].includes(
            ((user?.role as string) || "").toLowerCase()
        );
    const teacherScoped = isClassScopedTeacher(user);
    const { data: teacherScope, isLoading: teacherScopeLoading } = useTeacherScope(user, teacherScoped);
    const needsSubjectPedagogy =
        teacherScoped && (teacherScope?.assignedSubjects?.length ?? 0) > 0;
    const { data: pedagogyBundle, loading: pedagogyLoading } = useSchoolPedagogyForTeacherScope(
        schoolId,
        teacherScoped
    );
    const pedagogyBlocking = needsSubjectPedagogy && pedagogyLoading;
    const [schoolClasses, setSchoolClasses] = useState<SchoolClassPedagogy[]>([]);

    useEffect(() => {
        if (!user || !schoolId || !isSchool) return;
        const q = query(collection(db, "school_classes"), where("schoolId", "==", schoolId));
        const unsub = onSnapshot(
            q,
            (snap) =>
                setSchoolClasses(
                    snap.docs.map((d) => {
                        const x = d.data() as Record<string, unknown>;
                        return {
                            id: d.id,
                            name: String(x.name ?? ""),
                            level: x.level != null ? String(x.level) : null,
                            structureId: x.structureId != null ? String(x.structureId) : null,
                        };
                    })
                ),
            console.error
        );
        return () => unsub();
    }, [user, schoolId, isSchool]);

    const teacherClassKeys = useMemo(() => {
        if (!teacherScoped || !teacherScope) return null;
        return buildTeacherPedagogicalScopeKeys(
            teacherScope,
            schoolClasses,
            pedagogyBundle.structures,
            pedagogyBundle.structureSubjects,
            pedagogyBundle.subjects
        );
    }, [teacherScoped, teacherScope, schoolClasses, pedagogyBundle]);

    const noTeacherAssignment =
        (teacherScope?.assignedClasses?.length ?? 0) === 0 && (teacherScope?.assignedSubjects?.length ?? 0) === 0;

    const teacherKeysEmpty =
        teacherClassKeys &&
        teacherClassKeys.classNames.size === 0 &&
        teacherClassKeys.classDocIds.size === 0;

    const presenceBlockedForTeacher = useMemo(
        () =>
            teacherScoped &&
            (teacherScopeLoading ||
                pedagogyBlocking ||
                noTeacherAssignment ||
                (!teacherScopeLoading && !pedagogyBlocking && teacherKeysEmpty)),
        [teacherScoped, teacherScopeLoading, pedagogyBlocking, noTeacherAssignment, teacherKeysEmpty]
    );

    const todayStr = useMemo(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }, []);

    const handleScanRef = useRef<(id: string) => Promise<void>>(async () => {});
    handleScanRef.current = async (studentId: string) => {
        setScanLoading(true);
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
            if (teacherScoped) {
                if (
                    teacherScopeLoading ||
                    !teacherClassKeys ||
                    teacherClassKeys.classDocIds.size === 0 ||
                    !studentInTeacherClassScope(data, teacherClassKeys)
                ) {
                    setScanLoading(false);
                    return;
                }
            }
            const dateStr = todayStr;
            await addDoc(collection(db, "attendance"), {
                studentId,
                date: dateStr,
                timestamp: serverTimestamp(),
                schoolId,
                studentName: data.name ?? "",
                className: data.className ?? "",
                photoURL: data.photoURL ?? data.photoUrl ?? null,
            });
            playSuccessBeep();
            setSuccessOverlay(true);
            setTimeout(() => setSuccessOverlay(false), 1200);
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

            const html5Qr = new Html5Qrcode("qr-reader-presence");
            scannerRef.current = html5Qr;

            try {
                await html5Qr.start(
                    cameraId,
                    {
                        fps: 10,
                        qrbox: { width: 220, height: 220 },
                    },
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
        if (!user || !isSchool || !schoolId) return;

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const q = query(
            collection(db, "attendance"),
            where("schoolId", "==", schoolId)
        );
        const unsub = onSnapshot(q, (snap) => {
            const list: AttendanceRow[] = snap.docs
                .map((d) => {
                    const data = d.data() as any;
                    const ts = data.timestamp?.toDate?.() ?? new Date(0);
                    return {
                        id: d.id,
                        studentId: data.studentId ?? "",
                        studentName: data.studentName ?? "",
                        className: data.className ?? "",
                        photoURL: data.photoURL ?? null,
                        timestamp: ts,
                        date: data.date ?? todayStr,
                    };
                })
                .filter(
                    (r) =>
                        r.timestamp >= today &&
                        r.timestamp < tomorrow
                )
                .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
            setAttendanceList(list);
            setLoading(false);
        });
        return () => unsub();
    }, [user, schoolId, isSchool, todayStr]);

    const visibleAttendanceList = useMemo(() => {
        if (!teacherScoped) return attendanceList;
        if (!teacherClassKeys || teacherClassKeys.classDocIds.size === 0) return [];
        return attendanceList.filter((row) =>
            studentInTeacherClassScope({ className: row.className }, teacherClassKeys)
        );
    }, [attendanceList, teacherScoped, teacherClassKeys]);

    useEffect(() => {
        if (!user || !isSchool || presenceBlockedForTeacher) return;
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
    }, [user, isSchool, presenceBlockedForTeacher, startScanner]);

    if (!user) return null;
    if (!isSchool) {
        router.replace("/dashboard");
        return null;
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Header */}
            <div className="flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black flex items-center gap-2">
                    <span>Dashboard</span>
                    <span className="opacity-50">/</span>
                    <span className="text-amber-400">Présence</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-3">
                    <Sparkles className="text-amber-500" />
                    Pointage quotidien
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                    Scannez le QR code de l&apos;élève pour enregistrer sa présence
                </p>
            </div>

            {presenceBlockedForTeacher && (
                <div className="bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm font-bold rounded-2xl p-4">
                    {teacherScopeLoading
                        ? "Chargement de votre affectation…"
                        : pedagogyBlocking
                          ? "Chargement du programme pédagogique…"
                          : noTeacherAssignment
                            ? "Aucune classe ni matière assignée : le pointage est désactivé."
                            : "Aucune classe ne correspond à votre affectation (classes ou matières)."}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                {/* Left: Scanner */}
                <div className="lg:col-span-2">
                    <div
                        className={`bg-[#112240]/70 backdrop-blur border rounded-2xl p-6 shadow-xl transition-all duration-300 ${
                            isScannerActive
                                ? "border-amber-500/40 shadow-[0_0_28px_rgba(245,158,11,0.15)]"
                                : "border-blue-900/20"
                        }`}
                    >
                        <h2 className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-1">
                            Caméra
                        </h2>
                        <p className="text-white font-black text-lg mb-4 flex items-center gap-2">
                            <ScanLine className="text-amber-400 w-5 h-5" />
                            Scanner QR Code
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
                                    id="qr-reader-presence"
                                    className="w-full min-h-[280px] [&>div]:!bg-transparent [&_video]:rounded-xl"
                                />
                                {scanLoading && (
                                    <div className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-sm flex items-center justify-center z-10">
                                        <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
                                    </div>
                                )}
                                <AnimatePresence>
                                    {successOverlay && (
                                        <motion.div
                                            initial={{ opacity: 0, scale: 0.8 }}
                                            animate={{ opacity: 1, scale: 1 }}
                                            exit={{ opacity: 0, scale: 1.1 }}
                                            transition={{ duration: 0.2 }}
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
                                className="mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#0A192F] border border-amber-500/30 text-amber-400 hover:bg-amber-500/10 transition-all font-black text-xs uppercase tracking-widest disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <RefreshCw className="w-5 h-5" />
                                Changer de caméra
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right: Pointage du jour */}
                <div className="lg:col-span-3">
                    <div className="bg-[#112240]/70 backdrop-blur border border-blue-900/20 rounded-2xl p-6 shadow-xl h-full flex flex-col">
                        <h2 className="text-[10px] uppercase tracking-[0.28em] text-slate-500 font-black mb-1">
                            Live
                        </h2>
                        <p className="text-white font-black text-lg mb-4 flex items-center gap-2">
                            <Users className="text-amber-400 w-5 h-5" />
                            Pointage du jour
                        </p>

                        <div className="flex-1 overflow-hidden flex flex-col min-h-[320px]">
                            {loading ? (
                                <div className="flex items-center justify-center flex-1 text-slate-400">
                                    <Loader2 className="w-8 h-8 animate-spin" />
                                </div>
                            ) : visibleAttendanceList.length === 0 ? (
                                <div className="flex flex-col items-center justify-center flex-1 text-slate-500">
                                    <User className="w-14 h-14 mb-3 opacity-50" />
                                    <p className="font-black uppercase tracking-widest text-xs">
                                        Aucun pointage aujourd&apos;hui
                                    </p>
                                    <p className="text-[10px] mt-1">
                                        Scannez un QR code pour commencer
                                    </p>
                                </div>
                            ) : (
                                <ul className="space-y-0 overflow-y-auto pr-1">
                                    {visibleAttendanceList.map((row) => (
                                        <li
                                            key={row.id}
                                            className="flex items-center gap-4 py-3 px-3 rounded-xl hover:bg-white/5 border-b border-blue-900/10 last:border-0 transition-colors"
                                        >
                                            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-500/30 to-orange-600/20 border border-amber-500/20 flex items-center justify-center flex-shrink-0 overflow-hidden">
                                                {row.photoURL ? (
                                                    <img
                                                        src={row.photoURL}
                                                        alt=""
                                                        className="w-full h-full object-cover"
                                                    />
                                                ) : (
                                                    <span className="text-white font-black text-lg">
                                                        {(row.studentName || "?").charAt(0).toUpperCase()}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="font-black text-white truncate">
                                                    {row.studentName || "—"}
                                                </p>
                                                <p className="text-[10px] text-slate-500 uppercase tracking-widest">
                                                    {row.className || "—"}
                                                </p>
                                            </div>
                                            <div className="text-right flex-shrink-0">
                                                <p className="text-[11px] font-black text-amber-400">
                                                    {row.timestamp.toLocaleTimeString("fr-FR", {
                                                        hour: "2-digit",
                                                        minute: "2-digit",
                                                        second: "2-digit",
                                                    })}
                                                </p>
                                                <p className="text-[9px] text-slate-500 uppercase">
                                                    Heure d&apos;arrivée
                                                </p>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <style jsx global>{`
                #qr-reader-presence {
                    border: none !important;
                    background: transparent !important;
                }
                #qr-reader-presence__scan_region {
                    background: transparent !important;
                }
                #qr-reader-presence video {
                    border-radius: 1rem;
                }
                #qr-reader-presence__dashboard_section_csr {
                    display: none;
                }
            `}</style>
        </div>
    );
}
