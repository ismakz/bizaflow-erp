"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap, Loader2, Lock, Phone, Hash } from "lucide-react";
import { signInParentWithApiToken } from "@/lib/parentPortalSession";
import { parentPortalAuth } from "@/lib/firebase";

export default function ParentLoginPage() {
    const router = useRouter();
    const [matricule, setMatricule] = useState("");
    const [parentPhone, setParentPhone] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        if (!parentPortalAuth) {
            setError("Application non configurée (Firebase).");
            return;
        }
        setLoading(true);
        try {
            const res = await fetch("/api/parent/session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ matricule: matricule.trim(), parentPhone: parentPhone.trim() }),
            });
            const data = (await res.json().catch(() => ({}))) as {
                error?: string;
                message?: string;
                customToken?: string;
                studentId?: string;
                matriculeKey?: string;
            };

            if (!res.ok) {
                if (res.status === 503) {
                    setError(
                        data.message ||
                            "Connexion parent indisponible : configurez FIREBASE_SERVICE_ACCOUNT_JSON sur le serveur."
                    );
                    return;
                }
                if (data.error === "not_found") {
                    setError("Matricule inconnu ou portail non activé.");
                    return;
                }
                if (data.error === "phone_mismatch") {
                    setError("Ce numéro ne correspond pas au contact enregistré pour cet élève.");
                    return;
                }
                if (data.error === "phone_not_configured") {
                    setError("L’école n’a pas encore enregistré de téléphone tuteur pour cet élève.");
                    return;
                }
                setError("Impossible de vérifier les identifiants. Réessayez.");
                return;
            }

            if (!data.customToken || !data.studentId) {
                setError("Réponse serveur invalide.");
                return;
            }

            await signInParentWithApiToken(data.customToken, {
                studentId: data.studentId,
                matriculeKey: data.matriculeKey,
            });
            router.push("/parent/dashboard");
        } catch (err) {
            console.error(err);
            setError("Erreur réseau ou Firebase.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center px-4 py-10">
            <div className="w-full max-w-md space-y-8">
                <header className="text-center space-y-2">
                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 border border-white/15">
                        <GraduationCap className="w-8 h-8 text-amber-400" />
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Espace parents</h1>
                    <p className="text-slate-400 text-sm font-medium px-2">
                        Matricule de l&apos;élève et téléphone du tuteur enregistré à l&apos;école.
                    </p>
                </header>

                <form onSubmit={handleSubmit} className="glass-card p-6 sm:p-8 space-y-5 shadow-2xl">
                    <label className="block">
                        <span className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2 flex items-center gap-2">
                            <Hash className="w-3.5 h-3.5" /> Matricule
                        </span>
                        <input
                            type="text"
                            autoComplete="username"
                            autoCapitalize="characters"
                            value={matricule}
                            onChange={(e) => setMatricule(e.target.value)}
                            placeholder="Ex : ECO-2024-001"
                            className="w-full min-h-[52px] rounded-xl bg-[#0A192F]/90 border border-white/10 px-4 text-base text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-semibold"
                        />
                    </label>
                    <label className="block">
                        <span className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2 flex items-center gap-2">
                            <Phone className="w-3.5 h-3.5" /> Téléphone du tuteur
                        </span>
                        <input
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            value={parentPhone}
                            onChange={(e) => setParentPhone(e.target.value)}
                            placeholder="+243 … ou 0…"
                            className="w-full min-h-[52px] rounded-xl bg-[#0A192F]/90 border border-white/10 px-4 text-base text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-semibold"
                        />
                    </label>

                    {error ? (
                        <p className="text-sm text-red-300 font-bold bg-red-500/10 border border-red-500/30 rounded-xl px-4 py-3">
                            {error}
                        </p>
                    ) : null}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full min-h-[54px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-900 font-black text-sm uppercase tracking-widest shadow-lg disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lock className="w-5 h-5" />}
                        Accéder au tableau de bord
                    </button>

                    <p className="text-[10px] text-slate-600 font-bold uppercase tracking-widest text-center leading-relaxed">
                        Session sécurisée (token Firebase + mémoire locale). Aucune modification possible depuis ce
                        portail.
                    </p>
                </form>

            </div>
        </div>
    );
}
