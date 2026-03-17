'use client';

import Link from 'next/link';

export const Footer = () => {
    return (
        <footer className="py-12 px-6 bg-gray-50 border-t border-border text-center">
            <div className="max-w-7xl mx-auto">
                <div className="flex justify-center items-baseline gap-0 text-[#0A192F] font-black text-2xl mb-8 uppercase tracking-tighter italic">
                    <div className="h-16 flex-shrink-0">
                        <img
                            src="/logo-final.png"
                            alt="BIZAFLOW Official"
                            style={{ background: 'transparent', border: 'none', boxShadow: 'none' }}
                            className="h-full w-auto object-contain"
                        />
                    </div>
                    <span>BIZA<span className="text-[#115E59]">FLOW</span></span>
                </div>
                <div className="flex flex-col items-center gap-6 mb-8">
                    <p className="text-[#0A192F] font-bold opacity-70">
                        © {new Date().getFullYear()} BIZAFLOW — Développé pour la croissance de l'Afrique.
                    </p>
                    <Link href="/contact" className="text-sm font-black text-[#115E59] hover:text-[#0A192F] uppercase tracking-widest border-b-2 border-transparent hover:border-[#0A192F] transition-all">
                        Devenir Partenaire Agent
                    </Link>
                </div>
            </div>
        </footer>
    );
};
