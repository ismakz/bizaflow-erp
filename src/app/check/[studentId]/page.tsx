"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { Loader2, User, MessageCircle } from "lucide-react";

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type FinanceStatus = "en_regle" | "acompte" | "contact";

export default function CheckStudentPage() {
    const params = useParams();
    const studentId = params?.studentId as string;
    const [loading, setLoading] = useState(true);
    const [student, setStudent] = useState<{
        name: string;
        className?: string;
        photoURL?: string;
        photoUrl?: string;
        schoolId: string;
    } | null>(null);
    const [school, setSchool] = useState<{
        name: string;
        logoURL?: string;
        phone?: string;
        contact?: string;
    } | null>(null);
    const [attendanceTime, setAttendanceTime] = useState<string | null>(null);
    const [presentToday, setPresentToday] = useState(false);
    const [financeStatus, setFinanceStatus] = useState<FinanceStatus>("contact");
    const [error, setError] = useState(false);

    useEffect(() => {
        if (!studentId) {
            setLoading(false);
            setError(true);
            return;
        }
        (async () => {
            try {
                const studentSnap = await getDoc(doc(db, "students", studentId));
                if (!studentSnap.exists()) {
                    setError(true);
                    setLoading(false);
                    return;
                }
                const data = studentSnap.data() as any;
                setStudent({
                    name: data.name ?? "Élève",
                    className: data.className,
                    photoURL: data.photoURL ?? data.photoUrl,
                    photoUrl: data.photoUrl ?? data.photoURL,
                    schoolId: data.schoolId,
                });

                const totalFees = Number(data.totalFees) ?? 0;
                let totalPaid = Number(data.amountPaid ?? 0);
                try {
                    if (data.schoolId) {
                        const txSnap = await getDocs(
                            query(
                                collection(db, "school_transactions"),
                                where("schoolId", "==", data.schoolId),
                                where("studentId", "==", studentId)
                            )
                        );
                        if (totalPaid === 0 && !txSnap.empty) {
                            totalPaid = txSnap.docs.reduce(
                                (sum, d) => sum + Number((d.data() as any).amount ?? 0),
                                0
                            );
                        }
                    }
                } catch {
                    // ignore
                }
                const debt = Math.max(0, totalFees - totalPaid);
                if (debt <= 0) {
                    setFinanceStatus("en_regle");
                } else if (totalPaid > 0) {
                    setFinanceStatus("acompte");
                } else {
                    setFinanceStatus("contact");
                }

                if (data.schoolId) {
                    const schoolSnap = await getDoc(doc(db, "schools", data.schoolId));
                    if (schoolSnap.exists()) {
                        const s = schoolSnap.data() as any;
                        setSchool({
                            name: s.name ?? s.businessName ?? "Établissement",
                            logoURL: s.logoURL ?? s.logoUrl ?? undefined,
                            phone: s.phone ?? s.contact ?? undefined,
                            contact: s.contact ?? s.phone ?? undefined,
                        });
                    } else {
                        setSchool({ name: "Établissement", logoURL: undefined, phone: undefined, contact: undefined });
                    }
                } else {
                    setSchool({ name: "Établissement", logoURL: undefined, phone: undefined, contact: undefined });
                }

                const today = todayStr();
                if (data.schoolId) {
                    const attSnap = await getDocs(
                        query(
                            collection(db, "attendance"),
                            where("studentId", "==", studentId),
                            where("schoolId", "==", data.schoolId),
                            where("date", "==", today)
                        )
                    );
                    if (!attSnap.empty) {
                        setPresentToday(true);
                        const first = attSnap.docs[0];
                        const ts = (first.data() as any).timestamp?.toDate?.();
                        if (ts) {
                            setAttendanceTime(
                                ts.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
                            );
                        } else {
                            setAttendanceTime("—");
                        }
                    }
                }
            } catch (e) {
                console.error(e);
                setError(true);
            } finally {
                setLoading(false);
            }
        })();
    }, [studentId]);

    const whatsappNumber = school?.phone || school?.contact;
    const whatsappLink = whatsappNumber
        ? `https://wa.me/${String(whatsappNumber).replace(/\s+/g, "").replace(/^\+/, "").replace(/^0/, "243")}`
        : null;

    if (loading) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-[#0f172a] to-slate-900 flex items-center justify-center p-4">
                <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
            </div>
        );
    }

    if (error || !student) {
        return (
            <div className="min-h-screen bg-gradient-to-br from-slate-900 via-[#0f172a] to-slate-900 flex items-center justify-center p-4">
                <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl p-8 max-w-sm w-full text-center">
                    <p className="text-slate-200 font-bold">Élève introuvable.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-[#0f172a] to-slate-900 flex flex-col">
            {/* School header - official */}
            <header className="p-6 flex flex-col items-center gap-2 border-b border-white/10 bg-black/20 backdrop-blur-md">
                {school?.logoURL ? (
                    <img
                        src={school.logoURL}
                        alt=""
                        className="h-14 w-auto object-contain"
                    />
                ) : null}
                <span className="text-lg font-black text-white tracking-tight">
                    {school?.name ?? "Établissement"}
                </span>
            </header>

            <main className="flex-1 p-6 flex flex-col items-center justify-center">
                <div className="w-full max-w-sm bg-white/10 backdrop-blur-xl border border-white/20 rounded-3xl shadow-2xl overflow-hidden">
                    <div className="p-8 flex flex-col items-center">
                        {/* Student photo (compressed versions are already stored) */}
                        <div className="w-28 h-28 rounded-full overflow-hidden bg-amber-500/20 border-2 border-amber-500/40 flex items-center justify-center mb-5 ring-4 ring-white/10">
                            {(student.photoURL || student.photoUrl) ? (
                                <img
                                    src={student.photoURL || student.photoUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <User className="w-14 h-14 text-amber-400" />
                            )}
                        </div>
                        <h1 className="text-xl font-black text-white text-center">
                            {student.name}
                        </h1>
                        {student.className && (
                            <p className="text-amber-300/90 text-sm mt-1 font-bold">
                                {student.className}
                            </p>
                        )}

                        {/* Attendance */}
                        <div className="mt-6 w-full rounded-2xl bg-white/5 border border-white/10 p-4">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                                Présence aujourd&apos;hui
                            </p>
                            <p className="text-slate-200 font-bold">
                                {presentToday && attendanceTime
                                    ? `Arrivé à ${attendanceTime}`
                                    : "Pas encore pointé"}
                            </p>
                        </div>

                        {/* Financial status badge (privacy-safe) */}
                        <div className="mt-6 w-full rounded-2xl border p-4 min-h-[72px] flex items-center justify-center">
                            {financeStatus === "en_regle" && (
                                <p className="text-emerald-400 font-black text-center text-sm flex items-center justify-center gap-2 flex-wrap">
                                    Situation financière en règle ✅
                                </p>
                            )}
                            {financeStatus === "acompte" && (
                                <p className="text-amber-400 font-black text-center text-sm flex items-center justify-center gap-2 flex-wrap">
                                    Acompte versé - À régulariser ⚠️
                                </p>
                            )}
                            {financeStatus === "contact" && (
                                <p className="text-red-400 font-black text-center text-sm flex items-center justify-center gap-2 flex-wrap">
                                    Veuillez contacter la comptabilité ❌
                                </p>
                            )}
                        </div>

                        {/* Contacter l'école - WhatsApp */}
                        {whatsappLink ? (
                            <a
                                href={whatsappLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-8 w-full flex items-center justify-center gap-3 py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white font-black text-sm transition-all shadow-lg border border-emerald-400/30"
                            >
                                <MessageCircle className="w-5 h-5" />
                                Contacter l&apos;école
                            </a>
                        ) : (
                            <p className="mt-6 text-slate-500 text-xs">
                                Contact école non configuré
                            </p>
                        )}
                    </div>
                </div>
            </main>

            <footer className="p-4 text-center text-[10px] text-slate-500">
                BIZAFLOW — Vérification officielle
            </footer>
        </div>
    );
}
