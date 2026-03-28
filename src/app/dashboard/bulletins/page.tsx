"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function BulletinsRedirectPage() {
    const router = useRouter();
    useEffect(() => {
        router.replace("/dashboard/school/bulletins");
    }, [router]);
    return (
        <div className="flex items-center justify-center min-h-[200px] text-slate-400">
            Redirection vers Dossiers & Bulletins...
        </div>
    );
}
