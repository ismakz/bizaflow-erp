import Link from 'next/link';
import { useTranslation } from '@/lib/i18n-context';
import LanguageSelector from '@/components/LanguageSelector';

export const Navbar = () => {
    const { t } = useTranslation();

    return (
        <header className="fixed top-0 w-full bg-[#D9531E] shadow-2xl z-50 transition-all duration-300">
            <div className="max-w-7xl mx-auto px-6 py-5 flex justify-between items-center">
                <Link href="/" className="flex items-center h-20 overflow-visible">
                    <img
                        src="/logo_final_complet.png"
                        alt="BIZAFLOW"
                        className="h-full w-auto object-contain transition-all duration-300 transform hover:scale-105"
                        style={{ filter: 'drop-shadow(0 0 10px rgba(255,255,255,0.1))' }}
                    />
                </Link>

                <div className="flex gap-6 items-center">
                    <LanguageSelector />

                    <Link href="/login" className="px-8 py-3 rounded-2xl text-sm font-black text-[#FFFFFF] hover:bg-white/20 transition-all uppercase tracking-[0.2em] border-2 border-white bg-white/10 shadow-[0_0_20px_rgba(255,255,255,0.2)]">
                        {t('login')}
                    </Link>
                </div>
            </div>
        </header>
    );
};
