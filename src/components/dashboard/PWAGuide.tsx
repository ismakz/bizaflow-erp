"use client";

import { useState, useEffect } from "react";
import { Smartphone, X, Download, Share } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslation } from "@/lib/i18n-context";

export default function PWAGuide() {
    const { t } = useTranslation();
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        const hasSeenGuide = localStorage.getItem("pwa_guide_seen");
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

        if (!hasSeenGuide && isMobile) {
            setIsVisible(true);
        }
    }, []);

    const closeGuide = () => {
        setIsVisible(false);
        localStorage.setItem("pwa_guide_seen", "true");
    };

    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    initial={{ y: 100, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 100, opacity: 0 }}
                    className="fixed bottom-6 left-6 right-6 z-[100] md:left-auto md:w-96"
                >
                    <div className="bg-[#112240] border border-[#FF8C00]/30 rounded-2xl p-5 shadow-2xl backdrop-blur-xl">
                        <button
                            onClick={closeGuide}
                            className="absolute top-3 right-3 text-gray-400 hover:text-white"
                        >
                            <X size={18} />
                        </button>

                        <div className="flex items-start gap-4">
                            <div className="w-12 h-12 bg-[#FF8C00]/10 rounded-xl flex items-center justify-center shrink-0 border border-[#FF8C00]/20">
                                <Download className="text-[#FF8C00]" size={24} />
                            </div>
                            <div className="flex-1">
                                <h3 className="text-white font-black text-sm uppercase tracking-tight">{t('install_bizaflow')}</h3>
                                <p className="text-gray-400 text-[10px] mt-1 leading-relaxed">
                                    {t('pwa_msg')}
                                </p>
                                <div className="mt-4 flex flex-col gap-2">
                                    <div className="flex items-center gap-2 text-[9px] text-gray-300 bg-white/5 p-2 rounded-lg border border-white/5">
                                        <Share size={12} className="text-blue-400" />
                                        <span>{t('pwa_ios')}</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-[9px] text-gray-300 bg-white/5 p-2 rounded-lg border border-white/5">
                                        <div className="w-3 h-3 border-2 border-gray-400 rounded-sm" />
                                        <span>{t('pwa_android')}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
