"use client";

import StudentsView from "../school/students/page";
import AcademicCoreTabs from "@/components/dashboard/school/AcademicCoreTabs";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { GraduationCap, Users } from "lucide-react";

export default function BulletinsPage() {
  const { profile: user } = useAuth();

  const roleLC = ((user as any)?.role || "").toString().toLowerCase().trim();
  const isSchool = !!user && (((user as any).businessType === "school") || !!(user as any).schoolId);
  const schoolId = useMemo(() => (user ? ((user as any).schoolId || user.uid) : null), [user]);

  if (!user || !isSchool) return null;

  if (roleLC === "admin_ecole" || (roleLC === "merchant" && (user as any).businessType === "school")) {
    return <AcademicCoreTabs StudentsView={StudentsView} />;
  }

  if (roleLC === "enseignant") {
    return <TeacherTitulaireView schoolId={schoolId!} teacherUid={user.uid} />;
  }

  // Default: show students list only
  return <StudentsView />;
}

function TeacherTitulaireView({ schoolId, teacherUid }: { schoolId: string; teacherUid: string }) {
  const [loading, setLoading] = useState(true);
  const [classInfo, setClassInfo] = useState<{ id: string; name: string } | null>(null);
  const [students, setStudents] = useState<any[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      setLoading(true);
      try {
        // 1) Resolve titulaire class
        const clsQ = query(
          collection(db, "school_classes"),
          where("schoolId", "==", schoolId),
          where("titulaireId", "==", teacherUid)
        );
        const clsSnap = await getDocs(clsQ);
        const clsDoc = clsSnap.docs[0];
        if (!clsDoc) {
          if (!cancelled) {
            setClassInfo(null);
            setStudents([]);
          }
          return;
        }
        const clsData = clsDoc.data() as any;
        const cInfo = { id: clsDoc.id, name: clsData.name || "Classe" };
        if (!cancelled) setClassInfo(cInfo);

        // 2) Fetch students of that class
        const stdQ = query(
          collection(db, "students"),
          where("schoolId", "==", schoolId),
          where("classId", "==", cInfo.id)
        );
        const stdSnap = await getDocs(stdQ);
        const list = stdSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (!cancelled) setStudents(list);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => { cancelled = true; };
  }, [schoolId, teacherUid]);

  if (loading) {
    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-900/30">
          <p className="text-gray-400 font-bold uppercase tracking-widest text-xs">Synchronisation...</p>
        </div>
      </div>
    );
  }

  if (!classInfo) {
    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div className="bg-[#112240] p-10 rounded-[2rem] border border-blue-900/30 text-center">
          <GraduationCap size={48} className="mx-auto text-blue-400/40 mb-4" />
          <h1 className="text-2xl font-black text-white">Espace Enseignant</h1>
          <p className="text-gray-400 mt-2 text-sm">
            Aucune classe n’est encore assignée comme <b>Titulaire</b> à votre compte.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-900/30 flex items-start justify-between gap-6">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">Espace Enseignant</p>
          <h1 className="text-2xl font-black text-white mt-2 flex items-center gap-3">
            <Users className="text-blue-400" />
            {classInfo.name}
          </h1>
          <p className="text-gray-400 text-sm mt-2">Liste des élèves de votre classe (Titulaire).</p>
        </div>
        <div className="bg-blue-500/10 text-blue-300 border border-blue-500/20 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest">
          {students.length} élèves
        </div>
      </div>

      <div className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl">
        {students.length === 0 ? (
          <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
            <Users size={48} className="mx-auto text-blue-500/30 mb-4" />
            <p className="text-gray-400 font-bold">Aucun élève enregistré dans cette classe.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[10px] uppercase text-gray-500 tracking-widest border-b border-blue-900/30">
                  <th className="pb-4 px-4 font-black">Élève</th>
                  <th className="pb-4 px-4 font-black">Dette</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id} className="border-b border-blue-900/10 hover:bg-white/5 transition-colors">
                    <td className="py-4 px-4">
                      <p className="font-bold text-white uppercase tracking-tight">{s.name}</p>
                      <p className="text-[10px] text-gray-400 uppercase tracking-widest">ID: {String(s.id).substring(0, 6)}</p>
                    </td>
                    <td className="py-4 px-4">
                      <span className={`font-black ${(s.amountRemaining || 0) > 0 ? 'text-red-400' : 'text-green-400'}`}>
                        {(s.amountRemaining || 0).toFixed ? (s.amountRemaining || 0).toFixed(2) : (s.amountRemaining || 0)}$
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

