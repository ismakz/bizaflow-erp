'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';

interface HeroProps {
    title?: string;
    subtitle?: string;
    bgImage?: string;
}

export const Hero = ({ title, subtitle, bgImage }: HeroProps) => {
    return (
        <section className="relative pt-40 pb-20 px-6 overflow-hidden text-white text-center">
            <div className="absolute inset-0 z-0 overflow-hidden">
                <motion.div
                    initial={{ scale: 1.1, opacity: 0 }}
                    animate={{ scale: 1, opacity: 0.4 }}
                    transition={{ duration: 1.5, ease: "easeOut" }}
                    className="w-full h-full"
                >
                    <img 
                        src={bgImage || "/1.png"} 
                        alt="Background" 
                        className="w-full h-full object-cover"
                    />
                </motion.div>
                <div className="absolute inset-0 bg-gradient-to-br from-[#0A192F] via-[#0A192F]/90 to-transparent" />
                <div className="absolute inset-0 bg-[#0A192F]/40 backdrop-blur-[2px]" />
            </div>

            <div className="max-w-5xl mx-auto relative z-10">
                <motion.span
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="inline-block px-4 py-2 rounded-full bg-[#14B8A6]/20 backdrop-blur-md border border-[#14B8A6]/30 text-[#14B8A6] text-[10px] md:text-xs font-black uppercase tracking-[0.3em] mb-8 shadow-lg shadow-black/20"
                >
                    GROW TOGETHER — BIZAFLOW
                </motion.span>

                <motion.h1
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 }}
                    className="text-5xl md:text-8xl font-black leading-none mb-10 uppercase tracking-tighter italic"
                >
                    {title || "Simplifiez votre commerce, multipliez vos profits."}
                </motion.h1>

                <motion.p
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                    className="text-xl md:text-2xl text-gray-300 mb-12 max-w-3xl mx-auto font-bold opacity-80"
                >
                    {subtitle || "La première plateforme de gestion intelligente adaptée au marché africain. Gérez vos ventes, stocks et production en un clic."}
                </motion.p>

                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 }}
                    className="flex flex-col sm:flex-row justify-center gap-4"
                >
                    <Link href="/register" className="bg-[#14B8A6] text-white px-10 py-4 text-lg font-black uppercase tracking-widest rounded-2xl shadow-xl hover:scale-105 transition-all border-b-4 border-[#115E59]">
                        S'inscrire Maintenant
                    </Link>
                    <Link href="#features" className="px-10 py-4 border-2 border-white/20 text-white rounded-2xl text-lg font-black uppercase tracking-widest hover:bg-white/5 transition-all">
                        Nos fonctionnalités
                    </Link>
                </motion.div>
            </div>

            {/* Decorative background elements */}
            <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none opacity-20">
                <div className="absolute -top-24 -left-24 w-96 h-96 bg-secondary rounded-full blur-3xl"></div>
                <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-primary rounded-full blur-3xl"></div>
            </div>
        </section>
    );
};
