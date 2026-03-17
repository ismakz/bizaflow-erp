"use client";

import AdminValidation from "@/components/dashboard/ceo/AdminValidation";
import { useAuth } from "@/lib/auth-context";

export default function ActivationsPage() {
    const { profile } = useAuth();

    const role = profile?.role?.toLowerCase();
    if (!profile || (role !== "ceo" && role !== "admin")) {
        return <div className="p-8 text-center text-red-500 font-bold">Accès Non Autorisé</div>;
    }

    return (
        <div className="p-4 md:p-8 animate-in fade-in duration-500">
            <h1 className="text-3xl font-black text-white mb-2">Demandes d'Activation</h1>
            <p className="text-gray-400 mb-8 font-medium">Validez les paiements des clients et attribuez les commissions automatiques aux agents.</p>
            <AdminValidation />
        </div>
    );
}
