'use client';

import { useEffect, useState } from 'react';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { Navbar } from '@/components/layout/navbar';
import { Hero } from '@/components/sections/hero';
import { AdsCarousel, type MediaItem } from '@/components/sections/AdsCarousel';
import { PartnerAgents } from '@/components/sections/PartnerAgents';
import { Pricing } from '@/components/sections/Pricing';
import { Footer } from '@/components/layout/footer';
import { useTranslation } from '@/lib/i18n-context';
import { useTheme } from '@/lib/theme-context';
import { SevenSolutionsGrid } from '@/components/sections/SevenSolutionsGrid';
import { LocalRealitiesSection } from '@/components/sections/LocalRealitiesSection';
import { LandingTestimonials } from '@/components/sections/LandingTestimonials';
import { LandingDemoForm } from '@/components/sections/LandingDemoForm';
import Link from 'next/link';

type GalleryRow = MediaItem & { featured?: boolean };

function normalizeGalleryItems(raw: unknown[]): GalleryRow[] {
    return raw.map((entry, idx) => {
        const o = entry as Record<string, unknown>;
        const type: 'image' | 'video' = o.type === 'video' ? 'video' : 'image';
        const row: GalleryRow = {
            id: String(o.id ?? idx),
            url_media: String(o.url_media ?? ''),
            titre: String(o.titre ?? ''),
            description: String(o.description ?? ''),
            type,
            featured: Boolean(o.featured),
        };
        if (o.lien_externe != null && String(o.lien_externe).trim()) {
            row.lien_externe = String(o.lien_externe);
        }
        return row;
    });
}

export default function Home() {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === 'light';

    const defaultGallery: GalleryRow[] = [
        { id: '2', url_media: '/2.png', titre: 'Succès Garanti', description: 'Nos partenaires voient leur chiffre d’affaires exploser.', type: 'image', featured: true },
        { id: '3', url_media: '/3.png', titre: 'Expansion Mobile', description: 'Bizaflow vous suit partout, sur tous vos points de vente.', type: 'image', featured: true },
        { id: '4', url_media: '/4.png', titre: 'Gestion Facile', description: 'Le commerçant se concentre sur l’essentiel.', type: 'image', featured: true },
        { id: '5', url_media: '/5.png', titre: 'Sourire & Croissance', description: 'La satisfaction client au cœur de Bizaflow.', type: 'image', featured: true },
        { id: '6', url_media: '/6.png', titre: 'Précision Totale', description: 'Un contrôle absolu sur vos stocks et votre trésorerie.', type: 'image', featured: true },
        { id: '7', url_media: '/7.png', titre: 'Efficacité Totale', description: 'Plus de temps pour ce qui compte vraiment.', type: 'image', featured: true },
    ];

    const [marketingData, setMarketingData] = useState<{
        gallery: GalleryRow[];
        hero: { brand_image?: string };
    }>({
        gallery: defaultGallery,
        hero: {},
    });

    useEffect(() => {
        const unsub = onSnapshot(doc(db, 'settings', 'marketing'), (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            let rawItems = (data.page_accueil_media || data.gallery || data.ads || []) as unknown[];
            if (rawItems.length === 0) rawItems = defaultGallery;
            const galleryItems = normalizeGalleryItems(rawItems);
            galleryItems.sort((a, b) => {
                if (a.featured && !b.featured) return -1;
                if (!a.featured && b.featured) return 1;
                return String(b.id).localeCompare(String(a.id));
            });
            setMarketingData({
                gallery: galleryItems,
                hero: { brand_image: data.hero?.brand_image },
            });
        });
        return () => unsub();
    }, []);

    return (
        <main className={`min-h-screen transition-colors ${light ? 'bg-slate-50' : 'bg-[#0A192F]'}`}>
            <div className={light ? 'bg-slate-50' : 'bg-black'}>
                <Navbar />
                <Hero brandImage={marketingData.hero.brand_image} />
            </div>

            <SevenSolutionsGrid />
            <LocalRealitiesSection />

            <section className={`py-24 px-6 relative overflow-hidden transition-colors ${light ? 'bg-white' : 'bg-[#f8fafc]'}`}>
                <div className="absolute top-0 left-0 w-full h-24 bg-gradient-to-b from-white/10 to-transparent pointer-events-none" />
                <div className="max-w-7xl mx-auto text-center mb-16">
                    <div className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.3em] mb-4">
                        {t('landing_gallery_badge')}
                    </div>
                    <h2 className="text-4xl md:text-6xl font-black text-[#0A192F] uppercase tracking-tighter italic">
                        {t('landing_gallery_title_prefix')}{' '}
                        <span className="text-[#14B8A6]">{t('landing_gallery_title_highlight')}</span>
                    </h2>
                    <p className="text-gray-500 font-bold uppercase tracking-widest text-[10px] mt-4 opacity-60">{t('landing_gallery_subtitle')}</p>
                </div>
                <AdsCarousel items={marketingData.gallery} />
            </section>

            <PartnerAgents />

            <Pricing />

            <LandingTestimonials />

            <section
                className={`py-24 md:py-32 px-6 text-center relative overflow-hidden transition-colors ${
                    light ? 'bg-slate-100 border-y border-slate-200' : 'bg-[#0A192F]'
                }`}
            >
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-px bg-gradient-to-r from-transparent via-blue-500/50 to-transparent" />
                <div className="max-w-4xl mx-auto relative z-10">
                    <div className="inline-block px-4 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-black uppercase tracking-[0.3em] mb-8">
                        {t('landing_mission_badge')}
                    </div>
                    <h2 className={`text-3xl md:text-5xl lg:text-6xl font-black mb-8 uppercase tracking-tighter italic leading-none ${light ? 'text-slate-900' : 'text-white'}`}>
                        {t('landing_mission_title')}
                    </h2>
                    <p className={`text-xl md:text-2xl font-bold tracking-tight mb-12 max-w-2xl mx-auto ${light ? 'text-slate-600' : 'text-gray-400'}`}>
                        &ldquo;{t('landing_mission_quote')}&rdquo;
                    </p>
                    <Link
                        href="/register"
                        className="inline-block bg-[#F59E0B] text-white px-10 md:px-12 py-4 md:py-5 text-base md:text-lg font-black uppercase tracking-widest rounded-2xl shadow-2xl hover:scale-105 transition-all border-b-4 border-[#B45309] active:translate-y-1"
                    >
                        {t('landing_mission_cta')}
                    </Link>
                </div>
                <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-blue-500/5 rounded-full blur-[100px]" />
            </section>

            <LandingDemoForm />

            <Footer />
        </main>
    );
}
