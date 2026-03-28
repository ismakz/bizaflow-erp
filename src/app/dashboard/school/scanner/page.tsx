"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp, doc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { ScanLine, CheckCircle2, AlertCircle, RefreshCw, XCircle, UserCheck, DollarSign } from "lucide-react";
import {
    buildTeacherPedagogicalScopeKeys,
    canUseSchoolScanner,
    getSchoolId,
    isClassScopedTeacher,
    studentInTeacherClassScope,
    type SchoolClassPedagogy,
} from "@/lib/school-logic";
import { useTeacherScope } from "@/hooks/useTeacherScope";
import { useSchoolPedagogyForTeacherScope } from "@/hooks/useSchoolPedagogyForTeacherScope";

export default function ScannerPage() {
    const { profile: user } = useAuth();
    const [mode, setMode] = useState<'presence' | 'payment'>('presence');
    const [scanResult, setScanResult] = useState<{
        student?: any,
        status: 'success' | 'error' | 'warning',
        message: string
    } | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    
    const lastScanRef = useRef<{ id: string, time: number }>({ id: '', time: 0 });
    const modeRef = useRef(mode);
    const handleScanCodeRef = useRef<(studentId: string, currentMode: string) => Promise<void>>(async () => {});
    
    useEffect(() => {
        modeRef.current = mode;
    }, [mode]);

    const schoolId = user ? getSchoolId(user) : "";
    const isSchoolUser = canUseSchoolScanner(user);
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
        if (!user || !schoolId || !isSchoolUser) return;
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
    }, [user, schoolId, isSchoolUser]);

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

    const scannerBlockedForTeacher = useMemo(
        () =>
            teacherScoped &&
            (teacherScopeLoading ||
                pedagogyBlocking ||
                noTeacherAssignment ||
                (!teacherScopeLoading && !pedagogyBlocking && teacherKeysEmpty)),
        [teacherScoped, teacherScopeLoading, pedagogyBlocking, noTeacherAssignment, teacherKeysEmpty]
    );

    const teacherCanScanStudent = (studentData: { className?: string; classId?: string }) => {
        if (!teacherScoped) return true;
        if (teacherScopeLoading || !teacherClassKeys) return false;
        if (teacherClassKeys.classDocIds.size === 0) return false;
        return studentInTeacherClassScope(studentData, teacherClassKeys);
    };

    const handleScanCode = async (studentId: string, currentMode: string) => {
        setIsProcessing(true);
        setScanResult(null);

        try {
            // Fetch student from Firestore
            const studentRef = doc(db, "students", studentId);
            const studentSnap = await getDoc(studentRef);

            if (!studentSnap.exists()) {
                setScanResult({
                    status: 'error',
                    message: "Élève introuvable dans la base de données."
                });
                setIsProcessing(false);
                return;
            }

            const studentData = studentSnap.data();

            if (studentData.schoolId !== schoolId) {
                 setScanResult({
                    status: 'error',
                    message: "Cet élève n'appartient pas à votre établissement."
                });
                setIsProcessing(false);
                return;
            }

            if (!teacherCanScanStudent(studentData)) {
                setScanResult({
                    status: "error",
                    message: "Cet élève n'est pas dans vos classes assignées.",
                });
                setIsProcessing(false);
                return;
            }

            if (currentMode === 'presence') {
                // Record presence
                const now = new Date();
                const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
                await addDoc(collection(db, "attendance"), {
                    studentId: studentId,
                    date: dateStr,
                    schoolId,
                    studentName: studentData.name,
                    className: studentData.className,
                    photoURL: studentData.photoURL ?? studentData.photoUrl ?? null,
                    status: "Present",
                    timestamp: serverTimestamp()
                });

                setScanResult({
                    student: studentData,
                    status: 'success',
                    message: `Présence enregistrée pour ${studentData.name} à ${new Date().toLocaleTimeString()}`
                });

            } else if (currentMode === 'payment') {
                // Check payment status
                const debt = studentData.amountRemaining || 0;
                
                if (debt <= 0) {
                    setScanResult({
                        student: studentData,
                        status: 'success',
                        message: "ÉLÈVE EN RÈGLE (Aucune dette)"
                    });
                } else {
                    setScanResult({
                        student: studentData,
                        status: 'error', // Red alert
                        message: `DETTE ACTIVE: ${debt}$ RESTANTS !`
                    });
                }
            }

        } catch (error) {
            console.error("Erreur de scan:", error);
            setScanResult({
                status: 'error',
                message: "Erreur de connexion au serveur (Le code QR peut être invalide)."
            });
        } finally {
            setIsProcessing(false);
        }
    };

    handleScanCodeRef.current = handleScanCode;

    useEffect(() => {
        if (!user || !isSchoolUser || scannerBlockedForTeacher) return;

        let scanner: any;

        import("html5-qrcode").then(({ Html5QrcodeScanner }) => {
            if (!document.getElementById("qr-reader")) return;

            scanner = new Html5QrcodeScanner(
                "qr-reader",
                { fps: 10, qrbox: { width: 250, height: 250 }, rememberLastUsedCamera: true },
                false
            );

            scanner.render(
                async (decodedText: string) => {
                    const now = Date.now();
                    if (decodedText === lastScanRef.current.id && now - lastScanRef.current.time < 3000) {
                        return;
                    }

                    lastScanRef.current = { id: decodedText, time: now };
                    await handleScanCodeRef.current(decodedText, modeRef.current);
                },
                () => {}
            );
        });

        return () => {
            if (scanner && scanner.clear) {
                scanner.clear().catch((error: unknown) => {
                    console.error("Failed to clear html5QrcodeScanner. ", error);
                });
            }
        };
    }, [user, isSchoolUser, scannerBlockedForTeacher]);

    if (!user || !isSchoolUser) return null;

    return (
        <div className="space-y-6 animate-in fade-in duration-500 max-w-4xl mx-auto">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-black text-white flex items-center gap-3">
                        <ScanLine className="text-teal-400" />
                        Smart Scanner
                    </h1>
                    <p className="text-gray-400 text-sm">Contrôle des présences et vérification des paiements</p>
                </div>
                
                {/* Mode Toggle */}
                <div className="bg-[#0A192F] p-1 rounded-xl flex items-center border border-blue-900/50">
                    <button
                        onClick={() => { setMode('presence'); setScanResult(null); }}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-black text-xs uppercase tracking-widest transition-all ${
                            mode === 'presence' 
                            ? 'bg-teal-500/20 text-teal-400 border border-teal-500/30' 
                            : 'text-gray-500 hover:text-gray-300'
                        }`}
                    >
                        <UserCheck size={16} /> Présence
                    </button>
                    <button
                        onClick={() => { setMode('payment'); setScanResult(null); }}
                        className={`flex items-center gap-2 px-6 py-2.5 rounded-lg font-black text-xs uppercase tracking-widest transition-all ${
                            mode === 'payment' 
                            ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30' 
                            : 'text-gray-500 hover:text-gray-300'
                        }`}
                    >
                        <DollarSign size={16} /> Paiement
                    </button>
                </div>
            </div>

            {scannerBlockedForTeacher && (
                <div className="bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm font-bold rounded-2xl p-4">
                    {teacherScopeLoading
                        ? "Chargement de votre affectation…"
                        : pedagogyBlocking
                          ? "Chargement du programme pédagogique…"
                          : noTeacherAssignment
                            ? "Aucune classe ni matière assignée : le scan est désactivé."
                            : "Aucune classe ne correspond à votre affectation (classes ou matières)."}
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
                {/* Scanner Section */}
                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl flex flex-col items-center">
                    <h2 className="text-white font-black uppercase tracking-widest text-sm mb-6 flex items-center gap-2">
                        <ScanLine size={18} className={mode === 'presence' ? 'text-teal-400' : 'text-blue-400'} />
                        Caméra Active ({mode === 'presence' ? 'Pointage' : 'Contrôle'})
                    </h2>
                    
                    <div className="w-full bg-[#0A192F] rounded-2xl overflow-hidden border-2 border-dashed border-blue-900/50 relative min-h-[300px]">
                        <div
                            id="qr-reader"
                            className={`w-full h-full text-white [&>select]:bg-black [&>select]:text-white [&>button]:bg-blue-500 ${scannerBlockedForTeacher ? "opacity-30 pointer-events-none" : ""}`}
                        />

                        {isProcessing && (
                            <div className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-sm flex items-center justify-center z-10">
                                <RefreshCw className="text-blue-400 animate-spin" size={48} />
                            </div>
                        )}
                    </div>
                </div>

                {/* Result Section */}
                <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl flex flex-col">
                    <h2 className="text-white font-black uppercase tracking-widest text-sm mb-6">Dernier Scan</h2>
                    
                    <div className="flex-1 flex flex-col items-center justify-center bg-[#0A192F] rounded-2xl border border-blue-900/20 p-6">
                        {!scanResult && !isProcessing && (
                            <div className="text-center opacity-50">
                                <ScanLine size={64} className="mx-auto text-gray-500 mb-4" />
                                <p className="text-gray-400 font-bold uppercase tracking-widest text-xs">En attente d'un QR Code...</p>
                            </div>
                        )}

                        {scanResult && scanResult.status === 'success' && mode === 'presence' && (
                            <div className="text-center animate-in zoom-in-95 duration-300">
                                <div className="w-24 h-24 bg-teal-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                                    <CheckCircle2 size={48} className="text-teal-400" />
                                </div>
                                <h3 className="text-2xl font-black text-white uppercase tracking-tight mb-2 flex items-center justify-center gap-2">
                                    <UserCheck className="text-teal-400"/> PRÉSENT
                                </h3>
                                <p className="text-teal-400 font-bold">{scanResult.student?.name}</p>
                                <p className="text-gray-400 text-xs mt-1 uppercase tracking-widest">{scanResult.student?.className}</p>
                                <p className="text-gray-500 text-[10px] mt-4">{scanResult.message}</p>
                            </div>
                        )}

                        {scanResult && scanResult.status === 'success' && mode === 'payment' && (
                            <div className="text-center animate-in zoom-in-95 duration-300 w-full p-4 bg-green-500/10 border-2 border-green-500/50 rounded-2xl">
                                <CheckCircle2 size={64} className="text-green-400 mx-auto mb-4" />
                                <h3 className="text-3xl font-black text-green-400 uppercase tracking-tight mb-2">
                                    EN RÈGLE
                                </h3>
                                <p className="text-white font-bold text-lg">{scanResult.student?.name}</p>
                                <p className="text-green-300 text-xs mt-1 uppercase tracking-widest">{scanResult.student?.className}</p>
                                <div className="mt-4 pt-4 border-t border-green-500/20">
                                    <p className="text-green-400 text-sm font-black">{scanResult.message}</p>
                                </div>
                            </div>
                        )}

                        {scanResult && scanResult.status === 'error' && mode === 'payment' && scanResult.student && (
                            <div className="text-center animate-in zoom-in-95 duration-300 w-full p-4 bg-red-500/10 border-2 border-red-500/50 rounded-2xl">
                                <XCircle size={64} className="text-red-500 mx-auto mb-4" />
                                <h3 className="text-3xl font-black text-red-500 uppercase tracking-tight mb-2">
                                    DÉBITEUR
                                </h3>
                                <p className="text-white font-bold text-lg">{scanResult.student?.name}</p>
                                <p className="text-red-300 text-xs mt-1 uppercase tracking-widest">{scanResult.student?.className}</p>
                                <div className="mt-4 pt-4 border-t border-red-500/20">
                                    <p className="text-red-500 text-xl font-black">{scanResult.message}</p>
                                </div>
                            </div>
                        )}

                        {scanResult && scanResult.status === 'error' && !scanResult.student && (
                            <div className="text-center animate-in zoom-in-95 duration-300">
                                <AlertCircle size={64} className="text-red-500 mx-auto mb-4" />
                                <h3 className="text-xl font-black text-red-500 uppercase tracking-tight mb-2">
                                    Erreur de Lecture
                                </h3>
                                <p className="text-red-400 text-sm font-bold">{scanResult.message}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
            
            {/* CSS override to fix html5-qrcode inline styling nastiness */}
            <style jsx global>{`
                #qr-reader {
                    border: none !important;
                    background: transparent !important;
                }
                #qr-reader button {
                    background-color: #3B82F6 !important;
                    color: white !important;
                    border: none !important;
                    padding: 8px 16px !important;
                    border-radius: 8px !important;
                    font-weight: bold !important;
                    margin-top: 10px !important;
                    cursor: pointer !important;
                }
                #qr-reader select {
                    background-color: #0A192F !important;
                    color: white !important;
                    border: 1px solid rgba(59, 130, 246, 0.3) !important;
                    padding: 8px !important;
                    border-radius: 8px !important;
                    width: 100% !important;
                    max-width: 300px !important;
                    margin-bottom: 10px !important;
                }
                #qr-reader a {
                    display: none !important;
                }
                #qr-reader__scan_region {
                    background-color: transparent !important;
                }
                #qr-reader__dashboard_section_csr span {
                    color: #9CA3AF !important;
                    font-size: 12px !important;
                }
            `}</style>
        </div>
    );
}
