'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n-context';
import { useTheme } from '@/lib/theme-context';

export const Footer = () => {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === 'light';

    return (
        <footer
            className={`py-12 px-6 border-t text-center transition-colors ${
                light ? 'bg-white border-slate-200 text-slate-800' : 'bg-gray-50 border-border text-[#0A192F]'
            }`}
        >
            <div className="max-w-7xl mx-auto">
                <div className="flex justify-center items-baseline gap-0 font-black text-2xl mb-8 uppercase tracking-tighter italic">
                    <div className="h-16 flex-shrink-0">
                        <img
                            src="/logo-final.png"
                            alt="BIZAFLOW"
                            style={{ background: 'transparent', border: 'none', boxShadow: 'none' }}
                            className="h-full w-auto object-contain"
                        />
                    </div>
                    <span className={light ? 'text-slate-900' : 'text-[#0A192F]'}>
                        BIZA<span className="text-[#115E59]">FLOW</span>
                    </span>
                </div>
                <div className="flex flex-col items-center gap-6 mb-8">
                    <p className={`font-bold opacity-80 ${light ? 'text-slate-600' : 'text-[#0A192F]'}`}>
                        © {new Date().getFullYear()} BIZAFLOW — {t('landing_footer_tagline')}
                    </p>
                    <Link
                        href="/contact"
                        className={`text-sm font-black uppercase tracking-widest border-b-2 border-transparent transition-all ${
                            light ? 'text-[#115E59] hover:text-slate-900 hover:border-slate-900' : 'text-[#115E59] hover:text-[#0A192F] hover:border-[#0A192F]'
                        }`}
                    >
                        {t('landing_footer_partner')}
                    </Link>
                </div>
            </div>
        </footer>
    );
};
