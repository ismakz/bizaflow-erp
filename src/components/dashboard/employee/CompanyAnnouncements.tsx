'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import { subscribeCompanyAnnouncements, subscribePromotionsForCompany } from '@/lib/employee-my-space';
import { isPromotionActive } from '@/lib/promotions-types';
import type { CompanyAnnouncement } from '@/lib/hr-types';
import type { InstitutionPromotion } from '@/lib/promotions-types';
import { Megaphone } from 'lucide-react';

export function CompanyAnnouncements({ companyId, onError }: { companyId: string; onError?: (msg: string) => void }) {
    const { t } = useTranslation();
    const [ann, setAnn] = useState<CompanyAnnouncement[]>([]);
    const [promos, setPromos] = useState<InstitutionPromotion[]>([]);

    useEffect(() => {
        const u1 = subscribeCompanyAnnouncements(companyId, setAnn, (e) => onError?.(e.message));
        const u2 = subscribePromotionsForCompany(companyId, setPromos, (e) => onError?.(e.message));
        return () => {
            u1();
            u2();
        };
    }, [companyId, onError]);

    const activePromos = promos.filter((p) => isPromotionActive(p));

    return (
        <section className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-4">
            <h2 className="font-bold text-white flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-violet-400" />
                {t('my_space_news_title')}
            </h2>
            {ann.length === 0 && activePromos.length === 0 ? (
                <p className="text-sm text-gray-500">{t('my_space_news_empty')}</p>
            ) : (
                <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                    {ann.map((a) => (
                        <article key={a.id} className="rounded-xl border border-white/10 p-4 bg-slate-950/40">
                            <h3 className="text-white font-bold text-sm">{a.title}</h3>
                            <p className="text-gray-400 text-sm mt-2 whitespace-pre-wrap">{a.body}</p>
                            {a.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={a.imageUrl}
                                    alt=""
                                    className="mt-3 rounded-lg max-h-40 object-cover w-full"
                                />
                            ) : null}
                        </article>
                    ))}
                    {activePromos.map((p) => (
                        <article
                            key={p.id}
                            className="rounded-xl border border-amber-500/20 p-4 bg-amber-500/5"
                        >
                            <p className="text-[10px] font-black uppercase tracking-widest text-amber-500/90 mb-1">
                                {t('my_space_promo_badge')}
                            </p>
                            <h3 className="text-white font-bold text-sm">{p.title}</h3>
                            {p.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={p.imageUrl} alt="" className="mt-2 rounded-lg max-h-36 object-cover w-full" />
                            ) : null}
                            {p.linkUrl ? (
                                <a
                                    href={p.linkUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-block mt-2 text-xs text-amber-400 hover:underline"
                                >
                                    {t('my_space_promo_link')}
                                </a>
                            ) : null}
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}
