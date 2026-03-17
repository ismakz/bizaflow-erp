'use client';

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { Navbar } from "@/components/layout/navbar";
import { Hero } from "@/components/sections/hero";
import { Features } from "@/components/sections/features";
import { BusinessMonitoring } from "@/components/sections/BusinessMonitoring";
import { AdsCarousel } from "@/components/sections/AdsCarousel";
import { PartnerAgents } from "@/components/sections/PartnerAgents";
import { Pricing } from "@/components/sections/Pricing";
import { Footer } from "@/components/layout/footer";
import { useTranslation } from "@/lib/i18n-context";

export default function Home() {
  const { t } = useTranslation();
  
  // Default gallery with official images if none in Firestore
  const defaultGallery = [
    { id: "2", url_media: "/2.png", titre: "Succès Garanti", description: "Nos partenaires voient leur chiffre d'affaires exploser.", type: "image", featured: true },
    { id: "3", url_media: "/3.png", titre: "Expansion Mobile", description: "Bizaflow vous suit partout, sur tous vos points de vente.", type: "image", featured: true },
    { id: "4", url_media: "/4.png", titre: "Gestion Facile", description: "Le commerçant se concentre sur l'essentiel.", type: "image", featured: true },
    { id: "5", url_media: "/5.png", titre: "Sourire & Croissance", description: "La satisfaction client au cœur de Bizaflow.", type: "image", featured: true },
    { id: "6", url_media: "/6.png", titre: "Précision Totale", description: "Un contrôle absolu sur vos stocks et votre trésorerie.", type: "image", featured: true },
    { id: "7", url_media: "/7.png", titre: "Efficacité Totale", description: "Plus de temps pour ce qui compte vraiment.", type: "image", featured: true }
  ];

  const [marketingData, setMarketingData] = useState<any>({
    gallery: defaultGallery,
    hero: {
      title: "Simplifiez votre commerce, multipliez vos profits.",
      subtitle: "La première plateforme de gestion intelligente adaptée au marché africain.",
      bg_image: "/1.png"
    }
  });

  useEffect(() => {
    const unsub = onSnapshot(doc(db, "settings", "marketing"), (doc) => {
      if (doc.exists()) {
        const data = doc.data();
        let galleryItems = data.page_accueil_media || data.gallery || data.ads || [];
        
        // If empty, use defaults
        if (galleryItems.length === 0) {
            galleryItems = defaultGallery;
        }

        galleryItems.sort((a: any, b: any) => {
            if (a.featured && !b.featured) return -1;
            if (!a.featured && b.featured) return 1;
            return b.id - a.id;
        });

        setMarketingData({
          gallery: galleryItems,
          hero: { ...marketingData.hero, ...data.hero }
        });
      }
    });

    return () => unsub();
  }, []);

  return (
    <main className="min-h-screen bg-[#0A192F]">
      <Navbar />
      <Hero 
        title={marketingData.hero.title} 
        subtitle={marketingData.hero.subtitle} 
        bgImage={marketingData.hero.bg_image} 
      />
      
      {/* Features is now redundant if Pricing includes pillars, 
          but keeping it for structural variety as it was there before */}
      <Features />

      <BusinessMonitoring />

      <section className="py-24 px-6 bg-[#f8fafc] relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-24 bg-gradient-to-b from-white/10 to-transparent pointer-events-none" />
        <div className="max-w-7xl mx-auto text-center mb-16">
          <div className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/10 border border-[#14B8A6]/20 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.3em] mb-4">
            Galerie des Partenaires
          </div>
          <h2 className="text-4xl md:text-6xl font-black text-[#0A192F] uppercase tracking-tighter italic">
            Bizaflow en <span className="text-[#14B8A6]">Action</span>
          </h2>
          <p className="text-gray-500 font-bold uppercase tracking-widest text-[10px] mt-4 opacity-60">
            Les images officielles de notre succès sur le terrain.
          </p>
        </div>
        <AdsCarousel items={marketingData.gallery} />
      </section>

      <PartnerAgents />

      <Pricing />

      <section className="py-32 px-6 text-center bg-[#0A192F] relative overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-px bg-gradient-to-r from-transparent via-blue-500/50 to-transparent"></div>
        <div className="max-w-4xl mx-auto relative z-10">
          <div className="inline-block px-4 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-black uppercase tracking-[0.3em] mb-8">
            Notre Mission
          </div>
          <h2 className="text-4xl md:text-6xl font-black mb-8 text-white uppercase tracking-tighter italic leading-none">
            BIZAFLOW — <span className="text-[#14B8A6]">GROW TOGETHER</span>
          </h2>
          <p className="text-2xl md:text-3xl text-gray-400 font-bold tracking-tight mb-12 max-w-2xl mx-auto">
            "Quand les entreprises grandissent, l’économie grandit aussi."
          </p>
          <div className="flex flex-col md:flex-row justify-center items-center gap-6">
            <a href="/register" className="inline-block bg-[#F59E0B] text-white px-12 py-5 text-lg font-black uppercase tracking-widest rounded-2xl shadow-2xl hover:scale-105 transition-all border-b-4 border-[#B45309] active:translate-y-1">
              Commencer Maintenant
            </a>
          </div>
        </div>
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-blue-500/5 rounded-full blur-[100px]"></div>
      </section>

      <Footer />
    </main>
  );
}
