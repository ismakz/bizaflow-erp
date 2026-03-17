"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { BookOpen, CalendarDays, CheckCircle, GraduationCap, Loader2, Plus, Trash2, Users } from "lucide-react";

type TabKey = "students" | "classes" | "subjects" | "periods";

type SchoolClass = {
  id: string;
  schoolId: string;
  name: string;
  titulaireId?: string | null;
  titulaireName?: string | null;
  createdAt?: any;
  updatedAt?: any;
};

type SchoolSubject = {
  id: string;
  schoolId: string;
  name: string;
  maxPoints: number;
  createdAt?: any;
  updatedAt?: any;
};

type AcademicPeriod = {
  id: string;
  schoolId: string;
  name: string;
  order: number;
  createdAt?: any;
  updatedAt?: any;
};

type StaffLite = { id: string; name: string; role?: string; schoolId?: string };

export default function AcademicCoreTabs(props: { StudentsView: React.ComponentType }) {
  const { profile: user } = useAuth();
  const [tab, setTab] = useState<TabKey>("students");

  const schoolId = useMemo(() => {
    if (!user) return null;
    return (user as any).schoolId || user.uid;
  }, [user]);

  const roleLC = ((user as any)?.role || "").toString().toLowerCase().trim();
  const isSchool = (user as any)?.businessType === "school" || !!(user as any)?.schoolId;
  const isSchoolAdmin = !!user && isSchool && roleLC === "admin_ecole";

  // --- Shared state ---
  const [teachers, setTeachers] = useState<StaffLite[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<{ class: boolean; subject: boolean; period: boolean }>({
    class: false,
    subject: false,
    period: false,
  });
  const [toast, setToast] = useState<{ title: string; msg?: string; color: "success" | "error" } | null>(null);

  const showToast = (t: { title: string; msg?: string; color: "success" | "error" }) => {
    setToast(t);
    window.clearTimeout((window as any).__BIZAFLOW_ACADEMIC_TOAST__);
    (window as any).__BIZAFLOW_ACADEMIC_TOAST__ = window.setTimeout(() => setToast(null), 3000);
  };

  // --- Modals/forms ---
  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null);
  const [classForm, setClassForm] = useState<{ name: string; titulaireId: string }>({ name: "", titulaireId: "" });

  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SchoolSubject | null>(null);
  const [subjectForm, setSubjectForm] = useState<{ name: string; maxPoints: string }>({ name: "", maxPoints: "20" });

  const [isPeriodModalOpen, setIsPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<AcademicPeriod | null>(null);
  const [periodForm, setPeriodForm] = useState<{ name: string; order: string }>({ name: "", order: "1" });

  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [assignClass, setAssignClass] = useState<SchoolClass | null>(null);
  const [assignSubjectId, setAssignSubjectId] = useState<string>("");
  const [assignMaxPoints, setAssignMaxPoints] = useState<string>("");

  useEffect(() => {
    if (!user || user.businessType !== "school" || !schoolId) return;
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolId]);

  async function refreshAll() {
    setLoading(true);
    try {
      const [tch, cls, sub, per] = await Promise.all([
        fetchTeachers(schoolId!),
        fetchClasses(schoolId!),
        fetchSubjects(schoolId!),
        fetchPeriods(schoolId!),
      ]);
      setTeachers(tch);
      setClasses(cls);
      setSubjects(sub);
      setPeriods(per);
    } finally {
      setLoading(false);
    }
  }

  async function fetchTeachers(sId: string): Promise<StaffLite[]> {
    const q = query(collection(db, "staff"), where("schoolId", "==", sId));
    const snap = await getDocs(q);
    const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as any[];

    const normalize = (v: any) => (v ?? "").toString().toLowerCase().trim();
    const isTeacher = (s: any) => {
      const role = normalize(s.role);
      const roleLabel = normalize(s.roleLabel);
      const category = normalize(s.category);

      // Primary: explicit teacher role (case-insensitive)
      if (role === "enseignant" || roleLabel === "enseignant") return true;

      // Secondary: legacy patterns seen in some datasets
      if (role.includes("enseign") || roleLabel.includes("enseign")) return true;

      // Fallback: if marked as pédagogie, accept as selectable staff for titulaire
      if (category === "pédagogie" || category === "pedagogie") return true;

      return false;
    };

    const inSchool = all.filter((s) => normalize(s.schoolId) === normalize(sId));
    const filtered = inSchool.filter(isTeacher);

    // Debug: show why list might be empty
    console.log("[AcademicCoreTabs] Staff fetched for titulaire dropdown:", {
      schoolId: sId,
      total: all.length,
      inSchool: inSchool.length,
      teachers: filtered.length,
      sample: inSchool.slice(0, 30).map((s) => ({
        id: s.id,
        name: s.name,
        role: s.role,
        roleLabel: s.roleLabel,
        category: s.category,
        schoolId: s.schoolId,
      })),
      excluded: inSchool
        .filter((s) => !isTeacher(s))
        .slice(0, 30)
        .map((s) => ({
          id: s.id,
          name: s.name,
          role: s.role,
          roleLabel: s.roleLabel,
          category: s.category,
        })),
    });

    return filtered.map((s) => ({ id: s.id, name: s.name, role: s.role, schoolId: s.schoolId }));
  }

  async function fetchClasses(sId: string): Promise<SchoolClass[]> {
    const q = query(collection(db, "school_classes"), where("schoolId", "==", sId), orderBy("name", "asc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as SchoolClass[];
  }

  async function fetchSubjects(sId: string): Promise<SchoolSubject[]> {
    const q = query(collection(db, "school_subjects"), where("schoolId", "==", sId), orderBy("name", "asc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as SchoolSubject[];
  }

  async function fetchPeriods(sId: string): Promise<AcademicPeriod[]> {
    const q = query(collection(db, "academic_periods"), where("schoolId", "==", sId), orderBy("order", "asc"));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as AcademicPeriod[];
  }

  if (!user || !isSchool) return null;

  const StudentsView = props.StudentsView;

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {toast && (
        <div
          className={`fixed top-20 right-6 z-[200] px-6 py-4 rounded-2xl shadow-2xl border border-white/10 animate-in slide-in-from-right-8 duration-300 ${
            toast.color === "success" ? "bg-green-600 text-white" : "bg-red-600 text-white"
          }`}
        >
          <p className="font-black text-sm uppercase tracking-tight">{toast.title}</p>
          {toast.msg && <p className="text-[10px] font-bold opacity-90 uppercase tracking-widest mt-1">{toast.msg}</p>}
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-3">
            <GraduationCap className="text-blue-400" />
            Dossiers & Bulletins
          </h1>
          <p className="text-gray-400 text-sm">Paramétrez les classes, matières et périodes avant l’encodage des notes.</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-[#0A192F] p-2 rounded-2xl border border-blue-900/30">
        <TabButton active={tab === "students"} onClick={() => setTab("students")} icon={<Users size={16} />} label="Élèves" />
        <TabButton active={tab === "classes"} onClick={() => setTab("classes")} icon={<GraduationCap size={16} />} label="Classes" />
        <TabButton active={tab === "subjects"} onClick={() => setTab("subjects")} icon={<BookOpen size={16} />} label="Matières" />
        <TabButton active={tab === "periods"} onClick={() => setTab("periods")} icon={<CalendarDays size={16} />} label="Périodes" />
      </div>

      {/* Content */}
      {tab === "students" && <StudentsView />}

      {tab === "classes" && (
        <section className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-white font-black uppercase tracking-widest text-sm">Gestion des classes</h2>
              <p className="text-gray-400 text-xs">Ajoutez des classes et assignez un titulaire (enseignant).</p>
            </div>
            {isSchoolAdmin && (
              <button
                onClick={() => {
                  setEditingClass(null);
                  setClassForm({ name: "", titulaireId: "" });
                  setIsClassModalOpen(true);
                }}
                className="bg-[#FF8C00] hover:bg-[#E67E00] text-white px-5 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-orange-900/20 active:scale-95"
              >
                <Plus size={16} /> Ajouter
              </button>
            )}
          </div>

          {loading ? (
            <div className="text-center py-10 text-gray-500 font-bold">Chargement...</div>
          ) : classes.length === 0 ? (
            <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
              <GraduationCap size={48} className="mx-auto text-blue-500/30 mb-4" />
              <p className="text-gray-400 font-bold">Aucune classe définie.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {classes.map((c) => (
                <div key={c.id} className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/30 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-white font-black uppercase tracking-tight truncate">{c.name}</p>
                    <p className="text-[10px] text-gray-500 uppercase tracking-widest mt-1">
                      Titulaire: <span className="text-blue-400 font-black">{c.titulaireName || "Non assigné"}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isSchoolAdmin && (
                      <>
                        <button
                          onClick={() => {
                            setEditingClass(c);
                            setClassForm({ name: c.name, titulaireId: c.titulaireId || "" });
                            setIsClassModalOpen(true);
                          }}
                          className="bg-white/5 hover:bg-white/10 text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-white/10"
                        >
                          Modifier
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm("Supprimer cette classe ?")) return;
                            await deleteDoc(doc(db, "school_classes", c.id));
                            await refreshAll();
                          }}
                          className="bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white p-2 rounded-xl border border-red-500/20 transition-all"
                          title="Supprimer"
                        >
                          <Trash2 size={16} />
                        </button>
                        <button
                          onClick={() => {
                            setAssignClass(c);
                            setAssignSubjectId("");
                            setAssignMaxPoints("");
                            setIsAssignModalOpen(true);
                          }}
                          className="bg-purple-500/10 hover:bg-purple-600 text-purple-300 hover:text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-purple-500/20"
                        >
                          Assigner matières
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "subjects" && (
        <section className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-white font-black uppercase tracking-widest text-sm">Liste des matières</h2>
              <p className="text-gray-400 text-xs">Créez les matières et définissez la cote maximale (ex: /40).</p>
            </div>
            {isSchoolAdmin && (
              <button
                onClick={() => {
                  setEditingSubject(null);
                  setSubjectForm({ name: "", maxPoints: "20" });
                  setIsSubjectModalOpen(true);
                }}
                className="bg-[#FF8C00] hover:bg-[#E67E00] text-white px-5 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-orange-900/20 active:scale-95"
              >
                <Plus size={16} /> Ajouter
              </button>
            )}
          </div>

          {loading ? (
            <div className="text-center py-10 text-gray-500 font-bold">Chargement...</div>
          ) : subjects.length === 0 ? (
            <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
              <BookOpen size={48} className="mx-auto text-blue-500/30 mb-4" />
              <p className="text-gray-400 font-bold">Aucune matière définie.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {subjects.map((s) => (
                <div key={s.id} className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/30">
                  <p className="text-white font-black uppercase tracking-tight">{s.name}</p>
                  <p className="text-[10px] text-gray-500 uppercase tracking-widest mt-2">
                    Maximum: <span className="text-[#F59E0B] font-black">/{s.maxPoints}</span>
                  </p>
                  {isSchoolAdmin && (
                    <div className="flex items-center gap-2 mt-4">
                      <button
                        onClick={() => {
                          setEditingSubject(s);
                          setSubjectForm({ name: s.name, maxPoints: String(s.maxPoints || 0) });
                          setIsSubjectModalOpen(true);
                        }}
                        className="bg-white/5 hover:bg-white/10 text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-white/10"
                      >
                        Modifier
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm("Supprimer cette matière ?")) return;
                          await deleteDoc(doc(db, "school_subjects", s.id));
                          await refreshAll();
                        }}
                        className="bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white p-2 rounded-xl border border-red-500/20 transition-all"
                        title="Supprimer"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "periods" && (
        <section className="bg-[#112240] p-6 rounded-[2rem] border border-blue-900/30 shadow-xl space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-white font-black uppercase tracking-widest text-sm">Périodes académiques</h2>
              <p className="text-gray-400 text-xs">Définissez l’ordre des périodes (P1, P2, Examen…).</p>
            </div>
            {isSchoolAdmin && (
              <button
                onClick={() => {
                  setEditingPeriod(null);
                  setPeriodForm({ name: "", order: String((periods[periods.length - 1]?.order || 0) + 1) });
                  setIsPeriodModalOpen(true);
                }}
                className="bg-[#FF8C00] hover:bg-[#E67E00] text-white px-5 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 shadow-lg shadow-orange-900/20 active:scale-95"
              >
                <Plus size={16} /> Ajouter
              </button>
            )}
          </div>

          {loading ? (
            <div className="text-center py-10 text-gray-500 font-bold">Chargement...</div>
          ) : periods.length === 0 ? (
            <div className="text-center py-12 bg-[#0A192F] rounded-2xl border border-blue-900/20">
              <CalendarDays size={48} className="mx-auto text-blue-500/30 mb-4" />
              <p className="text-gray-400 font-bold">Aucune période définie.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {periods.map((p) => (
                <div key={p.id} className="bg-[#0A192F] p-4 rounded-2xl border border-blue-900/30 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-white font-black uppercase tracking-tight truncate">
                      {p.order}. {p.name}
                    </p>
                  </div>
                  {isSchoolAdmin && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setEditingPeriod(p);
                          setPeriodForm({ name: p.name, order: String(p.order || 1) });
                          setIsPeriodModalOpen(true);
                        }}
                        className="bg-white/5 hover:bg-white/10 text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest border border-white/10"
                      >
                        Modifier
                      </button>
                      <button
                        onClick={async () => {
                          if (!confirm("Supprimer cette période ?")) return;
                          await deleteDoc(doc(db, "academic_periods", p.id));
                          await refreshAll();
                        }}
                        className="bg-red-500/10 hover:bg-red-500 text-red-400 hover:text-white p-2 rounded-xl border border-red-500/20 transition-all"
                        title="Supprimer"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modals */}
      {isClassModalOpen && isSchoolAdmin && (
        <Modal onClose={() => setIsClassModalOpen(false)} title={editingClass ? "Modifier la classe" : "Nouvelle classe"}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!schoolId) {
                showToast({ title: "Erreur", msg: "Contexte école manquant (schoolId).", color: "error" });
                return;
              }
              const name = classForm.name.trim();
              if (!name) {
                showToast({ title: "Erreur", msg: "Veuillez saisir le nom de la classe.", color: "error" });
                return;
              }
              setSaving((p) => ({ ...p, class: true }));
              try {
                const titulaire = teachers.find((t) => t.id === classForm.titulaireId);
                const payload: any = {
                  schoolId,
                  name,
                  titulaireId: classForm.titulaireId || null,
                  titulaireName: titulaire?.name || null,
                  updatedAt: serverTimestamp(),
                };
                if (!editingClass) payload.createdAt = serverTimestamp();
                if (editingClass) {
                  await updateDoc(doc(db, "school_classes", editingClass.id), payload);
                } else {
                  await addDoc(collection(db, "school_classes"), payload);
                }
                setIsClassModalOpen(false);
                showToast({ title: "Enregistré", msg: "Classe sauvegardée.", color: "success" });
                await refreshAll();
              } catch (err) {
                console.error("[AcademicCoreTabs] Save class error:", err);
                showToast({ title: "Erreur", msg: "Impossible d’enregistrer la classe.", color: "error" });
              } finally {
                setSaving((p) => ({ ...p, class: false }));
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Nom de la classe</label>
              <input
                value={classForm.name}
                onChange={(e) => setClassForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-bold"
                placeholder="Ex: 1ère Primaire A"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Titulaire (enseignant)</label>
              <select
                value={classForm.titulaireId}
                onChange={(e) => setClassForm((p) => ({ ...p, titulaireId: e.target.value }))}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-bold"
              >
                <option value="">Aucun</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-gray-500 mt-2">
                Seuls les membres du personnel avec rôle <b>Enseignant</b> apparaissent ici.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsClassModalOpen(false)}
                className="flex-1 bg-transparent border border-blue-900/50 text-gray-300 font-black py-3 rounded-xl hover:bg-blue-900/20 uppercase tracking-widest text-[10px]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving.class}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-black py-3 rounded-xl uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving.class ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />} Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {isSubjectModalOpen && isSchoolAdmin && (
        <Modal onClose={() => setIsSubjectModalOpen(false)} title={editingSubject ? "Modifier la matière" : "Nouvelle matière"}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const strictSchoolId = (user as any)?.schoolId;
              if (!strictSchoolId) {
                showToast({ title: "Erreur", msg: "School ID missing (currentUser.schoolId).", color: "error" });
                return;
              }
              const name = subjectForm.name.trim();
              const max = parseFloat(subjectForm.maxPoints);
              if (!name || isNaN(max) || max <= 0) {
                showToast({ title: "Erreur", msg: "Nom et maximum points requis.", color: "error" });
                return;
              }
              setSaving((p) => ({ ...p, subject: true }));
              try {
                const payload: {
                  name: string;
                  maxPoints: number;
                  schoolId: string;
                  createdAt?: any;
                  updatedAt: any;
                } = {
                  name,
                  maxPoints: max,
                  schoolId: strictSchoolId,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                };

                console.log("Data to save:", payload);

                if (editingSubject) {
                  const updatePayload: any = { ...payload };
                  delete updatePayload.createdAt;
                  await updateDoc(doc(db, "school_subjects", editingSubject.id), updatePayload);
                } else {
                  await addDoc(collection(db, "school_subjects"), payload);
                }
                setIsSubjectModalOpen(false);
                showToast({ title: "Enregistré", msg: "Matière sauvegardée.", color: "success" });
                await refreshAll();
              } catch (err: any) {
                console.error("[AcademicCoreTabs] Save subject error:", err);
                showToast({
                  title: "Erreur",
                  msg: `Impossible d’enregistrer la matière. ${err?.code || ""} ${err?.message || ""}`.trim(),
                  color: "error",
                });
              } finally {
                setSaving((p) => ({ ...p, subject: false }));
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Nom</label>
              <input
                value={subjectForm.name}
                onChange={(e) => setSubjectForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-bold"
                placeholder="Ex: Mathématiques"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Maximum points</label>
              <input
                type="number"
                min={1}
                step={1}
                value={subjectForm.maxPoints}
                onChange={(e) => setSubjectForm((p) => ({ ...p, maxPoints: e.target.value }))}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-black text-2xl"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsSubjectModalOpen(false)}
                className="flex-1 bg-transparent border border-blue-900/50 text-gray-300 font-black py-3 rounded-xl hover:bg-blue-900/20 uppercase tracking-widest text-[10px]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving.subject}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-black py-3 rounded-xl uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving.subject ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />} Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {isPeriodModalOpen && isSchoolAdmin && (
        <Modal onClose={() => setIsPeriodModalOpen(false)} title={editingPeriod ? "Modifier la période" : "Nouvelle période"}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!schoolId) {
                showToast({ title: "Erreur", msg: "Contexte école manquant (schoolId).", color: "error" });
                return;
              }
              const name = periodForm.name.trim();
              const ord = parseInt(periodForm.order, 10);
              if (!name || isNaN(ord) || ord <= 0) {
                showToast({ title: "Erreur", msg: "Nom et ordre requis.", color: "error" });
                return;
              }
              setSaving((p) => ({ ...p, period: true }));
              try {
                const payload: any = {
                  schoolId,
                  name,
                  order: ord,
                  updatedAt: serverTimestamp(),
                };
                if (!editingPeriod) payload.createdAt = serverTimestamp();
                if (editingPeriod) {
                  await updateDoc(doc(db, "academic_periods", editingPeriod.id), payload);
                } else {
                  await addDoc(collection(db, "academic_periods"), payload);
                }
                setIsPeriodModalOpen(false);
                showToast({ title: "Enregistré", msg: "Période sauvegardée.", color: "success" });
                await refreshAll();
              } catch (err) {
                console.error("[AcademicCoreTabs] Save period error:", err);
                showToast({ title: "Erreur", msg: "Impossible d’enregistrer la période.", color: "error" });
              } finally {
                setSaving((p) => ({ ...p, period: false }));
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Nom</label>
              <input
                value={periodForm.name}
                onChange={(e) => setPeriodForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-bold"
                placeholder="Ex: 1ère Période"
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Ordre</label>
              <input
                type="number"
                min={1}
                step={1}
                value={periodForm.order}
                onChange={(e) => setPeriodForm((p) => ({ ...p, order: e.target.value }))}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-black text-2xl"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsPeriodModalOpen(false)}
                className="flex-1 bg-transparent border border-blue-900/50 text-gray-300 font-black py-3 rounded-xl hover:bg-blue-900/20 uppercase tracking-widest text-[10px]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving.period}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-black py-3 rounded-xl uppercase tracking-widest text-[10px] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving.period ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />} Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}

      {isAssignModalOpen && isSchoolAdmin && assignClass && (
        <Modal onClose={() => setIsAssignModalOpen(false)} title={`Matières de ${assignClass.name}`}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!schoolId) return;
              if (!assignSubjectId) return;
              const subject = subjects.find((s) => s.id === assignSubjectId);
              if (!subject) return;
              const max = assignMaxPoints ? parseFloat(assignMaxPoints) : subject.maxPoints;
              if (!max || isNaN(max) || max <= 0) return;
              await addDoc(collection(db, "school_classes", assignClass.id, "subjects"), {
                schoolId,
                classId: assignClass.id,
                subjectId: subject.id,
                subjectName: subject.name,
                maxPoints: max,
                createdAt: serverTimestamp(),
              });
              setIsAssignModalOpen(false);
              setAssignClass(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Matière</label>
              <select
                value={assignSubjectId}
                onChange={(e) => {
                  const id = e.target.value;
                  setAssignSubjectId(id);
                  const s = subjects.find((x) => x.id === id);
                  setAssignMaxPoints(s ? String(s.maxPoints) : "");
                }}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-bold"
              >
                <option value="">Sélectionner...</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (/{s.maxPoints})
                  </option>
                ))}
              </select>
              {subjects.length === 0 && <p className="text-[10px] text-gray-500 mt-2">Créez d’abord les matières dans l’onglet Matières.</p>}
            </div>
            <div>
              <label className="block text-[10px] font-black text-gray-400 mb-2 uppercase tracking-widest">Maximum points (pour cette classe)</label>
              <input
                type="number"
                min={1}
                step={1}
                value={assignMaxPoints}
                onChange={(e) => setAssignMaxPoints(e.target.value)}
                className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 font-black text-2xl"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsAssignModalOpen(false)}
                className="flex-1 bg-transparent border border-blue-900/50 text-gray-300 font-black py-3 rounded-xl hover:bg-blue-900/20 uppercase tracking-widest text-[10px]"
              >
                Fermer
              </button>
              <button
                type="submit"
                className="flex-1 bg-purple-600 hover:bg-purple-500 text-white font-black py-3 rounded-xl uppercase tracking-widest text-[10px] flex items-center justify-center gap-2"
              >
                <CheckCircle size={16} /> Assigner
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

function TabButton(props: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={props.onClick}
      className={`px-4 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all flex items-center gap-2 border ${
        props.active ? "bg-blue-500/20 text-blue-300 border-blue-500/30" : "text-gray-400 hover:text-white border-transparent hover:border-blue-900/30"
      }`}
    >
      {props.icon}
      {props.label}
    </button>
  );
}

function Modal(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-[#112240] p-8 rounded-[2rem] border border-blue-500/30 w-full max-w-lg shadow-2xl animate-in zoom-in-95">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl font-black text-white">{props.title}</h2>
            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-1">Configuration académique</p>
          </div>
          <button onClick={props.onClose} className="text-gray-500 hover:text-white transition-colors font-black">
            ✕
          </button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

