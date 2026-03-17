"use client";

import { useState } from "react";
import { Share2, Copy, Check, MessageCircle } from "lucide-react";
import { UserProfile, AGENT_COMMISSION, SUBSCRIPTION_UNIT_PRICE } from "@/lib/firebase";

interface ReferralShareProps {
    user: UserProfile;
}

export default function ReferralShare({ user }: ReferralShareProps) {
    const [copied, setCopied] = useState(false);

    // Percentage for display based on immutable $2.00 base
    const commissionDisplay = ((AGENT_COMMISSION / SUBSCRIPTION_UNIT_PRICE) * 100).toFixed(0);

    const referralLink = `${window.location.protocol}//${window.location.host}/register?ref=${user.uid}`;

    const handleCopy = () => {
        navigator.clipboard.writeText(referralLink);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const shareWhatsApp = () => {
        const text = encodeURIComponent(`Rejoignez BIZAFLOW via mon lien de parrainage : ${referralLink}`);
        window.open(`https://wa.me/?text=${text}`, "_blank");
    };

    return (
        <div className="bg-[#112240] p-6 rounded-3xl border border-blue-900/30 shadow-2xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:scale-110 transition-transform duration-700">
                <Share2 size={80} className="text-[#FF8C00]" />
            </div>

            <h3 className="text-gray-200 text-lg font-black mb-4 flex items-center gap-2">
                <Share2 size={20} className="text-[#FF8C00]" />
                Mon Lien de Parrainage
            </h3>

            <p className="text-gray-400 text-xs mb-6 leading-relaxed">
                Partagez votre lien unique pour recruter des nouveaux commerçants et toucher des commissions sur chaque vente et abonnement.
            </p>

            <div className="flex flex-col gap-3">
                <div className="flex gap-2">
                    <div className="flex-1 bg-[#0A192F] px-4 py-3 rounded-xl border border-blue-900/50 text-xs font-mono text-blue-400 truncate">
                        {referralLink}
                    </div>
                    <button
                        onClick={handleCopy}
                        className={`p-3 rounded-xl border transition-all ${copied
                            ? "bg-green-500/10 border-green-500/50 text-green-500"
                            : "bg-blue-500/10 border-blue-500/20 text-blue-400 hover:bg-blue-500/20"
                            }`}
                    >
                        {copied ? <Check size={18} /> : <Copy size={18} />}
                    </button>
                </div>

                <button
                    onClick={shareWhatsApp}
                    className="w-full bg-[#25D366]/10 text-[#25D366] font-bold py-3 rounded-xl border border-[#25D366]/20 hover:bg-[#25D366] hover:text-white transition-all flex items-center justify-center gap-2 text-sm"
                >
                    <MessageCircle size={18} />
                    Partager sur WhatsApp
                </button>
            </div>

            <div className="mt-6 pt-6 border-t border-blue-900/10 flex items-center justify-between">
                <div className="flex flex-col">
                    <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest">Code Unique</span>
                    <span className="text-sm font-black text-[#FF8C00]">{user.referralCode || user.uid.substring(0, 8).toUpperCase()}</span>
                </div>
                <div className="text-right">
                    <span className="text-[10px] text-gray-500 uppercase font-black tracking-widest">Commission</span>
                    <span className="text-sm font-black text-white">{commissionDisplay}% / mois</span>
                </div>
            </div>
        </div>
    );
}
