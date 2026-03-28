"use client";

import { useState } from "react";
import { Loader2, Send, CheckCircle2 } from "lucide-react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useTranslation } from "@/lib/i18n-context";
import { useTheme } from "@/lib/theme-context";

export function LandingDemoForm() {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === "light";
    const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
    const [form, setForm] = useState({
        name: "",
        email: "",
        phone: "",
        company: "",
        planInterest: "",
        message: "",
    });

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim() || !form.email.trim()) return;
        setStatus("loading");
        try {
            await addDoc(collection(db, "landing_demo_requests"), {
                ...form,
                source: "landing",
                createdAt: serverTimestamp(),
            });
            setForm({ name: "", email: "", phone: "", company: "", planInterest: "", message: "" });
            setStatus("success");
        } catch (err) {
            console.error(err);
            setStatus("error");
        }
    };

    const onChange = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setForm((f) => ({ ...f, [field]: e.target.value }));
        if (status === "error") setStatus("idle");
    };

    return (
        <section
            id="demo"
            className={`py-20 md:py-28 px-4 sm:px-6 scroll-mt-24 border-t transition-colors ${
                light
                    ? "bg-gradient-to-b from-slate-100 to-slate-50 border-slate-200"
                    : "bg-gradient-to-b from-[#0A192F] to-[#050a12] border-white/5"
            }`}
        >
            <div className="max-w-xl mx-auto">
                <div className="text-center mb-10">
                    <h2 className={`text-2xl sm:text-3xl md:text-4xl font-black uppercase tracking-tight italic mb-3 ${light ? "text-slate-900" : "text-white"}`}>
                        {t("landing_demo_title")}
                    </h2>
                    <p className={`text-sm md:text-base font-medium leading-relaxed ${light ? "text-slate-600" : "text-slate-400"}`}>{t("landing_demo_subtitle")}</p>
                </div>

                {status === "success" ? (
                    <div className="rounded-3xl border border-emerald-500/30 bg-emerald-500/10 px-8 py-12 text-center">
                        <CheckCircle2 className={`w-14 h-14 mx-auto mb-4 ${light ? "text-emerald-600" : "text-emerald-400"}`} />
                        <p className={`font-semibold leading-relaxed ${light ? "text-emerald-900" : "text-emerald-100"}`}>{t("landing_demo_success")}</p>
                    </div>
                ) : (
                    <form
                        onSubmit={submit}
                        className={`space-y-5 rounded-3xl border p-8 backdrop-blur-md ${
                            light ? "border-slate-200 bg-white shadow-lg" : "border-white/10 bg-white/[0.03]"
                        }`}
                    >
                        <div>
                            <label className={`block text-[10px] font-black uppercase tracking-widest mb-2 ${light ? "text-slate-600" : "text-slate-500"}`}>
                                {t("landing_demo_name")}
                            </label>
                            <input
                                required
                                value={form.name}
                                onChange={onChange("name")}
                                className={`w-full rounded-xl border px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/60 ${
                                    light
                                        ? "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                                        : "border-white/10 bg-black/30 text-white placeholder:text-slate-600"
                                }`}
                            />
                        </div>
                        <div>
                            <label className={`block text-[10px] font-black uppercase tracking-widest mb-2 ${light ? "text-slate-600" : "text-slate-500"}`}>
                                {t("landing_demo_email")}
                            </label>
                            <input
                                required
                                type="email"
                                value={form.email}
                                onChange={onChange("email")}
                                className={`w-full rounded-xl border px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/60 ${
                                    light
                                        ? "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                                        : "border-white/10 bg-black/30 text-white placeholder:text-slate-600"
                                }`}
                            />
                        </div>
                        <div>
                            <label className={`block text-[10px] font-black uppercase tracking-widest mb-2 ${light ? "text-slate-600" : "text-slate-500"}`}>
                                {t("landing_demo_phone")}
                            </label>
                            <input
                                value={form.phone}
                                onChange={onChange("phone")}
                                className={`w-full rounded-xl border px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/60 ${
                                    light
                                        ? "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                                        : "border-white/10 bg-black/30 text-white placeholder:text-slate-600"
                                }`}
                            />
                        </div>
                        <div>
                            <label className={`block text-[10px] font-black uppercase tracking-widest mb-2 ${light ? "text-slate-600" : "text-slate-500"}`}>
                                {t("landing_demo_company")}
                            </label>
                            <input
                                value={form.company}
                                onChange={onChange("company")}
                                className={`w-full rounded-xl border px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/60 ${
                                    light
                                        ? "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                                        : "border-white/10 bg-black/30 text-white placeholder:text-slate-600"
                                }`}
                            />
                        </div>
                        <div>
                            <label className={`block text-[10px] font-black uppercase tracking-widest mb-2 ${light ? "text-slate-600" : "text-slate-500"}`}>
                                {t("landing_demo_plan")}
                            </label>
                            <input
                                value={form.planInterest}
                                onChange={onChange("planInterest")}
                                placeholder={t("landing_demo_plan_placeholder")}
                                className={`w-full rounded-xl border px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/60 ${
                                    light
                                        ? "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                                        : "border-white/10 bg-black/30 text-white placeholder:text-slate-600"
                                }`}
                            />
                        </div>
                        <div>
                            <label className={`block text-[10px] font-black uppercase tracking-widest mb-2 ${light ? "text-slate-600" : "text-slate-500"}`}>
                                {t("landing_demo_message")}
                            </label>
                            <textarea
                                rows={3}
                                value={form.message}
                                onChange={onChange("message")}
                                className={`w-full rounded-xl border px-4 py-3 text-sm resize-y min-h-[88px] focus:outline-none focus:ring-2 focus:ring-[#14B8A6]/60 ${
                                    light
                                        ? "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400"
                                        : "border-white/10 bg-black/30 text-white placeholder:text-slate-600"
                                }`}
                            />
                        </div>

                        {status === "error" && (
                            <p className="text-rose-600 text-sm font-semibold">{t("landing_demo_error")}</p>
                        )}

                        <button
                            type="submit"
                            disabled={status === "loading"}
                            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#14B8A6] hover:bg-[#0d9488] text-white font-black uppercase tracking-widest text-xs py-4 transition-all disabled:opacity-50"
                        >
                            {status === "loading" ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    {t("landing_demo_sending")}
                                </>
                            ) : (
                                <>
                                    <Send className="w-4 h-4" />
                                    {t("landing_demo_submit")}
                                </>
                            )}
                        </button>
                    </form>
                )}
            </div>
        </section>
    );
}
