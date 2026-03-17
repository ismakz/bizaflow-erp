'use client';

import { useState, useEffect } from 'react';
import { Smartphone, X, Download } from 'lucide-react';

export const PWABanner = () => {
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        // Check if the banner has been dismissed before
        const isDismissed = localStorage.getItem('pwa-banner-dismissed');
        
        // Show banner after a short delay if not dismissed and on mobile
        const timer = setTimeout(() => {
            if (!isDismissed && window.innerWidth < 1024) {
                setIsVisible(true);
            }
        }, 3000);

        return () => clearTimeout(timer);
    }, []);

    const dismissBanner = () => {
        setIsVisible(false);
        localStorage.setItem('pwa-banner-dismissed', 'true');
    };

    if (!isVisible) return null;

    return (
        <div className="fixed bottom-6 left-6 right-6 z-[60] animate-in slide-in-from-bottom-10 duration-700">
            <div className="bg-[#112240] border border-[#14B8A6]/30 p-5 rounded-[2rem] shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-32 h-32 bg-[#14B8A6]/5 rounded-full blur-3xl -mr-16 -mt-16" />
                
                <div className="flex items-center gap-5 relative z-10">
                    <div className="w-14 h-14 bg-[#14B8A6]/10 rounded-2xl flex items-center justify-center border border-[#14B8A6]/20 shadow-inner">
                        <Smartphone size={28} className="text-[#14B8A6]" />
                    </div>
                    
                    <div className="flex-1">
                        <h4 className="text-white font-black text-sm uppercase tracking-tight">Installation Mobile</h4>
                        <p className="text-gray-400 text-[11px] leading-tight mt-1">
                            Installez <span className="text-[#14B8A6] font-bold">BIZAFLOW</span> sur votre écran d'accueil pour un accès instantané. 
                            <span className="block italic text-[9px] mt-0.5 opacity-60">Menu Navigateur → Ajouter à l'écran d'accueil</span>
                        </p>
                    </div>

                    <div className="flex flex-col gap-2">
                        <button 
                            onClick={dismissBanner}
                            className="p-2 hover:bg-white/5 rounded-full text-gray-500 hover:text-white transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
