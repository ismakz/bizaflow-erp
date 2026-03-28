"use client";

import { motion } from "framer-motion";
import { Zap, Rocket, Factory, GraduationCap, Users, ShoppingCart, Landmark } from "lucide-react";
import { useTranslation } from "@/lib/i18n-context";
import { useTheme } from "@/lib/theme-context";

const items = [
    { icon: Zap, blurbsKey: "landing_sol_standard" as const, color: "from-blue-500/20 to-blue-600/5 border-blue-500/30" },
    { icon: Rocket, blurbsKey: "landing_sol_business" as const, color: "from-amber-500/20 to-amber-600/5 border-amber-500/30" },
    { icon: Factory, blurbsKey: "landing_sol_industry" as const, color: "from-teal-500/20 to-teal-600/5 border-teal-500/30" },
    { icon: GraduationCap, blurbsKey: "landing_sol_school" as const, color: "from-rose-500/20 to-rose-600/5 border-rose-500/30" },
    { icon: Users, blurbsKey: "landing_sol_avec" as const, color: "from-violet-500/20 to-violet-600/5 border-violet-500/30" },
    { icon: ShoppingCart, blurbsKey: "landing_sol_supermarket" as const, color: "from-emerald-500/20 to-emerald-600/5 border-emerald-500/30" },
    { icon: Landmark, blurbsKey: "landing_sol_microfinance" as const, color: "from-amber-400/25 to-amber-700/10 border-amber-400/40" },
];

export function SevenSolutionsGrid() {
    const { t } = useTranslation();
    const { theme } = useTheme();
    const light = theme === "light";

    return (
        <section
            id="solutions"
            className={`py-20 md:py-28 px-4 sm:px-6 scroll-mt-24 transition-colors ${light ? "bg-slate-50" : "bg-[#0A192F]"}`}
        >
            <div className="max-w-6xl mx-auto">
                <div className="text-center mb-14 md:mb-16">
                    <span className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/25 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.28em] mb-4">
                        {t("landing_seven_badge")}
                    </span>
                    <h2
                        className={`text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-tight italic mb-4 ${
                            light ? "text-slate-900" : "text-white"
                        }`}
                    >
                        {t("landing_seven_title")}
                    </h2>
                    <p className={`text-base md:text-lg font-semibold max-w-2xl mx-auto leading-relaxed ${light ? "text-slate-600" : "text-slate-400"}`}>
                        {t("landing_seven_subtitle")}
                    </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 md:gap-6">
                    {items.map((item, idx) => {
                        const Icon = item.icon;
                        return (
                            <motion.div
                                key={item.blurbsKey}
                                initial={{ opacity: 0, y: 16 }}
                                whileInView={{ opacity: 1, y: 0 }}
                                viewport={{ once: true }}
                                transition={{ delay: idx * 0.06 }}
                                className={`relative rounded-2xl border bg-gradient-to-br p-6 text-left backdrop-blur-sm ${
                                    light
                                        ? "border-slate-200/80 bg-white shadow-md shadow-slate-200/40"
                                        : `${item.color}`
                                }`}
                            >
                                <div
                                    className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${
                                        light ? "bg-[#14B8A6]/15 text-[#0f766e]" : "bg-white/10 text-white"
                                    }`}
                                >
                                    <Icon className="w-6 h-6" strokeWidth={2} />
                                </div>
                                <p className={`text-sm md:text-[15px] font-semibold leading-snug ${light ? "text-slate-700" : "text-slate-200"}`}>
                                    {t(item.blurbsKey)}
                                </p>
                            </motion.div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
