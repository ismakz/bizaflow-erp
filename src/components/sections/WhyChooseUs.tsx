'use client';

import { Smartphone, ShieldCheck, Users } from 'lucide-react';
import { motion } from 'framer-motion';

const reasons = [
    {
        icon: <Smartphone className="w-8 h-8" />,
        title: "Multi-plateforme",
        description: "Accédez à vos données sur téléphone ou ordinateur, où que vous soyez.",
        color: "blue"
    },
    {
        icon: <ShieldCheck className="w-8 h-8" />,
        title: "Sécurité OHADA",
        description: "Une comptabilité aux normes régionales, même sans être un expert comptable.",
        color: "teal"
    },
    {
        icon: <Users className="w-8 h-8" />,
        title: "Grow Together",
        description: "Un système collaboratif qui récompense la croissance de votre réseau.",
        color: "orange"
    }
];

export const WhyChooseUs = () => {
    return (
        <section className="py-24 px-6 bg-[#f8fafc] relative overflow-hidden">
            <div className="max-w-7xl mx-auto">
                <div className="text-center mb-16">
                    <motion.h2 
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        className="text-4xl md:text-5xl font-black text-[#0A192F] uppercase tracking-tighter italic mb-4"
                    >
                        Pourquoi choisir <span className="text-[#14B8A6]">Bizaflow</span> ?
                    </motion.h2>
                    <p className="text-[#0A192F] text-xl font-bold opacity-60 max-w-2xl mx-auto">
                        La solution pensée par et pour les entrepreneurs du continent.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    {reasons.map((reason, index) => (
                        <motion.div
                            key={index}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: index * 0.1 }}
                            className="bg-white p-10 rounded-[2.5rem] shadow-xl border border-gray-100 group hover:border-[#14B8A6]/30 transition-all duration-500"
                        >
                            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-8 transition-transform group-hover:scale-110 duration-500 ${
                                reason.color === 'blue' ? 'bg-blue-500/10 text-blue-600' :
                                reason.color === 'teal' ? 'bg-[#14B8A6]/10 text-[#14B8A6]' :
                                'bg-[#F59E0B]/10 text-[#F59E0B]'
                            }`}>
                                {reason.icon}
                            </div>
                            <h3 className="text-2xl font-black mb-4 text-[#0A192F] uppercase tracking-tight italic">
                                {reason.title}
                            </h3>
                            <p className="text-[#0A192F] font-bold opacity-70 leading-relaxed">
                                {reason.description}
                            </p>
                        </motion.div>
                    ))}
                </div>
            </div>
        </section>
    );
};
