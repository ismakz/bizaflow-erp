'use client';

import { Play, Info } from 'lucide-react';
import { useState } from 'react';

interface PromoVideoProps {
    videoUrl: string;
    thumbnailUrl?: string;
}

export const PromoVideo = ({ videoUrl, thumbnailUrl }: PromoVideoProps) => {
    const [isPlaying, setIsPlaying] = useState(false);

    return (
        <section className="py-24 px-6 bg-[#0A192F] relative overflow-hidden">
            <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center gap-16">
                <div className="w-full md:w-1/2 text-left">
                    <div className="inline-flex items-center gap-2 px-4 py-2 bg-[#14B8A6]/10 border border-[#14B8A6]/20 rounded-full text-[#14B8A6] text-xs font-black uppercase tracking-widest mb-6">
                        <Info size={14} />
                        Tutoriel & Démo
                    </div>
                    <h2 className="text-4xl md:text-5xl font-black text-white mb-6 uppercase tracking-tighter italic leading-tight">
                        Découvrez la Puissance de <span className="text-[#F59E0B]">BIZAFLOW</span> en Vidéo
                    </h2>
                    <p className="text-gray-400 text-xl font-medium leading-relaxed mb-8">
                        Voyez comment nos partenaires optimisent leurs ventes, gèrent leurs stocks en temps réel et décuplent leur rentabilité grâce à notre plateforme intuitive.
                    </p>
                    <ul className="space-y-4">
                        {[
                            "Gestion multi-succursales simplifiée",
                            "Mode hors-ligne pour les zones à faible débit",
                            "Rapports financiers automatiques",
                            "Interface mobile-first ultra-rapide"
                        ].map((item, i) => (
                            <li key={i} className="flex items-center gap-3 text-white font-bold uppercase tracking-tight text-sm">
                                <div className="w-2 h-2 bg-[#F59E0B] rounded-full" />
                                {item}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="w-full md:w-1/2">
                    <div className="relative aspect-video bg-[#112240] rounded-[2.5rem] overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.5)] group border-4 border-white/5">
                        {!isPlaying ? (
                            <div className="absolute inset-0 flex items-center justify-center">
                                {thumbnailUrl && (
                                    <img src={thumbnailUrl} alt="Thumbnail" className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:scale-105 transition-all duration-700" />
                                )}
                                <div className="absolute inset-0 bg-[#0A192F]/40 group-hover:bg-[#0A192F]/20 transition-all" />
                                <button 
                                    onClick={() => setIsPlaying(true)}
                                    className="relative w-24 h-24 bg-[#14B8A6] rounded-full flex items-center justify-center text-white shadow-2xl transform group-hover:scale-110 transition-all active:scale-95 z-10 border-4 border-[#F59E0B]/40"
                                >
                                    <Play size={40} fill="currentColor" />
                                </button>
                            </div>
                        ) : (
                            <iframe 
                                src={`${videoUrl}?autoplay=1&mute=1`}
                                className="w-full h-full"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                            />
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
};
