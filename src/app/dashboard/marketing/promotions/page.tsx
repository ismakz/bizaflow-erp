'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    collection,
    query,
    where,
    onSnapshot,
    addDoc,
    deleteDoc,
    doc,
    serverTimestamp,
    Timestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { ArrowLeft, Loader2, Plus, Trash2, Megaphone, Upload } from 'lucide-react';
import { db, storage } from '@/lib/firebase';
import { useAuth } from '@/lib/auth-context';
import { isMicrofinanceInstitutionOwner } from '@/lib/microfinance-rbac';
import type { InstitutionPromotion } from '@/lib/promotions-types';
import { isPromotionActive } from '@/lib/promotions-types';
import { compressImage } from '@/lib/image-utils';

function toInputLocal(d: Date) {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function PromotionsAdminPage() {
    const { user, profile, loading } = useAuth();
    const [rows, setRows] = useState<(InstitutionPromotion & { id: string })[]>([]);
    const [title, setTitle] = useState('');
    const [linkUrl, setLinkUrl] = useState('https://');
    const [starts, setStarts] = useState(toInputLocal(new Date()));
    const [ends, setEnds] = useState(toInputLocal(new Date(Date.now() + 7 * 864e5)));
    const [priority, setPriority] = useState(0);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<string | null>(null);

    const allowed = isMicrofinanceInstitutionOwner(profile ?? undefined);
    const institutionId = user?.uid ?? '';

    useEffect(() => {
        if (!allowed || !institutionId) return;
        const q = query(collection(db, 'promotions'), where('institutionId', '==', institutionId));
        return onSnapshot(q, (snap) => {
            const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as InstitutionPromotion & { id: string });
            list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
            setRows(list);
        });
    }, [allowed, institutionId]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user || !allowed || !imageFile) {
            setMsg('Image obligatoire.');
            return;
        }
        setBusy(true);
        setMsg(null);
        try {
            const blob = await compressImage(imageFile, 1200, 600, 0.8);
            const path = `promotions/${institutionId}/${Date.now()}.jpg`;
            const r = ref(storage, path);
            await uploadBytes(r, blob, { contentType: 'image/jpeg' });
            const imageUrl = await getDownloadURL(r);
            const s = new Date(starts);
            const en = new Date(ends);
            if (!(s < en)) {
                setMsg('La date de fin doit être après le début.');
                setBusy(false);
                return;
            }
            await addDoc(collection(db, 'promotions'), {
                institutionId,
                title: title.trim() || 'Promotion',
                imageUrl,
                linkUrl: linkUrl.trim() || '#',
                startsAt: Timestamp.fromDate(s),
                endsAt: Timestamp.fromDate(en),
                priority,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });
            setTitle('');
            setLinkUrl('https://');
            setImageFile(null);
            setMsg('Publicité créée.');
        } catch (er) {
            setMsg(er instanceof Error ? er.message : 'Erreur');
        } finally {
            setBusy(false);
        }
    };

    const remove = async (id: string) => {
        if (!confirm('Supprimer cette publicité ?')) return;
        await deleteDoc(doc(db, 'promotions', id));
    };

    if (loading) {
        return (
            <div className="min-h-[40vh] flex items-center justify-center text-slate-400">
                <Loader2 className="w-8 h-8 animate-spin" />
            </div>
        );
    }

    if (!allowed) {
        return (
            <div className="p-8 max-w-lg mx-auto text-center text-slate-400">
                <p className="text-white font-semibold mb-2">Réservé au directeur d&apos;institution microfinance</p>
                <Link href="/dashboard/microfinance" className="text-violet-400 text-sm">
                    Retour MF
                </Link>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto p-6 space-y-8 text-slate-100">
            <div className="flex items-center gap-3">
                <Link
                    href="/dashboard/microfinance"
                    className="p-2 rounded-xl border border-white/10 hover:bg-white/5 text-slate-400"
                >
                    <ArrowLeft className="w-5 h-5" />
                </Link>
                <div>
                    <h1 className="text-xl font-bold text-white flex items-center gap-2">
                        <Megaphone className="w-6 h-6 text-violet-400" />
                        Ads Hub — Promotions portail membre
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Planifiez début / fin ; carrousel sur l&apos;espace membre.
                    </p>
                </div>
            </div>

            {msg && (
                <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-sm text-violet-200">
                    {msg}
                </div>
            )}

            <form onSubmit={(e) => void submit(e)} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2">
                    <Plus className="w-4 h-4" /> Nouvelle campagne
                </h2>
                <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                        <label className="text-xs text-slate-500">Titre</label>
                        <input
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                            placeholder="Ex. Offre épargne"
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-500">Lien (URL)</label>
                        <input
                            value={linkUrl}
                            onChange={(e) => setLinkUrl(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-500">Début</label>
                        <input
                            type="datetime-local"
                            value={starts}
                            onChange={(e) => setStarts(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-500">Fin</label>
                        <input
                            type="datetime-local"
                            value={ends}
                            onChange={(e) => setEnds(e.target.value)}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-500">Priorité (tri décroissant)</label>
                        <input
                            type="number"
                            value={priority}
                            onChange={(e) => setPriority(Number(e.target.value))}
                            className="mt-1 w-full rounded-xl bg-slate-950 border border-white/10 px-3 py-2 text-sm"
                        />
                    </div>
                    <div>
                        <label className="text-xs text-slate-500">Visuel</label>
                        <label className="mt-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-white/10 cursor-pointer hover:bg-white/5 text-sm text-slate-300">
                            <Upload className="w-4 h-4" />
                            {imageFile ? imageFile.name : 'Choisir une image'}
                            <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                            />
                        </label>
                    </div>
                </div>
                <button
                    type="submit"
                    disabled={busy}
                    className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold disabled:opacity-50"
                >
                    {busy ? 'Publication…' : 'Publier'}
                </button>
            </form>

            <section className="space-y-3">
                <h2 className="text-sm font-semibold text-slate-400">Campagnes</h2>
                <ul className="space-y-3">
                    {rows.map((p) => {
                        const active = isPromotionActive(p, new Date());
                        return (
                            <li
                                key={p.id}
                                className="flex flex-wrap gap-4 items-center rounded-2xl border border-white/10 bg-white/[0.02] p-4"
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={p.imageUrl} alt="" className="h-16 w-28 object-cover rounded-lg" />
                                <div className="flex-1 min-w-[200px]">
                                    <p className="font-medium text-white">{p.title}</p>
                                    <p className="text-xs text-slate-500 font-mono truncate max-w-md">{p.linkUrl}</p>
                                    <p className="text-[11px] text-slate-600 mt-1">
                                        {active ? (
                                            <span className="text-emerald-400">En ligne</span>
                                        ) : (
                                            <span className="text-slate-500">Hors période ou à venir</span>
                                        )}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => void remove(p.id)}
                                    className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10"
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </li>
                        );
                    })}
                    {rows.length === 0 && <li className="text-sm text-slate-600">Aucune publicité.</li>}
                </ul>
            </section>
        </div>
    );
}
