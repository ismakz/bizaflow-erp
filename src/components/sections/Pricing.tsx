"use client";

import {
    BarChart3, Package, FileText, TrendingUp, Sparkles, Handshake,
} from "lucide-react";
import { motion } from "framer-motion";
import { useTranslation } from "@/lib/i18n-context";
import { PlanCards } from "@/components/sections/PlanCards";

export const Pricing = () => {
    const { t } = useTranslation();

    const pillars = [
        { icon: <BarChart3 className="w-6 h-6" />, title: t("landing_pillar_sales"), color: "bg-orange-500" },
        { icon: <Package className="w-6 h-6" />, title: t("landing_pillar_stock"), color: "bg-blue-500" },
        { icon: <FileText className="w-6 h-6" />, title: t("landing_pillar_accounting"), color: "bg-emerald-500" },
        { icon: <TrendingUp className="w-6 h-6" />, title: t("landing_pillar_reports"), color: "bg-purple-500" },
    ];

    return (
        <section className="py-24 px-6 bg-[#0A192F] relative overflow-hidden" id="tarifs">
            <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_50%_50%,rgba(20,184,166,0.05),transparent)] pointer-events-none" />

            <div className="max-w-7xl mx-auto text-center relative z-10">
                <div className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.3em] mb-8">
                    {t("landing_pricing_badge")}
                </div>

                <h2 className="text-4xl md:text-6xl font-black text-white mb-6 uppercase tracking-tighter italic leading-none">
                    {t("landing_pricing_h1")}{" "}
                    <span className="text-[#14B8A6]">{t("landing_pricing_h2")}</span>
                </h2>

                <p className="text-gray-400 text-lg font-bold mb-8 max-w-2xl mx-auto opacity-90 leading-relaxed">
                    {t("landing_pricing_intro")}
                </p>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    className="mb-10 max-w-3xl mx-auto rounded-3xl border border-white/10 bg-gradient-to-br from-[#14B8A6]/10 to-blue-900/20 px-6 py-5 text-left"
                >
                    <div className="flex items-start gap-3">
                        <Sparkles className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-400/90 mb-2">
                                {t("landing_pricing_clients_title")}
                            </p>
                            <p className="text-sm md:text-base text-slate-200 font-semibold leading-relaxed">{t("landing_pricing_clients_body")}</p>
                        </div>
                    </div>
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.05 }}
                    className="mb-16 max-w-3xl mx-auto rounded-3xl border border-amber-500/25 bg-amber-500/5 px-6 py-5 text-left"
                >
                    <div className="flex items-start gap-3">
                        <Handshake className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-400 mb-2">
                                {t("landing_pricing_agents_title")}
                            </p>
                            <p className="text-sm md:text-base text-slate-200 font-semibold leading-relaxed mb-3">{t("landing_pricing_agents_body")}</p>
                            <div className="flex flex-wrap gap-3 text-[10px] font-bold text-slate-400">
                                <span className="px-2 py-1 rounded-lg bg-white/5 border border-white/10">✓ {t("landing_pricing_agent_badge1")}</span>
                                <span className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                                    ✓ {t("landing_pricing_agent_badge2")}
                                </span>
                                <span className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
                                    ✓ {t("landing_pricing_agent_badge3")}
                                </span>
                                <span className="px-2 py-1 rounded-lg bg-white/5 border border-white/10">✓ {t("landing_pricing_agent_badge4")}</span>
                            </div>
                        </div>
                    </div>
                </motion.div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-20">
                    {pillars.map((pillar, idx) => (
                        <motion.div
                            key={idx}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            transition={{ delay: idx * 0.1 }}
                            className="bg-white/5 backdrop-blur-md border border-white/10 p-6 rounded-3xl flex flex-col items-center text-center group hover:bg-white/10 transition-all cursor-default"
                        >
                            <div
                                className={`w-12 h-12 ${pillar.color} text-white rounded-xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform`}
                            >
                                {pillar.icon}
                            </div>
                            <h4 className="text-white text-[11px] font-black uppercase tracking-widest">{pillar.title}</h4>
                        </motion.div>
                    ))}
                </div>

                <PlanCards />

                <p className="mt-14 text-gray-500 text-[10px] font-black uppercase tracking-widest opacity-50 max-w-2xl mx-auto leading-relaxed">
                    {t("landing_pricing_footnote")}
                </p>
            </div>
        </section>
    );
};
