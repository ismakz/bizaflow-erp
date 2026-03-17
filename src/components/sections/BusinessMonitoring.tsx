'use client';

import { motion } from 'framer-motion';
import { Smartphone, Zap, ShieldCheck, Globe } from 'lucide-react';
import Link from 'next/link';

export const BusinessMonitoring = () => {
    return (
        <section className="py-24 px-6 bg-white overflow-hidden">
            <div className="max-w-7xl mx-auto">
                <div className="flex flex-col lg:flex-row items-center gap-16">
                    <motion.div 
                        initial={{ opacity: 0, x: -50 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        className="flex-1 space-y-8"
                    >
                        <div className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.3em]">
                            Mobilité Totale
                        </div>
                        <h2 className="text-4xl md:text-6xl font-black text-[#0A192F] uppercase tracking-tighter italic leading-none">
                            Surveillez votre <span className="text-[#14B8A6]">Business</span> <br />
                            à Distance
                        </h2>
                        <p className="text-xl text-gray-500 font-bold leading-relaxed">
                            Où que vous soyez, gardez un œil sur vos ventes, vos stocks et votre trésorerie depuis votre smartphone. Bizaflow vous offre une liberté totale.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                            <div className="flex items-center gap-4">
                                <div className="p-3 bg-blue-500/10 text-blue-500 rounded-xl">
                                    <Globe size={24} />
                                </div>
                                <h4 className="font-black text-[#0A192F] uppercase tracking-tight italic text-sm">Accès 24h/7j</h4>
                            </div>
                            <div className="flex items-center gap-4">
                                <div className="p-3 bg-orange-500/10 text-orange-500 rounded-xl">
                                    <Smartphone size={24} />
                                </div>
                                <h4 className="font-black text-[#0A192F] uppercase tracking-tight italic text-sm">App Mobile Intuitive</h4>
                            </div>
                        </div>

                        <div className="pt-8">
                            <Link href="/register" className="inline-block bg-[#14B8A6] text-white px-12 py-5 rounded-2xl font-black uppercase tracking-widest text-xs hover:scale-105 transition-all shadow-xl shadow-[#14B8A6]/20 border-b-4 border-[#115E59]">
                                S'inscrire Maintenant
                            </Link>
                        </div>
                    </motion.div>

                    <motion.div 
                        initial={{ opacity: 0, x: 50 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ delay: 0.2 }}
                        className="flex-1 relative"
                    >
                        <div className="relative z-10 rounded-[3rem] overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.15)] bg-gray-50">
                            <img 
                                src="/6.png" 
                                alt="Surveillance à distance Bizaflow" 
                                className="w-full h-auto object-cover hover:scale-110 transition-transform duration-1000"
                            />
                        </div>
                        {/* Decorative elements */}
                        <div className="absolute -top-10 -right-10 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -z-10"></div>
                        <div className="absolute -bottom-10 -left-10 w-80 h-80 bg-[#14B8A6]/10 rounded-full blur-3xl -z-10"></div>
                    </motion.div>
                </div>
            </div>
        </section>
    );
};
