'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Play, X, Search } from 'lucide-react';
import { FaWhatsapp } from 'react-icons/fa';

export interface MediaItem {
    id: string;
    url_media: string;
    titre: string;
    description: string;
    lien_externe?: string;
    type: 'image' | 'video';
}

interface MultimediaGalleryProps {
    items: MediaItem[];
}

export const AdsCarousel = ({ items }: MultimediaGalleryProps) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedMedia, setSelectedMedia] = useState<{ url: string, type: 'video' | 'image' } | null>(null);

    useEffect(() => {
        if (items.length <= 1 || selectedMedia) return;
        const timer = setInterval(() => {
            setCurrentIndex((prev) => (prev + 1) % items.length);
        }, 8000);
        return () => clearInterval(timer);
    }, [items, selectedMedia]);

    const getEmbedUrl = (url: string) => {
        if (!url) return '';
        if (url.includes('youtube.com/embed/') || url.includes('player.vimeo.com/video/')) return url;
        
        let videoId = '';
        if (url.includes('youtube.com/watch?v=')) {
            videoId = url.split('v=')[1].split('&')[0];
            return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
        } else if (url.includes('youtu.be/')) {
            videoId = url.split('youtu.be/')[1].split('?')[0];
            return `https://www.youtube.com/embed/${videoId}?autoplay=1`;
        } else if (url.includes('vimeo.com/')) {
            videoId = url.split('vimeo.com/')[1].split('?')[0];
            return `https://player.vimeo.com/video/${videoId}?autoplay=1`;
        }
        return url;
    };

    if (!items || items.length === 0) return null;

    const next = () => setCurrentIndex((prev) => (prev + 1) % items.length);
    const prev = () => setCurrentIndex((prev) => (prev - 1 + items.length) % items.length);

    const renderMedia = (item: MediaItem) => {
        const isVideo = item.type === 'video' || (item.lien_externe && (item.lien_externe.includes('youtube') || item.lien_externe.includes('vimeo')));
        
        return (
            <div 
                className="relative w-full h-full cursor-pointer"
                onClick={() => {
                    if (isVideo) {
                        setSelectedMedia({ url: getEmbedUrl(item.lien_externe || item.url_media), type: 'video' });
                    } else {
                        setSelectedMedia({ url: item.url_media, type: 'image' });
                    }
                }}
            >
                {item.type === 'video' && !item.lien_externe ? (
                    <video 
                        src={item.url_media} 
                        className="w-full h-full object-cover" 
                        autoPlay 
                        muted 
                        loop 
                        playsInline 
                    />
                ) : (
                    <img
                        src={item.url_media || `https://img.youtube.com/vi/${(item.lien_externe || '').split('v=')[1]?.split('&')[0]}/maxresdefault.jpg`}
                        alt={item.titre}
                        className="w-full h-full object-cover scale-105"
                        loading="lazy"
                        onError={(e) => {
                            (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&q=80&w=2074";
                        }}
                    />
                )}
                
                <div className="absolute inset-0 bg-black/20 group-hover:bg-black/40 transition-all flex items-center justify-center">
                    <motion.div 
                        whileHover={{ scale: 1.1 }}
                        className="w-20 h-20 rounded-full bg-[#14B8A6] flex items-center justify-center text-white shadow-2xl opacity-0 group-hover:opacity-100 transition-all duration-300"
                    >
                        {isVideo ? <Play size={32} fill="currentColor" /> : <Search size={32} />}
                    </motion.div>
                </div>
            </div>
        );
    };

    return (
        <div className="relative w-full max-w-6xl mx-auto h-[450px] md:h-[600px] rounded-[3rem] overflow-hidden shadow-2xl bg-[#0A192F] border-[6px] border-white/5 group">
            <AnimatePresence mode="wait">
                <motion.div
                    key={currentIndex}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.6, ease: [0.23, 1, 0.32, 1] }}
                    className="absolute inset-0"
                >
                    {renderMedia(items[currentIndex])}
                    
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F] via-[#0A192F]/20 to-transparent pointer-events-none" />
                    
                    <div className="absolute bottom-16 left-12 right-12 z-10 pointer-events-none">
                        <motion.div 
                            initial={{ y: 30, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            transition={{ delay: 0.2 }}
                            className="flex flex-col items-start"
                        >
                            <div className="flex items-center gap-3 mb-4">
                                <span className="inline-block px-4 py-1.5 rounded-full bg-[#14B8A6]/20 border border-[#14B8A6]/30 text-[#14B8A6] text-[10px] font-black uppercase tracking-[0.2em]">
                                    Partner Success
                                </span>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        const text = encodeURIComponent(`Découvrez cette réussite sur Bizaflow : ${items[currentIndex].titre}\n\n${items[currentIndex].description}\n\nRejoignez-nous !`);
                                        window.open(`https://wa.me/?text=${text}`, '_blank');
                                    }}
                                    className="pointer-events-auto flex items-center gap-2 px-4 py-1.5 rounded-full bg-green-500/10 border border-green-500/30 text-green-500 text-[10px] font-black uppercase tracking-[0.2em] hover:bg-green-500 hover:text-white transition-all shadow-lg shadow-green-900/10"
                                >
                                    <FaWhatsapp size={14} />
                                    Partager
                                </button>
                            </div>
                            <h3 className="text-4xl md:text-6xl font-black text-white mb-4 tracking-tighter uppercase italic leading-none">
                                {items[currentIndex].titre}
                            </h3>
                            <p className="text-xl text-gray-300 font-bold max-w-2xl opacity-80">
                                {items[currentIndex].description}
                            </p>
                        </motion.div>
                    </div>
                </motion.div>
            </AnimatePresence>

            {items.length > 1 && (
                <>
                    <button 
                        onClick={prev}
                        className="absolute left-8 top-1/2 -translate-y-1/2 bg-white/10 backdrop-blur-xl p-4 rounded-[1.5rem] text-white hover:bg-[#14B8A6] transition-all opacity-0 group-hover:opacity-100 z-20 border border-white/10 shadow-xl"
                    >
                        <ChevronLeft size={24} />
                    </button>
                    <button 
                        onClick={next}
                        className="absolute right-8 top-1/2 -translate-y-1/2 bg-white/10 backdrop-blur-xl p-4 rounded-[1.5rem] text-white hover:bg-[#14B8A6] transition-all opacity-0 group-hover:opacity-100 z-20 border border-white/10 shadow-xl"
                    >
                        <ChevronRight size={24} />
                    </button>
                    
                    <div className="absolute bottom-10 right-12 flex gap-3 z-20">
                        {items.map((_, i) => (
                            <button 
                                key={i}
                                onClick={() => setCurrentIndex(i)}
                                className={`h-2 rounded-full transition-all duration-500 ${i === currentIndex ? 'w-12 bg-[#14B8A6]' : 'w-2 bg-white/20 hover:bg-white/40'}`}
                            />
                        ))}
                    </div>
                </>
            )}

            {/* Media Modal (Lightbox / Video) */}
            <AnimatePresence>
                {selectedMedia && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/95 backdrop-blur-sm"
                        onClick={() => setSelectedMedia(null)}
                    >
                        <motion.div 
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className={`relative w-full ${selectedMedia.type === 'video' ? 'max-w-5xl aspect-video' : 'max-w-4xl max-h-[80vh]'} bg-black rounded-3xl overflow-hidden border border-white/10 shadow-2xl flex items-center justify-center`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button 
                                onClick={() => setSelectedMedia(null)}
                                className="absolute top-6 right-6 z-10 w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-white hover:bg-red-500 transition-all border border-white/10"
                            >
                                <X size={24} />
                            </button>
                            
                            {selectedMedia.type === 'video' ? (
                                <iframe 
                                    src={selectedMedia.url}
                                    className="w-full h-full"
                                    allow="autoplay; encrypted-media"
                                    allowFullScreen
                                />
                            ) : (
                                <img 
                                    src={selectedMedia.url} 
                                    className="max-w-full max-h-full object-contain" 
                                    alt="Lightbox" 
                                />
                            )}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};
