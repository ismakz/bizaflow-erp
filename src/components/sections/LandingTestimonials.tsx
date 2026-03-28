"use client";

import { motion } from "framer-motion";
import { Quote } from "lucide-react";
import { useTranslation } from "@/lib/i18n-context";
import { useTheme } from "@/lib/theme-context";

export function LandingTestimonials() {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === "light";

    const rows = [
        { quote: "landing_t1_quote", name: "landing_t1_name", role: "landing_t1_role" },
        { quote: "landing_t2_quote", name: "landing_t2_name", role: "landing_t2_role" },
        { quote: "landing_t3_quote", name: "landing_t3_name", role: "landing_t3_role" },
        { quote: "landing_t4_quote", name: "landing_t4_name", role: "landing_t4_role" },
    ] as const;

    return (
        <section
            id="temoignages"
            className={`py-20 md:py-28 px-4 sm:px-6 scroll-mt-24 transition-colors ${light ? "bg-slate-50" : "bg-[#0A192F]"}`}
        >
            <div className="max-w-6xl mx-auto">
                <div className="text-center mb-14">
                    <span className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/25 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.28em] mb-4">
                        {t("landing_testimonials_badge")}
                    </span>
                    <h2 className={`text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight italic mb-3 ${light ? "text-slate-900" : "text-white"}`}>
                        {t("landing_testimonials_title")}
                    </h2>
                    <p className={`text-sm font-semibold max-w-lg mx-auto ${light ? "text-slate-600" : "text-slate-500"}`}>{t("landing_testimonials_subtitle")}</p>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                    {rows.map((row, idx) => (
                        <motion.blockquote
                            key={row.quote}
                            initial={{ opacity: 0, y: 16 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: idx * 0.06 }}
                            className={`relative rounded-3xl border p-8 text-left ${
                                light ? "border-slate-200 bg-white shadow-md" : "border-white/10 bg-white/[0.04]"
                            }`}
                        >
                            <Quote className="absolute top-6 right-6 w-10 h-10 text-[#14B8A6]/20" aria-hidden />
                            <p className={`text-base md:text-lg font-medium leading-relaxed mb-6 pr-8 ${light ? "text-slate-700" : "text-slate-200"}`}>{t(row.quote)}</p>
                            <footer>
                                <cite className="not-italic">
                                    <span className={`block font-black ${light ? "text-slate-900" : "text-white"}`}>{t(row.name)}</span>
                                    <span className={`block text-sm font-semibold mt-1 ${light ? "text-slate-500" : "text-slate-500"}`}>{t(row.role)}</span>
                                </cite>
                            </footer>
                        </motion.blockquote>
                    ))}
                </div>
            </div>
        </section>
    );
}
