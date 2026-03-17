'use client';

import { motion } from 'framer-motion';
import { ShieldCheck, Users, Handshake } from 'lucide-react';

export const PartnerAgents = () => {
    return (
        <section className="py-24 px-6 bg-white overflow-hidden">
            <div className="max-w-7xl mx-auto">
                <div className="flex flex-col lg:flex-row items-center gap-16">
                    <motion.div 
                        initial={{ opacity: 0, x: -50 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        className="flex-1 relative"
                    >
                        <div className="relative z-10 rounded-[3rem] overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.1)] border-8 border-white">
                            <img 
                                src="/1001548603.png" 
                                alt="Agent Bizaflow avec Partenaire" 
                                className="w-full h-auto object-cover scale-105 hover:scale-100 transition-transform duration-700"
                                onError={(e) => {
                                    (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&q=80&w=1000";
                                }}
                            />
                        </div>
                        {/* Decorative background circle */}
                        <div className="absolute -top-10 -left-10 w-64 h-64 bg-[#14B8A6]/5 rounded-full blur-3xl -z-10"></div>
                        <div className="absolute -bottom-10 -right-10 w-80 h-80 bg-orange-500/5 rounded-full blur-3xl -z-10"></div>
                    </motion.div>

                    <motion.div 
                        initial={{ opacity: 0, x: 50 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.2 }}
                        className="flex-1 space-y-8"
                    >
                        <div className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.3em]">
                            Accompagnement de Proximité
                        </div>
                        <h2 className="text-4xl md:text-6xl font-black text-[#0A192F] uppercase tracking-tighter italic leading-none">
                            L'Agent Partenaire : <span className="text-[#14B8A6]">Votre Allié</span> au Quotidien
                        </h2>
                        <p className="text-xl text-gray-500 font-bold leading-relaxed">
                            Chez Bizaflow, nous ne vous laissons jamais seul. Nos agents dédiés vous accompagnent dans la prise en main de l'outil et l'optimisation de vos ventes.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                            <div className="flex items-start gap-4">
                                <div className="p-3 bg-orange-500/10 text-orange-500 rounded-xl">
                                    <ShieldCheck size={24} />
                                </div>
                                <div>
                                    <h4 className="font-black text-[#0A192F] uppercase tracking-tight italic">Assistance Directe</h4>
                                    <p className="text-sm text-gray-400 font-semibold">Une aide physique et numérique pour chaque étape.</p>
                                </div>
                            </div>
                            <div className="flex items-start gap-4">
                                <div className="p-3 bg-blue-500/10 text-blue-500 rounded-xl">
                                    <Handshake size={24} />
                                </div>
                                <div>
                                    <h4 className="font-black text-[#0A192F] uppercase tracking-tight italic">Confiance Totale</h4>
                                    <p className="text-sm text-gray-400 font-semibold">Une relation humaine basée sur la réussite partagée.</p>
                                </div>
                            </div>
                        </div>

                        <div className="pt-8">
                            <a href="/register?role=agent" className="inline-block bg-[#0A192F] text-white px-10 py-5 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-[#14B8A6] transition-all shadow-xl shadow-[#0A192F]/10">
                                Devenir Agent Partenaire
                            </a>
                        </div>
                    </motion.div>
                </div>
            </div>
        </section>
    );
};
