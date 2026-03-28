'use client';

import { useEffect, useState, useCallback } from 'react';
import {
    Users, Plus, Search, CheckCircle2, Eye,
    UserCheck, AlertTriangle, X, Printer, Download, Loader2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, getMerchantPlan } from '@/lib/firebase';
import { getMicrofinanceInstitutionId, isMicrofinancePlanUser, resolveEffectiveMfRole } from '@/lib/microfinance-rbac';
import {
    createMember, subscribeMembers, openAccount, subscribeAccounts, subscribeLoans, calcInternalCreditScore,
    validateAndActivateMember,
} from '@/lib/microfinance-logic';
import {
    MFMember, MFAccount, MFBeneficiary, MF_ACCOUNT_TYPE_LABELS,
    MFAccountType, MFLoan,
} from '@/lib/microfinance-types';
import {
    downloadAccountContractPDF,
    buildMfInstitutionBranding,
    brandingProfileForMicrofinanceStaff,
} from '@/lib/microfinance-print';
import { QRCodeSVG } from 'qrcode.react';
import { encodeMemberQrPayload } from '@/lib/microfinance-member-qr';
// ---------------------------------------------------------------------------
// New Member Form
// ---------------------------------------------------------------------------

const EMPTY_BENEFICIARY: MFBeneficiary = { name: '', relationship: '', phone: '', percentage: 100 };

interface MemberFormData {
    fullName: string;
    gender: 'M' | 'F' | '';
    dateOfBirth: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    occupation: string;
    nationalId: string;
    nationalIdType: 'cni' | 'passport' | 'permis';
    beneficiaries: MFBeneficiary[];
    // Initial account
    openInitialAccount: boolean;
    initialAccountType: MFAccountType;
    initialInterestRate: string;
    notes: string;
}

const EMPTY_FORM: MemberFormData = {
    fullName: '', gender: '', dateOfBirth: '', phone: '', email: '',
    address: '', city: '', occupation: '',
    nationalId: '', nationalIdType: 'cni',
    beneficiaries: [{ ...EMPTY_BENEFICIARY }],
    openInitialAccount: true, initialAccountType: 'savings',
    initialInterestRate: '4',
    notes: '',
};

function NewMemberModal({ onClose, onSaved, institutionId, agentId, agentName }:
    { onClose: () => void; onSaved: () => void; institutionId: string; agentId: string; agentName: string }
) {
    const [form, setForm] = useState<MemberFormData>(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState('');

    const set = (key: keyof MemberFormData, val: unknown) => setForm(f => ({ ...f, [key]: val }));

    const updateBeneficiary = (i: number, key: keyof MFBeneficiary, val: string | number) => {
        const b = [...form.beneficiaries];
        b[i] = { ...b[i], [key]: val };
        set('beneficiaries', b);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErr('');
        if (!form.fullName || !form.phone || !form.nationalId) {
            setErr('Nom, téléphone et N° CNI sont obligatoires.'); return;
        }
        setSaving(true);
        try {
            const { id: memberId, memberNumber } = await createMember(
                institutionId,
                {
                    fullName: form.fullName,
                    phone: form.phone,
                    email: form.email || undefined,
                    address: form.address || undefined,
                    city: form.city || undefined,
                    occupation: form.occupation || undefined,
                    nationalId: form.nationalId,
                    nationalIdType: form.nationalIdType,
                    gender: (form.gender as 'M' | 'F') || undefined,
                    dateOfBirth: form.dateOfBirth || undefined,
                    beneficiaries: form.beneficiaries.filter(b => b.name),
                    status: 'active',
                    createdBy: agentId,
                    kycVerified: false,
                    notes: form.notes || undefined,
                },
                agentName,
            );
            if (form.openInitialAccount) {
                await openAccount(
                    institutionId, memberId, form.fullName, memberNumber,
                    form.initialAccountType,
                    parseFloat(form.initialInterestRate) || 4,
                    agentId,
                );
            }
            onSaved();
        } catch (e: unknown) {
            setErr(e instanceof Error ? e.message : 'Erreur lors de la création');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#111827] border border-white/10 rounded-2xl shadow-2xl">
                <div className="sticky top-0 bg-[#111827] border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <UserCheck className="h-5 w-5 text-violet-400" />
                        <h2 className="text-white font-semibold">Nouveau Membre / KYC</h2>
                    </div>
                    <button onClick={onClose} className="text-gray-400 hover:text-white">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5">
                    {err && <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3">{err}</p>}

                    <section>
                        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Identité</h3>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="col-span-2">
                                <label className="block text-xs text-gray-400 mb-1">Nom complet *</label>
                                <input value={form.fullName} onChange={e => set('fullName', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-400"
                                    placeholder="Prénom NOM" required />
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Genre</label>
                                <select value={form.gender} onChange={e => set('gender', e.target.value)}
                                    className="w-full bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
                                    <option value="">—</option>
                                    <option value="M">Masculin</option>
                                    <option value="F">Féminin</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Date de naissance</label>
                                <input type="date" value={form.dateOfBirth} onChange={e => set('dateOfBirth', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Téléphone *</label>
                                <input value={form.phone} onChange={e => set('phone', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                                    placeholder="+243..." required />
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Email</label>
                                <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Type pièce d'identité</label>
                                <select value={form.nationalIdType} onChange={e => set('nationalIdType', e.target.value)}
                                    className="w-full bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
                                    <option value="cni">CNI</option>
                                    <option value="passport">Passeport</option>
                                    <option value="permis">Permis de conduire</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">N° pièce d'identité *</label>
                                <input value={form.nationalId} onChange={e => set('nationalId', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" required />
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Adresse</label>
                                <input value={form.address} onChange={e => set('address', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs text-gray-400 mb-1">Ville</label>
                                <input value={form.city} onChange={e => set('city', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                            </div>
                            <div className="col-span-2">
                                <label className="block text-xs text-gray-400 mb-1">Profession</label>
                                <input value={form.occupation} onChange={e => set('occupation', e.target.value)}
                                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                            </div>
                        </div>
                    </section>

                    <section>
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Bénéficiaires</h3>
                            <button type="button" onClick={() => set('beneficiaries', [...form.beneficiaries, { ...EMPTY_BENEFICIARY, percentage: 0 }])}
                                className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1">
                                <Plus className="h-3 w-3" /> Ajouter
                            </button>
                        </div>
                        {form.beneficiaries.map((b, i) => (
                            <div key={i} className="grid grid-cols-4 gap-2 mb-2">
                                <input value={b.name} onChange={e => updateBeneficiary(i, 'name', e.target.value)}
                                    placeholder="Nom" className="col-span-1 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs" />
                                <input value={b.relationship} onChange={e => updateBeneficiary(i, 'relationship', e.target.value)}
                                    placeholder="Lien" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs" />
                                <input value={b.phone} onChange={e => updateBeneficiary(i, 'phone', e.target.value)}
                                    placeholder="Téléphone" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs" />
                                <input type="number" value={b.percentage} onChange={e => updateBeneficiary(i, 'percentage', parseFloat(e.target.value))}
                                    placeholder="%" className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs" />
                            </div>
                        ))}
                    </section>

                    <section>
                        <label className="flex items-center gap-2 cursor-pointer mb-3">
                            <input type="checkbox" checked={form.openInitialAccount}
                                onChange={e => set('openInitialAccount', e.target.checked)}
                                className="accent-violet-500" />
                            <span className="text-sm text-gray-300">Ouvrir un compte à l'inscription</span>
                        </label>
                        {form.openInitialAccount && (
                            <div className="grid grid-cols-2 gap-3 pl-5 border-l-2 border-violet-500/30">
                                <div>
                                    <label className="block text-xs text-gray-400 mb-1">Type de compte</label>
                                    <select value={form.initialAccountType}
                                        onChange={e => set('initialAccountType', e.target.value as MFAccountType)}
                                        className="w-full bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm">
                                        {(Object.keys(MF_ACCOUNT_TYPE_LABELS) as MFAccountType[]).map(t => (
                                            <option key={t} value={t}>{MF_ACCOUNT_TYPE_LABELS[t]}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs text-gray-400 mb-1">Taux d'intérêt annuel (%)</label>
                                    <input type="number" step="0.1" value={form.initialInterestRate}
                                        onChange={e => set('initialInterestRate', e.target.value)}
                                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm" />
                                </div>
                            </div>
                        )}
                    </section>

                    <div>
                        <label className="block text-xs text-gray-400 mb-1">Notes internes</label>
                        <textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2}
                            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm resize-none" />
                    </div>

                    <div className="flex gap-3 pt-2">
                        <button type="button" onClick={onClose}
                            className="flex-1 py-2 rounded-lg border border-white/10 text-gray-300 text-sm hover:bg-white/5">
                            Annuler
                        </button>
                        <button type="submit" disabled={saving}
                            className="flex-1 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 disabled:opacity-50">
                            {saving ? 'Enregistrement...' : 'Créer le membre'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Member Detail Panel
// ---------------------------------------------------------------------------

function MemberDetail({
    member,
    institutionId,
    verifierUid,
    canValidateKyc,
    onClose,
    onPrint,
    onValidated,
}: {
    member: MFMember;
    institutionId: string;
    verifierUid: string;
    canValidateKyc: boolean;
    onClose: () => void;
    onPrint: () => void;
    onValidated: () => void;
}) {
    const [validating, setValidating] = useState(false);
    const [validateErr, setValidateErr] = useState('');
    const [prefLang, setPrefLang] = useState(member.preferredLanguage || 'fr');
    const [langSaving, setLangSaving] = useState(false);
    const kycDone = member.kycStatus === 'verified' || member.kycVerified === true;

    const qrPayload =
        member.id ? encodeMemberQrPayload(institutionId, member.id, member.memberNumber) : '';

    const savePreferredLanguage = async () => {
        if (!member.id) return;
        setLangSaving(true);
        try {
            await updateDoc(doc(db, 'mf_members', member.id), {
                preferredLanguage: prefLang,
                updatedAt: serverTimestamp(),
            });
            onValidated();
        } catch (e: unknown) {
            setValidateErr(e instanceof Error ? e.message : 'Erreur');
        } finally {
            setLangSaving(false);
        }
    };

    const handleValidateKyc = async () => {
        if (!member.id || !verifierUid) return;
        setValidateErr('');
        setValidating(true);
        try {
            await validateAndActivateMember(institutionId, member.id, verifierUid);
            onValidated();
        } catch (e: unknown) {
            setValidateErr(e instanceof Error ? e.message : 'Erreur lors de la validation');
        } finally {
            setValidating(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-lg bg-[#111827] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
                <div className="border-b border-white/10 px-6 py-4 flex items-center justify-between">
                    <div>
                        <h2 className="text-white font-semibold">{member.fullName}</h2>
                        <p className="text-xs text-violet-400">{member.memberNumber}</p>
                    </div>
                    <div className="flex items-center gap-2">
                        {canValidateKyc && !kycDone && (
                            <button
                                type="button"
                                onClick={() => void handleValidateKyc()}
                                disabled={validating}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 rounded-lg hover:bg-emerald-600/35 disabled:opacity-50"
                            >
                                <UserCheck className="h-3.5 w-3.5" />
                                {validating ? 'Validation…' : 'Vérifier & Valider'}
                            </button>
                        )}
                        <button onClick={onPrint} className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 rounded-lg hover:bg-indigo-600/30">
                            <Printer className="h-3.5 w-3.5" /> Contrat PDF
                        </button>
                        <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="h-5 w-5" /></button>
                    </div>
                </div>
                <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                    {validateErr && (
                        <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg p-2">{validateErr}</p>
                    )}
                    <div className="grid grid-cols-2 gap-3 text-sm">
                        {[
                            ['Téléphone', member.phone],
                            ['Email', member.email ?? '—'],
                            ['Ville', member.city ?? '—'],
                            ['Profession', member.occupation ?? '—'],
                            ['N° CNI', member.nationalId],
                            ['Statut KYC', member.kycStatus === 'rejected' ? '✗ Rejeté' : (member.kycStatus === 'verified' || member.kycVerified) ? '✓ Vérifié' : '⏳ En attente'],
                        ].map(([k, v]) => (
                            <div key={k}>
                                <p className="text-xs text-gray-500">{k}</p>
                                <p className="text-gray-200">{v}</p>
                            </div>
                        ))}
                    </div>
                    {qrPayload && (
                        <div className="rounded-xl border border-white/10 bg-black/20 p-4 flex flex-col sm:flex-row gap-4 items-center">
                            <div className="bg-white p-2 rounded-lg shrink-0">
                                <QRCodeSVG value={qrPayload} size={120} level="M" />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-xs text-violet-300 font-semibold mb-1">QR guichet</p>
                                <p className="text-[10px] text-gray-500 break-all font-mono">{qrPayload}</p>
                                <p className="text-[10px] text-gray-600 mt-2">À scanner ou coller dans la recherche guichet.</p>
                            </div>
                        </div>
                    )}

                    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2">
                        <p className="text-xs text-gray-400 uppercase tracking-wide">Langue SMS (reçus)</p>
                        <div className="flex flex-wrap gap-2 items-center">
                            <select
                                value={prefLang}
                                onChange={(e) => setPrefLang(e.target.value)}
                                className="flex-1 min-w-[140px] bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                            >
                                <option value="fr">Français</option>
                                <option value="en">English</option>
                                <option value="ln">Lingala</option>
                                <option value="sw">Kiswahili</option>
                                <option value="rw">Kinyarwanda</option>
                            </select>
                            <button
                                type="button"
                                onClick={() => void savePreferredLanguage()}
                                disabled={langSaving}
                                className="px-3 py-2 rounded-lg bg-violet-600 text-white text-xs hover:bg-violet-500 disabled:opacity-50"
                            >
                                {langSaving ? '…' : 'Enregistrer'}
                            </button>
                        </div>
                    </div>

                    {member.beneficiaries.length > 0 && (
                        <div>
                            <p className="text-xs text-gray-400 uppercase tracking-wide mb-2">Bénéficiaires</p>
                            {member.beneficiaries.map((b, i) => (
                                <div key={i} className="flex justify-between text-sm text-gray-300 border-b border-white/5 py-1">
                                    <span>{b.name} ({b.relationship})</span>
                                    <span>{b.percentage}%</span>
                                </div>
                            ))}
                        </div>
                    )}
                    {member.notes && <p className="text-xs text-gray-400 italic">{member.notes}</p>}
                </div>
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function MembersPage() {
    const { user, profile, loading: authLoading } = useAuth();
    const [members, setMembers] = useState<MFMember[]>([]);
    const [accounts, setAccounts] = useState<MFAccount[]>([]);
    const [loans, setLoans] = useState<MFLoan[]>([]);
    const [search, setSearch] = useState('');
    const [showNew, setShowNew] = useState(false);
    const [selected, setSelected] = useState<MFMember | null>(null);
    const [filter, setFilter] = useState<'all' | 'active' | 'suspended'>('all');
    const [printingId, setPrintingId] = useState<string | null>(null);
    const [scoreTooltip, setScoreTooltip] = useState<string | null>(null);
    const [kycToast, setKycToast] = useState<string | null>(null);
    const [institutionMerchant, setInstitutionMerchant] = useState<Record<string, unknown> | null>(null);

    const institutionId = getMicrofinanceInstitutionId(profile ?? undefined);
    const planOk = isMicrofinancePlanUser(profile ?? undefined);
    const mfRole = resolveEffectiveMfRole(profile ?? undefined);
    const canValidateKyc = mfRole === 'mf_super_admin' || mfRole === 'mf_agency_manager';

    useEffect(() => {
        if (!institutionId || !planOk) return;
        const u1 = subscribeMembers(institutionId, setMembers);
        const u2 = subscribeAccounts(institutionId, setAccounts);
        const u3 = subscribeLoans(institutionId, setLoans);
        return () => { u1(); u2(); u3(); };
    }, [institutionId, planOk]);

    useEffect(() => {
        if (!institutionId) return;
        return onSnapshot(doc(db, 'users', institutionId), (snap) => {
            setInstitutionMerchant(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
        });
    }, [institutionId]);

    const handlePrintContract = async (m: MFMember) => {
        setPrintingId(m.id ?? '');
        const memberAccounts = accounts.filter(a => a.memberId === m.id);
        const firstAccount = memberAccounts[0] ?? {
            id: '',
            institutionId,
            memberId: m.id ?? '',
            memberName: m.fullName,
            accountNumber: m.memberNumber + '-001',
            type: 'savings' as const,
            balance: 0,
            interestRate: 4,
            status: 'active' as const,
            openedAt: new Date(),
            openedBy: user?.uid ?? '',
            totalDeposits: 0,
            totalWithdrawals: 0,
            totalInterestEarned: 0,
        };
        const brandSource =
            brandingProfileForMicrofinanceStaff(
                profile ?? undefined,
                institutionMerchant as Parameters<typeof brandingProfileForMicrofinanceStaff>[1],
            ) ?? profile;
        const branding = buildMfInstitutionBranding(
            brandSource ?? undefined,
            user,
            (brandSource as { agencyAddress?: string })?.agencyAddress ?? '',
        );
        await downloadAccountContractPDF(m, firstAccount, branding);
        setPrintingId(null);
    };

    const filtered = members.filter(m => {
        const matchSearch = m.fullName.toLowerCase().includes(search.toLowerCase()) ||
            m.memberNumber.toLowerCase().includes(search.toLowerCase()) ||
            m.phone.includes(search);
        const matchFilter = filter === 'all' || m.status === filter;
        return matchSearch && matchFilter;
    });

    if (authLoading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 text-violet-400 animate-spin" />
            </div>
        );
    }

    if (!planOk) {
        return <div className="p-6 text-gray-400 text-sm">Module réservé au plan Microfinance.</div>;
    }

    return (
        <div className="space-y-6 p-6">
            {kycToast && (
                <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-600/95 border border-emerald-400/50 text-white text-sm font-medium shadow-xl">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    {kycToast}
                    <button type="button" onClick={() => setKycToast(null)} className="ml-2 text-white/80 hover:text-white">×</button>
                </div>
            )}
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Users className="h-5 w-5 text-violet-400" />
                    <div>
                        <h1 className="text-lg font-bold text-white">Gestion des Membres</h1>
                        <p className="text-xs text-gray-400">{members.length} membres enregistrés</p>
                    </div>
                </div>
                <button
                    onClick={() => setShowNew(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-violet-600 text-white rounded-lg text-sm hover:bg-violet-700"
                >
                    <Plus className="h-4 w-4" /> Nouveau membre
                </button>
            </div>

            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Rechercher nom, N° membre, téléphone..."
                        className="w-full pl-9 pr-4 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm focus:outline-none focus:border-violet-400"
                    />
                </div>
                <select
                    value={filter}
                    onChange={e => setFilter(e.target.value as typeof filter)}
                    className="bg-[#1a2235] border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                >
                    <option value="all">Tous</option>
                    <option value="active">Actifs</option>
                    <option value="suspended">Suspendus</option>
                </select>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-b border-white/10 text-gray-400 text-xs uppercase tracking-wide">
                            <th className="px-4 py-3 text-left">N° Membre</th>
                            <th className="px-4 py-3 text-left">Nom complet</th>
                            <th className="px-4 py-3 text-left">Téléphone</th>
                            <th className="px-4 py-3 text-left">KYC</th>
                            <th className="px-4 py-3 text-left">Score</th>
                            <th className="px-4 py-3 text-left">Statut</th>
                            <th className="px-4 py-3 text-left">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="px-4 py-12 text-center text-gray-500 text-sm">
                                    {search ? 'Aucun résultat' : 'Aucun membre enregistré. Cliquez sur "Nouveau membre".'}
                                </td>
                            </tr>
                        ) : filtered.map(m => {
                            const grade = calcInternalCreditScore(m, loans, accounts);
                            return (
                            <tr key={m.id} className="border-b border-white/5 hover:bg-white/3 transition">
                                <td className="px-4 py-3 text-violet-400 font-mono text-xs">{m.memberNumber}</td>
                                <td className="px-4 py-3 text-white font-medium">{m.fullName}</td>
                                <td className="px-4 py-3 text-gray-300">{m.phone}</td>
                                <td className="px-4 py-3">
                                    {m.kycStatus === 'rejected'
                                        ? <span className="flex items-center gap-1 text-red-400 text-xs"><AlertTriangle className="h-3 w-3" /> Rejeté</span>
                                        : (m.kycStatus === 'verified' || m.kycVerified)
                                            ? <span className="flex items-center gap-1 text-green-400 text-xs"><CheckCircle2 className="h-3 w-3" /> Vérifié</span>
                                            : <span className="flex items-center gap-1 text-yellow-400 text-xs"><AlertTriangle className="h-3 w-3" /> En attente</span>}
                                </td>
                                <td className="px-4 py-3">
                                    <div className="relative inline-block">
                                        <button
                                            onMouseEnter={() => setScoreTooltip(m.id ?? null)}
                                            onMouseLeave={() => setScoreTooltip(null)}
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${grade.bgColor} ${grade.color} cursor-default`}
                                        >
                                            {grade.grade}
                                            <span className="opacity-70 font-normal">{grade.score}</span>
                                        </button>
                                        {scoreTooltip === m.id && (
                                            <div className="absolute z-10 left-0 top-7 w-56 bg-[#1e293b] border border-white/10 rounded-xl p-3 shadow-2xl text-left">
                                                <p className="text-xs font-bold text-white mb-1">{grade.label} — Score {grade.score}/100</p>
                                                <p className="text-[10px] text-emerald-300/90 mb-1">
                                                    Max indicatif : ${grade.suggestedMaxLoanUsd.toLocaleString('fr-FR', { maximumFractionDigits: 0 })}
                                                </p>
                                                {grade.details.map((d, i) => (
                                                    <p key={i} className="text-[10px] text-gray-400">{d}</p>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </td>
                                <td className="px-4 py-3">
                                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                                        m.status === 'active' ? 'bg-green-500/10 text-green-400 border border-green-500/20' :
                                        m.status === 'suspended' ? 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20' :
                                        'bg-gray-500/10 text-gray-400 border border-gray-500/20'
                                    }`}>
                                        {m.status === 'active' ? 'Actif' : m.status === 'suspended' ? 'Suspendu' : 'Fermé'}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <div className="flex items-center gap-1">
                                        <button onClick={() => setSelected(m)}
                                            className="p-1.5 text-gray-400 hover:text-violet-400 hover:bg-violet-400/10 rounded-lg transition"
                                            title="Voir le dossier">
                                            <Eye className="h-4 w-4" />
                                        </button>
                                        <button
                                            onClick={() => handlePrintContract(m)}
                                            disabled={printingId === m.id}
                                            className="p-1.5 text-gray-400 hover:text-indigo-400 hover:bg-indigo-400/10 rounded-lg transition disabled:opacity-50"
                                            title="Télécharger le contrat PDF"
                                        >
                                            {printingId === m.id
                                                ? <Download className="h-4 w-4 animate-bounce" />
                                                : <Printer className="h-4 w-4" />}
                                        </button>
                                    </div>
                                </td>
                            </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {showNew && (
                <NewMemberModal
                    onClose={() => setShowNew(false)}
                    onSaved={() => setShowNew(false)}
                    institutionId={institutionId}
                    agentId={user?.uid ?? ''}
                    agentName={profile?.name ?? user?.displayName ?? 'Agent'}
                />
            )}
            {selected && (
                <MemberDetail
                    member={selected}
                    institutionId={institutionId}
                    verifierUid={user?.uid ?? ''}
                    canValidateKyc={canValidateKyc}
                    onClose={() => setSelected(null)}
                    onPrint={() => { handlePrintContract(selected); }}
                    onValidated={() => {
                        setKycToast('Membre validé avec succès');
                        setSelected(null);
                        window.setTimeout(() => setKycToast(null), 5000);
                    }}
                />
            )}
        </div>
    );
}
