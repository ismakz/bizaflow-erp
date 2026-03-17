"use client";

import { useEffect, useState } from "react";
import { db, UserProfile } from "@/lib/firebase";
import { doc, collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { Users, Copy, Share2, ShoppingBag, Globe, Check, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n-context";
import { QRCodeCanvas } from "qrcode.react";
import { Download, QrCode } from "lucide-react";
import { useTheme } from "@/lib/theme-context";

export default function ReferralsPage() {
    const { t } = useTranslation();
    const { profile: user, loading: authLoading } = useAuth();
    const { appearance } = useTheme();
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [merchants, setMerchants] = useState<any[]>([]);
    const [copied, setCopied] = useState(false);

    const fetchMyMerchants = async (uid: string) => {
        // FETCH ALL MERCHANTS AND FILTER LOCALLY - Solve index issues
        const q = query(
            collection(db, "users"),
            where("role", "==", "merchant")
        );
        const snap = await getDocs(q);
        const allDocs = snap.docs.map(d => ({ id: d.id, ...d.data() })) as (UserProfile & { id: string })[];

        const filtered = allDocs
            .filter(m => m.agentId === uid || m.recruitedBy === uid)
            .sort((a, b) => {
                const dateA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
                const dateB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
                return dateB - dateA; // Descending
            });

        setMerchants(filtered);
    };

    useEffect(() => {
        if (!authLoading) {
            if (!user) {
                router.push("/register");
                return;
            }
            fetchMyMerchants(user.uid).then(() => setLoading(false));
        }
    }, [user, authLoading, router]);

    const referralLink = typeof window !== 'undefined'
        ? `${window.location.origin}/register?ref=${user?.agentCode || user?.uid?.substring(0, 5).toUpperCase()}`
        : "";

    const copyToClipboard = () => {
        navigator.clipboard.writeText(referralLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const shareWhatsApp = () => {
        const text = `${t('whatsapp_share_text')} : ${referralLink}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    };

    const downloadQRCode = () => {
        const canvas = document.getElementById("referral-qr-code") as HTMLCanvasElement;
        if (canvas) {
            const url = canvas.toDataURL("image/png");
            const link = document.createElement("a");
            link.download = `referral-qr-${user?.agentCode || 'bizaflow'}.png`;
            link.href = url;
            link.click();
        }
    };

    if (authLoading || loading) {
        return (
            <div className="flex h-64 items-center justify-center">
                <Loader2 className="animate-spin text-[#FF8C00]" size={40} />
            </div>
        );
    }

    if (!user) return null;

    return (
        <div className="space-y-10 animate-in fade-in slide-in-from-bottom-4 duration-700">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                <div>
                    <h1 className="text-3xl font-black tracking-tighter">{t('my_referrals_title')}</h1>
                    <p className="text-gray-400 text-sm mt-1">{t('my_referrals_desc')}</p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Impact QR Card */}
                <div className="lg:col-span-1">
                    <div className="flex flex-col gap-6">
                        {/* Link Card - Compact */}
                        <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/30 shadow-2xl relative overflow-hidden group">
                            <div className="absolute top-0 right-0 p-4 opacity-5">
                                <Globe size={60} className="text-[#FF8C00]" />
                            </div>
                            <h3 className="text-gray-500 text-[10px] font-black mb-4 uppercase tracking-[0.3em]">{t('referral_link_label')}</h3>
                            
                            <div className="bg-[#0A192F] p-3 rounded-xl border border-blue-900/20 mb-4 break-all">
                                <p className="text-[10px] font-mono text-blue-400">{referralLink}</p>
                            </div>

                            <div className="flex gap-2">
                                <button
                                    onClick={copyToClipboard}
                                    className="flex-1 flex items-center justify-center gap-2 bg-[#FF8C00] hover:bg-[#E67E00] text-white text-xs font-bold py-2.5 rounded-xl transition-all"
                                >
                                    {copied ? <Check size={14} /> : <Copy size={14} />}
                                    {copied ? t('copied') : t('copy')}
                                </button>
                                <button
                                    onClick={shareWhatsApp}
                                    className="flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold py-2.5 px-3 rounded-xl transition-all"
                                >
                                    <Share2 size={16} />
                                </button>
                            </div>
                        </div>

                        {/* QR Code "Impact" Card */}
                        <div className="bg-gradient-to-br from-[#112240] to-[#0A192F] p-1 rounded-[2rem] shadow-2xl relative overflow-hidden transition-all duration-500 hover:shadow-[#FF8C00]/10 hover:shadow-2xl">
                            <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#FF8C00]/10 rounded-full blur-[80px]"></div>
                            <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-blue-500/10 rounded-full blur-[80px]"></div>
                            
                            <div className="bg-[#112240] rounded-[1.8rem] p-8 relative flex flex-col items-center text-center">
                                {/* Logo & Branding */}
                                <div className="mb-6">
                                    <img 
                                        src={appearance.branding?.frontendLogo || "/logo_final_complet.png"} 
                                        alt="Bizaflow" 
                                        className="h-8 object-contain mb-2 mx-auto"
                                    />
                                    <h4 className="text-[10px] font-black tracking-[0.4em] text-gray-500 uppercase">Mon Code de Parrainage</h4>
                                </div>

                                {/* QR Code Container */}
                                <div className="bg-white p-4 rounded-3xl shadow-[0_0_30px_rgba(255,255,255,0.05)] mb-8 transform transition-transform duration-500 hover:scale-105">
                                    <div className="p-2 border-4 border-dashed border-gray-100 rounded-2xl">
                                        <QRCodeCanvas
                                            id="referral-qr-code"
                                            value={referralLink}
                                            size={200}
                                            level="H"
                                            includeMargin={false}
                                            imageSettings={{
                                                src: "/logo-final.png",
                                                x: undefined,
                                                y: undefined,
                                                height: 40,
                                                width: 40,
                                                excavate: true,
                                            }}
                                        />
                                    </div>
                                </div>

                                {/* Marketing Slogan */}
                                <div className="mb-8">
                                    <p className="text-3xl font-black italic tracking-tighter text-white leading-none">
                                        GROW <span className="text-[#FF8C00]">TOGETHER</span>
                                    </p>
                                    <div className="h-1 w-12 bg-[#FF8C00] mx-auto mt-2 rounded-full"></div>
                                </div>

                                {/* Download Button */}
                                <button
                                    onClick={downloadQRCode}
                                    className="w-full group relative flex items-center justify-center gap-3 bg-white text-[#0A192F] font-black py-4 rounded-2xl transition-all duration-300 hover:bg-[#FF8C00] hover:text-white overflow-hidden"
                                >
                                    <Download size={20} className="transition-transform group-hover:-translate-y-1" />
                                    <span className="uppercase tracking-widest text-xs">Télécharger mon QR Code</span>
                                    
                                    {/* Subtle Overlay Effect */}
                                    <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"></div>
                                </button>

                                <p className="mt-4 text-[9px] text-gray-500 font-medium uppercase tracking-widest">
                                    Partagez votre succès, gagnez plus.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Merchants List */}
                <div className="lg:col-span-2">
                    <div className="bg-[#112240] rounded-3xl border border-blue-900/30 overflow-hidden shadow-2xl">
                        <div className="p-6 border-b border-blue-900/20 flex items-center justify-between">
                            <h2 className="text-xl font-black flex items-center gap-3">
                                <ShoppingBag size={22} className="text-blue-400" />
                                {t('recruited_merchants')}
                            </h2>
                            <span className="bg-blue-500/10 text-blue-400 text-[10px] px-3 py-1 rounded-full font-black">
                                {merchants.length} {t('total_badge')}
                            </span>
                        </div>

                        <div className="p-0">
                            {merchants.length > 0 ? (
                                <table className="w-full text-left">
                                    <thead>
                                        <tr className="border-b border-blue-900/10 text-[9px] text-gray-500 uppercase font-black tracking-widest">
                                            <th className="px-6 py-4">{t('commerce_th')}</th>
                                            <th className="px-6 py-4">{t('owner_th')}</th>
                                            <th className="px-6 py-4">{t('subscription_status_th')}</th>
                                            <th className="px-6 py-4">{t('recruitment_date_th')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {merchants.map((m) => (
                                            <tr key={m.id} className="border-b border-blue-900/10 hover:bg-blue-900/5 transition-colors group">
                                                <td className="px-6 py-4">
                                                    <p className="font-bold text-white group-hover:text-[#FF8C00] transition-colors">{m.businessName || m.name}</p>
                                                    <p className="text-[10px] text-gray-500">{m.email}</p>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <p className="text-sm text-gray-300 font-bold uppercase">{m.name || "N/A"}</p>
                                                    <p className="text-[10px] text-gray-500">{m.phone || "Pas de numéro"}</p>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-2">
                                                        <div className={`w-2 h-2 rounded-full ${m.subscriptionStatus === 'active' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.4)]'}`}></div>
                                                        <span className={`text-[10px] font-black uppercase ${m.subscriptionStatus === 'active' ? 'text-green-500' : 'text-red-500'}`}>
                                                            {m.subscriptionStatus === 'active' ? t('status_up_to_date') : t('status_suspended')}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-xs text-gray-500 italic">
                                                    {m.createdAt?.toDate ? m.createdAt.toDate().toLocaleDateString() : t('unknown_date')}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-500">
                                    <Users size={48} className="opacity-10 mb-4" />
                                    <p className="font-bold">{t('no_merchant_recruited')}</p>
                                    <p className="text-sm mt-1">{t('use_link_to_start')}</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
