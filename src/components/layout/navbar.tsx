'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useTranslation } from '@/lib/i18n-context';
import { useTheme } from '@/lib/theme-context';
import LanguageSelector from '@/components/LanguageSelector';
import { Montserrat } from 'next/font/google';
import { Menu, X, Moon, Sun } from 'lucide-react';

const montserrat = Montserrat({ weight: '700', subsets: ['latin'] });

const waterDropsPattern = (
    <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-[0.07]" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <pattern id="water-drops-nav" x="0" y="0" width="120" height="120" patternUnits="userSpaceOnUse">
                <circle cx="20" cy="25" r="4" fill="currentColor" />
                <circle cx="70" cy="15" r="3" fill="currentColor" />
                <circle cx="100" cy="55" r="5" fill="currentColor" />
                <circle cx="45" cy="70" r="3.5" fill="currentColor" />
                <circle cx="85" cy="90" r="4" fill="currentColor" />
                <circle cx="15" cy="85" r="3" fill="currentColor" />
                <circle cx="55" cy="40" r="2.5" fill="currentColor" />
                <circle cx="115" cy="30" r="3" fill="currentColor" />
            </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#water-drops-nav)" />
    </svg>
);

export const Navbar = () => {
    const { t } = useTranslation();
    const { theme, setTheme } = useTheme();
    const [mobileOpen, setMobileOpen] = useState(false);
    const light = theme === 'light';

    useEffect(() => {
        if (mobileOpen) document.body.style.overflow = 'hidden';
        else document.body.style.overflow = '';
        return () => {
            document.body.style.overflow = '';
        };
    }, [mobileOpen]);

    const navClass =
        light
            ? 'border-b border-slate-200/80 bg-white/85 backdrop-blur-2xl text-slate-900 shadow-sm'
            : 'border-b border-white/[0.05] bg-slate-900/40 backdrop-blur-2xl text-white shadow-[0_10px_30px_-10px_rgba(0,0,0,0.45)]';

    const linkClass = light
        ? 'text-slate-600 hover:text-[#0d9488] font-bold text-sm uppercase tracking-widest'
        : 'text-slate-300 hover:text-white font-bold text-sm uppercase tracking-widest';

    const toggleDarkLight = () => {
        setTheme(light ? 'dark' : 'light');
    };

    const navItems = [
        { href: '#solutions', label: t('landing_nav_solutions') },
        { href: '#local', label: t('landing_nav_local') },
        { href: '#tarifs', label: t('landing_nav_pricing') },
        { href: '#temoignages', label: t('landing_nav_testimonials') },
        { href: '#demo', label: t('landing_nav_demo') },
    ] as const;

    return (
        <header className={`sticky top-0 w-full z-50 isolate transition-colors duration-300 ${navClass}`}>
            <div className={`absolute inset-0 overflow-hidden rounded-b-lg pointer-events-none ${light ? 'text-slate-400' : 'text-white'}`} aria-hidden>
                {waterDropsPattern}
            </div>

            <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex justify-between items-center gap-4">
                <Link href="/" className="flex items-center gap-3 h-14 sm:h-16 overflow-visible group shrink-0" onClick={() => setMobileOpen(false)}>
                    <img
                        src="/logo_final_complet.png"
                        alt=""
                        className="h-full w-auto object-contain transition-all duration-300 group-hover:scale-105"
                        style={{ filter: light ? undefined : 'drop-shadow(0 0 10px rgba(255,255,255,0.15))' }}
                    />
                    <span
                        className={`${montserrat.className} text-lg sm:text-2xl font-bold tracking-tight bg-gradient-to-r from-[#ff9a3c] via-[#ff7e00] to-[#b45309] bg-clip-text text-transparent whitespace-nowrap`}
                    >
                        BIZAFLOW
                    </span>
                </Link>

                <nav className="hidden lg:flex items-center gap-8" aria-label="Principal">
                    {navItems.map((item) => (
                        <Link key={item.href} href={item.href} className={linkClass}>
                            {item.label}
                        </Link>
                    ))}
                </nav>

                <div className="flex items-center gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={toggleDarkLight}
                        className={`p-2.5 rounded-xl transition-all border ${
                            light
                                ? 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                                : 'border-white/[0.08] bg-white/[0.06] text-slate-300 hover:border-orange-400/30'
                        }`}
                        title={t('landing_theme_toggle')}
                        aria-label={t('landing_theme_toggle')}
                    >
                        {light ? <Moon size={18} /> : <Sun size={18} />}
                    </button>

                    <LanguageSelector variant={light ? 'light' : 'dark'} />

                    <Link
                        href="/register"
                        className={`hidden sm:inline-flex px-5 py-2.5 rounded-[20px] text-xs font-black uppercase tracking-[0.15em] transition-all ${
                            light
                                ? 'bg-[#14B8A6] text-white hover:bg-[#0d9488] shadow-md'
                                : 'text-white border border-white/[0.08] bg-white/[0.06] hover:border-orange-400/30'
                        }`}
                    >
                        {t('register')}
                    </Link>

                    <Link
                        href="/login"
                        className={`hidden sm:inline-flex px-5 py-2.5 rounded-[20px] text-xs font-black uppercase tracking-[0.15em] border transition-all ${
                            light
                                ? 'border-slate-300 text-slate-800 hover:bg-slate-100'
                                : 'border-white/[0.08] bg-white/[0.06] text-white hover:border-orange-400/30'
                        }`}
                    >
                        {t('login')}
                    </Link>

                    <button
                        type="button"
                        className={`lg:hidden p-2.5 rounded-xl border transition-all ${
                            light ? 'border-slate-200 bg-slate-100 text-slate-800' : 'border-white/10 bg-white/5 text-white'
                        }`}
                        onClick={() => setMobileOpen((o) => !o)}
                        aria-expanded={mobileOpen}
                        aria-label={mobileOpen ? t('landing_nav_menu_close') : t('landing_nav_menu_open')}
                    >
                        {mobileOpen ? <X size={22} /> : <Menu size={22} />}
                    </button>
                </div>
            </div>

            {mobileOpen && (
                <div
                    className={`lg:hidden fixed inset-0 top-[57px] sm:top-[65px] z-40 flex flex-col ${
                        light ? 'bg-white/95' : 'bg-[#0b1120]/98'
                    } backdrop-blur-xl border-t ${light ? 'border-slate-200' : 'border-white/10'} animate-in fade-in duration-200`}
                >
                    <nav className="flex flex-col p-6 gap-1" aria-label="Mobile">
                        {navItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`py-4 px-4 rounded-xl text-base font-black uppercase tracking-widest ${
                                    light ? 'text-slate-800 hover:bg-slate-100' : 'text-white hover:bg-white/5'
                                }`}
                                onClick={() => setMobileOpen(false)}
                            >
                                {item.label}
                            </Link>
                        ))}
                        <hr className={`my-4 ${light ? 'border-slate-200' : 'border-white/10'}`} />
                        <Link
                            href="/register"
                            className="py-4 px-4 rounded-xl text-center bg-[#14B8A6] text-white font-black uppercase tracking-widest"
                            onClick={() => setMobileOpen(false)}
                        >
                            {t('register')}
                        </Link>
                        <Link
                            href="/login"
                            className={`py-4 px-4 rounded-xl text-center font-black uppercase tracking-widest border ${
                                light ? 'border-slate-300 text-slate-800' : 'border-white/20 text-white'
                            }`}
                            onClick={() => setMobileOpen(false)}
                        >
                            {t('login')}
                        </Link>
                    </nav>
                </div>
            )}
        </header>
    );
};
