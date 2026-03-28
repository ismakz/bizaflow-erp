'use client';

import { BarChart3, Package, FileText, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';

const features = [
    {
        icon: <BarChart3 className="w-8 h-8" />,
        title: "Gérez vos Ventes",
        description: "Suivez chaque transaction en temps réel avec un point de vente intuitif et performant.",
        color: "from-orange-500 to-yellow-500",
        shadow: "shadow-orange-500/20"
    },
    {
        icon: <Package className="w-8 h-8" />,
        title: "Suivez vos Stocks",
        description: "Contrôlez vos entrées et sorties automatiquement pour ne jamais être en rupture.",
        color: "from-blue-500 to-cyan-500",
        shadow: "shadow-blue-500/20"
    },
    {
        icon: <FileText className="w-8 h-8" />,
        title: "Simplifiez votre Comptabilité",
        description: "Génération automatique de rapports financiers et suivi rigoureux de votre trésorerie.",
        color: "from-emerald-500 to-teal-500",
        shadow: "shadow-emerald-500/20"
    },
    {
        icon: <TrendingUp className="w-8 h-8" />,
        title: "Accédez à vos Rapports",
        description: "Prenez des décisions éclairées grâce à des analyses de données précises sur votre croissance.",
        color: "from-purple-500 to-indigo-500",
        shadow: "shadow-purple-500/20"
    }
];

export const Features = () => {
    return (
        <section id="features" className="py-24 px-6 max-w-7xl mx-auto -mt-16 md:-mt-20 relative z-20">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
                {features.map((feature, index) => (
                    <motion.div
                        key={index}
                        initial={{ opacity: 0, y: 30 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: index * 0.1, duration: 0.5 }}
                        className={`bg-[#112240] p-10 rounded-[2.5rem] border border-white/5 text-left group hover:border-white/10 transition-all shadow-2xl ${feature.shadow}`}
                    >
                        <div className={`w-16 h-16 bg-gradient-to-br ${feature.color} text-white rounded-2xl flex items-center justify-center mb-8 shadow-lg group-hover:scale-110 transition-transform duration-500`}>
                            {feature.icon}
                        </div>
                        <h3 className="text-xl font-black mb-4 text-white uppercase tracking-tighter italic leading-tight">
                            {feature.title}
                        </h3>
                        <p className="text-gray-400 font-bold text-sm leading-relaxed opacity-70 group-hover:opacity-100 transition-opacity">
                            {feature.description}
                        </p>
                    </motion.div>
                ))}
            </div>
        </section>
    );
};
