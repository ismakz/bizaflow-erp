'use client';

import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
    Users,
    UserPlus,
    RefreshCw,
    ShieldAlert,
    Ban,
    CheckCircle2,
    Landmark,
    Link as LinkIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useTranslation, useLocaleFormat } from '@/lib/i18n-context';
import { translateMicrofinanceStaffRole } from '@/lib/dashboard-role-labels';
import {
    db,
    fetchStaff,
    recordStaff,
    updateStaff,
    Staff,
    fetchBranches,
    Branch,
} from '@/lib/firebase';
import {
    canManageMicrofinanceTeam,
    getMicrofinanceInstitutionId,
    isMicrofinancePlanUser,
    isMicrofinanceStaffRole,
    MF_STAFF_ROLES,
} from '@/lib/microfinance-rbac';

type Row = Staff & {
    microfinanceSuspended?: boolean;
    mfLastActiveAt?: unknown;
};

export default function MicrofinanceTeamPage() {
    const { t } = useTranslation();
    const { formatDateTime } = useLocaleFormat();
    const fmtLast = (ts: unknown) => {
        if (!ts) return '—';
        const d = (ts as { toDate?: () => Date }).toDate?.() ?? new Date(ts as string);
        if (Number.isNaN(d.getTime())) return '—';
        return formatDateTime(d);
    };
    const { user, profile, loading: authLoading } = useAuth();
    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const isAdmin = canManageMicrofinanceTeam(profile ?? undefined);

    const [rows, setRows] = useState<Row[]>([]);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [loading, setLoading] = useState(true);
    const [inviteOpen, setInviteOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [roleSavingId, setRoleSavingId] = useState<string | null>(null);
    const [credentials, setCredentials] = useState<{ email: string; pass: string } | null>(null);
    const [form, setForm] = useState({
        name: '',
        email: '',
        phone: '',
        password: '',
        branchId: '',
        microfinanceRole: 'mf_teller' as string,
    });

    const load = useCallback(async () => {
        if (!institutionId || !isAdmin) return;
        setLoading(true);
        try {
            const [list, br] = await Promise.all([fetchStaff(institutionId), fetchBranches(institutionId)]);
            setBranches(br);
            const enriched = await Promise.all(
                list.map(async (s) => {
                    try {
                        const snap = await getDoc(doc(db, 'users', s.id));
                        const u = snap.data() as Row | undefined;
                        return {
                            ...s,
                            microfinanceRole: u?.microfinanceRole ?? (s as Row).microfinanceRole,
                            microfinanceSuspended: u?.microfinanceSuspended === true,
                            mfLastActiveAt: u?.mfLastActiveAt,
                        } as Row;
                    } catch {
                        return s as Row;
                    }
                })
            );
            setRows(enriched);
        } finally {
            setLoading(false);
        }
    }, [institutionId, isAdmin]);

    useEffect(() => {
        load();
    }, [load]);

    const toggleSuspend = async (r: Row) => {
        if (!window.confirm(r.microfinanceSuspended ? 'Réactiver ce compte ?' : 'Suspendre l’accès MF pour ce compte ?')) return;
        try {
            await updateStaff(r.id, { microfinanceSuspended: !r.microfinanceSuspended });
            await load();
        } catch (e) {
            console.error(e);
            alert('Échec de la mise à jour.');
        }
    };

    const changeRole = async (r: Row, newRole: string) => {
        if (!isMicrofinanceStaffRole(newRole)) return;
        setRoleSavingId(r.id);
        try {
            await updateStaff(r.id, { microfinanceRole: newRole });
            await load();
        } catch (e) {
            console.error(e);
            alert('Échec de la mise à jour du rôle.');
        } finally {
            setRoleSavingId(null);
        }
    };

    const submitInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!institutionId) return;
        setSaving(true);
        setCredentials(null);
        try {
            const created = await recordStaff(
                {
                    merchantId: institutionId,
                    name: form.name,
                    email: form.email,
                    phone: form.phone,
                    role: 'Gérant',
                    branchId: form.branchId || '',
                    microfinanceRole: form.microfinanceRole,
                },
                form.password || undefined
            );
            setCredentials({ email: created.email!, pass: created.password! });
            setForm({
                name: '',
                email: '',
                phone: '',
                password: '',
                branchId: '',
                microfinanceRole: 'mf_teller',
            });
            await load();
        } catch (err: unknown) {
            alert(err instanceof Error ? err.message : 'Erreur à l’invitation');
        } finally {
            setSaving(false);
        }
    };

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <RefreshCw className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk || !isAdmin) {
        return (
            <div className="p-8 flex flex-col items-center gap-4 text-center max-w-md mx-auto">
                <ShieldAlert className="h-12 w-12 text-amber-500/80" />
                <h1 className="text-lg font-bold text-white">Accès réservé</h1>
                <p className="text-sm text-gray-400">
                    Seul l’administrateur de l’institution (plan Microfinance) peut gérer l’équipe et les rôles.
                </p>
                <Link href="/dashboard/microfinance" className="text-violet-400 text-sm hover:underline">
                    Retour tableau de bord MF
                </Link>
            </div>
        );
    }

    return (
        <div className="space-y-8 p-6 max-w-6xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Users className="h-6 w-6 text-violet-400" />
                    <div>
                        <h1 className="text-xl font-bold text-white">Équipe & permissions</h1>
                        <p className="text-xs text-gray-400">
                            Rôles, statuts et invitations — aligné RBAC microfinance (guichetier sans crédit, agent de crédit
                            sans caisse).
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => load()}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 text-sm text-gray-300 hover:bg-white/5"
                    >
                        <RefreshCw className="h-4 w-4" /> Actualiser
                    </button>
                    <button
                        type="button"
                        onClick={() => setInviteOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-500"
                    >
                        <UserPlus className="h-4 w-4" /> Inviter un employé
                    </button>
                    <Link
                        href="/dashboard/microfinance/admin"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-violet-500/40 text-violet-300 text-sm hover:bg-violet-500/10"
                    >
                        <Landmark className="h-4 w-4" /> Taux & direction
                    </Link>
                </div>
            </div>

            <div className="rounded-2xl border border-white/10 overflow-hidden bg-slate-900/40">
                <div className="px-4 py-3 border-b border-white/10 text-xs text-gray-500 uppercase tracking-wider">
                    Employés
                </div>
                {loading ? (
                    <div className="p-12 flex justify-center text-gray-500 text-sm">Chargement…</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-300">
                            <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-gray-500">
                                <tr>
                                    <th className="p-3">Nom</th>
                                    <th className="p-3">Email</th>
                                    <th className="p-3">Rôle MF</th>
                                    <th className="p-3">Statut</th>
                                    <th className="p-3">Dernière connexion</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="p-8 text-center text-gray-500">
                                            Aucun employé. Utilisez « Inviter un employé ».
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((r) => {
                                        const eff = r.microfinanceRole;
                                        const roleLabel =
                                            eff && isMicrofinanceStaffRole(eff)
                                                ? translateMicrofinanceStaffRole(t, eff)
                                                : eff || '—';
                                        const suspended = r.microfinanceSuspended === true;
                                        const selectValue =
                                            r.microfinanceRole && isMicrofinanceStaffRole(r.microfinanceRole)
                                                ? r.microfinanceRole
                                                : 'mf_teller';
                                        return (
                                            <tr key={r.id} className="border-t border-white/5 hover:bg-white/[0.02]">
                                                <td className="p-3 font-medium text-white">{r.name}</td>
                                                <td className="p-3 text-xs text-gray-400">{r.email || '—'}</td>
                                                <td className="p-3 text-xs min-w-[200px]">
                                                    {r.id === user?.uid ? (
                                                        <span className="text-gray-400">{roleLabel}</span>
                                                    ) : (
                                                        <select
                                                            disabled={roleSavingId === r.id}
                                                            value={selectValue}
                                                            onChange={(e) => void changeRole(r, e.target.value)}
                                                            className="w-full max-w-[220px] rounded-lg bg-slate-950 border border-white/10 px-2 py-1.5 text-gray-200 disabled:opacity-50"
                                                        >
                                                            {MF_STAFF_ROLES.map((role) => (
                                                                <option key={role} value={role}>
                                                                    {translateMicrofinanceStaffRole(t, role)}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    )}
                                                </td>
                                                <td className="p-3">
                                                    {suspended ? (
                                                        <span className="inline-flex items-center gap-1 text-rose-400 text-xs">
                                                            <Ban className="h-3 w-3" /> Suspendu
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs">
                                                            <CheckCircle2 className="h-3 w-3" /> Actif
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-xs text-gray-500">{fmtLast(r.mfLastActiveAt)}</td>
                                                <td className="p-3 text-right">
                                                    {r.id !== user?.uid && (
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleSuspend(r)}
                                                            className="text-xs text-amber-400 hover:underline"
                                                        >
                                                            {suspended ? 'Réactiver' : 'Suspendre'}
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <p className="text-[11px] text-gray-500 flex items-start gap-2">
                <LinkIcon className="h-4 w-4 shrink-0 mt-0.5" />
                « Dernière connexion » reflète la dernière activité sur le dashboard Microfinance (mise à jour côté client,
                fenêtre ~5 min), pas le dernier login Firebase Auth. La colonne Rôle MF est modifiable pour chaque employé
                (sauf votre propre ligne).
            </p>

            {inviteOpen && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
                    <div className="w-full max-w-md rounded-2xl border border-violet-500/30 bg-[#0f172a] p-6 shadow-xl space-y-4">
                        <h2 className="text-lg font-bold text-white flex items-center gap-2">
                            <UserPlus className="h-5 w-5 text-violet-400" /> Nouvel employé
                        </h2>
                        <form onSubmit={submitInvite} className="space-y-3">
                            <input
                                required
                                placeholder="Nom complet"
                                value={form.name}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            />
                            <input
                                required
                                type="email"
                                placeholder="Email (connexion)"
                                value={form.email}
                                onChange={(e) => setForm({ ...form, email: e.target.value })}
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            />
                            <input
                                required
                                placeholder="Téléphone"
                                value={form.phone}
                                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            />
                            <input
                                placeholder="Mot de passe (défaut si vide)"
                                type="password"
                                value={form.password}
                                onChange={(e) => setForm({ ...form, password: e.target.value })}
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            />
                            <select
                                value={form.branchId}
                                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            >
                                <option value="">Siège / agence principale</option>
                                {branches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                        {b.name}
                                    </option>
                                ))}
                            </select>
                            <select
                                required
                                value={form.microfinanceRole}
                                onChange={(e) => setForm({ ...form, microfinanceRole: e.target.value })}
                                className="w-full rounded-xl bg-slate-950 border border-violet-500/30 px-4 py-3 text-white text-sm"
                            >
                                {MF_STAFF_ROLES.map((role) => (
                                    <option key={role} value={role}>
                                        {translateMicrofinanceStaffRole(t, role)}
                                    </option>
                                ))}
                            </select>
                            {credentials && (
                                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200">
                                    Compte créé. Communiquez ces identifiants une seule fois :<br />
                                    <strong>{credentials.email}</strong> / <strong>{credentials.pass}</strong>
                                </div>
                            )}
                            <div className="flex gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setInviteOpen(false);
                                        setCredentials(null);
                                    }}
                                    className="flex-1 py-3 rounded-xl border border-white/10 text-gray-400 text-sm"
                                >
                                    Fermer
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="flex-1 py-3 rounded-xl bg-violet-600 text-white text-sm font-semibold disabled:opacity-50"
                                >
                                    {saving ? '…' : 'Créer le compte'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
