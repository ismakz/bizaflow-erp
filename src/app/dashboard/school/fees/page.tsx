"use client";

import { useState, useEffect } from "react";
import { auth, db } from "@/lib/firebase";
import { collection, query, where, getDocs, addDoc, serverTimestamp, doc, updateDoc, runTransaction, onSnapshot, orderBy, limit } from "firebase/firestore";
import { useAuth } from "@/lib/auth-context";
import { Wallet, Plus, Settings, Search, CheckCircle, AlertCircle, FileText, TrendingUp, CalendarDays } from "lucide-react";

export default function FeesManagementPage() {
    const { profile: user } = useAuth();
    const [activeTab, setActiveTab] = useState<'payments' | 'config'>('payments');
    
    // Data
    const [feesTypes, setFeesTypes] = useState<any[]>([]);
    const [students, setStudents] = useState<any[]>([]);
    const [transactions, setTransactions] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");

    // Modals
    const [isFeeTypeModalOpen, setIsFeeTypeModalOpen] = useState(false);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [selectedStudent, setSelectedStudent] = useState<any>(null);

    // Forms
    const [feeForm, setFeeForm] = useState({ name: "", amount: "" });
    const [paymentForm, setPaymentForm] = useState({ feeTypeId: "", amountPaid: "" });
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (user && user.businessType === 'school') {
            const schoolId = (user as any)?.schoolId || user?.uid;
            const unsubs: Array<() => void> = [];

            // Students (realtime) for debt analytics + quick lookups
            try {
                const stdQ = query(collection(db, "students"), where("schoolId", "==", schoolId));
                unsubs.push(onSnapshot(stdQ, (snap) => {
                    setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                }));
            } catch (e) {
                console.error(e);
            }

            // Transactions (realtime) for payments table
            try {
                const txQ = query(
                    collection(db, "transactions"),
                    where("schoolId", "==", schoolId),
                    orderBy("timestamp", "desc"),
                    limit(300)
                );
                unsubs.push(onSnapshot(txQ, (snap) => {
                    setTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
                }));
            } catch (e) {
                console.error(e);
            }

            // Keep legacy config (fees_types) as non-blocking
            fetchData();

            setLoading(false);
            return () => unsubs.forEach(u => u());
        }
    }, [user]);

    const fetchData = async () => {
        setLoading(true);
        try {
            const schoolId = (user as any)?.schoolId || user?.uid;
            const feesQ = query(collection(db, "fees_types"), where("schoolId", "==", schoolId));
            const feesSnap = await getDocs(feesQ);
            const feesData = feesSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            setFeesTypes(feesData);

            const stdQ = query(collection(db, "students"), where("schoolId", "==", schoolId));
            const stdSnap = await getDocs(stdQ);
            setStudents(stdSnap.docs.map(d => ({ id: d.id, ...d.data() })));
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const totalExpectedPerStudent = feesTypes.reduce((acc, f) => acc + (Number(f.amount) || 0), 0);

    const handleAddFeeType = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const schoolId = (user as any)?.schoolId || user?.uid;
            await addDoc(collection(db, "fees_types"), {
                schoolId,
                name: feeForm.name,
                amount: Number(feeForm.amount),
                createdAt: serverTimestamp()
            });
            setIsFeeTypeModalOpen(false);
            setFeeForm({ name: "", amount: "" });
            fetchData();
        } catch (error) {
            console.error(error);
        } finally {
            setIsSaving(false);
        }
    };

    const handleRecordPayment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedStudent || !paymentForm.feeTypeId || !paymentForm.amountPaid) return;
        setIsSaving(true);

        const amount = Number(paymentForm.amountPaid);
        const feeType = feesTypes.find(f => f.id === paymentForm.feeTypeId);

        try {
            await runTransaction(db, async (trans) => {
                const stdRef = doc(db, "students", selectedStudent.id);
                const stdSnap = await trans.get(stdRef);
                const stdData = stdSnap.data();

                const newPaid = (stdData?.amountPaid || 0) + amount;
                const newRemaining = Math.max(0, totalExpectedPerStudent - newPaid);

                // 1. Update Student
                trans.update(stdRef, {
                    amountPaid: newPaid,
                    amountRemaining: newRemaining,
                    updatedAt: serverTimestamp()
                });

                // 2. Add Payment Record
                const paymentRef = doc(collection(db, "fees_payments"));
                trans.set(paymentRef, {
                    schoolId: (user as any)?.schoolId || user?.uid,
                    studentId: selectedStudent.id,
                    studentName: selectedStudent.name,
                    feeTypeId: feeType.id,
                    feeTypeName: feeType.name,
                    amountPaid: amount,
                    timestamp: serverTimestamp(),
                    recordedBy: user?.uid
                });

                // 3. Add school accounting transaction (analytics table)
                const txRef = doc(collection(db, "transactions"));
                trans.set(txRef, {
                    schoolId: (user as any)?.schoolId || user?.uid,
                    studentId: selectedStudent.id,
                    studentName: selectedStudent.name,
                    className: selectedStudent.className || "",
                    amountPaid: amount,
                    totalDue: totalExpectedPerStudent,
                    balance: Math.max(0, totalExpectedPerStudent - newPaid),
                    category: feeType?.name || "Frais Scolaires",
                    timestamp: serverTimestamp(),
                    createdAt: serverTimestamp()
                });
            });

            setIsPaymentModalOpen(false);
            setPaymentForm({ feeTypeId: "", amountPaid: "" });
            fetchData();
            alert("Paiement enregistré avec succès !");
        } catch (error) {
            console.error(error);
            alert("Erreur lors de l'enregistrement du paiement");
        } finally {
            setIsSaving(false);
        }
    };

    if (!user || user.businessType !== 'school') return null;

    const filteredStudents = students.filter(s => 
        s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
        s.className.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const safeNum = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const totalCollected = transactions.reduce((acc, tx) => acc + safeNum(tx.amountPaid), 0);
    const totalDebt = students.reduce((acc, s) => acc + safeNum(s.amountRemaining), 0);
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todaysPayments = transactions.filter((tx) => {
        const t = (tx.timestamp && typeof tx.timestamp.toDate === "function") ? tx.timestamp.toDate().getTime() : (tx.timestamp?.seconds ? tx.timestamp.seconds * 1000 : 0);
        return t >= todayStart;
    });
    const filteredTransactions = transactions.filter((tx) => {
        const s = `${tx.studentName || ""} ${tx.className || ""} ${tx.category || ""}`.toLowerCase();
        return s.includes(searchTerm.toLowerCase());
    });

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-2xl font-black text-white flex items-center gap-3">
                        <Wallet className="text-[#F59E0B]" />
                        Frais & Recouvrement
                    </h1>
                    <p className="text-gray-400 text-sm">Gérez les paiements, reçus et vérifiez les soldes restants</p>
                </div>
            </div>

            <div className="flex border-b border-blue-900/30 gap-8">
                <button 
                    onClick={() => setActiveTab('payments')}
                    className={`pb-4 text-sm font-black uppercase tracking-widest transition-all ${activeTab === 'payments' ? 'text-[#F59E0B] border-b-2 border-[#F59E0B]' : 'text-gray-500 hover:text-gray-300'}`}
                >
                    Fiches de Paiements
                </button>
                <button 
                    onClick={() => setActiveTab('config')}
                    className={`pb-4 text-sm font-black uppercase tracking-widest transition-all ${activeTab === 'config' ? 'text-blue-400 border-b-2 border-blue-400' : 'text-gray-500 hover:text-gray-300'}`}
                >
                    Configuration des Frais
                </button>
            </div>

            {loading ? (
                <div className="text-center py-10 text-gray-500">Chargement...</div>
            ) : activeTab === 'config' ? (
                <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/30">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-black text-white">Types de Frais Autorisés</h2>
                        <button 
                            onClick={() => setIsFeeTypeModalOpen(true)}
                            className="bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-white px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2"
                        >
                            <Plus size={16} /> Ajouter
                        </button>
                    </div>

                    {feesTypes.length === 0 ? (
                        <div className="text-center py-10">
                            <Settings size={48} className="mx-auto text-gray-600 mb-4" />
                            <p className="text-gray-400 font-bold">Aucun type de frais configuré.</p>
                            <p className="text-xs text-gray-500">Exemple: Inscription, Minerval, Frais d'État...</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {feesTypes.map(f => (
                                <div key={f.id} className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/30">
                                    <h3 className="font-black text-white uppercase text-sm mb-2">{f.name}</h3>
                                    <p className="text-2xl font-black text-[#F59E0B]">${f.amount}</p>
                                </div>
                            ))}
                            <div className="bg-gradient-to-br from-blue-900/20 to-transparent p-5 rounded-2xl border border-blue-500/30">
                                <h3 className="font-black text-white uppercase text-sm mb-2">Total Attendu / Élève</h3>
                                <p className="text-2xl font-black text-blue-400">${totalExpectedPerStudent}</p>
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/30">
                    {/* Analytics */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                        <div className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/30">
                            <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-2 flex items-center gap-2">
                                <TrendingUp size={14} className="text-[#14B8A6]" /> Recettes Totales
                            </p>
                            <p className="text-3xl font-black text-[#14B8A6]">${totalCollected.toFixed(2)}</p>
                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-2">Somme de tous les paiements</p>
                        </div>
                        <div className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/30">
                            <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-2 flex items-center gap-2">
                                <AlertCircle size={14} className="text-red-400" /> Reste à Recouvrer
                            </p>
                            <p className="text-3xl font-black text-red-400">${totalDebt.toFixed(2)}</p>
                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-2">Dette totale (tous les élèves)</p>
                        </div>
                        <div className="bg-[#0A192F] p-5 rounded-2xl border border-blue-900/30">
                            <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mb-2 flex items-center gap-2">
                                <CalendarDays size={14} className="text-[#F59E0B]" /> Aujourd’hui
                            </p>
                            <p className="text-3xl font-black text-[#F59E0B]">${todaysPayments.reduce((a, t) => a + safeNum(t.amountPaid), 0).toFixed(2)}</p>
                            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-2">{todaysPayments.length} paiement(s) reçu(s)</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 mb-6 bg-[#0A192F] p-3 rounded-2xl border border-blue-900/30">
                        <Search className="text-gray-500" />
                        <input 
                            type="text"
                            placeholder="Rechercher dans les paiements (élève, classe, catégorie)..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="bg-transparent border-none text-white outline-none w-full"
                        />
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="text-xs uppercase text-gray-500 border-b border-blue-900/30">
                                    <th className="pb-3 px-4 font-black">Date</th>
                                    <th className="pb-3 px-4 font-black">Élève</th>
                                    <th className="pb-3 px-4 font-black">Classe</th>
                                    <th className="pb-3 px-4 font-black">Catégorie</th>
                                    <th className="pb-3 px-4 font-black text-[#14B8A6]">Payé</th>
                                    <th className="pb-3 px-4 font-black text-red-400">Dette</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredTransactions.map((tx) => {
                                    const t = (tx.timestamp && typeof tx.timestamp.toDate === "function") ? tx.timestamp.toDate() : (tx.timestamp?.seconds ? new Date(tx.timestamp.seconds * 1000) : null);
                                    const dateStr = t ? t.toLocaleString() : "—";
                                    const paid = safeNum(tx.amountPaid);
                                    const debt = safeNum(tx.balance);
                                    return (
                                        <tr key={tx.id} className="border-b border-blue-900/10 hover:bg-blue-500/5 transition-colors">
                                            <td className="py-4 px-4 text-gray-400 text-xs font-bold whitespace-nowrap">{dateStr}</td>
                                            <td className="py-4 px-4">
                                                <p className="font-bold text-white">{tx.studentName || "—"}</p>
                                                <p className="text-[10px] text-gray-500 font-black uppercase tracking-widest">ID: {(tx.studentId || "").toString().slice(0, 8)}</p>
                                            </td>
                                            <td className="py-4 px-4 text-blue-400 font-bold text-sm">{(tx.className || "").toString()}</td>
                                            <td className="py-4 px-4">
                                                <span className="text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded-full border border-blue-900/30 bg-blue-500/5 text-gray-200">
                                                    {(tx.category || "Frais Scolaires").toString()}
                                                </span>
                                            </td>
                                            <td className="py-4 px-4 font-black text-[#14B8A6]">${paid.toFixed(2)}</td>
                                            <td className="py-4 px-4 font-black text-red-400">${debt.toFixed(2)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Modal ADD FEE TYPE */}
            {isFeeTypeModalOpen && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-[#112240] p-8 rounded-3xl border border-blue-500/30 w-full max-w-sm animate-in zoom-in-95">
                        <h2 className="text-xl font-black text-white mb-6">Nouveau Frais</h2>
                        <form onSubmit={handleAddFeeType} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-gray-400 mb-2 uppercase">Nom (Ex: Minerval, Inscription)</label>
                                <input 
                                    type="text" 
                                    required 
                                    value={feeForm.name} 
                                    onChange={(e) => setFeeForm({...feeForm, name: e.target.value})}
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-gray-400 mb-2 uppercase">Montant Annuel ($)</label>
                                <input 
                                    type="number" 
                                    required 
                                    value={feeForm.amount} 
                                    onChange={(e) => setFeeForm({...feeForm, amount: e.target.value})}
                                    className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-2xl font-black"
                                />
                            </div>
                            <div className="flex gap-4 mt-8">
                                <button type="button" onClick={() => setIsFeeTypeModalOpen(false)} className="flex-1 bg-transparent border border-blue-900/50 text-white font-bold py-3 rounded-xl hover:bg-blue-900/20">Annuler</button>
                                <button type="submit" disabled={isSaving} className="flex-1 bg-blue-500 hover:bg-blue-600 text-white font-bold py-3 rounded-xl disabled:opacity-50">Ajouter</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal ENCAISSEMENT */}
            {isPaymentModalOpen && selectedStudent && (
                 <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                 <div className="bg-[#112240] p-8 rounded-3xl border border-[#F59E0B]/30 w-full max-w-sm animate-in zoom-in-95 relative overflow-hidden">
                     <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#F59E0B] to-yellow-500"></div>
                     <h2 className="text-xl font-black text-white mb-2">Reçu de Paiement</h2>
                     <p className="text-sm font-bold text-gray-400 mb-6 uppercase flex items-center gap-2"><FileText size={16} /> {selectedStudent.name}</p>
                     <form onSubmit={handleRecordPayment} className="space-y-4">
                         <div>
                             <label className="block text-xs font-bold text-gray-400 mb-2 uppercase">Motif du paiement</label>
                             <select 
                                 required 
                                 value={paymentForm.feeTypeId} 
                                 onChange={(e) => setPaymentForm({...paymentForm, feeTypeId: e.target.value})}
                                 className="w-full bg-[#0A192F] border border-blue-900/30 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#F59E0B]"
                             >
                                 <option value="">Sélectionner un motif...</option>
                                 {feesTypes.map(f => (
                                     <option key={f.id} value={f.id}>{f.name} - ${f.amount}/an</option>
                                 ))}
                             </select>
                         </div>
                         <div>
                             <label className="block text-xs font-bold text-gray-400 mb-2 uppercase">Montant Versé ($)</label>
                             <input 
                                 type="number" 
                                 required 
                                 max="10000"
                                 value={paymentForm.amountPaid} 
                                 onChange={(e) => setPaymentForm({...paymentForm, amountPaid: e.target.value})}
                                 className="w-full bg-[#0A192F] border border-[#F59E0B]/30 rounded-xl px-4 py-3 text-[#F59E0B] focus:outline-none focus:border-[#F59E0B] text-3xl font-black"
                             />
                         </div>
                         <div className="flex gap-4 mt-8">
                             <button type="button" onClick={() => setIsPaymentModalOpen(false)} className="flex-1 bg-transparent border border-blue-900/50 text-white font-bold py-3 rounded-xl hover:bg-blue-900/20">Annuler</button>
                             <button type="submit" disabled={isSaving} className="flex-1 bg-[#F59E0B] hover:bg-[#D97706] text-white shadow-lg shadow-[#F59E0B]/20 font-bold py-3 rounded-xl disabled:opacity-50 uppercase tracking-widest text-xs">
                                {isSaving ? "Enregistrement..." : "Valider"}
                             </button>
                         </div>
                     </form>
                 </div>
             </div>
            )}
        </div>
    );
}
