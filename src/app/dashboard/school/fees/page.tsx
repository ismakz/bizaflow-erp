"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Redirect legacy /dashboard/school/fees to canonical /dashboard/school/frais-scolaires
 */
export default function FeesRedirectPage() {
    const router = useRouter();
    useEffect(() => {
        router.replace("/dashboard/school/frais-scolaires");
    }, [router]);
    return (
        <div className="flex items-center justify-center min-h-[200px] text-slate-400">
            Redirection vers Frais scolaires...
        </div>
    );
}
