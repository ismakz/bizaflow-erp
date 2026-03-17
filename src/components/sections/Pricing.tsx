'use client';

import { Check, Zap, Rocket, BarChart3, Package, FileText, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import Link from 'next/link';

const pillars = [
    {
        icon: <BarChart3 className="w-6 h-6" />,
        title: "Gérez vos Ventes",
        color: "bg-orange-500"
    },
    {
        icon: <Package className="w-6 h-6" />,
        title: "Suivez vos Stocks",
        color: "bg-blue-500"
    },
    {
        icon: <FileText className="w-6 h-6" />,
        title: "Simplifiez votre Comptabilité",
        color: "bg-emerald-500"
    },
    {
        icon: <TrendingUp className="w-6 h-6" />,
        title: "Accédez à vos Rapports",
        color: "bg-purple-500"
    }
];

const plans = [
    {
        name: "Standard",
        icon: <Zap className="text-blue-400" size={24} />,
        price: "2",
        description: "Parfait pour une boutique unique ou un service de proximité.",
        features: [
            "1 Succursale incluse",
            "Ventes & Stock illimités",
            "Mode Hors-ligne complet",
            "Tickets de caisse PDF",
            "Rapports financiers basiques"
        ],
        buttonText: "Démarrer avec Standard",
        color: "blue"
    },
    {
        name: "Business",
        icon: <Rocket className="text-[#F59E0B]" size={24} />,
        price: "20",
        description: "Conçu pour les entreprises en pleine croissance multi-villes.",
        features: [
            "2 Succursales incluses",
            "Gestion des Achats",
            "Comptabilité Analytique",
            "Analyse des Marges",
            "Gestion multi-utilisateurs",
            "Support prioritaire"
        ],
        buttonText: "Choisir Business",
        color: "orange",
        featured: true
    },
    {
        name: "Industry",
        icon: <Rocket className="text-[#14B8A6]" size={24} />,
        price: "35",
        description: "Solution complète pour les unités de production et usines.",
        features: [
            "Suivi de Production",
            "Matières Premières",
            "Coût de Revient",
            "Comptabilité Analytique Avancée",
            "Multi-succursales illimité*",
            "Audit & Conformité"
        ],
        buttonText: "Contacter Industry",
        color: "teal"
    }
];

export const Pricing = () => {
    return (
        <section className="py-24 px-6 bg-[#0A192F] relative overflow-hidden">
            {/* Background elements to match the dark pro theme */}
            <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_50%_50%,rgba(20,184,166,0.05),transparent)] pointer-events-none"></div>
            
            <div className="max-w-7xl mx-auto text-center relative z-10">
                <div className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.3em] mb-8">
                    Tarification & Fonctionnalités
                </div>
                
                <h2 className="text-4xl md:text-7xl font-black text-white mb-6 uppercase tracking-tighter italic leading-none">
                    Un outil <span className="text-[#14B8A6]">Redoutable</span>,<br />
                    Un prix <span className="text-[#F59E0B]">Imbattable</span>.
                </h2>
                
                <p className="text-gray-400 text-xl font-bold mb-16 max-w-2xl mx-auto opacity-70">
                    Propulsez votre business avec la puissance de Bizaflow. Choisissez le plan qui vous ressemble.
                </p>

                {/* 4 Pillars style 3.png */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-20">
                    {pillars.map((pillar, idx) => (
                        <motion.div 
                            key={idx}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            transition={{ delay: idx * 0.1 }}
                            className="bg-white/5 backdrop-blur-md border border-white/10 p-6 rounded-3xl flex flex-col items-center text-center group hover:bg-white/10 transition-all cursor-default"
                        >
                            <div className={`w-12 h-12 ${pillar.color} text-white rounded-xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform`}>
                                {pillar.icon}
                            </div>
                            <h4 className="text-white text-[11px] font-black uppercase tracking-widest">{pillar.title}</h4>
                        </motion.div>
                    ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-7xl mx-auto">
                    {plans.map((plan, i) => (
                        <div
                            key={i}
                            className={`relative p-10 rounded-[3rem] text-left border-4 transition-all hover:translate-y-[-8px] ${plan.featured
                                ? 'bg-white text-[#0A192F] border-[#14B8A6] shadow-[0_20px_50px_rgba(20,184,166,0.2)]'
                                : 'bg-white/5 text-white border-white/5 backdrop-blur-sm'
                                }`}
                        >
                            {plan.featured && (
                                <div className="absolute -top-5 left-1/2 -translate-x-1/2 bg-[#F59E0B] text-white px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-widest shadow-xl">
                                    MEILLEUR CHOIX
                                </div>
                            )}

                            <div className="flex items-center gap-4 mb-8">
                                <div className={`p-4 rounded-2xl ${plan.featured ? 'bg-[#0A192F]/5' : 'bg-white/10'}`}>
                                    {plan.icon}
                                </div>
                                <div>
                                    <h3 className="text-2xl font-black uppercase tracking-tighter italic">{plan.name}</h3>
                                    <p className={`text-xs font-bold uppercase tracking-widest ${plan.featured ? 'text-gray-500' : 'text-gray-400'}`}>Forfait Mensuel</p>
                                </div>
                            </div>

                            <div className="mb-8 flex items-baseline gap-1">
                                <span className="text-6xl font-black tracking-tighter">{plan.price}</span>
                                <span className="text-2xl font-black tracking-tighter">$</span>
                                <span className="text-xs font-bold opacity-60 ml-2 uppercase">/ Mois</span>
                            </div>

                            <p className={`mb-8 font-bold text-sm leading-relaxed ${plan.featured ? 'text-[#0A192F]/70' : 'text-white/60'}`}>
                                {plan.description}
                            </p>

                            <ul className="space-y-4 mb-10">
                                {plan.features.map((feature, idx) => (
                                    <li key={idx} className="flex items-center gap-3">
                                        <div className={`p-1 rounded-full ${plan.featured ? 'bg-[#14B8A6]' : 'bg-white/20'}`}>
                                            <Check size={10} className="text-white" />
                                        </div>
                                        <span className="font-black text-[11px] tracking-tight uppercase">{feature}</span>
                                    </li>
                                ))}
                            </ul>

                            <Link
                                href="/register"
                                className={`block w-full text-center py-5 rounded-2xl font-black uppercase tracking-widest text-[10px] transition-all ${plan.featured
                                    ? 'bg-[#14B8A6] text-white hover:scale-105 shadow-xl shadow-[#14B8A6]/20'
                                    : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'
                                    }`}
                            >
                                {plan.buttonText}
                            </Link>
                        </div>
                    ))}
                </div>

                <p className="mt-12 text-gray-500 text-[10px] font-black uppercase tracking-widest opacity-40">
                    * Tarifs dégressifs pour les réseaux de plus de 10 succursales.
                </p>
            </div>
        </section>
    );
};
