"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { db } from "@/lib/firebase";
import {
    addDoc,
    collection,
    getDocs,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    where,
} from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import {
    canAccessSchoolModule,
    canScanTeacherPresence,
    canViewTeacherPresenceHistory,
    getSchoolId,
    isClassScopedTeacher,
    schoolYearLabelRdc,
} from "@/lib/school-logic";
import { QRCodeSVG } from "qrcode.react";
import { motion, AnimatePresence } from "framer-motion";
import {
    CalendarClock,
    CheckCircle2,
    ClipboardList,
    History,
    Loader2,
    LogIn,
    LogOut,
    PlayCircle,
    QrCode,
    RefreshCw,
    ScanLine,
    StopCircle,
    UserCheck,
} from "lucide-react";
import Link from "next/link";

// ─── Types ───────────────────────────────────────────────────────────────────

type EventType = "arrival" | "departure" | "course_start" | "course_end";

type TeacherPresenceRecord = {
    id: string;
    schoolId: string;
    teacherId: string;
    teacherName: string;
    date: string;
    eventType: EventType;
    timestamp: Date;
    slotId?: string;
    className?: string;
    subjectLabel?: string;
    startTime?: string;
    endTime?: string;
};

type TodaySlot = {
    id: string;
    classId: string;
    className?: string;
    subjectLabel?: string;
    startTime: string;
    endTime: string;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayDateStr(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** JS getDay() → our timetable dayOfWeek (1=Mon … 6=Sat, 7=Sun) */
function todayDayOfWeek(): number {
    const js = new Date().getDay();
    return js === 0 ? 7 : js;
}

function formatTime(d: Date): string {
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatDateTime(d: Date): string {
    return d.toLocaleDateString("fr-FR") + " " + formatTime(d);
}

const EVENT_LABELS: Record<EventType, { label: string; color: string; Icon: any }> = {
    arrival:      { label: "Arrivée",      color: "text-green-400",  Icon: LogIn       },
    departure:    { label: "Départ",       color: "text-red-400",    Icon: LogOut      },
    course_start: { label: "Début cours",  color: "text-amber-400",  Icon: PlayCircle  },
    course_end:   { label: "Fin cours",    color: "text-blue-400",   Icon: StopCircle  },
};

function playBeep() {
    try {
        const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.15);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.15);
    } catch { /* ignore */ }
}

const QR_PREFIX = "TEACHER_PRESENCE";

// ─── Main Component ───────────────────────────────────────────────────────────

export default function TeacherPresencePage() {
    const { profile: user } = useAuth();
    const schoolId = user ? getSchoolId(user) : "";
    const roleLC = (user?.role || "").toLowerCase();

    const isTeacher = ["enseignant", "titulaire", "coordinateur", "préfet des études"].includes(roleLC);
    const canScan = canScanTeacherPresence(user);
    const canHistory = canViewTeacherPresenceHistory(user);
    const isAdminEcole = roleLC === "admin_ecole" || roleLC === "admin ecole";

    // Default tab per role
    const defaultTab = canScan ? "scanner" : "qr";
    const [tab, setTab] = useState<"qr" | "courses" | "history" | "scanner">(defaultTab);

    const schoolYear = useMemo(() => schoolYearLabelRdc(), []);
    const today = useMemo(() => todayDateStr(), []);
    const todayDay = useMemo(() => todayDayOfWeek(), []);

    // ── Teacher: today's timetable slots ─────────────────────────────────────
    const [todaySlots, setTodaySlots] = useState<TodaySlot[]>([]);
    const [slotsLoading, setSlotsLoading] = useState(false);

    useEffect(() => {
        if (!user?.uid || !schoolId || !isTeacher) return;
        setSlotsLoading(true);
        const q = query(
            collection(db, "school_timetable_slots"),
            where("schoolId", "==", schoolId),
            where("teacherId", "==", user.uid),
            where("dayOfWeek", "==", todayDay),
            where("schoolYear", "==", schoolYear)
        );
        const unsub = onSnapshot(q, (snap) => {
            const list: TodaySlot[] = snap.docs.map((d) => {
                const x = d.data() as Record<string, unknown>;
                return {
                    id: d.id,
                    classId: String(x.classId ?? ""),
                    className: x.className ? String(x.className) : undefined,
                    subjectLabel: x.subjectLabel ? String(x.subjectLabel) : undefined,
                    startTime: String(x.startTime ?? ""),
                    endTime: String(x.endTime ?? ""),
                };
            });
            list.sort((a, b) => a.startTime.localeCompare(b.startTime));
            setTodaySlots(list);
            setSlotsLoading(false);
        }, (e) => { console.error(e); setSlotsLoading(false); });
        return () => unsub();
    }, [user?.uid, schoolId, isTeacher, todayDay, schoolYear]);

    // ── Teacher/Responsable: presence records ────────────────────────────────
    const [records, setRecords] = useState<TeacherPresenceRecord[]>([]);
    const [recordsLoading, setRecordsLoading] = useState(true);

    useEffect(() => {
        if (!user?.uid || !schoolId) return;
        setRecordsLoading(true);
        const constraints: Parameters<typeof query>[1][] = [
            where("schoolId", "==", schoolId),
        ];
        if (!canHistory) {
            constraints.push(where("teacherId", "==", user.uid));
        }
        const q = query(
            collection(db, "teacher_presence"),
            ...constraints,
            orderBy("timestamp", "desc")
        );
        const unsub = onSnapshot(q, (snap) => {
            setRecords(snap.docs.map((d) => {
                const x = d.data() as Record<string, unknown>;
                return {
                    id: d.id,
                    schoolId: String(x.schoolId ?? ""),
                    teacherId: String(x.teacherId ?? ""),
                    teacherName: String(x.teacherName ?? ""),
                    date: String(x.date ?? ""),
                    eventType: String(x.eventType ?? "arrival") as EventType,
                    timestamp: (x.timestamp as any)?.toDate?.() ?? new Date(0),
                    slotId: x.slotId ? String(x.slotId) : undefined,
                    className: x.className ? String(x.className) : undefined,
                    subjectLabel: x.subjectLabel ? String(x.subjectLabel) : undefined,
                    startTime: x.startTime ? String(x.startTime) : undefined,
                    endTime: x.endTime ? String(x.endTime) : undefined,
                };
            }));
            setRecordsLoading(false);
        }, (e) => { console.error(e); setRecordsLoading(false); });
        return () => unsub();
    }, [user?.uid, schoolId, canHistory]);

    // ── Teacher: today's records by slotId ───────────────────────────────────
    const todayRecordsBySlot = useMemo(() => {
        const myToday = records.filter((r) => r.teacherId === user?.uid && r.date === today);
        const map: Record<string, { started: boolean; ended: boolean }> = {};
        for (const r of myToday) {
            if (!r.slotId) continue;
            if (!map[r.slotId]) map[r.slotId] = { started: false, ended: false };
            if (r.eventType === "course_start") map[r.slotId].started = true;
            if (r.eventType === "course_end") map[r.slotId].ended = true;
        }
        return map;
    }, [records, user?.uid, today]);

    const [actionLoading, setActionLoading] = useState<string | null>(null);

    const recordCourseEvent = useCallback(async (slot: TodaySlot, eventType: "course_start" | "course_end") => {
        if (!user?.uid || !schoolId) return;
        setActionLoading(`${slot.id}-${eventType}`);
        try {
            await addDoc(collection(db, "teacher_presence"), {
                schoolId,
                teacherId: user.uid,
                teacherName: user.name || user.email || user.uid,
                date: today,
                eventType,
                slotId: slot.id,
                classId: slot.classId,
                className: slot.className || "",
                subjectLabel: slot.subjectLabel || "",
                startTime: slot.startTime,
                endTime: slot.endTime,
                timestamp: serverTimestamp(),
            });
        } catch (e) { console.error(e); alert("Erreur d'enregistrement"); }
        finally { setActionLoading(null); }
    }, [user, schoolId, today]);

    // ── QR Scanner (responsable) ──────────────────────────────────────────────
    const [isScannerActive, setIsScannerActive] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
    const [currentCameraIndex, setCurrentCameraIndex] = useState(0);
    const [scanFeedback, setScanFeedback] = useState<{ name: string; event: string } | null>(null);
    const scannerRef = useRef<import("html5-qrcode").Html5Qrcode | null>(null);
    const lastScanRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });

    const handleTeacherScan = useCallback(async (qrContent: string) => {
        if (!qrContent.startsWith(QR_PREFIX + ":")) return;
        const parts = qrContent.split(":");
        if (parts.length < 3) return;
        const qrSchoolId = parts[1];
        const teacherId = parts[2];
        if (qrSchoolId !== schoolId) return;

        try {
            const snap = await getDocs(query(
                collection(db, "teacher_presence"),
                where("schoolId", "==", schoolId),
                where("teacherId", "==", teacherId),
                where("date", "==", today),
                orderBy("timestamp", "desc")
            ));

            const todayEvents = snap.docs.map((d) => ({
                eventType: d.data().eventType as EventType,
            }));

            // Toggle: last event is arrival → departure, otherwise → arrival
            const lastEvent = todayEvents[0]?.eventType;
            const newEvent: EventType = lastEvent === "arrival" ? "departure" : "arrival";

            // Get teacher name from their presence records or staff list
            const teacherName = snap.docs[0]?.data().teacherName || teacherId;

            await addDoc(collection(db, "teacher_presence"), {
                schoolId,
                teacherId,
                teacherName,
                date: today,
                eventType: newEvent,
                timestamp: serverTimestamp(),
            });

            playBeep();
            setScanFeedback({
                name: teacherName,
                event: EVENT_LABELS[newEvent].label,
            });
            setTimeout(() => setScanFeedback(null), 2500);
        } catch (e) { console.error(e); }
    }, [schoolId, today]);

    const handleScanRef = useRef(handleTeacherScan);
    handleScanRef.current = handleTeacherScan;

    const startScanner = useCallback(async (camIndex: number) => {
        const { Html5Qrcode } = await import("html5-qrcode");
        const devices = await Html5Qrcode.getCameras();
        if (!devices?.length) { setCameraError("Aucune caméra détectée."); return; }
        setCameras(devices);
        setCameraError(null);

        if (scannerRef.current) {
            try { await scannerRef.current.stop(); } catch { /* ignore */ }
            scannerRef.current.clear();
            scannerRef.current = null;
        }

        const html5Qr = new Html5Qrcode("qr-reader-teacher");
        scannerRef.current = html5Qr;

        try {
            await html5Qr.start(
                devices[camIndex % devices.length].id,
                { fps: 10, qrbox: { width: 220, height: 220 } },
                (decoded) => {
                    const now = Date.now();
                    if (decoded === lastScanRef.current.id && now - lastScanRef.current.time < 4000) return;
                    lastScanRef.current = { id: decoded, time: now };
                    handleScanRef.current(decoded);
                },
                () => {}
            );
            setIsScannerActive(true);
        } catch (e: any) {
            setCameraError(e?.message || "Impossible de démarrer la caméra.");
            setIsScannerActive(false);
        }
    }, []);

    useEffect(() => {
        return () => {
            if (scannerRef.current) {
                try { scannerRef.current.stop().catch(() => {}); } catch { /* ignore */ }
                scannerRef.current = null;
            }
        };
    }, []);

    // ── History filter ────────────────────────────────────────────────────────
    const [filterDate, setFilterDate] = useState(today);
    const [filterTeacher, setFilterTeacher] = useState("");

    const filteredRecords = useMemo(() => {
        return records.filter((r) => {
            if (filterDate && r.date !== filterDate) return false;
            if (filterTeacher && !r.teacherName.toLowerCase().includes(filterTeacher.toLowerCase())) return false;
            return true;
        });
    }, [records, filterDate, filterTeacher]);

    const uniqueTeacherNames = useMemo(() => {
        const names = new Set(records.map((r) => r.teacherName));
        return Array.from(names).sort();
    }, [records]);

    // ─────────────────────────────────────────────────────────────────────────

    if (!user || !canAccessSchoolModule(user)) {
        return (
            <div className="p-8 text-center text-slate-400">
                <p>Accès réservé au personnel de l&apos;établissement.</p>
                <Link href="/dashboard" className="mt-4 inline-block text-amber-400 hover:underline text-sm font-bold">Retour</Link>
            </div>
        );
    }

    const qrValue = `${QR_PREFIX}:${schoolId}:${user.uid}`;

    const tabs = [
        ...(isTeacher ? [
            { id: "qr" as const,      label: "Mon QR Code",   Icon: QrCode        },
            { id: "courses" as const, label: "Mes cours",     Icon: CalendarClock },
        ] : []),
        ...(canScan ? [
            { id: "scanner" as const, label: "Scanner QR",   Icon: ScanLine      },
        ] : []),
        ...(isTeacher || canHistory ? [
            { id: "history" as const, label: "Historique",   Icon: History       },
        ] : []),
    ];

    return (
        <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-8 animate-in fade-in duration-500">
            {/* Header */}
            <div>
                <div className="flex items-center gap-3 text-amber-400 mb-2">
                    <UserCheck className="w-8 h-8" />
                    <span className="text-[10px] font-black uppercase tracking-[0.2em]">Vie scolaire</span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight">Présence Enseignants</h1>
                <p className="text-slate-400 text-sm mt-1">
                    {isTeacher ? "Affichez votre QR, signalez vos cours et consultez votre historique." : "Scanner QR d'arrivée / départ et historique complet."}
                </p>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-2">
                {tabs.map(({ id, label, Icon }) => (
                    <button
                        key={id}
                        type="button"
                        onClick={() => setTab(id)}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-black uppercase tracking-widest transition-all ${
                            tab === id
                                ? "bg-amber-500 text-slate-900"
                                : "bg-white/5 text-slate-400 hover:bg-white/10 border border-white/10"
                        }`}
                    >
                        <Icon className="w-4 h-4" />
                        {label}
                    </button>
                ))}
            </div>

            {/* ── Tab: Mon QR Code ── */}
            {tab === "qr" && isTeacher && (
                <div className="flex flex-col items-center gap-6 py-6">
                    <div className="bg-white p-6 rounded-3xl shadow-2xl shadow-amber-500/10">
                        <QRCodeSVG
                            value={qrValue}
                            size={220}
                            bgColor="#ffffff"
                            fgColor="#0f172a"
                            level="H"
                        />
                    </div>
                    <div className="text-center space-y-1">
                        <p className="text-white font-black text-lg">{user.name}</p>
                        <p className="text-slate-400 text-sm uppercase tracking-widest">{user.role}</p>
                        <p className="text-slate-600 text-xs mt-3 max-w-xs">
                            Présentez ce QR code à l&apos;accueil lors de votre arrivée et de votre départ. La secrétaire ou le surveillant le scannera.
                        </p>
                    </div>
                    {/* Today's arrival/departure status */}
                    <div className="w-full max-w-xs bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-3">Aujourd&apos;hui — {today}</p>
                        {records
                            .filter((r) => r.teacherId === user.uid && r.date === today && (r.eventType === "arrival" || r.eventType === "departure"))
                            .map((r) => {
                                const { label, color, Icon } = EVENT_LABELS[r.eventType];
                                return (
                                    <div key={r.id} className="flex items-center justify-between">
                                        <div className={`flex items-center gap-2 ${color}`}>
                                            <Icon className="w-4 h-4" />
                                            <span className="text-sm font-bold">{label}</span>
                                        </div>
                                        <span className="text-slate-300 text-sm tabular-nums">{formatTime(r.timestamp)}</span>
                                    </div>
                                );
                            })}
                        {records.filter((r) => r.teacherId === user.uid && r.date === today && (r.eventType === "arrival" || r.eventType === "departure")).length === 0 && (
                            <p className="text-slate-500 text-sm italic">Aucun pointage aujourd&apos;hui.</p>
                        )}
                    </div>
                </div>
            )}

            {/* ── Tab: Mes cours du jour ── */}
            {tab === "courses" && isTeacher && (
                <div className="space-y-4">
                    <p className="text-slate-400 text-sm">
                        Cours prévus <strong className="text-white">aujourd&apos;hui</strong> selon votre emploi du temps.
                    </p>
                    {slotsLoading ? (
                        <div className="flex items-center gap-2 text-slate-500 py-8 justify-center">
                            <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
                        </div>
                    ) : todaySlots.length === 0 ? (
                        <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-10 text-center text-slate-500 text-sm">
                            Aucun cours prévu aujourd&apos;hui dans l&apos;emploi du temps.
                        </div>
                    ) : (
                        todaySlots.map((slot) => {
                            const state = todayRecordsBySlot[slot.id] ?? { started: false, ended: false };
                            return (
                                <div key={slot.id} className="bg-slate-900/60 border border-white/[0.08] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                    <div>
                                        <p className="text-white font-black">{slot.subjectLabel || "—"}</p>
                                        <p className="text-slate-400 text-sm mt-0.5">
                                            {slot.className || slot.classId} &bull;{" "}
                                            <span className="tabular-nums text-amber-300">{slot.startTime}–{slot.endTime}</span>
                                        </p>
                                    </div>
                                    <div className="flex gap-3">
                                        {!state.started ? (
                                            <button
                                                type="button"
                                                disabled={!!actionLoading}
                                                onClick={() => recordCourseEvent(slot, "course_start")}
                                                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-500 text-white font-black text-sm transition-colors disabled:opacity-50"
                                            >
                                                {actionLoading === `${slot.id}-course_start` ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                                                Début
                                            </button>
                                        ) : !state.ended ? (
                                            <button
                                                type="button"
                                                disabled={!!actionLoading}
                                                onClick={() => recordCourseEvent(slot, "course_end")}
                                                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-black text-sm transition-colors disabled:opacity-50"
                                            >
                                                {actionLoading === `${slot.id}-course_end` ? <Loader2 className="w-4 h-4 animate-spin" /> : <StopCircle className="w-4 h-4" />}
                                                Fin
                                            </button>
                                        ) : (
                                            <div className="flex items-center gap-2 text-green-400 text-sm font-bold">
                                                <CheckCircle2 className="w-5 h-5" />
                                                Terminé
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            {/* ── Tab: Scanner QR (responsable) ── */}
            {tab === "scanner" && canScan && (
                <div className="space-y-6">
                    <p className="text-slate-400 text-sm">
                        Scannez le QR code d&apos;un enseignant pour enregistrer son <strong className="text-green-400">arrivée</strong> ou son <strong className="text-red-400">départ</strong> automatiquement.
                    </p>

                    {/* Scan feedback overlay */}
                    <AnimatePresence>
                        {scanFeedback && (
                            <motion.div
                                initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                                className={`flex items-center gap-3 p-4 rounded-2xl border font-black ${
                                    scanFeedback.event === "Arrivée"
                                        ? "bg-green-500/10 border-green-500/30 text-green-400"
                                        : "bg-red-500/10 border-red-500/30 text-red-400"
                                }`}
                            >
                                {scanFeedback.event === "Arrivée" ? <LogIn className="w-5 h-5" /> : <LogOut className="w-5 h-5" />}
                                <span>{scanFeedback.name} — {scanFeedback.event} enregistrée à {formatTime(new Date())}</span>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Camera */}
                    <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4 space-y-3">
                        {!isScannerActive ? (
                            <button
                                type="button"
                                onClick={() => startScanner(currentCameraIndex)}
                                className="w-full flex items-center justify-center gap-2 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest"
                            >
                                <ScanLine className="w-5 h-5" />
                                Démarrer le scanner
                            </button>
                        ) : (
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-green-400 text-xs font-bold uppercase tracking-widest flex items-center gap-1">
                                    <CheckCircle2 className="w-4 h-4" /> Scanner actif
                                </span>
                                {cameras.length > 1 && (
                                    <button type="button" onClick={() => { const n = (currentCameraIndex + 1) % cameras.length; setCurrentCameraIndex(n); startScanner(n); }}
                                        className="flex items-center gap-1 text-xs text-slate-400 hover:text-white">
                                        <RefreshCw className="w-3.5 h-3.5" /> Changer caméra
                                    </button>
                                )}
                            </div>
                        )}
                        {cameraError && <p className="text-red-400 text-sm">{cameraError}</p>}
                        <div id="qr-reader-teacher" className="w-full rounded-xl overflow-hidden" />
                    </div>

                    {/* Today's arrivals/departures */}
                    <div className="space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Pointages du jour — {today}</p>
                        {records
                            .filter((r) => r.date === today && (r.eventType === "arrival" || r.eventType === "departure"))
                            .slice(0, 20)
                            .map((r) => {
                                const { label, color, Icon } = EVENT_LABELS[r.eventType];
                                return (
                                    <div key={r.id} className="flex items-center justify-between bg-white/[0.03] border border-white/[0.06] rounded-xl px-4 py-2">
                                        <div className="flex items-center gap-3">
                                            <div className={color}><Icon className="w-4 h-4" /></div>
                                            <span className="text-white text-sm font-bold">{r.teacherName}</span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className={`text-xs font-black uppercase tracking-widest ${color}`}>{label}</span>
                                            <span className="text-slate-400 text-sm tabular-nums">{formatTime(r.timestamp)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        {records.filter((r) => r.date === today && (r.eventType === "arrival" || r.eventType === "departure")).length === 0 && (
                            <p className="text-slate-500 text-sm italic py-4 text-center">Aucun pointage aujourd&apos;hui.</p>
                        )}
                    </div>
                </div>
            )}

            {/* ── Tab: Historique ── */}
            {tab === "history" && (isTeacher || canHistory) && (
                <div className="space-y-5">
                    {/* Filters */}
                    <div className="flex flex-wrap gap-3">
                        <label className="flex flex-col gap-1 text-[10px] font-black uppercase text-slate-500 tracking-widest">
                            Date
                            <input
                                type="date"
                                value={filterDate}
                                onChange={(e) => setFilterDate(e.target.value)}
                                className="bg-slate-900/80 border border-white/10 rounded-xl px-3 py-2 text-white text-sm font-bold"
                            />
                        </label>
                        {canHistory && (
                            <label className="flex flex-col gap-1 text-[10px] font-black uppercase text-slate-500 tracking-widest">
                                Enseignant
                                <select
                                    value={filterTeacher}
                                    onChange={(e) => setFilterTeacher(e.target.value)}
                                    className="bg-slate-900/80 border border-white/10 rounded-xl px-3 py-2 text-white text-sm font-bold"
                                >
                                    <option value="">— Tous —</option>
                                    {uniqueTeacherNames.map((n) => (
                                        <option key={n} value={n}>{n}</option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <button type="button" onClick={() => { setFilterDate(""); setFilterTeacher(""); }}
                            className="self-end flex items-center gap-1 text-xs text-slate-400 hover:text-white px-3 py-2 rounded-xl border border-white/10 hover:bg-white/5">
                            <RefreshCw className="w-3.5 h-3.5" /> Tout afficher
                        </button>
                    </div>

                    {/* Table */}
                    <div className="rounded-2xl border border-white/[0.06] bg-slate-900/40 overflow-hidden">
                        {recordsLoading ? (
                            <div className="flex items-center justify-center py-16 gap-2 text-slate-500">
                                <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
                            </div>
                        ) : filteredRecords.length === 0 ? (
                            <div className="py-16 text-center text-slate-500 text-sm">Aucun enregistrement trouvé.</div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left">
                                    <thead>
                                        <tr className="border-b border-white/[0.06] text-[10px] font-black uppercase tracking-widest text-slate-500">
                                            <th className="px-4 py-3">Enseignant</th>
                                            <th className="px-4 py-3">Date</th>
                                            <th className="px-4 py-3">Heure</th>
                                            <th className="px-4 py-3">Événement</th>
                                            <th className="px-4 py-3">Cours</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredRecords.slice(0, 100).map((r) => {
                                            const { label, color, Icon } = EVENT_LABELS[r.eventType];
                                            return (
                                                <tr key={r.id} className="border-b border-white/[0.04] hover:bg-white/[0.02] transition-colors">
                                                    <td className="px-4 py-3 font-bold text-white">{r.teacherName}</td>
                                                    <td className="px-4 py-3 text-slate-300 tabular-nums">{r.date}</td>
                                                    <td className="px-4 py-3 text-amber-200/90 tabular-nums font-bold">{formatTime(r.timestamp)}</td>
                                                    <td className="px-4 py-3">
                                                        <div className={`flex items-center gap-1.5 ${color}`}>
                                                            <Icon className="w-3.5 h-3.5" />
                                                            <span className="text-xs font-black uppercase tracking-widest">{label}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-slate-400 text-xs">
                                                        {r.subjectLabel
                                                            ? `${r.subjectLabel} · ${r.className || ""} (${r.startTime}–${r.endTime})`
                                                            : "—"}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                {filteredRecords.length > 100 && (
                                    <p className="text-center text-slate-500 text-xs py-3">
                                        Affichage limité à 100 lignes. Affinez les filtres pour voir plus.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
