"use client";

import { useState, useEffect } from "react";
import { useTranslation } from "@/lib/i18n-context";

export default function OfflineStatus() {
    const { t } = useTranslation();
    const [isOnline, setIsOnline] = useState(true);

    useEffect(() => {
        // Initial check
        setIsOnline(navigator.onLine);

        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);

        return () => {
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
        };
    }, []);

    return (
        <div className="fixed top-6 right-8 z-[110] flex items-center gap-2 pointer-events-none">
            <div className={`relative flex h-3 w-3`}>
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isOnline ? 'bg-green-400' : 'bg-orange-400'} opacity-75`}></span>
                <span className={`relative inline-flex rounded-full h-3 w-3 ${isOnline ? 'bg-green-500' : 'bg-orange-500'}`}></span>
            </div>
            <span className={`text-[9px] font-black uppercase tracking-widest ${isOnline ? 'text-green-500' : 'text-orange-500'} bg-black/40 backdrop-blur-md px-2 py-0.5 rounded-full border ${isOnline ? 'border-green-500/20' : 'border-orange-500/20'} animate-in fade-in duration-500`}>
                {isOnline ? t('status_online') : t('status_offline')}
            </span>
        </div>
    );
}
