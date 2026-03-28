"use client";

import { motion } from "framer-motion";
import { Coins, WifiOff, Printer } from "lucide-react";
import { useTranslation } from "@/lib/i18n-context";
import { useTheme } from "@/lib/theme-context";

export function LocalRealitiesSection() {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === "light";

    const cards = [
        {
            icon: Coins,
            titleKey: "landing_local_fx_title" as const,
            descKey: "landing_local_fx_desc" as const,
            grad: "from-cyan-500/15 to-transparent",
        },
        {
            icon: WifiOff,
            titleKey: "landing_local_offline_title" as const,
            descKey: "landing_local_offline_desc" as const,
            grad: "from-orange-500/15 to-transparent",
        },
        {
            icon: Printer,
            titleKey: "landing_local_receipt_title" as const,
            descKey: "landing_local_receipt_desc" as const,
            grad: "from-violet-500/15 to-transparent",
        },
    ];

    return (
        <section
            id="local"
            className={`py-20 md:py-28 px-4 sm:px-6 scroll-mt-24 border-y transition-colors ${
                light ? "bg-slate-100 border-slate-200" : "bg-[#070f1c] border-white/5"
            }`}
        >
            <div className="max-w-6xl mx-auto">
                <div className="text-center mb-14">
                    <span
                        className={`inline-block px-4 py-1.5 rounded-full border text-[10px] font-black uppercase tracking-[0.28em] mb-4 ${
                            light
                                ? "bg-slate-200/80 border-slate-300 text-slate-700"
                                : "bg-white/5 border-white/10 text-slate-300"
                        }`}
                    >
                        {t("landing_local_badge")}
                    </span>
                    <h2 className={`text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight italic mb-4 ${light ? "text-slate-900" : "text-white"}`}>
                        {t("landing_local_title")}
                    </h2>
                    <p className={`text-base font-semibold max-w-xl mx-auto ${light ? "text-slate-600" : "text-slate-400"}`}>{t("landing_local_subtitle")}</p>
                </div>

                <div className="grid md:grid-cols-3 gap-6 md:gap-8">
                    {cards.map((c, idx) => {
                        const Icon = c.icon;
                        return (
                            <motion.div
                                key={c.titleKey}
                                initial={{ opacity: 0, y: 20 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: idx * 0.08 }}
                                className={`rounded-3xl border p-8 ${
                                    light
                                        ? "border-slate-200 bg-white shadow-md"
                                        : `border-white/10 bg-gradient-to-b ${c.grad}`
                                }`}
                            >
                                <div className="w-14 h-14 rounded-2xl bg-[#14B8A6]/20 text-[#14B8A6] flex items-center justify-center mb-6">
                                    <Icon className="w-7 h-7" />
                                </div>
                                <h3 className={`text-xl font-black uppercase tracking-tight mb-3 ${light ? "text-slate-900" : "text-white"}`}>{t(c.titleKey)}</h3>
                                <p className={`text-sm md:text-base font-medium leading-relaxed ${light ? "text-slate-600" : "text-slate-400"}`}>{t(c.descKey)}</p>
                            </motion.div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
