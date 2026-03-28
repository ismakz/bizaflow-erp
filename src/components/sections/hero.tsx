'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { useTranslation } from '@/lib/i18n-context';
import { useTheme } from '@/lib/theme-context';

const DEFAULT_BRAND_SRC = '/bizaflow-hero-brand.png';

interface HeroProps {
    title?: string;
    subtitle?: string;
    brandImage?: string;
    bgImage?: string;
}

export const Hero = ({ title, subtitle, brandImage }: HeroProps) => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === 'light';
    const brandSrc = brandImage || DEFAULT_BRAND_SRC;

    const displayTitle = title?.trim() || t('landing_hero_title');
    const displaySubtitle = subtitle?.trim() || t('landing_hero_subtitle');

    return (
        <section
            id="hero"
            className={`relative pt-8 pb-16 md:pt-12 md:pb-20 px-4 sm:px-6 overflow-hidden text-center transition-colors duration-300 ${
                light ? 'bg-slate-50 text-slate-900' : 'bg-black text-white'
            }`}
        >
            <div className="max-w-5xl mx-auto relative z-10">
                <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.65, ease: 'easeOut' }}
                    className={`w-full flex justify-center mb-8 md:mb-10 rounded-2xl ${light ? 'bg-white' : 'bg-black'}`}
                >
                    <img
                        src={brandSrc}
                        alt="Bizaflow"
                        className="w-full max-w-[min(100%,42rem)] h-auto object-contain select-none block"
                        width={1200}
                        height={675}
                        decoding="async"
                        fetchPriority="high"
                    />
                </motion.div>

                <motion.h1
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.08, duration: 0.55 }}
                    className={`text-3xl sm:text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-black leading-[1.08] mb-6 md:mb-8 uppercase tracking-tighter italic ${
                        light
                            ? 'text-slate-900 drop-shadow-none'
                            : 'text-white drop-shadow-[0_2px_24px_rgba(0,0,0,0.45)]'
                    }`}
                >
                    {displayTitle}
                </motion.h1>

                <motion.p
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.14 }}
                    className={`text-base sm:text-lg md:text-xl mb-10 md:mb-12 max-w-2xl mx-auto font-semibold leading-relaxed ${
                        light ? 'text-slate-600' : 'text-gray-400'
                    }`}
                >
                    {displaySubtitle}
                </motion.p>

                <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="flex flex-col sm:flex-row justify-center items-stretch sm:items-center gap-4 sm:gap-5"
                >
                    <Link
                        href="/register"
                        className="inline-flex justify-center items-center rounded-full bg-[#14B8A6] text-white px-8 sm:px-10 py-3.5 sm:py-4 text-xs sm:text-sm font-black uppercase tracking-[0.12em] shadow-[0_8px_32px_rgba(20,184,166,0.35)] hover:bg-[#0d9488] hover:scale-[1.02] transition-all border-b-4 border-[#0f766e]"
                    >
                        {t('landing_cta_try_free')}
                    </Link>
                    <Link
                        href="/#solutions"
                        className={`inline-flex justify-center items-center rounded-full border-2 border-[#14B8A6] px-8 sm:px-10 py-3.5 sm:py-4 text-xs sm:text-sm font-black uppercase tracking-[0.12em] transition-all ${
                            light ? 'text-[#0f766e] hover:bg-[#14B8A6]/10' : 'bg-transparent text-white hover:bg-[#14B8A6]/10'
                        }`}
                    >
                        {t('landing_cta_see_demo')}
                    </Link>
                </motion.div>

                <div
                    className="relative mt-12 md:mt-16 h-20 w-full max-w-3xl mx-auto overflow-hidden pointer-events-none opacity-85"
                    aria-hidden
                >
                    <div
                        className={`absolute bottom-8 left-0 right-0 h-px blur-[0.5px] bg-gradient-to-r from-transparent to-transparent ${
                            light ? 'via-slate-400/60' : 'via-white/50'
                        }`}
                    />
                    <div className="absolute bottom-11 left-[8%] right-[12%] h-px bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
                    <div className="absolute bottom-5 left-[15%] right-[5%] h-[2px] bg-gradient-to-r from-transparent via-orange-400/60 to-transparent blur-[1px]" />
                </div>
            </div>
        </section>
    );
};
