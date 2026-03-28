"use client";

import type { ReactNode } from "react";
import {
    Check, Zap, Rocket, GraduationCap, Users, Factory,
    ShoppingCart, Landmark, ShieldCheck,
} from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";
import { PLAN_PRICES } from "@/lib/firebase";
import { useTranslation } from "@/lib/i18n-context";

type PlanKey = keyof typeof PLAN_PRICES;

type PlanAccent = "blue" | "orange" | "teal" | "rose" | "violet" | "emerald" | "gold";

type PlanDef = {
    key: PlanKey;
    nameKey: string;
    copyPrefix: string;
    icon: ReactNode;
    accent: PlanAccent;
    featured?: boolean;
    premium?: boolean;
    priceSubKey?: string;
};

const accentRing: Record<PlanAccent, string> = {
    blue: "border-blue-400/40 hover:border-blue-400/70",
    orange: "border-amber-400/50 hover:border-amber-400/80",
    teal: "border-teal-400/40 hover:border-teal-400/70",
    rose: "border-rose-400/40 hover:border-rose-400/70",
    violet: "border-violet-400/40 hover:border-violet-400/70",
    emerald: "border-emerald-400/40 hover:border-emerald-400/70",
    gold: "border-amber-400/60 hover:border-amber-400/90",
};

const accentIconBg: Record<PlanAccent, string> = {
    blue: "bg-blue-500/20 text-blue-300",
    orange: "bg-amber-500/20 text-amber-300",
    teal: "bg-teal-500/20 text-teal-300",
    rose: "bg-rose-500/20 text-rose-300",
    violet: "bg-violet-500/20 text-violet-300",
    emerald: "bg-emerald-500/20 text-emerald-300",
    gold: "bg-amber-500/20 text-amber-300",
};

/** Ordre : Standard, Business, Industry, École, AVEC, Supermarket, Microfinance */
const PLAN_DEFS: PlanDef[] = [
    {
        key: "standard",
        nameKey: "landing_plan_name_standard",
        copyPrefix: "landing_plan_standard",
        icon: <Zap className="w-7 h-7 text-blue-300" />,
        accent: "blue",
    },
    {
        key: "business",
        nameKey: "landing_plan_name_business",
        copyPrefix: "landing_plan_business",
        icon: <Rocket className="w-7 h-7 text-amber-300" />,
        accent: "orange",
        featured: true,
    },
    {
        key: "industry",
        nameKey: "landing_plan_name_industry",
        copyPrefix: "landing_plan_industry",
        icon: <Factory className="w-7 h-7 text-teal-300" />,
        accent: "teal",
    },
    {
        key: "school",
        nameKey: "landing_plan_name_school",
        copyPrefix: "landing_plan_school",
        icon: <GraduationCap className="w-7 h-7 text-rose-300" />,
        accent: "rose",
        priceSubKey: "landing_plan_school_pricesub",
    },
    {
        key: "avec",
        nameKey: "landing_plan_name_avec",
        copyPrefix: "landing_plan_avec",
        icon: <Users className="w-7 h-7 text-violet-300" />,
        accent: "violet",
    },
    {
        key: "supermarket",
        nameKey: "landing_plan_name_supermarket",
        copyPrefix: "landing_plan_supermarket",
        icon: <ShoppingCart className="w-7 h-7 text-emerald-300" />,
        accent: "emerald",
    },
    {
        key: "microfinance",
        nameKey: "landing_plan_name_microfinance",
        copyPrefix: "landing_plan_microfinance",
        icon: <Landmark className="w-7 h-7 text-amber-300" />,
        accent: "gold",
        premium: true,
    },
];

export function PlanCards() {
    const { t } = useTranslation();

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8 max-w-7xl mx-auto text-left">
            {PLAN_DEFS.map((plan) => {
                const isLight = plan.featured;
                const isPremium = plan.premium;
                const tag = t(`${plan.copyPrefix}_tag` as "landing_plan_standard_tag");
                const description = t(`${plan.copyPrefix}_desc` as "landing_plan_standard_desc");
                const cta = t(`${plan.copyPrefix}_cta` as "landing_plan_standard_cta");
                const featuresRaw = t(`${plan.copyPrefix}_features` as "landing_plan_standard_features");
                const features = featuresRaw.split("|").map((s) => s.trim()).filter(Boolean);
                const priceSub = plan.priceSubKey ? t(plan.priceSubKey as "landing_plan_school_pricesub") : undefined;
                const name = t(plan.nameKey as "landing_plan_name_standard");

                return (
                    <motion.div
                        key={plan.key}
                        initial={{ opacity: 0, y: 24 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.05 }}
                        className={`relative p-9 rounded-[2.5rem] border-2 transition-all duration-300 hover:translate-y-[-6px] overflow-hidden ${
                            isPremium
                                ? "mf-gold-card"
                                : `${accentRing[plan.accent]} ${
                                      isLight
                                          ? "bg-white text-[#0A192F] border-[#14B8A6] shadow-[0_20px_50px_rgba(20,184,166,0.18)]"
                                          : "bg-white/[0.06] text-white border-white/10 backdrop-blur-sm"
                                  }`
                        }`}
                    >
                        {isPremium && (
                            <>
                                <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-amber-500/5 blur-2xl pointer-events-none" />
                                <div className="absolute -bottom-8 -left-8 w-32 h-32 rounded-full bg-amber-600/5 blur-2xl pointer-events-none" />
                                <div className="inline-flex items-center gap-1.5 mf-badge px-3 py-1 rounded-full mb-5 font-black uppercase tracking-[0.16em]">
                                    <span className="text-amber-400 text-[10px]">★</span>
                                    {t("landing_pricing_institutional")}
                                    <span className="text-amber-400 text-[10px]">★</span>
                                </div>
                            </>
                        )}

                        {plan.featured && (
                            <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-[#F59E0B] text-white px-5 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest shadow-lg">
                                {t("landing_pricing_popular")}
                            </div>
                        )}

                        <div className="flex items-center gap-3 mb-5">
                            <div
                                className={`p-3 rounded-2xl ${isLight ? "bg-[#0A192F]/5" : accentIconBg[plan.accent]} ${isPremium ? "mf-icon" : ""}`}
                            >
                                {plan.icon}
                            </div>
                            <div>
                                <p
                                    className={`text-[9px] font-black uppercase tracking-widest ${
                                        isLight ? "text-gray-500" : isPremium ? "text-amber-400/80" : "text-slate-400"
                                    }`}
                                >
                                    {tag}
                                </p>
                                <h3 className={`text-xl font-black uppercase tracking-tight italic ${isLight ? "" : "text-white"}`}>{name}</h3>
                            </div>
                        </div>

                        <div className="mb-2 flex items-baseline gap-1 flex-wrap">
                            <span className={`text-5xl font-black tracking-tighter ${isPremium ? "mf-price-value" : ""}`}>
                                {String(PLAN_PRICES[plan.key])}
                            </span>
                            <span className={`text-xl font-black ${isPremium ? "text-amber-600/70" : ""}`}>$</span>
                            {!priceSub && (
                                <span
                                    className={`text-[10px] font-bold uppercase ml-1 ${
                                        isLight ? "text-gray-500" : isPremium ? "text-amber-600/60" : "text-slate-500"
                                    }`}
                                >
                                    {t("landing_pricing_month")}
                                </span>
                            )}
                        </div>
                        {priceSub && (
                            <p className={`text-[10px] font-bold uppercase tracking-wide mb-4 ${isLight ? "text-gray-500" : "text-slate-500"}`}>
                                {priceSub}
                            </p>
                        )}

                        {isPremium && (
                            <div className="inline-flex items-center gap-1.5 mf-compliance-tag text-[9px] font-semibold px-3 py-1 rounded-full mb-4 uppercase tracking-wider">
                                <ShieldCheck size={10} className="text-amber-400" />
                                {t("landing_pricing_cobac")}
                            </div>
                        )}

                        <p className={`mb-6 text-sm font-semibold leading-relaxed ${isLight ? "text-[#0A192F]/75" : "text-slate-300"}`}>
                            {description}
                        </p>

                        <ul className="space-y-3 mb-6">
                            {features.map((feature, idx) => (
                                <li key={idx} className="flex items-start gap-3">
                                    <div
                                        className={`p-1 rounded-full mt-0.5 shrink-0 ${
                                            isPremium ? "bg-amber-500/30" : isLight ? "bg-[#14B8A6]" : "bg-white/20"
                                        }`}
                                    >
                                        <Check size={10} className="text-white" />
                                    </div>
                                    <span
                                        className={`font-bold text-[11px] leading-snug uppercase tracking-tight ${isLight ? "" : "text-slate-200"}`}
                                    >
                                        {feature}
                                    </span>
                                </li>
                            ))}
                        </ul>

                        <p
                            className={`text-[10px] font-bold mb-6 border-t pt-4 ${
                                isLight ? "border-gray-200 text-gray-600" : isPremium ? "border-amber-800/30 text-amber-500/70" : "border-white/10 text-slate-400"
                            }`}
                        >
                            {t("landing_pricing_commission_line")}
                        </p>

                        <Link
                            href="/register"
                            className={`block w-full text-center py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] transition-all ${
                                isPremium
                                    ? "mf-shimmer-btn text-white"
                                    : isLight
                                      ? "bg-[#14B8A6] text-white hover:scale-[1.02] shadow-lg shadow-[#14B8A6]/25"
                                      : "bg-white/10 text-white hover:bg-white/20 border border-white/10"
                            }`}
                        >
                            {cta}
                        </Link>
                    </motion.div>
                );
            })}
        </div>
    );
}
