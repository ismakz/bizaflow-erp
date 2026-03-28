"use client";

import { useState, useEffect, useRef } from "react";
import { Wifi, WifiOff, RefreshCw } from "lucide-react";

type ConnState = "online" | "offline" | "syncing";

export default function OfflineStatus() {
    const [state, setState] = useState<ConnState>("online");
    const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        // Initialise with real browser status
        setState(navigator.onLine ? "online" : "offline");

        const handleOnline = () => {
            setState("syncing");
            // Give Firestore ~4 s to flush its pending writes before showing "online"
            syncTimer.current = setTimeout(() => setState("online"), 4000);
        };
        const handleOffline = () => {
            if (syncTimer.current) clearTimeout(syncTimer.current);
            setState("offline");
        };

        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);

        return () => {
            window.removeEventListener("online", handleOnline);
            window.removeEventListener("offline", handleOffline);
            if (syncTimer.current) clearTimeout(syncTimer.current);
        };
    }, []);

    const isOnline = state === "online";
    const isSyncing = state === "syncing";
    const isOffline = state === "offline";

    const dotColor = isOnline
        ? "bg-green-500"
        : isSyncing
        ? "bg-blue-400"
        : "bg-orange-500";

    const pingColor = isOnline
        ? "bg-green-400"
        : isSyncing
        ? "bg-blue-300"
        : "bg-orange-400";

    const label = isOnline ? "En ligne" : isSyncing ? "Sync…" : "Hors ligne";
    const textColor = isOnline
        ? "text-green-500"
        : isSyncing
        ? "text-blue-400"
        : "text-orange-400";
    const borderColor = isOnline
        ? "border-green-500/20"
        : isSyncing
        ? "border-blue-400/20"
        : "border-orange-500/20";

    return (
        <>
            {/* Permanent status dot (top-right) */}
            <div className="fixed top-6 right-8 z-[110] flex items-center gap-2 pointer-events-none">
                <div className="relative flex h-3 w-3">
                    <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full ${pingColor} opacity-75`}
                    />
                    <span className={`relative inline-flex rounded-full h-3 w-3 ${dotColor}`} />
                </div>
                <span
                    className={`text-[9px] font-black uppercase tracking-widest ${textColor} bg-black/40 backdrop-blur-md px-2 py-0.5 rounded-full border ${borderColor} animate-in fade-in duration-500 flex items-center gap-1`}
                >
                    {isSyncing && (
                        <RefreshCw size={8} className="animate-spin" />
                    )}
                    {label}
                </span>
            </div>

            {/* Full-width offline banner */}
            {isOffline && (
                <div className="fixed bottom-0 left-0 right-0 z-[120] animate-in slide-in-from-bottom-4 duration-500 pointer-events-none">
                    <div className="bg-orange-500/95 backdrop-blur-md text-white text-center py-2 px-4 flex items-center justify-center gap-3 shadow-2xl">
                        <WifiOff size={14} className="shrink-0" />
                        <p className="text-[11px] font-black uppercase tracking-widest">
                            Mode hors ligne — vos données sont sauvegardées localement et se synchroniseront dès le retour de la connexion.
                        </p>
                    </div>
                </div>
            )}

            {/* Reconnection toast */}
            {isSyncing && (
                <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[120] animate-in slide-in-from-bottom-4 duration-500 pointer-events-none">
                    <div className="bg-blue-600/95 backdrop-blur-md text-white py-2.5 px-5 rounded-2xl flex items-center gap-3 shadow-2xl border border-blue-400/20">
                        <RefreshCw size={14} className="animate-spin shrink-0" />
                        <p className="text-[11px] font-black uppercase tracking-widest">
                            Connexion rétablie — synchronisation en cours…
                        </p>
                        <Wifi size={14} className="shrink-0" />
                    </div>
                </div>
            )}
        </>
    );
}
