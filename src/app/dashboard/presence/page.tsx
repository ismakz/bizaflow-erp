"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Ancien chemin : redirige vers le module École. */
export default function PresenceLegacyRedirectPage() {
    const router = useRouter();
    useEffect(() => {
        router.replace("/dashboard/school/presence");
    }, [router]);
    return (
        <div className="flex items-center justify-center min-h-[200px] text-slate-400">
            Redirection vers Présence (module École)…
        </div>
    );
}
