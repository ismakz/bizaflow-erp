"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { Loader2, User, CheckCircle, XCircle } from "lucide-react";

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function VerifyStudentPage() {
    const params = useParams();
    const studentId = params?.studentId as string;
    const [loading, setLoading] = useState(true);
    const [student, setStudent] = useState<{
        name: string;
        className?: string;
        photoURL?: string;
        photoUrl?: string;
        schoolId: string;
        amountRemaining?: number;
        amountPaid?: number;
        totalFees?: number;
    } | null>(null);
    const [schoolLogo, setSchoolLogo] = useState<string | null>(null);
    const [presentToday, setPresentToday] = useState(false);
    const [enRegle, setEnRegle] = useState(false);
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
                const remaining = Math.max(0, totalFees - totalPaid);
                setEnRegle(remaining <= 0);
                setStudent({
                    name: data.name ?? "Élève",
                    className: data.className,
                    photoURL: data.photoURL ?? data.photoUrl,
                    photoUrl: data.photoUrl ?? data.photoURL,
                    schoolId: data.schoolId,
                });

                if (data.schoolId) {
                    const schoolSnap = await getDoc(doc(db, "schools", data.schoolId));
                    if (schoolSnap.exists()) {
                        const s = schoolSnap.data() as any;
                        setSchoolLogo(s.logoURL ?? s.logoUrl ?? null);
                    }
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
                    setPresentToday(!attSnap.empty);
                }
            } catch (e) {
                console.error(e);
                setError(true);
            } finally {
                setLoading(false);
            }
        })();
    }, [studentId]);

    if (loading) {
        return (
            <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
                <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
            </div>
        );
    }

    if (error || !student) {
        return (
            <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl shadow-lg p-8 max-w-sm w-full text-center">
                    <p className="text-slate-600 font-bold">Élève introuvable.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-slate-100 flex flex-col">
            <header className="bg-white border-b border-slate-200 shadow-sm p-4 flex justify-center">
                {schoolLogo ? (
                    <img
                        src={schoolLogo}
                        alt=""
                        className="h-12 w-auto object-contain"
                    />
                ) : (
                    <span className="text-lg font-black text-slate-700">Établissement</span>
                )}
            </header>

            <main className="flex-1 p-6 flex flex-col items-center">
                <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-sm overflow-hidden">
                    <div className="p-6 flex flex-col items-center">
                        <div className="w-24 h-24 rounded-full overflow-hidden bg-amber-100 border-2 border-amber-200 flex items-center justify-center mb-4">
                            {(student.photoURL || student.photoUrl) ? (
                                <img
                                    src={student.photoURL || student.photoUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <User className="w-12 h-12 text-amber-600" />
                            )}
                        </div>
                        <h1 className="text-xl font-black text-slate-800 text-center">
                            {student.name}
                        </h1>
                        {student.className && (
                            <p className="text-slate-500 text-sm mt-1">
                                {student.className}
                            </p>
                        )}

                        <div className="mt-6 w-full rounded-xl bg-slate-50 border border-slate-200 p-4">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                                Statut du jour
                            </p>
                            <div className="flex items-center gap-3">
                                {presentToday ? (
                                    <>
                                        <CheckCircle className="w-6 h-6 text-emerald-500 shrink-0" />
                                        <span className="font-bold text-emerald-700">Présent</span>
                                    </>
                                ) : (
                                    <>
                                        <XCircle className="w-6 h-6 text-slate-400 shrink-0" />
                                        <span className="font-bold text-slate-500">Absent</span>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="mt-6 w-full rounded-xl border p-4 min-h-[60px] flex items-center justify-center">
                            {enRegle ? (
                                <p className="font-black text-emerald-600 text-center">
                                    En règle
                                </p>
                            ) : (
                                <p className="font-bold text-slate-600 text-center text-sm">
                                    Veuillez contacter la comptabilité.
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            </main>

            <footer className="p-4 text-center text-[10px] text-slate-400">
                BIZAFLOW — Vérification
            </footer>
        </div>
    );
}
