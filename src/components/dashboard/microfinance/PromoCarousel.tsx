'use client';

import { useEffect, useMemo, useState } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { db } from '@/lib/firebase';
import type { InstitutionPromotion } from '@/lib/promotions-types';
import { isPromotionActive } from '@/lib/promotions-types';

type Props = {
    institutionId: string;
};

export default function PromoCarousel({ institutionId }: Props) {
    const [slides, setSlides] = useState<(InstitutionPromotion & { id: string })[]>([]);
    const [idx, setIdx] = useState(0);

    useEffect(() => {
        if (!institutionId) return;
        const q = query(collection(db, 'promotions'), where('institutionId', '==', institutionId));
        return onSnapshot(q, (snap) => {
            const now = new Date();
            const list = snap.docs
                .map((d) => ({ id: d.id, ...d.data() }) as InstitutionPromotion & { id: string })
                .filter((p) => isPromotionActive(p, now))
                .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
            setSlides(list);
            setIdx(0);
        });
    }, [institutionId]);

    useEffect(() => {
        if (slides.length <= 1) return;
        const t = setInterval(() => setIdx((i) => (i + 1) % slides.length), 6500);
        return () => clearInterval(t);
    }, [slides.length]);

    const current = useMemo(() => slides[idx], [slides, idx]);

    if (!institutionId || slides.length === 0) return null;

    return (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] overflow-hidden mb-4">
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/5">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                    Offres & partenaires
                </span>
                <div className="flex gap-1">
                    <button
                        type="button"
                        aria-label="Précédent"
                        className="p-1 rounded-lg text-slate-500 hover:text-white hover:bg-white/10"
                        onClick={() => setIdx((i) => (i - 1 + slides.length) % slides.length)}
                    >
                        <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        aria-label="Suivant"
                        className="p-1 rounded-lg text-slate-500 hover:text-white hover:bg-white/10"
                        onClick={() => setIdx((i) => (i + 1) % slides.length)}
                    >
                        <ChevronRight className="w-4 h-4" />
                    </button>
                </div>
            </div>
            <a
                href={current.linkUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="block relative aspect-[21/9] max-h-40 bg-slate-900"
            >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={current.imageUrl} alt={current.title} className="w-full h-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white truncate">{current.title}</span>
                    <ExternalLink className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
            </a>
            <div className="flex justify-center gap-1 py-2">
                {slides.map((s, i) => (
                    <button
                        key={s.id}
                        type="button"
                        aria-label={`Slide ${i + 1}`}
                        className={`h-1.5 rounded-full transition-all ${i === idx ? 'w-6 bg-emerald-500' : 'w-1.5 bg-white/20'}`}
                        onClick={() => setIdx(i)}
                    />
                ))}
            </div>
        </div>
    );
}
